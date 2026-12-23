import * as THREE from 'three';
import { ball, block, CHROME, ease, finish, GLASS, hoop, ink, join, LAMP, lathe, latheX, loft, METAL, PAINT, part, place, plate, rodGeo, SATIN, shade, tinted, torus, tube, v3, V3 } from '../kit';
import { ModelMaterial } from '../toon';

/** What lives under Bermuda: the giant squid, the marlins, the reef, and the yellow submarine that visits them. */

const T = tinted;
const DARK = 0x2a2d38;

// ---------------------------------------------------------------------------
// The squid

export const SQUID_SKIN = 0xd9516a;
const SQUID_PALE = 0xffd2c4;

/** Head and mantle, its eyes at y = 0, the mantle leaning back and up towards -x. */
export function buildSquidHead(): { root: THREE.Group; mantle: THREE.Group; pupils: THREE.Object3D[] } {
  const root = new THREE.Group();
  const mantle = new THREE.Group();
  const spots = (geo: THREE.BufferGeometry) => shade(geo, (p, n, o) => {
    const s = Math.sin(p.x * 0.42 + p.y * 0.2) * Math.sin(p.y * 0.36 + 2) * Math.sin(p.z * 0.44 + 1);
    o.set(SQUID_SKIN).lerp(new THREE.Color(0x8f2c52), s > 0.3 ? 0.75 : 0).lerp(new THREE.Color(SQUID_PALE), 0.55 * ease(0.2, -0.8, n.y));
  });
  const N = 34;
  const ring = (x: number, y: number, r: number, a: number) => Array.from({ length: N }, (_, j) => {
    const t = (j / N) * Math.PI * 2;
    const c = Math.sin(t) * r;
    return v3(x - Math.sin(a) * c, y + Math.cos(a) * c, Math.cos(t) * r);
  });
  // Drawn from the tip of the mantle to its mouth, then the head.
  const tilt = -0.72;
  const at = (d: number, r: number) => ring(-Math.cos(tilt) * d, -Math.sin(tilt) * d, r, tilt);
  mantle.add(ink(part(spots(loft([at(88, 1), at(84, 4.4), at(74, 9.6), at(58, 16), at(40, 20.4), at(24, 21), at(14, 18.6), at(12, 15)], { caps: true })), 0xffffff, { gloss: 0.3, tex: 'skin' }), 1));
  for (const s of [-1, 1]) {
    const fin = plate([[0, 0], [10, 15], [23, 18], [36, 9], [40, 0]], 2.4, 1);
    const m = new THREE.Matrix4().makeRotationZ(Math.PI - tilt).multiply(place(46, 0, s * 11, (s * Math.PI) / 2 - s * 0.2));
    mantle.add(ink(part(spots(fin.applyMatrix4(m)), 0xffffff, { gloss: 0.3, tex: 'skin' }), 0.6));
  }
  root.add(mantle);
  root.add(ink(part(spots(loft([ring(-13, 9, 14, tilt), ring(-5, 3, 17, -0.4), ring(4, -3, 17.6, -0.3), ring(11, -9, 14, -0.8), ring(13, -14, 11, -1.2)], { caps: true })), 0xffffff, { gloss: 0.3, tex: 'skin' }), 1));
  const b: THREE.BufferGeometry[] = [];
  const pupils: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    b.push(T(ball(7.6, 26, 18).translate(5, 1, s * 13), 0xfff4c4, GLASS), T(torus(7.6, 1.3, 26, 8).applyMatrix4(place(6.4, 1.4, s * 14, 0, 0.42 * s)), 0xb23a5c, SATIN));
    const p = part(join([T(ball(3.9, 18, 12, [1, 1.15, 0.6]), 0x1a1024, GLASS), T(ball(1.1, 10, 8).translate(1.2, 1.6, s * 2), 0xffffff, LAMP)]), 0xffffff);
    p.position.set(8.4, 1.2, s * 18.4);
    p.rotation.y = -s * 0.5;
    root.add(p);
    pupils.push(p);
  }
  b.push(T(ball(4, 16, 10, [1.4, 1, 0.9]).translate(14, -15, 0), 0x3a2a30, PAINT));
  root.add(part(join(b), 0xffffff));
  finish(root, { joints: [mantle], skip: pupils, shade: 0.45, cell: 3 });
  return { root, mantle, pupils };
}

