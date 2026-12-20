import { COLLISION } from './constants';
import type { Island, Obstacle } from './island';

/**
 * Remake: solid shapes of the scenery and the copter's shape against them.
 *
 * Scenery is a set of vertical cylinders: trunks, poles and rocks are hard;
 * tree crowns, palm fronds and umbrella canopies are soft (the rotor shreds
 * leaves and slows down, the hull pushes through). Buildings, rigs and ships
 * are the island's oriented boxes. Sizes follow the render models (render
 * scale included).
 */
export interface Solid {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  soft: boolean;
}

export interface Contact {
  /** Penetration depth along the normal. */
  depth: number;
  nx: number;
  ny: number;
  nz: number;
  soft: boolean;
  /** 'terrain' for the ground, 'solid' for scenery, 'box' for buildings. */
  what: 'terrain' | 'solid' | 'box';
}

const CELL = 120;

/** Scenery solids in a coarse grid. */
export class SolidGrid {
  readonly solids: Solid[] = [];
  private readonly cells = new Map<number, Solid[]>();

  constructor(island: Island) {
    for (const s of island.scenery) {
      // Render scales: palm 1.15, tree 1.2, rock 1.2, shore rock 1.6, umbrella 1.1.
      const fx = Math.cos(s.angle);
      const fz = -Math.sin(s.angle);
      switch (s.kind) {
        case 'palm': {
          const k = s.scale * 1.15;
          // The trunk leans along the model's +x by about 12 px at the top.
          const lean = 12 * k;
          this.add({ x: s.x + fx * lean * 0.4, z: s.z + fz * lean * 0.4, r: 4 * k, y0: s.y - 2, y1: s.y + 46 * k, soft: false });
          this.add({ x: s.x + fx * lean, z: s.z + fz * lean, r: 22 * k, y0: s.y + 38 * k, y1: s.y + 54 * k, soft: true });
          break;
        }
        case 'tree': {
          const k = s.scale * 1.2;
          this.add({ x: s.x, z: s.z, r: 3.5 * k, y0: s.y - 2, y1: s.y + 26 * k, soft: false });
          this.add({ x: s.x, z: s.z, r: 17 * k, y0: s.y + 18 * k, y1: s.y + 50 * k, soft: true });
          break;
        }
        case 'rock':
        case 'shoreRock': {
          const k = s.scale * (s.kind === 'rock' ? 1.2 : 1.6);
          this.add({ x: s.x, z: s.z, r: 9 * k, y0: s.y - 4, y1: s.y + 8 * k, soft: false });
          break;
        }
        case 'umbrella': {
          const k = s.scale * 1.1;
          this.add({ x: s.x, z: s.z, r: 1.5, y0: s.y - 2, y1: s.y + 17 * k, soft: false });
          this.add({ x: s.x, z: s.z, r: 11 * k, y0: s.y + 16 * k, y1: s.y + 21 * k, soft: true });
          break;
        }
        default:
          // Bushes, grass and flowers bend out of the way.
          break;
      }
    }
  }

  private add(s: Solid): void {
    this.solids.push(s);
    const x0 = Math.floor((s.x - s.r) / CELL);
    const x1 = Math.floor((s.x + s.r) / CELL);
    const z0 = Math.floor((s.z - s.r) / CELL);
    const z1 = Math.floor((s.z + s.r) / CELL);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const key = i * 4096 + j;
        let list = this.cells.get(key);
        if (!list) this.cells.set(key, (list = []));
        list.push(s);
      }
    }
  }

  /** Solids whose cell holds (x, z). */
  near(x: number, z: number): readonly Solid[] {
    return this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? EMPTY;
  }
}

const EMPTY: Solid[] = [];
const grids = new WeakMap<Island, SolidGrid>();

export function solidsOf(island: Island): SolidGrid {
  let g = grids.get(island);
  if (!g) grids.set(island, (g = new SolidGrid(island)));
  return g;
}

/** Sphere against a vertical cylinder: pushed out sideways, or up when only its bottom dips in. */
export function sphereVsSolid(x: number, y: number, z: number, r: number, s: Solid): Contact | null {
  if (y + r <= s.y0 || y - r >= s.y1) return null;
  const dx = x - s.x;
  const dz = z - s.z;
  const d = Math.hypot(dx, dz);
  const side = s.r + r - d;
  if (side <= 0) return null;
  const up = s.y1 - (y - r);
  if (up < side && y > s.y1) return { depth: up, nx: 0, ny: 1, nz: 0, soft: s.soft, what: 'solid' };
  const inv = d > 1e-6 ? 1 / d : 0;
  return { depth: side, nx: d > 1e-6 ? dx * inv : 1, ny: 0, nz: d > 1e-6 ? dz * inv : 0, soft: s.soft, what: 'solid' };
}

