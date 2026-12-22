import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../sim/island';
import { bakeShade, ball, blob, ease, finish, geometry, join, loft, part, place, shade, surfaced, tinted, tube, v3, V3 } from '../kit';
import { mergeRigid } from '../merge';
import { SurfaceName } from '../surfaces';

/**
 * Plants, rocks, clouds and what the sea leaves on the beach. The bigger ones
 * come in two versions: `near`, with single leaves and leaflets, and `far`,
 * with the same outline and colours for a fraction of the triangles.
 */
export type Detail = 'near' | 'far';

const T = tinted;
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const UP = v3(0, 1, 0);

/** Mesh of leaves: drawn on both faces, lit by the normals given to it, with the sun shining through. */
function leaves(geo: THREE.BufferGeometry, tex: SurfaceName = 'none'): THREE.Mesh {
  const m = part(geo, 0xffffff, { side: THREE.DoubleSide, leafy: true, tex } as object);
  return m;
}

/** Collects loose triangles with their own normals and colours. */
class Sheaf {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  vertex(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  build(): THREE.BufferGeometry {
    const g = geometry(this.pos, this.idx, this.nor);
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

// ---------------------------------------------------------------------------
// Palms

/** Bent trunk with leaf-scar rings, a swollen foot and a gradient up to the crown. */
function palmTrunk(curve: THREE.Curve<THREE.Vector3>, rings: number, r0: number, r1: number, colors: [number, number, number], radial: number): THREE.BufferGeometry {
  const steps = rings * 2;
  const rows: THREE.Vector3[][] = [];
  const frames = curve.computeFrenetFrames(steps, false);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    // Each scar steps in, then widens up to the next.
    const r = (r0 + (r1 - r0) * t ** 0.8 + 1.7 * Math.exp(-t * 16) + 0.5 * ease(0.93, 1, t)) * (i % 2 ? 1.07 : 0.93);
    rows.push(Array.from({ length: radial }, (_, j) => {
      const a = (j / radial) * Math.PI * 2 + (i % 2) * 0.1;
      return c.clone().addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
    }));
  }
  const g = loft(rows, { flip: true });
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const [low, high, scar] = colors.map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const row = Math.floor(i / radial);
    c.copy(low).lerp(high, row / steps).lerp(scar, row % 2 ? 0 : 0.55);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

interface Frond {
  length: number;
  /** Heading round the trunk, angle at which it leaves the crown, and how much it bends over. */
  yaw: number;
  rise: number;
  bend: number;
  width: number;
  color: THREE.Color;
  tip: THREE.Color;
  pairs: number;
  /** 0 full .. 1 most leaflets gone. */
  bare?: number;
}

/** One frond: a rib arching over, and folded leaflets hanging from it on both sides. */
function frond(out: Sheaf, ribs: THREE.BufferGeometry[], at: THREE.Vector3, f: Frond, rand: () => number, detail: Detail): void {
  const dir = v3(Math.cos(f.yaw), 0, Math.sin(f.yaw));
  const side = v3(-dir.z, 0, dir.x);
  const n = 12;
  const pts: THREE.Vector3[] = [at.clone()];
  const tan: THREE.Vector3[] = [];
  let a = f.rise;
  for (let i = 1; i <= n; i++) {
    const step = f.length / n;
    const d = v3(0, 0, 0).addScaledVector(dir, Math.cos(a)).addScaledVector(UP, Math.sin(a));
    tan.push(d);
    pts.push(pts[i - 1].clone().addScaledVector(d, step));
    a -= (f.bend / n) * (0.45 + 1.1 * (i / n));
  }
  tan.push(tan[n - 1]);
  const sample = (list: THREE.Vector3[], t: number) => {
    const x = Math.min(n - 1e-3, t * n);
    const i = Math.floor(x);
    return list[i].clone().lerp(list[i + 1], x - i);
  };
  const c = new THREE.Color();
  if (detail === 'far') {
    // A pleated strip with a saw edge.
    const m = 7;
    let last: number[] = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      const p = sample(pts, t);
      const d = sample(tan, t).normalize();
      const up = d.clone().cross(side).negate().normalize();
      const w = f.width * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) * (i % 2 ? 1.12 : 0.72);
      c.copy(f.color).lerp(f.tip, t);
      const row = [-1, 0, 1].map((s) => out.vertex(p.clone().addScaledVector(side, s * w).addScaledVector(up, s ? -w * 0.45 : 0.2), up.clone().addScaledVector(side, s * 0.35).normalize(), c));
      if (i) for (let k = 0; k < 2; k++) out.tri(last[k], row[k], last[k + 1]), out.tri(last[k + 1], row[k], row[k + 1]);
      last = row;
    }
    return;
  }
  const ribColor = f.color.clone().lerp(new THREE.Color(0xd9d07a), 0.45);
  ribs.push(shade(tube(pts.filter((_, i) => i % 2 === 0), (t) => 0.55 * (1 - 0.8 * t), 9, 4), (_p, _n, o) => o.copy(ribColor)));
  for (let k = 0; k < f.pairs; k++) {
    const t = 0.08 + 0.92 * ((k + 0.5) / f.pairs);
    const p = sample(pts, t);
    const d = sample(tan, t).normalize();
    const up = d.clone().cross(side).negate().normalize();
    // Longest leaflets a third of the way out; the last ones close the tip.
    const len = f.width * 1.75 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.7 * (0.92 + rand() * 0.16) + 0.8;
    const w = ((f.length * 0.92) / f.pairs) * 0.66;
    for (const s of [-1, 1]) {
      if (f.bare && rand() < f.bare) continue;
      const sweep = 0.45 + 0.75 * t;
      const out1 = side.clone().multiplyScalar(s * Math.cos(sweep)).addScaledVector(d, Math.sin(sweep)).normalize();
      const droop = 0.5 + rand() * 0.25;
      const mid = p.clone().addScaledVector(out1, len * 0.5).addScaledVector(up, len * (0.16 - droop * 0.12));
      const tip = p.clone().addScaledVector(out1, len * 0.94).addScaledVector(up, -len * droop * 0.42).addScaledVector(UP, -len * 0.12);
      const nor = up.clone().addScaledVector(out1, 0.35).addScaledVector(UP, 0.35).normalize();
      const nt = up.clone().addScaledVector(out1, 0.8).normalize();
      const v = 0.86 + rand() * 0.28;
      c.copy(f.color).lerp(f.tip, t * 0.6).multiplyScalar(v * 0.82);
      const a0 = out.vertex(p.clone().addScaledVector(d, -w * 0.5), nor, c);
      const a1 = out.vertex(p.clone().addScaledVector(d, w * 0.5), nor, c);
      c.copy(f.color).lerp(f.tip, 0.35 + t * 0.4).multiplyScalar(v);
      const b0 = out.vertex(mid.clone().addScaledVector(d, -w * 0.72), nor, c);
      const b1 = out.vertex(mid.clone().addScaledVector(d, w * 0.72), nor, c);
      c.copy(f.tip).multiplyScalar(v);
      const e = out.vertex(tip, nt, c);
      out.tri(a0, a1, b0);
      out.tri(a1, b1, b0);
      out.tri(b0, b1, e);
    }
  }
}

function palmCurve(lean: number): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([v3(0, -2, 0), v3(lean * 0.06, 3, 0), v3(lean * 0.3, 18, 0), v3(lean * 0.78, 34, 0), v3(lean * 1.3, 48, 0)]);
}

