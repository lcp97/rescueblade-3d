import { TILE_WIDTH } from './constants';
import { LevelDef, TileType, Scenery, baseTileIndex, stripPosition } from './level';

/**
 * Turns an original 1D level strip into a 3D island.
 *
 * The strip of N tiles is wrapped around the island as its coastline, read in
 * order: tile t sits at angle 2*pi*t/N. Each tile pushes the coast out (ground,
 * helipad) or pulls it in to make a bay (sea), and raises the land behind it
 * by its original height. The interior rises to a central hill.
 *
 * Everything here is pure and deterministic: the simulation queries it for
 * collisions and the renderer samples the very same functions to build meshes.
 */

export interface Helipad {
  tile: number;
  isBase: boolean;
  x: number;
  z: number;
  /** Height of the pad's surface. */
  top: number;
  radius: number;
}

export interface Obstacle {
  kind: 'hq';
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  /** Rotation around the vertical axis, radians. */
  angle: number;
  base: number;
  top: number;
}

export interface SceneryItem {
  kind: 'palm' | 'rock' | 'bush';
  x: number;
  z: number;
  y: number;
  scale: number;
  angle: number;
}

export interface BuoySpot {
  x: number;
  z: number;
}

export interface SurfaceInfo {
  type: TileType;
  /** Height of whatever the copter would touch: land, pad, roof or water (0). */
  height: number;
  /** Index into `helipads` when over a pad. */
  pad: number;
}

/** Island scale: 1 means the coastline is as long as the original strip. */
const COAST_SCALE = 1.25;
const PAD_RADIUS = 52;
const PAD_RAISE = 8;
const PAD_FLAT_MARGIN = 70;
const SHALLOW_DEPTH = 16;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Small deterministic hash noise in [0, 1). */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
function valueNoise(x: number, z: number, cell: number, seed: number): number {
  const fx = x / cell;
  const fz = z / cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = smoothstep(0, 1, fx - ix);
  const tz = smoothstep(0, 1, fz - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz) * 2 - 1;
}