/**
 * An arm that can be laid along any curve: a tube with a row of suckers on its
 * inner side, moved on the CPU. The arms of one squid share a material.
 */
export class Tentacle {
  readonly mesh: THREE.Mesh;
  readonly suckers: THREE.InstancedMesh;
  private readonly pos: Float32Array;
  private readonly nor: Float32Array;
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly last = new THREE.Vector3();
  static readonly RINGS = 44;
  private static readonly SEGS = 12;
  private static readonly CUPS = 26;

  constructor(skin: THREE.Material, cup: THREE.Material) {
    const R = Tentacle.RINGS;
    const S = Tentacle.SEGS;
    const count = (R + 1) * S;
    this.pos = new Float32Array(count * 3);
    this.nor = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const idx: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i <= R; i++) {
      for (let j = 0; j < S; j++) {
        // The inner side is pale, the back spotted.
        const a = (j / S) * Math.PI * 2;
        const spot = Math.sin(i * 1.3) * Math.sin(j * 1.9 + i * 0.4) > 0.45;
        c.set(Math.cos(a) < -0.6 ? SQUID_PALE : spot ? 0x9c3458 : SQUID_SKIN);
        col.set([c.r, c.g, c.b], (i * S + j) * 3);
        if (i < R) {
          const k = i * S + j;
          const l = i * S + ((j + 1) % S);
          idx.push(k, k + S, l, l, k + S, l + S);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, skin);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.suckers = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.42, 6, 12), cup, Tentacle.CUPS);
    this.suckers.frustumCulled = false;
  }

  /** Lays it along the points; `side` is where its inner side looks at the foot. */
  lay(points: THREE.Vector3[], radius: (t: number) => number, side: THREE.Vector3): void {
    const R = Tentacle.RINGS;
    const S = Tentacle.SEGS;
    const n = points.length - 1;
    const { t, b, m, last } = this;
    last.copy(side);
    let cup = 0;
    for (let i = 0; i <= R; i++) {
      // The points are few and close to even: a straight look between them is smooth enough.
      const u = (i / R) * n;
      const k = Math.min(n - 1, Math.floor(u));
      const f = u - k;
      const p = points[k];
      const q = points[k + 1];
      const p0 = points[Math.max(0, k - 1)];
      const q1 = points[Math.min(n, k + 2)];
      const at = (axis: 'x' | 'y' | 'z') => 0.5 * (2 * p[axis] + (q[axis] - p0[axis]) * f + (2 * p0[axis] - 5 * p[axis] + 4 * q[axis] - q1[axis]) * f * f + (3 * p[axis] - p0[axis] - 3 * q[axis] + q1[axis]) * f * f * f);
      const slope = (axis: 'x' | 'y' | 'z') => 0.5 * (q[axis] - p0[axis] + 2 * (2 * p0[axis] - 5 * p[axis] + 4 * q[axis] - q1[axis]) * f + 3 * (3 * p[axis] - p0[axis] - 3 * q[axis] + q1[axis]) * f * f);
      const [cx, cy, cz] = [at('x'), at('y'), at('z')];
      t.set(slope('x'), slope('y'), slope('z')).normalize();
      // Carry the inner side along the curve without twisting.
      last.addScaledVector(t, -last.dot(t)).normalize();
      b.crossVectors(t, last);
      const r = radius(i / R);
      for (let j = 0; j < S; j++) {
        const a = (j / S) * Math.PI * 2;
        const x = -Math.cos(a);
        const y = Math.sin(a);
        const o = (i * S + j) * 3;
        const flat = x > 0.6 ? 0.86 : 1;
        this.n.set(last.x * x + b.x * y, last.y * x + b.y * y, last.z * x + b.z * y);
        this.nor[o] = this.n.x;
        this.nor[o + 1] = this.n.y;
        this.nor[o + 2] = this.n.z;
        this.pos[o] = cx + this.n.x * r * flat;
        this.pos[o + 1] = cy + this.n.y * r * flat;
        this.pos[o + 2] = cz + this.n.z * r * flat;
      }
      if (i > 5 && i % 3 !== 0 && cup < Tentacle.CUPS) {
        const s = r * 0.42;
        m.makeBasis(this.n.copy(b).multiplyScalar(s), t.clone().multiplyScalar(s), last.clone().multiplyScalar(s));
        m.setPosition(cx + last.x * r * 0.86 + b.x * (i % 2 ? r : -r) * 0.28, cy + last.y * r * 0.86 + b.y * (i % 2 ? r : -r) * 0.28, cz + last.z * r * 0.86 + b.z * (i % 2 ? r : -r) * 0.28);
        this.suckers.setMatrixAt(cup++, m);
      }
    }
    this.suckers.count = cup;
    this.suckers.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Fish

/** A blue marlin, 62 px from bill to tail; the back half and the tail fin swing on `tail` and `fin`. Nose at +x. */
export function buildMarlin(): { root: THREE.Group; tail: THREE.Group; fin: THREE.Group } {
  const root = new THREE.Group();
  const paint = (geo: THREE.BufferGeometry, dx = 0) => shade(geo, (p, n, o) => {
    const x = p.x + dx;
    o.set(p.y > 0.6 ? 0x1f4fb0 : p.y > -1.2 ? 0x4aa6e0 : 0xeef4f2);
    if (p.y > -1.2 && Math.sin(x * 0.95) > 0.86 && x < 14) o.lerp(new THREE.Color(0xa8e8ff), 0.6);
    if (n.y < -0.6) o.set(0xf4f7f2);
  });
  const N = 22;
  const oval = (x: number, y: number, h: number, w: number) => Array.from({ length: N }, (_, j) => v3(x, y + Math.sin((j / N) * 6.283) * h, Math.cos((j / N) * 6.283) * w));
  root.add(ink(part(paint(loft([oval(-7, 0, 5.4, 3.4), oval(0, 0, 6.4, 4), oval(7, 0.1, 6.2, 4), oval(13, 0.2, 4.8, 3.3), oval(17, 0.2, 2.8, 2.1), oval(20, 0.5, 1.2, 1), oval(33, 1.3, 0.24, 0.24)], { caps: true })), 0xffffff, { gloss: 0.45, tex: 'skin' }), 0.4));
  const b: THREE.BufferGeometry[] = [];
  // The sail: high in front, running low along the back.
  b.push(T(plate([[12, 4.4], [9, 13], [6, 9.6], [2, 8.4], [-6, 7.2], [-6, 4]], 0.5, 0.1), 0x173a8c, SATIN));
  for (const s of [-1, 1]) {
    b.push(T(ball(1.2, 14, 10).translate(14.6, 1.4, s * 2.6), 0xffffff, GLASS), T(ball(0.66, 10, 8).translate(15, 1.4, s * 3.3), 0x15121a, GLASS));
    b.push(T(tube([[13, 3.2, s * 2.2], [15, 3.1, s * 3], [16.6, 2.4, s * 2.6]], 0.45, 8, 6), 0x173a8c));
    b.push(T(plate([[0, 0], [2, -0.4], [-8, -7]], 0.4, 0.05).applyMatrix4(place(8, -2, s * 3.4, s * -0.6)), 0x173a8c, SATIN));
    b.push(T(tube([[10, 4, s * 2.6], [9.2, 0, s * 3.9], [10, -4, s * 2.4]], 0.24, 10, 5), 0x173a8c));
  }
  b.push(T(tube([[20, -0.4, 0], [16, -1.2, 1.6], [13.6, -1.6, 3]], 0.24, 8, 5), 0x173a8c), T(tube([[20, -0.4, 0], [16, -1.2, -1.6], [13.6, -1.6, -3]], 0.24, 8, 5), 0x173a8c));
  root.add(part(join(b), 0xffffff));
  const tail = new THREE.Group();
  tail.position.x = -5;
  tail.add(ink(part(paint(loft([oval(-13, 0, 1.2, 0.8), oval(-10, 0, 1.6, 1.2), oval(-5, 0, 3.6, 2.4), oval(1, 0, 5.6, 3.5)], { caps: true }), -5), 0xffffff, { gloss: 0.45, tex: 'skin' }), 0.4), part(T(plate([[-3, -3], [-6, -7], [-8, -2]], 0.4, 0.05), 0x173a8c, SATIN), 0xffffff));
  const fin = new THREE.Group();
  fin.position.x = -12.4;
  fin.add(ink(part(T(plate([[2, 0], [-2.4, 2.2], [-8, 8.4], [-5, 1.8], [-4.4, 0], [-5, -1.8], [-8, -8.4], [-2.4, -2.2]], 0.7, 0.2), 0x173a8c, SATIN), 0xffffff), 0.3));
  tail.add(fin);
  root.add(tail);
  finish(root, { joints: [tail, fin], shade: 0.25, cell: 1.6 });
  return { root, tail, fin };
}

/** A shoal of small fish as one instanced mesh; the shader of the reef makes them wriggle. */
export function reefFishGeo(color: number, band: number): THREE.BufferGeometry {
  const N = 10;
  const oval = (x: number, h: number, w: number) => Array.from({ length: N }, (_, j) => v3(x, Math.sin((j / N) * 6.283) * h, Math.cos((j / N) * 6.283) * w));
  const body = shade(loft([oval(-3, 0.5, 0.3), oval(-1, 1.7, 0.8), oval(1.4, 1.9, 1), oval(3.2, 1, 0.7), oval(4, 0.2, 0.2)], { caps: true }), (p, _n, o) => o.set(Math.abs(p.x - 0.6) < 0.8 ? band : color));
  return join([body, T(plate([[-2.6, 0], [-5, 1.8], [-4.2, 0], [-5, -1.8]], 0.3, 0.05), color), T(plate([[1.6, 1.6], [-0.6, 2.8], [-1.6, 1.4]], 0.3, 0.05), band), T(ball(0.36, 6, 5).translate(2.8, 0.4, 0.7), 0x15121a), T(ball(0.36, 6, 5).translate(2.8, 0.4, -0.7), 0x15121a)]);
}

// ---------------------------------------------------------------------------
// The reef

const CORAL = [0xff6f7d, 0xff9a4a, 0xd070e0, 0xf6c945, 0x5fd0b8];

/**
 * Coral of five kinds: a bush, a fan, a brain, tubes and a table. Base at
 * y = 0, 14 to 30 px high. `far` builds the plain one to draw at a distance.
 */
export function buildCoral(seed: number, far = false): THREE.Group {
  const cut = (n: number) => (far ? Math.max(3, Math.round(n * 0.42)) : n);
  const root = new THREE.Group();
  const c = CORAL[seed % 5];
  const tip = new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.45);
  const list: THREE.BufferGeometry[] = [];
  const rnd = (k: number) => ((Math.sin(seed * 12.9 + k * 78.2) * 43758.5) % 1 + 1) % 1;
  const grad = (g: THREE.BufferGeometry, top: number) => shade(g, (p, _n, o) => o.set(c).lerp(tip, ease(top * 0.45, top, p.y)));
  const kind = seed % 5;
  if (kind === 0) {
    const grow = (p: THREE.Vector3, d: THREE.Vector3, r: number, l: number, depth: number, k: number) => {
      const q = p.clone().addScaledVector(d, l);
      list.push(tube([p, p.clone().lerp(q, 0.5).add(v3((rnd(k) - 0.5) * 2, 0.4, (rnd(k + 1) - 0.5) * 2)), q], (t) => r * (1 - 0.3 * t), far ? 2 : 4, far ? 3 : 6));
      if (!depth) return;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.283 + rnd(k + i) * 2;
        grow(q, v3(Math.cos(a) * 0.62, 1, Math.sin(a) * 0.62).normalize(), r * 0.72, l * 0.74, depth - 1, k * 3 + i + 2);
      }
    };
    for (let i = 0; i < 3; i++) grow(v3(Math.cos(i * 2.1) * 3, -2, Math.sin(i * 2.1) * 3), v3(Math.cos(i * 2.1) * 0.5, 1, Math.sin(i * 2.1) * 0.5).normalize(), 2, 9, 2, i * 11 + 1);
  } else if (kind === 1) {
    // Sea fans: flat lace, two of them crossing.
    for (const turn of [0.3, 1.7]) {
      const m = place(turn * 5 - 5, -1, 0, 0, turn);
      for (let k = -4; k <= 4; k++) {
        const a = k * 0.27;
        const l = 26 - Math.abs(k) * 1.8;
        list.push(tube([[0, 0, 0], [Math.sin(a) * l * 0.5, Math.cos(a) * l * 0.5, 0.6], [Math.sin(a * 1.15) * l, Math.cos(a * 1.15) * l, 0]], (t) => 0.9 * (1 - 0.6 * t), cut(8), far ? 3 : 5).applyMatrix4(m));
      }
      for (let r = 8; r < 26; r += 4.4) list.push(tube(Array.from({ length: 9 }, (_, i): V3 => [Math.sin((i - 4) * 0.3) * r, Math.cos((i - 4) * 0.3) * r * (1 - Math.abs(i - 4) * 0.015), 0.3]), 0.4, cut(14), far ? 3 : 4).applyMatrix4(m));
    }
  } else if (kind === 2) {
    const brain = new THREE.SphereGeometry(12, cut(40), cut(26)).scale(1.15, 0.85, 1).translate(0, 5, 0);
    list.push(brain);
    root.add(ink(part(shade(brain.clone(), (p, _n, o) => o.set(c).multiplyScalar(0.72 + 0.28 * ease(-0.25, 0.25, Math.sin(p.x * 1.1 + 2.4 * Math.sin(p.z * 0.45 + p.y * 0.3)) * Math.cos(p.y * 0.3)))), 0xffffff, { tex: 'skin' }), 0.6));
    list.length = 0;
  } else if (kind === 3) {
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      const d = 2 + Math.sqrt(k) * 3;
      const h = 12 + rnd(k) * 15;
      const r = 2 + rnd(k + 5) * 1.6;
      list.push(lathe([[r * 0.7, -2], [r * 0.9, h * 0.6], [r * 1.1, h - 1], [r, h], [r * 0.75, h - 0.4], [r * 0.6, h * 0.5]], cut(14)).applyMatrix4(place(Math.cos(a) * d, 0, Math.sin(a) * d, Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12)));
    }
  } else {
    for (const [x, y, z, r] of [[0, 14, 0, 14], [8, 8, 7, 9], [-8, 9.6, 5, 8]]) list.push(lathe([[1.8, -2], [1.6, y - 4], [r * 0.7, y - 1], [r, y], [r * 0.98, y + 1], [r * 0.5, y + 0.5], [0, y]], cut(26)).translate(x, 0, z));
  }
  if (list.length) root.add(ink(part(grad(join(list), kind === 1 ? 26 : 24), 0xffffff, { tex: 'skin' }), 0.4));
  return finish(root, { receive: true, shade: 0.5, cell: 2 });
}