/** Coconut palm: ringed, leaning trunk, two tiers of feathery fronds, dry skirts and coconuts. Origin at the base. */
export function buildPalm(seed = 1, detail: Detail = 'near'): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const near = detail === 'near';
  const lean = 6 + rand() * 6;
  const curve = palmCurve(lean);
  root.add(part(palmTrunk(curve, near ? 13 : 4, 2.75, 1.75, [0x8a6a48, 0xb89a72, 0x6b4c30], near ? 9 : 5), 0xffffff, { tex: 'bark' }));
  const top = v3(lean * 1.3, 48.4, 0);
  const sheaf = new Sheaf();
  const solids: THREE.BufferGeometry[] = [];
  const fresh = [0x4fb04a, 0x3f9f45, 0x5cbc4c];
  const n = near ? 13 : 9;
  for (let i = 0; i < n; i++) {
    // The upper tier stands, the lower one hangs.
    const high = i % 2 === 0;
    const base = new THREE.Color(fresh[i % 3]).multiplyScalar(high ? 1.06 : 0.86);
    frond(sheaf, solids, top, {
      length: (high ? 23 : 25) + rand() * 4,
      yaw: (i / n) * Math.PI * 2 + rand() * 0.25,
      rise: high ? 0.95 + rand() * 0.25 : 0.42 + rand() * 0.2,
      bend: high ? 1.9 + rand() * 0.3 : 1.75 + rand() * 0.35,
      width: near ? 5 : 4.8,
      color: base,
      tip: mix(0xb8dc5a, 0x7fcf55, rand()),
      pairs: 15,
    }, rand, detail);
  }
  if (near) {
    // Young spear in the middle, and dry fronds hanging down the trunk.
    solids.push(T(tube([[top.x, top.y - 1, 0], [top.x + 0.6, top.y + 6, 0.4], [top.x + 2.2, top.y + 12, 1.4]], (t) => 0.9 * (1 - t * 0.92), 6, 5), 0xa8d860));
    for (let i = 0; i < 4; i++) {
      frond(sheaf, solids, top.clone().add(v3(0, -1.2, 0)), { length: 11 + rand() * 4, yaw: i * 1.7 + rand(), rise: -0.5, bend: 1, width: 2.4, color: new THREE.Color(0xb08a4a), tip: new THREE.Color(0xd6b36c), pairs: 7, bare: 0.2 }, rand, detail);
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3 + rand() * 0.4;
      const r = i < 3 ? 2.6 : 3.4;
      const c = i % 2 ? 0x8a5a2c : 0x7c9a3a;
      solids.push(T(ball(1.75, 10, 8, [1, 1.15, 1]).rotateZ(rand() - 0.5).translate(top.x + Math.cos(a) * r, top.y - 2.4 - (i % 2) * 1.3, Math.sin(a) * r), c, { gloss: 0.12 }));
    }
    // Fibrous boss where the fronds leave the trunk.
    solids.push(T(blob(2.6, 2, 0.16, seed, [1, 1.1, 1]).translate(top.x, top.y - 0.6, 0), 0x9a7644));
  }
  if (solids.length) root.add(part(join(solids), 0xffffff));
  root.add(leaves(sheaf.build()));
  mergeRigid(root);
  bakeShade(root, 0.62, near ? 1.5 : 2.4, -1);
  return root;
}