/** Sphere against a building box (vertical extent base..top). */
export function sphereVsBox(x: number, y: number, z: number, r: number, o: Obstacle): Contact | null {
  if (y + r <= o.base || y - r >= o.top) return null;
  const dx = x - o.x;
  const dz = z - o.z;
  const c = Math.cos(-o.angle);
  const s = Math.sin(-o.angle);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const cx = Math.max(-o.halfWidth, Math.min(o.halfWidth, lx));
  const cz = Math.max(-o.halfDepth, Math.min(o.halfDepth, lz));
  let ox = lx - cx;
  let oz = lz - cz;
  let d = Math.hypot(ox, oz);
  let side: number;
  if (d > 1e-6) {
    side = r - d;
    if (side <= 0) return null;
    ox /= d;
    oz /= d;
  } else {
    // Centre inside the footprint: out through the nearest face.
    const ex = o.halfWidth - Math.abs(lx);
    const ez = o.halfDepth - Math.abs(lz);
    if (ex < ez) {
      ox = Math.sign(lx) || 1;
      oz = 0;
      side = ex + r;
    } else {
      ox = 0;
      oz = Math.sign(lz) || 1;
      side = ez + r;
    }
    d = 0;
  }
  const up = o.top - (y - r);
  if (up < side && y > o.top) return { depth: up, nx: 0, ny: 1, nz: 0, soft: false, what: 'box' };
  // Back to world axes (rotate by +angle).
  const wc = Math.cos(o.angle);
  const ws = Math.sin(o.angle);
  return { depth: side, nx: ox * wc - oz * ws, ny: 0, nz: ox * ws + oz * wc, soft: false, what: 'box' };
}

/** Sphere against the land (not the sea): pushed out along the ground normal. */
export function sphereVsTerrain(x: number, y: number, z: number, r: number, island: Island): Contact | null {
  const h = island.terrainHeight(x, z);
  if (h < 0.5) return null;
  const depth = h - (y - r);
  if (depth <= 0) return null;
  const e = 4;
  const gx = (island.terrainHeight(x + e, z) - island.terrainHeight(x - e, z)) / (2 * e);
  const gz = (island.terrainHeight(x, z + e) - island.terrainHeight(x, z - e)) / (2 * e);
  const n = Math.hypot(gx, 1, gz);
  // Depth measured vertically; along the normal it is shorter on a slope.
  return { depth: depth / n, nx: -gx / n, ny: 1 / n, nz: -gz / n, soft: false, what: 'terrain' };
}

/** Deepest contact of a sphere with the scenery, the buildings and (optionally) the land. */
export function sphereContact(x: number, y: number, z: number, r: number, island: Island, terrain: boolean): Contact | null {
  let best: Contact | null = null;
  const take = (c: Contact | null) => {
    // A hard contact always wins over a soft one.
    if (c && (!best || (best.soft && !c.soft) || (best.soft === c.soft && c.depth > best.depth))) best = c;
  };
  for (const s of solidsOf(island).near(x, z)) take(sphereVsSolid(x, y, z, r, s));
  for (const o of island.obstacles) {
    if (Math.abs(x - o.x) > o.halfWidth + o.halfDepth + r || Math.abs(z - o.z) > o.halfWidth + o.halfDepth + r) continue;
    take(sphereVsBox(x, y, z, r, o));
  }
  if (terrain) take(sphereVsTerrain(x, y, z, r, island));
  return best;
}

/**
 * A point of the copter in world space. `a` forward, `s` right, `h` up, in
 * the copter's frame tilted by pitch (nose down) and roll (right side down).
 */
export function copterPoint(
  c: { x: number; y: number; z: number; heading: number; pitch: number; roll: number },
  a: number,
  s: number,
  h: number,
): [number, number, number] {
  const p = (c.pitch * Math.PI) / 180;
  const q = (c.roll * Math.PI) / 180;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const cq = Math.cos(q);
  const sq = Math.sin(q);
  // Pitch about the side axis, then roll about the long axis.
  const a1 = a * cp + h * sp;
  const h1 = h * cp - a * sp;
  const s2 = s * cq + h1 * sq;
  const h2 = h1 * cq - s * sq;
  const fx = Math.cos(c.heading);
  const fz = Math.sin(c.heading);
  // Right is (-sin, cos), matching the roll thrust in stepCopter.
  return [c.x + fx * a1 - fz * s2, c.y + h2, c.z + fz * a1 + fx * s2];
}

/** The rotor ring probes, in the copter's frame. */
export function rotorProbes(): { a: number; s: number; h: number; r: number }[] {
  const out: { a: number; s: number; h: number; r: number }[] = [];
  const n = COLLISION.rotorProbes;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push({ a: Math.cos(t) * COLLISION.rotorRadius, s: Math.sin(t) * COLLISION.rotorRadius, h: COLLISION.rotorHeight, r: COLLISION.rotorProbeRadius });
    if (i % 2 === 0) {
      out.push({ a: Math.cos(t) * COLLISION.rotorMid, s: Math.sin(t) * COLLISION.rotorMid, h: COLLISION.rotorHeight, r: COLLISION.rotorProbeRadius });
    }
  }
  return out;
}