/** A stem of kelp with its leaves, `h` high; the reef sways it in the shader. `far` is the plain one to draw at a distance. */
export function kelpGeo(h: number, seed: number, far = false): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const bend = (t: number): V3 => [Math.sin(t * 3 + seed) * 5 * t, t * h, Math.cos(t * 2.4 + seed * 2) * 5 * t];
  list.push(T(tube(Array.from({ length: 9 }, (_, i) => bend(i / 8)), (t) => 0.9 * (1 - 0.5 * t), far ? 9 : 18, far ? 3 : 5), 0x5a7a2c));
  const n = Math.round(h / 6);
  const blade = shade(tube([[0, 0, 0], [4, 2.4, 0], [9, 2, 0], [14, -0.6, 0]], (t) => 2.1 * Math.sin(Math.PI * (0.06 + 0.92 * t)), far ? 3 : 7, far ? 3 : 5, { squash: 0.12 }), (p, _n, o) => o.set(0x6f9a34).lerp(new THREE.Color(0xc0cf5a), ease(4, 14, p.x)));
  for (let k = 1; k <= n; k++) {
    const [x, y, z] = bend(k / n);
    list.push(blade.clone().applyMatrix4(place(x, y, z, 0, k * 2.3 + seed, 0.25, 1 - (k / n) * 0.35)));
    if (k % 2 && !far) list.push(T(ball(0.9, 7, 5, [1, 1.3, 1]).translate(x, y + 1, z), 0xa8b84a, PAINT));
  }
  return join(list);
}