/** A palm on fire (Flames.ls on member 139): charred trunk with glowing cracks and the ribs of its fronds. */
export function buildBurntPalm(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const lean = 5 + rand() * 6;
  const curve = palmCurve(lean);
  root.add(part(palmTrunk(curve, 12, 2.9, 1.8, [0x2b211b, 0x4a382b, 0x15100d], 9), 0xffffff, { tex: 'bark' }));
  const top = v3(lean * 1.3, 48.4, 0);
  const sheaf = new Sheaf();
  const solids: THREE.BufferGeometry[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const c = [0x3a2c20, 0x241c17, 0x5a432c][i % 3];
    frond(sheaf, solids, top, { length: 15 + rand() * 7, yaw: (i / n) * Math.PI * 2 + rand() * 0.4, rise: 0.5 + rand() * 0.3, bend: 2 + rand() * 0.4, width: 3.6, color: new THREE.Color(c), tip: new THREE.Color(i % 3 ? 0x2a1f18 : 0x8a4a1e), pairs: 9, bare: 0.45 }, rand, 'near');
  }
  // Embers in the bark.
  for (let i = 0; i < 9; i++) {
    const t = 0.05 + rand() * 0.75;
    const p = curve.getPointAt(t);
    const a = rand() * Math.PI * 2;
    const r = 2.9 - t * 1.2;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const q = p.clone().addScaledVector(d, r);
    solids.push(T(tube([q.clone().add(v3(0, -2 - rand() * 2, 0)), q.clone().addScaledVector(d, 0.1).add(v3(-d.z * 0.5, 0, d.x * 0.5)), q.clone().add(v3(0, 2 + rand() * 2, 0))], (k) => 0.36 * Math.sin(k * Math.PI) + 0.05, 5, 4), 0xff7a22, { glow: 1 }));
  }
  solids.push(T(blob(2.5, 2, 0.2, seed, [1, 0.9, 1]).translate(top.x, top.y - 0.6, 0), 0x2b211b));
  root.add(part(join(solids), 0xffffff), leaves(sheaf.build()));
  finish(root, { shade: 0.5, cell: 1.6, floor: -1 });
  root.add(scorchMark(26));
  return root;
}

/** What burns on the roofs and yards of level 6: charred beams, bent sheet and embers on a scorched patch. */
export function buildDebris(seed: number): THREE.Group {
  const rand = rng(seed * 13 + 5);
  const root = new THREE.Group();
  const list: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) {
    const a = seed + k * 1.9;
    const l = 14 + rand() * 12;
    const m = place(Math.sin(a) * 7, 1.8 + (k % 4) * 1.3, Math.cos(a * 1.3) * 7, 0, k * 1.3 + seed, (rand() - 0.5) * 0.7);
    const w = 1.6 + rand() * 1.4;
    // Beams burnt through at one end, glowing where they broke.
    list.push(T(tube([[-l / 2, 0, 0], [-l / 6, 0.2, 0.3], [l / 4, 0, -0.2], [l / 2, 0.4, 0]], (t) => w * (1 - 0.5 * t * t), 7, 5).applyMatrix4(m), k % 3 ? 0x2b2321 : 0x3b302b, { tex: 'bark' }));
    list.push(T(ball(w * 0.55, 7, 5).translate(l / 2, 0.4, 0).applyMatrix4(m), 0xff7a22, { glow: 1 }));
  }
  for (let k = 0; k < 5; k++) {
    const a = rand() * Math.PI * 2;
    const r = 6 + rand() * 13;
    list.push(T(blob(2 + rand() * 2.4, 1, 0.22, k + seed, [1.2, 0.7, 1]).translate(Math.cos(a) * r, 0.8, Math.sin(a) * r), k % 2 ? 0x3a3331 : 0x5a5250));
  }
  root.add(part(join(list), 0xffffff));
  finish(root, { shade: 0.5, cell: 1.6, floor: -1 });
  root.add(scorchMark(26));
  return root;
}

/** Burnt ground: a black patch fading out unevenly. */
export function scorchMark(radius: number, opacity = 0.75): THREE.Mesh {
  const n = 30;
  const pos = [0, 0, 0];
  const col = [1, 1, 1, 1];
  const idx: number[] = [];
  for (const [k, al] of [[0.45, 0.95], [0.75, 0.5], [1, 0]]) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const r = radius * k * (1 + 0.1 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7));
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      col.push(1, 1, 1, al);
    }
  }
  for (let j = 0; j < n; j++) {
    const q = (j + 1) % n;
    idx.push(0, 1 + q, 1 + j);
    for (let i = 0; i < 2; i++) {
      const a = 1 + i * n;
      idx.push(a + j, a + q, a + n + j, a + q, a + n + q, a + n + j);
    }
  }
  const g = geometry(pos, idx);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x1a1512, vertexColors: true, transparent: true, opacity, depthWrite: false }));
  m.position.y = 0.6;
  m.userData.noOutline = true;
  return m;
}

// ---------------------------------------------------------------------------
// Broadleaf trees and bushes

interface Clump {
  c: THREE.Vector3;
  r: number;
}

/**
 * Foliage: each clump is a dark core wrapped in pointed leaves that follow its
 * surface. Leaves take the normal of the whole crown more than their own, so
 * the crown is shaded as one round, soft mass, and its colour runs from deep
 * green below and inside to bright green where the sun falls.
 */