/** Deterministic pseudo random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileReach(type: number): number {
  switch (type) {
    case TileType.Sea:
      return 0.6;
    case TileType.Shallows:
    case TileType.Shore:
      return 0.86;
    default:
      return 1;
  }
}

function tileLandHeight(type: number, height: number): number {
  switch (type) {
    case TileType.Sea:
      return 2;
    case TileType.Shallows:
    case TileType.Shore:
      return 4;
    default:
      return Math.max(height, 0) + 10;
  }
}

export class Island {
  readonly count: number;
  /** Radius of a coast made only of ground tiles. */
  readonly radius: number;
  /** Past this distance from the centre a soft wind pushes the copter back. */
  readonly playRadius: number;
  readonly helipads: Helipad[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly buoys: BuoySpot[] = [];
  readonly scenery: SceneryItem[] = [];
  readonly baseTile: number;
  /** Start position and heading (radians, see Copter) of the copter. */
  readonly start: { x: number; z: number; y: number; heading: number };

  private readonly reach: number[];
  private readonly landHeight: number[];

  constructor(readonly level: LevelDef) {
    const { types, heights, scenery } = level.map;
    this.count = types.length;
    this.radius = (this.count * TILE_WIDTH * COAST_SCALE) / (2 * Math.PI);
    this.playRadius = this.radius * 2.1;
    this.reach = types.map(tileReach);
    this.landHeight = types.map((t, i) => tileLandHeight(t, heights[i]));
    this.baseTile = baseTileIndex(level.map);

    // Helipads, on the coast at the middle of their tile.
    types.forEach((type, i) => {
      if (type !== TileType.Helipad) return;
      const t = i + 0.5;
      const r = this.coastRadius(t) * 0.78;
      const [x, z] = this.polar(t, r);
      const top = this.rawHeight(x, z) + PAD_RAISE;
      this.helipads.push({ tile: i, isBase: i === this.baseTile, x, z, top, radius: PAD_RADIUS });
    });

    // Rescue Control HQ: scenery 1 and 2 are its two halves on adjacent tiles.
    const hqTiles = scenery.flatMap((s, i) => (s === Scenery.HqLeft ? [i] : []));
    for (const i of hqTiles) {
      const t = i + 1;
      const r = this.coastRadius(t) * 0.62;
      const [x, z] = this.polar(t, r);
      const base = this.terrainHeight(x, z);
      this.obstacles.push({
        kind: 'hq',
        x,
        z,
        halfWidth: 58,
        halfDepth: 42,
        angle: this.tangentAngle(t),
        base,
        top: base + 120,
      });
    }

    // Bell buoys: original strip position, pushed out to sea.
    for (const stageX of level.buoyStageX) {
      const t = stripPosition(level, stageX);
      let r = this.coastRadius(t);
      while (r < this.playRadius && this.terrainHeight(...this.polar(t, r)) > -40) r += 10;
      const [x, z] = this.polar(t, r + 40);
      this.buoys.push({ x, z });
    }

    const base = this.helipads.find((p) => p.isBase) ?? this.helipads[0];
    this.start = {
      x: base.x,
      z: base.z,
      y: base.top,
      heading: this.tangentAngle(base.tile + 0.5),
    };

    this.placeScenery();
  }

  /** World position of strip position t (tiles) at distance r from the centre. */
  polar(t: number, r: number): [number, number] {
    const a = (t / this.count) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  /** Heading (radians) pointing along the coast towards increasing t. */
  tangentAngle(t: number): number {
    const a = (t / this.count) * Math.PI * 2;
    return a + Math.PI / 2;
  }

  /** Strip position in tiles of a world point. */
  stripAt(x: number, z: number): number {
    let a = Math.atan2(z, x);
    if (a < 0) a += Math.PI * 2;
    return (a / (Math.PI * 2)) * this.count;
  }

  private sampleTiles(values: number[], t: number): number {
    const n = this.count;
    const s = t - 0.5;
    const i0 = Math.floor(s);
    const f = smoothstep(0, 1, s - i0);
    const a = values[((i0 % n) + n) % n];
    const b = values[(((i0 + 1) % n) + n) % n];
    return lerp(a, b, f);
  }

  /** Distance from the centre to the shoreline at strip position t. */
  coastRadius(t: number): number {
    const a = (t / this.count) * Math.PI * 2;
    const wiggle = 1 + 0.035 * Math.sin(a * 5 + 1.3) + 0.02 * Math.sin(a * 11 + 0.4);
    return this.radius * this.sampleTiles(this.reach, t) * wiggle;
  }

  /** Terrain before helipads are flattened in. */
  rawHeight(x: number, z: number): number {
    const r = Math.hypot(x, z);
    const t = this.stripAt(x, z);
    const rc = this.coastRadius(t);
    const u = r / rc;
    if (u > 1) {
      const depth = Math.min(150, (r - rc) * 0.32 + 0.5);
      return -depth + valueNoise(x, z, 90, 7) * Math.min(8, depth * 0.3);
    }
    const coast = this.sampleTiles(this.landHeight, t) * smoothstep(1, 0.86, u);
    const hill =
      45 + 95 * Math.pow(1 - u, 1.6) + valueNoise(x, z, 160, 3) * 22 + valueNoise(x, z, 60, 5) * 8;
    const w = smoothstep(0.8, 0.35, u);
    const bumps = valueNoise(x, z, 45, 11) * 3 * smoothstep(0.98, 0.85, u);
    return lerp(coast, hill, w) + bumps;
  }

  /** Terrain height (no buildings), with helipads flattened in. */
  terrainHeight(x: number, z: number): number {
    let h = this.rawHeight(x, z);
    for (const p of this.helipads) {
      const d = Math.hypot(x - p.x, z - p.z);
      const flat = p.top - PAD_RAISE;
      if (d < p.radius + 6) return flat;
      if (d < p.radius + PAD_FLAT_MARGIN) {
        h = lerp(flat, h, smoothstep(p.radius + 6, p.radius + PAD_FLAT_MARGIN, d));
      }
    }
    return h;
  }

  private obstacleTop(x: number, z: number): number {
    let top = -Infinity;
    for (const o of this.obstacles) {
      const dx = x - o.x;
      const dz = z - o.z;
      const c = Math.cos(-o.angle);
      const s = Math.sin(-o.angle);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= o.halfWidth && Math.abs(lz) <= o.halfDepth) top = Math.max(top, o.top);
    }
    return top;
  }

  /** What the copter touches at (x, z), in the original tile-type vocabulary. */
  surfaceAt(x: number, z: number): SurfaceInfo {
    for (let i = 0; i < this.helipads.length; i++) {
      const p = this.helipads[i];
      if (Math.hypot(x - p.x, z - p.z) <= p.radius) {
        return { type: TileType.Helipad, height: p.top, pad: i };
      }
    }
    const roof = this.obstacleTop(x, z);
    if (roof > -Infinity) return { type: TileType.Ground, height: roof, pad: -1 };
    const h = this.terrainHeight(x, z);
    if (h > 0.5) return { type: TileType.Ground, height: h, pad: -1 };
    if (h > -SHALLOW_DEPTH) return { type: TileType.Shallows, height: 0, pad: -1 };
    return { type: TileType.Sea, height: 0, pad: -1 };
  }

  private placeScenery(): void {
    const rand = rng(1234);
    const { scenery } = this.level.map;
    const blocked = (x: number, z: number, margin: number): boolean =>
      this.helipads.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + margin) ||
      this.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < Math.max(o.halfWidth, o.halfDepth) + margin);

    // Palm groves where the original map has a palm tree.
    scenery.forEach((s, i) => {
      if (s !== Scenery.Palm) return;
      for (let k = 0; k < 4; k++) {
        const t = i + 0.2 + rand() * 0.6;
        const r = this.coastRadius(t) * (0.8 + rand() * 0.12);
        const [x, z] = this.polar(t, r);
        const y = this.terrainHeight(x, z);
        if (y > 1 && !blocked(x, z, 20)) {
          this.scenery.push({ kind: 'palm', x, z, y, scale: 0.8 + rand() * 0.5, angle: rand() * Math.PI * 2 });
        }
      }
    });

    // Extra palms near the beaches and bushes and rocks inland.
    for (let k = 0; k < 900 && this.scenery.length < 170; k++) {
      const t = rand() * this.count;
      const u = Math.sqrt(rand()) * 0.97;
      const r = this.coastRadius(t) * u;
      const [x, z] = this.polar(t, r);
      const y = this.terrainHeight(x, z);
      if (y < 3 || blocked(x, z, 30)) continue;
      const kind: SceneryItem['kind'] = u > 0.72 ? 'palm' : rand() < 0.6 ? 'bush' : 'rock';
      if (kind === 'palm' && rand() < 0.45) continue;
      this.scenery.push({ kind, x, z, y, scale: 0.7 + rand() * 0.7, angle: rand() * Math.PI * 2 });
    }
  }
}