// ---------------------------------------------------------------------------
// The submarine

export interface MiniSub {
  root: THREE.Group;
  prop: THREE.Group;
  /** The two lamps, for their beams. */
  lamps: THREE.Vector3[];
}

/** The rescue submarine in the copter's colours: a glass nose, a sail and a shrouded screw. Nose at +x, runners at y = -16. */
export function buildMiniSub(body: number, trim: number, stripe: number): MiniSub {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  const hull = shade(latheX([[0, -34], [3, -33.4], [6, -30], [9.4, -22], [12, -10], [12.6, 2], [12.4, 12], [11.4, 18], [10.8, 19]], 48, 60), (p, _n, o) => {
    const line = -1.6 + 1.6 * Math.sin(p.x * 0.05);
    o.set(p.y > line + 1.2 ? body : p.y > line ? stripe : trim);
  });
  root.add(ink(part(hull, 0xffffff, { gloss: 0.4, tex: 'panel' }), 0.7));
  // The glass bubble in front, in a bolted ring, and the pilot's seat behind it.
  const glass = new ModelMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.3, depthWrite: false }, { gloss: 0.95 });
  glass.clear = true;
  glass.userData.own = true;
  const nose = new THREE.Mesh(latheX([[11, 18.6], [11, 21], [10, 25.6], [7.4, 29.6], [3.6, 31.8], [0, 32.4]], 40), glass);
  nose.renderOrder = 2;
  root.add(nose);
  b.push(T(latheX([[10.6, 17.4], [12.2, 17.6], [12.2, 20], [11, 20.2]], 40), 0xd6dae8, CHROME), T(new THREE.CylinderGeometry(10.6, 10.6, 0.6, 32).rotateZ(Math.PI / 2).translate(15, 0, 0), 0x39405a));
  for (let k = 0; k < 12; k++) b.push(T(ball(0.7, 8, 6).translate(20, Math.cos(k * 0.5236) * 11.7, Math.sin(k * 0.5236) * 11.7), 0x8a8f99, METAL));
  // At the controls.
  b.push(T(ball(3.6, 16, 12).translate(19.4, 2.6, 0), 0xf2c29a, { tex: 'skin' }), T(ball(3.9, 18, 10, [1, 0.8, 1]).translate(19, 4, 0), 0xf4f5f2, PAINT), T(block(1.4, 1.6, 6.4, 0.5).translate(21.8, 3.2, 0), 0x1f2a44, GLASS), T(ball(4, 16, 10, [0.9, 1.1, 1.3]).translate(18.6, -3.4, 0), 0xf0642d, { tex: 'cloth' }), T(torus(2.6, 0.4, 18, 6).applyMatrix4(place(24, -2.6, 0, 0, Math.PI / 2, 0.3)), DARK), T(block(3, 3, 13, 0.8).translate(24, -6, 0), 0x39405a, METAL));
  for (const [z, c] of [[-4, 0x7dff6a], [-1.4, 0xffd23f], [1.4, 0xff5a48], [4, 0x5fd0ff]]) b.push(T(ball(0.5, 8, 6).translate(24, -4.3, z), c, LAMP));
  // Sail with its hatch and a periscope that looks ahead.
  const sail = (t: number, k: number) => Array.from({ length: 26 }, (_, j) => {
    const a = (j / 26) * Math.PI * 2;
    return v3(-3 + Math.cos(a) * 10 * k * (Math.cos(a) < 0 ? 1.25 : 1) - t * 2, 10 + t * 11, Math.sin(a) * 5 * k);
  });
  root.add(ink(part(loft([sail(0, 1.06), sail(0.5, 0.94), sail(0.94, 0.86), sail(1, 0.7)], { caps: true }), body, { gloss: 0.4, tex: 'panel' }), 0.6));
  b.push(T(hoop(4, 0.6, 24, 6).translate(-5, 21, 0), 0xd6dae8, CHROME), T(ball(3.7, 18, 8, [1, 0.3, 1]).translate(-5, 21, 0), trim, METAL));
  b.push(T(tube([[1, 20, 1], [1, 30, 1], [2, 32, 1], [5, 32, 1]], 0.9, 14, 10), 0xd6dae8, CHROME), T(new THREE.CylinderGeometry(1.5, 1.3, 2, 14).rotateZ(-Math.PI / 2).translate(6, 32, 1), DARK, METAL), T(ball(1.1, 12, 8).translate(6.8, 32, 1), 0x7dd8ff, LAMP));
  const lamps: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    // Portholes, lamps, side thrusters, planes and runners.
    for (const x of [-14, -4, 6]) {
      const r = 12.3 - Math.abs(x + 2) * 0.06 - (x < -10 ? 0.9 : 0);
      b.push(T(torus(2.7, 0.6, 22, 8).translate(x, 2.6, s * (r - 0.4)), 0xd6dae8, CHROME), T(ball(2.6, 16, 8, [1, 1, 0.35]).translate(x, 2.6, s * (r - 0.4)), 0xffe7a0, { glow: 0.7 }));
    }
    b.push(T(tube([[14, -7, s * 8], [18, -10, s * 11], [21, -10, s * 11.6]], 0.8, 10, 8), 0x8a8f99, METAL), T(new THREE.CylinderGeometry(3, 2, 4, 18).rotateZ(-Math.PI / 2).translate(22, -10, s * 11.6), DARK, METAL), T(ball(2.7, 16, 10, [0.4, 1, 1]).translate(24, -10, s * 11.6), 0xfff6cc, LAMP));
    lamps.push(v3(24.6, -10, s * 11.6));
    b.push(T(plate([[-5, 0], [5, 0], [2.4, 9], [-4.4, 9]], 1.3, 0.5).applyMatrix4(place(8, 1, s * 11.8, (s * Math.PI) / 2)), stripe, PAINT));
    b.push(T(latheX([[3.4, -4], [3.9, -3], [3.9, 3], [3.2, 4.4], [2.9, 3], [2.9, -3]], 24).translate(-14, -8, s * 13.4), stripe, PAINT), T(rodGeo([-14, -6, s * 9], [-14, -8, s * 13.4], 0.9, 8), 0x8a8f99, METAL));
    for (let k = 0; k < 4; k++) b.push(T(block(0.6, 2.8, 1.2, 0.2).translate(0, 1.4, 0).applyMatrix4(place(-14, -8, s * 13.4, (k * Math.PI) / 2, 0.5)), 0xc8923a, CHROME));
    b.push(T(tube([[-20, -15, s * 8], [-16, -16, s * 8], [14, -16, s * 8], [19, -14.4, s * 8]], 0.9, 18, 8), DARK, METAL));
    for (const x of [-10, 8]) b.push(T(rodGeo([x, -9, s * 6], [x, -16, s * 8], 0.8, 8), DARK, METAL));
  }
  // Tail fins round the shroud.
  for (let k = 0; k < 4; k++) b.push(T(plate([[-36, 4], [-24, 7], [-30, 14], [-37, 14]], 1.3, 0.5).applyMatrix4(place(0, 0, 0, (k * Math.PI) / 2 + Math.PI / 4)), stripe, PAINT));
  b.push(T(latheX([[10.4, -40], [11.4, -39], [11.6, -35], [10.6, -32], [9.8, -34], [9.8, -39]], 36), body, PAINT));
  root.add(part(join(b), 0xffffff));
  const prop = new THREE.Group();
  prop.position.x = -36.4;
  prop.add(part(join([T(latheX([[0, -3], [1.6, -1], [1.9, 2.6]], 16), 0xc8923a, CHROME), ...Array.from({ length: 5 }, (_, k) => T(tube([[0, 1, 0], [0.4, 5, 1], [-0.4, 9.2, 3]], (t) => 2.2 * Math.sin(Math.PI * (0.2 + 0.72 * t)), 9, 8, { squash: 0.2 }).applyMatrix4(place(0, 0, 0, (k / 5) * Math.PI * 2)), 0xc8923a, CHROME))]), 0xffffff));
  root.add(prop);
  finish(root, { joints: [prop], skip: [nose], shade: 0.45, cell: 2 });
  return { root, prop, lamps };
}