function foliage(clumps: Clump[], per: number, size: number, tones: [number, number, number], seed: number, detail: Detail): THREE.Mesh {
  const rand = rng(seed * 31 + 7);
  const sheaf = new Sheaf();
  const [deep, mid, light] = tones.map((c) => new THREE.Color(c));
  const box = new THREE.Box3();
  for (const k of clumps) box.expandByPoint(k.c.clone().addScalar(k.r)).expandByPoint(k.c.clone().addScalar(-k.r));
  const heart = box.getCenter(v3(0, 0, 0));
  heart.y = box.min.y + (box.max.y - box.min.y) * 0.35;
  const H = box.max.y - box.min.y;
  const sun = v3(500, 900, 300).normalize();
  const tone = (p: THREE.Vector3, n: THREE.Vector3, k: number, out: THREE.Color) => {
    const lit = 0.5 * ((p.y - box.min.y) / H) + 0.5 * (0.5 + 0.5 * n.dot(sun)) + k;
    if (lit < 0.55) out.copy(deep).lerp(mid, ease(0.12, 0.55, lit));
    else out.copy(mid).lerp(light, ease(0.55, 1.02, lit));
  };
  const c = new THREE.Color();
  const inside = (p: THREE.Vector3, own: Clump, k: number) => clumps.some((q) => q !== own && p.distanceTo(q.c) < q.r * k);
  for (const cl of clumps) {
    const near = detail === 'near';
    const core = blob(cl.r * (near ? 0.86 : 1.02), 1, 0.1, seed + cl.r, [1, 0.94, 1]);
    const pos = core.attributes.position;
    const nor = core.attributes.normal;
    const base = pos.count;
    const map: number[] = [];
    for (let i = 0; i < base; i++) {
      const p = v3(pos.getX(i), pos.getY(i), pos.getZ(i)).add(cl.c);
      const n = v3(nor.getX(i), nor.getY(i), nor.getZ(i)).lerp(p.clone().sub(heart).normalize(), 0.4).normalize();
      tone(p, n, near ? -0.22 : 0.06 * Math.sin(i * 7.7), c);
      map.push(sheaf.vertex(p, n, c));
    }
    const ix = core.index!;
    for (let i = 0; i < ix.count; i += 3) sheaf.tri(map[ix.getX(i)], map[ix.getX(i + 1)], map[ix.getX(i + 2)]);
    if (!near) continue;
    const count = Math.round(per * (cl.r / 9) ** 2);
    for (let i = 0; i < count; i++) {
      // Even spread over the ball (golden spiral), shaken a little.
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996 + rand() * 0.5;
      const s = Math.sqrt(1 - y * y);
      const d = v3(Math.cos(a) * s, y, Math.sin(a) * s);
      const p = cl.c.clone().addScaledVector(d, cl.r * (0.88 + rand() * 0.12));
      if (inside(p, cl, 0.86) || (d.y < -0.75 && rand() < 0.6)) continue;
      // Leaves lie along the surface, tips out and down like tiles.
      const t = v3(rand() - 0.5, -0.55 - rand() * 0.5, rand() - 0.5).addScaledVector(d, 0.35);
      t.addScaledVector(d, -t.dot(d) + 0.5 + rand() * 0.35).normalize();
      const w = d.clone().cross(t).normalize();
      const l = size * (0.8 + rand() * 0.5);
      const n = d.clone().lerp(p.clone().sub(heart).normalize(), 0.45).normalize();
      const nl = n.clone().addScaledVector(w, -0.25).normalize();
      const nr = n.clone().addScaledVector(w, 0.25).normalize();
      const v = (rand() - 0.5) * 0.24;
      tone(p, n, v - 0.06, c);
      const root = sheaf.vertex(p.clone().addScaledVector(t, -l * 0.35), n, c);
      tone(p, n, v + 0.04, c);
      const m0 = p.clone().addScaledVector(t, l * 0.05).addScaledVector(d, l * 0.12);
      const lf = sheaf.vertex(m0.clone().addScaledVector(w, l * 0.36), nl, c);
      const rt = sheaf.vertex(m0.clone().addScaledVector(w, -l * 0.36), nr, c);
      tone(p, n, v + 0.14, c);
      const tip = sheaf.vertex(p.clone().addScaledVector(t, l * 0.72), n, c);
      sheaf.tri(root, rt, lf);
      sheaf.tri(lf, rt, tip);
    }
  }
  return leaves(sheaf.build(), 'foliage');
}

const TREE_TONES: [number, number, number][] = [
  [0x24602f, 0x4b9b38, 0x9bd353],
  [0x2a6a34, 0x58a83e, 0xb0dc58],
  [0x1f5a35, 0x3f8f3c, 0x86c84e],
  [0x35662a, 0x6aa838, 0xc2dc5c],
];

/** Round broadleaf tree for the island interior: rooted trunk, forking branches, a crown of leafy clumps. */
export function buildTree(seed = 1, detail: Detail = 'near'): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const near = detail === 'near';
  const clumps: Clump[] = [{ c: v3(0, 37, 0), r: 11.5 }];
  const n = 5 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5;
    const d = 8 + rand() * 2;
    clumps.push({ c: v3(Math.cos(a) * d, 27.5 + rand() * 5, Math.sin(a) * d), r: 7 + rand() * 2 });
  }
  for (let i = 0; i < 2; i++) {
    const a = rand() * Math.PI * 2;
    clumps.push({ c: v3(Math.cos(a) * 5, 43 + rand() * 2, Math.sin(a) * 5), r: 6 + rand() * 1.5 });
  }
  const wood: THREE.BufferGeometry[] = [];
  const bark = (g: THREE.BufferGeometry) =>
    shade(g, (p, _n, o) => {
      o.set(0x6b4a30).lerp(new THREE.Color(0x9a7450), ease(0, 22, p.y));
      o.multiplyScalar(0.92 + 0.12 * Math.sin(Math.atan2(p.x, p.z) * 5 + p.y * 0.5));
    });
  const knee = v3(1 + rand(), 13, 0.6);
  wood.push(bark(tube([v3(0, -2, 0), v3(0.2, 5, 0.1), knee, v3(0, 27, 0)], (t) => 2.3 + 2.4 * Math.exp(-t * 9) - t * 0.8, near ? 9 : 3, near ? 9 : 5)));
  if (near) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + rand() * 0.6;
      const c = clumps[1 + i].c;
      wood.push(bark(tube([v3(knee.x * 0.8, 13 + i, 0.4), v3(c.x * 0.45, 20, c.z * 0.45), v3(c.x * 0.8, c.y - 3, c.z * 0.8)], (t) => 1.25 - 0.6 * t, 5, 6)));
      wood.push(bark(tube([v3(Math.cos(a) * 1.4, 3, Math.sin(a) * 1.4), v3(Math.cos(a) * 3.6, 0.5, Math.sin(a) * 3.6), v3(Math.cos(a) * 6, -1.5, Math.sin(a) * 6)], (t) => 1.3 - 0.8 * t, 4, 5)));
    }
  }
  root.add(part(join(wood), 0xffffff, { tex: 'bark' }));
  root.add(foliage(clumps, 125, 3.9, TREE_TONES[seed % 4], seed, detail));
  mergeRigid(root);
  bakeShade(root, near ? 0.6 : 0.5, 1.9, -1);
  return root;
}

/** A flower seen from above: petals round a yellow centre, facing `up`. */
function bloom(sheaf: Sheaf, at: THREE.Vector3, up: THREE.Vector3, r: number, petals: number, color: THREE.Color, heart: THREE.Color, spin: number): void {
  const u = v3(1, 0, 0).cross(up).normalize();
  if (u.lengthSq() < 0.1) u.set(0, 0, 1);
  const w = up.clone().cross(u);
  const c = new THREE.Color();
  const dir = (a: number) => u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
  for (let k = 0; k < petals; k++) {
    const a = (k / petals) * Math.PI * 2 + spin;
    const half = (Math.PI / petals) * 0.86;
    const d = dir(a);
    c.copy(color).multiplyScalar(0.82);
    const o = sheaf.vertex(at, up, c);
    c.copy(color);
    const l = sheaf.vertex(at.clone().addScaledVector(dir(a - half), r * 0.72).addScaledVector(up, r * 0.24), up, c);
    const q = sheaf.vertex(at.clone().addScaledVector(dir(a + half), r * 0.72).addScaledVector(up, r * 0.24), up, c);
    c.copy(color).lerp(new THREE.Color(0xffffff), 0.25);
    const t = sheaf.vertex(at.clone().addScaledVector(d, r).addScaledVector(up, r * 0.16), up, c);
    sheaf.tri(o, l, q);
    sheaf.tri(l, t, q);
  }
  const top = sheaf.vertex(at.clone().addScaledVector(up, r * 0.42), up, heart);
  const ring = Array.from({ length: 5 }, (_, k) => {
    const d = dir((k / 5) * Math.PI * 2);
    return sheaf.vertex(at.clone().addScaledVector(d, r * 0.32).addScaledVector(up, r * 0.16), d.addScaledVector(up, 0.8).normalize(), heart);
  });
  for (let k = 0; k < 5; k++) sheaf.tri(top, ring[k], ring[(k + 1) % 5]);
}

/** Flowering shrub. */
export function buildBush(seed = 1, detail: Detail = 'near'): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const clumps: Clump[] = [
    { c: v3(0, 5.4, 0), r: 6.8 },
    { c: v3(6.4, 3.4, 2.8), r: 5 },
    { c: v3(-5.8, 3.4, -1.8), r: 4.8 },
    { c: v3(1.6, 3, -6), r: 4.4 },
    { c: v3(-2.6, 3, 5.4), r: 4.2 },
  ];
  const near = detail === 'near';
  root.add(foliage(clumps, 170, 2.7, [[0x2a6a34, 0x4fa53c, 0xa2d656], [0x2f6e4a, 0x4fa060, 0x9ad87a], [0x386a28, 0x6fb03c, 0xc8e060], [0x2a6a34, 0x4fa53c, 0xa2d656]][seed % 4] as [number, number, number], seed, detail));
  const color = new THREE.Color([0xff5f8a, 0xffd23f, 0xfff6ea, 0xf0452f][seed % 4]);
  const heart = new THREE.Color(seed % 4 === 1 ? 0xf08a24 : 0xffd23f);
  const sheaf = new Sheaf();
  for (let i = 0; i < (near ? 15 : 7); i++) {
    const cl = clumps[i % clumps.length];
    const a = rand() * Math.PI * 2;
    const y = 0.15 + rand() * 0.8;
    const s = Math.sqrt(1 - y * y);
    const d = v3(Math.cos(a) * s, y, Math.sin(a) * s);
    const p = cl.c.clone().addScaledVector(d, cl.r * 1.12);
    if (clumps.some((q) => q !== cl && p.distanceTo(q.c) < q.r)) continue;
    bloom(sheaf, p, d, near ? 1.75 : 2.1, near ? 5 : 3, color, heart, rand() * 6);
  }
  root.add(leaves(sheaf.build()));
  mergeRigid(root);
  bakeShade(root, 0.45, 1.3, -1);
  return root;
}

// ---------------------------------------------------------------------------
// Rocks

/** Boulder cut by flat facets, with softened edges between them. */
function boulder(r: number, detail: number, cuts: number, rand: () => number, squash: V3): THREE.BufferGeometry {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'), 1e-4);
  const planes = Array.from({ length: cuts }, (_, i) => {
    // Facets spread all round, some deeper than others.
    const y = 1 - (2 * (i + 0.5)) / cuts;
    const a = i * 2.39996 + rand() * 0.9;
    const s = Math.sqrt(Math.max(0, 1 - y * y));
    return { n: v3(Math.cos(a) * s, y + (rand() - 0.5) * 0.3, Math.sin(a) * s).normalize(), d: 0.7 + rand() * 0.2 };
  });
  const pos = g.attributes.position as THREE.BufferAttribute;
  const p = v3(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    for (const k of planes) {
      const over = p.dot(k.n) - k.d;
      if (over > 0) p.addScaledVector(k.n, -over * 0.94);
    }
    p.multiplyScalar(r * (1 + 0.02 * Math.sin(p.x * 9) * Math.sin(p.z * 11 + p.y * 7)));
    pos.setXYZ(i, p.x * squash[0], p.y * squash[1], p.z * squash[2]);
  }
  return toCreasedNormals(g, 0.42);
}

/**
 * Weathered boulder with a couple of smaller stones at its foot: pale worn
 * tops, darker cracks and undersides. Grey inland rocks grow moss, the dark
 * ones on the shore are wet at the waterline.
 */
export function buildRock(seed = 1, color = 0x9c9488, moss = color === 0x9c9488, detail: Detail = 'near'): THREE.Group {
  const rand = rng(seed * 17);
  const root = new THREE.Group();
  const near = detail === 'near';
  const base = new THREE.Color(color);
  const pale = base.clone().lerp(new THREE.Color(0xfff2dc), 0.3);
  const dark = base.clone().multiplyScalar(0.58);
  const stone = (g: THREE.BufferGeometry, green: number) =>
    shade(g, (p, n, o) => {
      o.copy(base).lerp(pale, ease(0.25, 0.95, n.y));
      const strata = Math.sin(p.y * 2.1 + p.x * 0.5 + seed) * 0.5 + 0.5;
      o.lerp(dark, 0.22 * strata * (1 - Math.max(0, n.y)) + 0.45 * ease(0.1, -0.8, n.y));
      if (green > 0) o.lerp(new THREE.Color(0x6fa844), green * ease(0.55, 0.92, n.y + 0.16 * Math.sin(p.x * 1.1 + seed) * Math.cos(p.z * 0.9)));
      if (!moss) o.lerp(dark, 0.55 * ease(2.2, 0.4, p.y));
    });
  const list = [stone(boulder(9, near ? 5 : 2, 15, rand, [1.18, 0.82, 0.98]).rotateY(seed).translate(0, 3, 0), moss ? 0.85 : 0)];
  const more = near ? 3 : 1;
  for (let i = 0; i < more; i++) {
    const a = seed * 1.3 + i * 2.2 + rand();
    const r = [3.9, 2.9, 1.9][i];
    const d = 9.4 - r * 0.25;
    list.push(stone(boulder(r, near ? 3 : 1, 11, rand, [1.1, 0.8, 1]).rotateY(rand() * 6).translate(Math.cos(a) * d, r * 0.32, Math.sin(a) * d * 0.86), moss ? 0.5 : 0));
  }
  root.add(part(join(list), 0xffffff, { tex: base.getHSL({ h: 0, s: 0, l: 0 }).l < 0.12 ? 'basalt' : moss ? 'rock' : 'bareRock' }));
  mergeRigid(root);
  bakeShade(root, 0.6, 1.1, 0);
  return root;
}

// ---------------------------------------------------------------------------
// Grass and flowers

/** Tuft of curved grass blades, dark at the root and sunny at the tips. */
export function buildGrass(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const sheaf = new Sheaf();
  const low = new THREE.Color(0x4f9a35);
  const tips = [0xa9dc58, 0x93d04c, 0xc4e36a];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.6;
    const h = 5 + rand() * 4.5;
    const lean = 0.25 + rand() * 0.55;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const s = v3(-d.z, 0, d.x);
    const foot = d.clone().multiplyScalar(0.4 + rand() * 0.9);
    const w = 0.5 + rand() * 0.2;
    const n = UP.clone().addScaledVector(d, 0.35).normalize();
    const mid = foot.clone().addScaledVector(d, h * lean * 0.35).addScaledVector(UP, h * 0.62);
    const tip = foot.clone().addScaledVector(d, h * lean).addScaledVector(UP, h * (1 - lean * 0.25));
    const c = new THREE.Color(tips[i % 3]);
    const m = low.clone().lerp(c, 0.55);
    const v = [sheaf.vertex(foot.clone().addScaledVector(s, w), n, low), sheaf.vertex(foot.clone().addScaledVector(s, -w), n, low), sheaf.vertex(mid.clone().addScaledVector(s, w * 0.8), n, m), sheaf.vertex(mid.clone().addScaledVector(s, -w * 0.8), n, m), sheaf.vertex(tip, n, c)];
    sheaf.tri(v[0], v[1], v[2]);
    sheaf.tri(v[1], v[3], v[2]);
    sheaf.tri(v[2], v[3], v[4]);
  }
  root.add(leaves(sheaf.build()));
  return root;
}

/** A clump of flowers of one kind: petals, stalks and a few leaves at the foot. */
export function buildFlowers(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const sheaf = new Sheaf();
  const color = new THREE.Color([0xff5f8a, 0xffc52e, 0xffffff, 0xa86bff, 0xff7a35][seed % 5]);
  const heart = new THREE.Color([0xffe27a, 0x9a5a1e, 0xffc52e, 0xffe27a, 0x7a3a14][seed % 5]);
  const green = new THREE.Color(0x4f9b3a);
  const petals = [5, 7, 7, 5, 6][seed % 5];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + rand();
    const d = 0.6 + Math.sqrt(i / 6) * 3;
    const h = 3.8 + rand() * 3;
    const up = v3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize();
    const foot = v3(Math.cos(a) * d * 0.55, 0, Math.sin(a) * d * 0.55);
    const top = v3(Math.cos(a) * d, h, Math.sin(a) * d);
    const s = v3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.24);
    const v = [sheaf.vertex(foot.clone().add(s), UP, green), sheaf.vertex(foot.clone().sub(s), UP, green), sheaf.vertex(top.clone().add(s), UP, green), sheaf.vertex(top.clone().sub(s), UP, green)];
    sheaf.tri(v[0], v[1], v[2]);
    sheaf.tri(v[1], v[3], v[2]);
    bloom(sheaf, top, up, 1.7 + rand() * 0.5, petals, color, heart, rand() * 6);
    // A leaf at the foot.
    const l = 2.6 + rand() * 1.4;
    const o = v3(Math.cos(a + 1), 0, Math.sin(a + 1));
    const lw = v3(-o.z, 0, o.x).multiplyScalar(0.6);
    const tone = green.clone().lerp(new THREE.Color(0x9bd353), 0.3);
    const q = [sheaf.vertex(foot, UP, green), sheaf.vertex(foot.clone().addScaledVector(o, l * 0.5).add(lw).setY(1.2), UP, tone), sheaf.vertex(foot.clone().addScaledVector(o, l * 0.5).sub(lw).setY(1.2), UP, tone), sheaf.vertex(foot.clone().addScaledVector(o, l).setY(1), UP, tone)];
    sheaf.tri(q[0], q[1], q[2]);
    sheaf.tri(q[1], q[3], q[2]);
  }
  root.add(leaves(sheaf.build()));
  return root;
}

// ---------------------------------------------------------------------------
// Clouds

const CLOUD_MATERIAL = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xd6e2ee, emissiveIntensity: 0.6 });

/** A fair-weather cloud: cauliflower towers over a flat, bluish base. */
export function buildCloud(rand: () => number): Record<Detail, THREE.Group> {
  const puffs: { c: THREE.Vector3; r: number }[] = [];
  const n = 5 + Math.floor(rand() * 3);
  const half = n * 15;
  for (let i = 0; i < n; i++) {
    // Tallest in the middle, small at both ends.
    const u = (i + 0.5) / n - 0.5;
    const big = 1 - 1.5 * u * u * 2;
    const r = (20 + rand() * 9) * (0.55 + 0.6 * big);
    const x = u * 2 * half + (rand() - 0.5) * 12;
    puffs.push({ c: v3(x, r * 0.35, (rand() - 0.5) * 26), r });
    if (big > 0.6) puffs.push({ c: v3(x + (rand() - 0.5) * 22, r * (0.8 + rand() * 0.35), (rand() - 0.5) * 24), r: r * (0.62 + rand() * 0.2) });
    if (rand() < 0.7) puffs.push({ c: v3(x + (rand() - 0.5) * 26, r * 0.2, (rand() < 0.5 ? -1 : 1) * (16 + rand() * 10)), r: r * 0.6 });
  }
  const heart = v3(0, -6, 0);
  const build = (fine: number) => puffs.map(({ c, r }, k) => {
    const g = blob(r, fine, 0.055, k * 1.7 + r, [1.12, 0.92, 1]).translate(c.x, c.y, c.z);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nor = g.attributes.normal as THREE.BufferAttribute;
    const nv = v3(0, 0, 0);
    const p = v3(0, 0, 0);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      // Flat base, and normals eased towards the whole cloud's, so the puffs melt together.
      if (p.y < -7) pos.setY(i, -7 + (p.y + 7) * 0.12);
      nv.fromBufferAttribute(nor, i).multiplyScalar(0.7).add(p.sub(heart).normalize().multiplyScalar(0.45)).normalize();
      nor.setXYZ(i, nv.x, nv.y, nv.z);
    }
    return shade(g, (q, m, o) => {
      o.set(0xffffff).lerp(new THREE.Color(0x9fb8d8), 0.75 * ease(9, -8, q.y) + 0.3 * ease(0.1, -0.7, m.y));
    });
  });
  const model = (fine: number) => new THREE.Group().add(new THREE.Mesh(join(build(fine)), CLOUD_MATERIAL));
  return { near: model(4), far: model(2) };
}

// ---------------------------------------------------------------------------
// Beach

/** Beach clutter: shells, a starfish, driftwood, pebbles. Origin on the sand. */
export function buildBeachBits(kind: 'shell' | 'star' | 'wood' | 'pebbles', seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const list: THREE.BufferGeometry[] = [];
  if (kind === 'shell') {
    const c = [0xffc9ae, 0xfbe9cf, 0xffa394][seed % 3];
    if (seed % 2) {
      // Scallop: a ribbed fan with a hinge.
      const rows = 5;
      const cols = 22;
      const rings: THREE.Vector3[][] = [];
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        rings.push(Array.from({ length: cols + 1 }, (_, j) => {
          const a = -1.25 + (2.5 * j) / cols;
          const r = 0.3 + 3 * t * (0.92 + 0.08 * Math.cos(a * 1.2));
          const dome = Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.62) * 1.25 * Math.cos(a * 0.9);
          return v3(Math.cos(a) * r, 0.15 + dome * (1 - 0.55 * t) + (j % 2 ? 0.2 * t : 0), Math.sin(a) * r);
        }));
      }
      const fan = shade(loft(rings, { closed: false }), (p, _n, o) => o.set(c).lerp(new THREE.Color(0xffffff), 0.55 * (0.5 + 0.5 * Math.sin(p.length() * 4))));
      const m = part(fan, 0xffffff, { side: THREE.DoubleSide, gloss: 0.15 } as object);
      root.add(m);
      list.push(T(ball(0.5, 8, 6, [0.8, 0.7, 1.6]).translate(0.1, 0.3, 0), c));
    } else {
      // Whelk: a tapering spiral.
      const pts = Array.from({ length: 22 }, (_, i) => {
        const t = i / 21;
        const a = t * Math.PI * 6;
        const r = 1.25 * (1 - t) ** 1.1;
        return v3(-1.2 + t * 3.8, 1 + Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
      });
      list.push(shade(tube(pts, (t) => 0.95 * (1 - t) + 0.12, 40, 7), (p, _n, o) => o.set(c).lerp(new THREE.Color(0xb5653a), 0.4 * (0.5 + 0.5 * Math.sin(p.x * 7)))));
      list.push(T(ball(0.8, 8, 6, [1, 0.6, 0.5]).rotateY(0.5).translate(-1.6, 0.85, 0.75), 0xffe9dc));
    }
  } else if (kind === 'star') {
    const c = [0xff7048, 0xf59a34, 0xe5506e][seed % 3];
    // Five plump arms with a ridge and pale dots.
    const cols = 40;
    const rim = (k: number, h: number) => Array.from({ length: cols }, (_, j) => {
      const a = (j / cols) * Math.PI * 2;
      const u = Math.abs(((a * 5) / (Math.PI * 2)) % 1 - 0.5) * 2;
      const r = (1.15 + 2.2 * u ** 1.5) * k;
      return v3(Math.cos(a) * r, h * (0.55 + 0.45 * (1 - u)), Math.sin(a) * r);
    });
    const body = loft([rim(1.02, 0), rim(1, 0.45), rim(0.72, 0.95), rim(0.3, 1.25), rim(0.02, 1.35)]);
    list.push(shade(body, (p, _n, o) => o.set(c).lerp(new THREE.Color(0xfff0c0), 0.35 * ease(0.5, 1.3, p.y))));
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.0) / 5) * Math.PI * 2;
      for (const d of [0.9, 1.6, 2.3]) list.push(T(ball(0.2, 5, 4).translate(Math.cos(a) * d, 1.12 - d * 0.28, Math.sin(a) * d), 0xfff0d0));
    }
  } else if (kind === 'wood') {
    const len = 14 + rand() * 6;
    const grey = (g: THREE.BufferGeometry) =>
      surfaced(shade(g, (p, n, o) => o.set(0xb9aa92).lerp(new THREE.Color(0x7d6c58), 0.4 * (0.5 + 0.5 * Math.sin(p.z * 5 + p.x * 0.6)) + 0.3 * ease(0.2, -0.8, n.y))), 'bark');
    list.push(grey(tube([[-len / 2, 0.7, 0], [-len * 0.2, 1.5, 0.8], [len * 0.15, 1.3, -0.4], [len / 2, 0.9, 0.9]], (t) => 1.5 - 0.7 * t + 0.14 * Math.sin(t * 17), 14, 8)));
    list.push(grey(tube([[len * 0.05, 1.4, 0], [len * 0.16, 2.6, 2], [len * 0.34, 2.9, 3.6]], (t) => 0.75 * (1 - 0.7 * t), 6, 6)));
    list.push(grey(tube([[-len * 0.2, 1.6, 0.5], [-len * 0.28, 2.8, -1.2], [-len * 0.3, 3.2, -2.4]], (t) => 0.6 * (1 - 0.7 * t), 5, 5)));
  } else {
    for (let i = 0; i < 6; i++) {
      const c = [0xc4bbab, 0x9c9488, 0xe0d6c4, 0x8f8a92][i % 4];
      list.push(T(blob(0.8 + rand(), 2, 0.12, seed + i, [1.25, 0.6, 1]).rotateY(rand() * 6).translate((rand() - 0.5) * 7, 0.35, (rand() - 0.5) * 7), c, { gloss: 0.1 }));
    }
    // A ribbon of seaweed.
    list.push(T(tube([[-3, 0.2, 2], [-1, 0.6, 1.2], [0.6, 0.2, 2.4], [2.6, 0.5, 1.6]], (t) => 0.5 * Math.sin(Math.PI * (0.1 + 0.85 * t)), 10, 5, { squash: 0.35 }), 0x4c7a4a));
  }
  root.add(part(join(list), 0xffffff));
  mergeRigid(root);
  bakeShade(root, 0.4, 0.5, 0);
  return root;
}

