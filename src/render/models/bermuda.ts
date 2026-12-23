import * as THREE from 'three';
import { ball, blob, block, CHROME, ease, finish, GLASS, hoop, ink, join, LAMP, lathe, loft, METAL, PAINT, part, place, plate, repeat, rodGeo, SATIN, shade, tinted, torus, tube, v3, V3 } from '../kit';
import { ModelMaterial, toonUnique } from '../toon';

/** Bermuda Triangle, days 1 and 2: coconuts, what a tornado picks up in a holiday resort, and visitors from far away. */

const T = tinted;
const WHITE = 0xf4f5f2;
const DARK = 0x2a2d38;
const RED = 0xd8322b;
const YELLOW = 0xffc928;

// ---------------------------------------------------------------------------
// Coconuts

/** One coconut: a hairy brown shell with its three eyes. */
export function coconutGeo(r = 3): THREE.BufferGeometry {
  const list = [
    shade(blob(r, 3, 0.05, 5, [1, 1.12, 1]), (p, _n, o) => o.set(0x7a4c28).lerp(new THREE.Color(0xa9743f), 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.x) * 13 + p.y * 2))),
  ];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    list.push(T(ball(r * 0.17, 8, 6).translate(Math.cos(a) * r * 0.33, r * 1.02, Math.sin(a) * r * 0.33), 0x2e1b10));
  }
  return join(list);
}

/** A net full of coconuts with a loop to hook. Base at y = 0. */
export function buildCoconutSack(): THREE.Group {
  const root = new THREE.Group();
  const nut = coconutGeo(3.6);
  const spots: [number, number, number][] = [];
  for (const [y, n, r] of [[3.4, 6, 6.2], [8.6, 5, 5.2], [13.2, 3, 2.9]] as const) for (let k = 0; k < n; k++) spots.push([Math.cos((k / n) * 6.283 + y) * r, y, Math.sin((k / n) * 6.283 + y) * r]);
  spots.push([0, 3.6, 0], [0, 9, 0]);
  root.add(part(repeat(nut, spots.map(([x, y, z], i) => place(x, y, z, i * 1.3, i * 0.7, i * 0.9))), 0xffffff));
  // The net: cords running both ways round the heap, drawn together at the top.
  const cords: THREE.BufferGeometry[] = [];
  const wide = (t: number) => t === 0 ? 5 : 1.6 + 9.4 * Math.sin(Math.PI * Math.min(1, 0.36 + t * 0.62)) ** 0.8 * (t < 0.92 ? 1 : 0.7);
  for (let k = 0; k < 9; k++) {
    for (const s of [-1, 1]) {
      const path: V3[] = Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        const a = (k / 9) * Math.PI * 2 + s * t * 1.5;
        return [Math.cos(a) * wide(t), 0.4 + t * 19, Math.sin(a) * wide(t)];
      });
      cords.push(T(tube(path, 0.26, 20, 5), 0xe6d6a8));
    }
  }
  cords.push(T(torus(2.2, 0.55, 20, 8).translate(0, 22, 0), 0xe2662a, PAINT), T(new THREE.CylinderGeometry(1.7, 1.9, 2, 12).translate(0, 19.4, 0), 0xe2662a, PAINT));
  root.add(part(join(cords), 0xffffff));
  return finish(root, { shade: 0.6, cell: 1.2 });
}

// ---------------------------------------------------------------------------
// Day 1: what goes round in the tornado. All centred on the origin.

/** A folding beach lounger with striped canvas. */
export function buildLounger(): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  const back = place(-8.6, 3.4, 0, 0, 0, -0.75);
  for (let k = 0; k < 7; k++) {
    const c = k % 2 ? WHITE : 0x2f8fd8;
    b.push(T(block(18, 0.6, 1.5, 0.2).translate(4, 0, -4.5 + k * 1.5), c, { tex: 'canvas' }));
    b.push(T(block(12, 0.6, 1.5, 0.2).translate(0, 0, -4.5 + k * 1.5), c, { tex: 'canvas' }).applyMatrix4(back));
  }
  for (const z of [-5.8, 5.8]) {
    b.push(T(block(26, 1.1, 1, 0.3).translate(1, -0.4, z), 0xc99a62), T(block(13, 1.1, 1, 0.3).translate(0, -0.4, z), 0xc99a62).applyMatrix4(back));
    b.push(T(rodGeo([10, -0.4, z], [12, -7, z], 0.6), 0xc99a62), T(rodGeo([-6, -0.4, z], [-8, -7, z], 0.6), 0xc99a62));
  }
  b.push(T(block(4.6, 1.8, 8, 0.8, Infinity, 2).translate(3.4, 1, 0), 0xffd23f, { tex: 'cloth' }).applyMatrix4(back));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.4 });
}

/** A round café table, its cloth pegged on. */
export function buildTable(): THREE.Group {
  const root = new THREE.Group();
  const cloth = lathe([[0, 5], [10, 5], [10.6, 4.4], [11, 1], [10.6, 0.8], [10, 4]], 32);
  shade(cloth, (p, _n, o) => o.set((Math.floor(Math.atan2(p.z, p.x) / (Math.PI / 8)) & 1) === 0 ? RED : WHITE));
  root.add(ink(part(cloth, 0xffffff, { tex: 'cloth' }), 0.35));
  root.add(part(join([T(new THREE.CylinderGeometry(0.9, 0.9, 12, 12).translate(0, -1.5, 0), DARK, METAL), T(lathe([[0, -7.4], [6, -8], [6, -7.2], [1, -6]], 24), DARK, METAL), T(new THREE.CylinderGeometry(1.4, 1.1, 3.4, 12).translate(3, 6.6, 2), 0x9fe0ff, GLASS)]), 0xffffff));
  return finish(root, { shade: 0.4 });
}

export function buildSurfboard(): THREE.Group {
  const root = new THREE.Group();
  const rings = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const w = 4.6 * Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.94)) ** 0.62;
    const y = 2.6 * (t - 0.45) ** 2 * 4;
    return Array.from({ length: 14 }, (_, j) => {
      const a = (j / 14) * Math.PI * 2;
      return v3(-15 + t * 30, y + Math.sin(a) * 0.9 * Math.min(1, w), Math.cos(a) * w);
    });
  });
  const skin = shade(loft(rings, { caps: true }), (p, _n, o) => o.set(Math.abs(p.z) < 0.5 ? WHITE : p.x > 5 ? 0xff7a2a : p.x > 2.6 ? WHITE : 0x18b0b8));
  root.add(ink(part(skin, 0xffffff, PAINT), 0.35));
  root.add(part(join([-1, 0, 1].map((k) => T(plate([[0, 0], [2.6, 0], [0.4, -2.8]], 0.4, 0.1).translate(-13 + Math.abs(k), 0.6, k * 2), DARK))), 0xffffff));
  return finish(root, { shade: 0.2 });
}

/** The sign of the beach bar, torn off its posts. */
export function buildSign(): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [T(block(24, 10, 1.4, 0.4).translate(0, 3, 0), 0xa9743f), T(block(21.6, 7.8, 1.8, 0.3).translate(0, 3, 0), 0x18a0a8, PAINT)];
  // B A R in slats, on both faces.
  const strokes: number[][] = [[-7, 3, 1, 5.6], [-5.6, 5.4, 2.6, 0.9], [-5.6, 3, 2.6, 0.9], [-5.6, 0.6, 2.6, 0.9], [-4.3, 4.2, 0.9, 1.6], [-4.3, 1.8, 0.9, 1.6], [-1.4, 3, 0.9, 5.6], [1.4, 3, 0.9, 5.6], [0, 5.4, 2.8, 0.9], [0, 2.6, 2.8, 0.9], [4.4, 3, 0.9, 5.6], [5.8, 5.4, 2.6, 0.9], [5.8, 2.8, 2.6, 0.9], [7, 4.2, 0.9, 1.7], [6.6, 1.2, 1, 2.8]];
  for (const [x, y, w, h] of strokes) for (const s of [-1, 1]) b.push(T(block(w, h, 0.5, 0.1).translate(x * s, y, s * 1.1), 0xffe27a, PAINT));
  for (const x of [-9, 9]) b.push(T(rodGeo([x, -10 + Math.abs(x) * 0.2, 0], [x, 8, 0], 0.9, 8), 0x8a6238));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.4 });
}

/** The odd cow. Her legs are joints: she gallops on air. */
export function buildCow(): { root: THREE.Group; legs: THREE.Group[] } {
  const root = new THREE.Group();
  const patch = (p: THREE.Vector3) => Math.sin(p.x * 0.62 + 0.4) + Math.sin(p.y * 0.7 + p.z * 0.5) + Math.sin(p.z * 0.8 + p.x * 0.35 + 2);
  const hide = (geo: THREE.BufferGeometry) => shade(geo, (p, _n, o) => o.set(patch(p) > 0.55 ? 0x33292a : 0xf7f1e6));
  const oval = (x: number, y: number, w: number, h: number) => Array.from({ length: 24 }, (_, j) => v3(x, y + Math.sin((j / 24) * 6.283) * h, Math.cos((j / 24) * 6.283) * w));
  const body = hide(loft([oval(-12, 1, 1.5, 2), oval(-11.4, 0.6, 4.6, 5), oval(-8, 0, 6, 6.4), oval(-1, -0.8, 6.6, 7), oval(6, 0, 6, 6.6), oval(10, 1.4, 4.4, 5.2), oval(12.6, 3.6, 3, 3.8), oval(15, 5.6, 2.6, 3)], { caps: true }));
  root.add(ink(part(body, 0xffffff, { tex: 'cloth' }), 0.45));
  const head = shade(loft([oval(13.4, 6.4, 2.6, 3), oval(15.4, 7, 3.2, 3.6), oval(18, 6.4, 2.8, 3), oval(20.4, 5.2, 2.7, 2.4), oval(21.8, 4.9, 2.2, 1.8), oval(22.4, 4.9, 1, 0.8)], { caps: true }), (p, _n, o) => o.set(p.x > 19.6 ? 0xf2a9a4 : Math.abs(p.z) < 0.9 ? 0xf7f1e6 : 0x33292a));
  root.add(ink(part(head, 0xffffff, { tex: 'cloth' }), 0.4));
  const b: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    b.push(T(ball(1.3, 12, 10).translate(17, 8.6, s * 2.3), 0xffffff, GLASS), T(ball(0.72, 10, 8).translate(17.9, 8.7, s * 2.7), 0x15121a, GLASS));
    b.push(T(tube([[14.6, 9.6, s * 1.8], [14.6, 11.6, s * 3], [15.4, 13, s * 3]], (t) => 0.75 * (1 - t * 0.8), 8, 7), 0xe9dcc0, PAINT));
    b.push(T(ball(1, 10, 8, [0.6, 0.7, 2.2]).translate(13.8, 8.6, s * 4.4), 0x33292a), T(ball(0.42, 8, 6).translate(22, 5.6, s * 0.9), 0x7a3d40));
    b.push(T(ball(0.9, 8, 6, [0.7, 1.4, 0.7]).translate(-5, -8.8, s * 1.2), 0xf2a9a4));
  }
  b.push(T(ball(3, 14, 10, [1.1, 0.8, 1]).translate(-5, -6.6, 0), 0xf6bcb4), T(hoop(4, 0.5, 20, 6).rotateZ(1).translate(12, 3.2, 0), RED, PAINT), T(lathe([[0, 2.2], [0.8, 2], [1, 0.8], [1.6, 0]], 12).translate(14.2, -2.6, 0), YELLOW, CHROME));
  b.push(T(tube([[-12, 3, 0], [-15, 4, 0], [-17.4, 7, 1], [-19, 6.4, 2]], 0.45, 14, 6), 0xf7f1e6), T(ball(1.3, 8, 6, [1.4, 1, 1]).translate(-19.6, 6, 2.2), 0x33292a));
  root.add(part(join(b), 0xffffff));
  const legs = [[8, 1], [8, -1], [-8, 1], [-8, -1]].map(([x, s]) => {
    const g = new THREE.Group();
    g.position.set(x, -4, s * 3.6);
    g.add(part(join([hide(lathe([[0, -9.6], [1.3, -9.6], [1.4, -6], [2.2, -1], [2, 1], [0, 1.6]], 12)), T(lathe([[0, -11.6], [1.7, -11.6], [1.5, -9.4], [0, -9.4]], 12), 0x3a3030)]), 0xffffff));
    root.add(g);
    return g;
  });
  finish(root, { joints: legs, shade: 0.4 });
  return { root, legs };
}

// ---------------------------------------------------------------------------
// Day 2

const HULL = 0x9aa6c4;
const HULL_DARK = 0x4b4f78;

export interface MotherShip {
  root: THREE.Group;
  /** Turns slowly: the ring of lights. */
  ring: THREE.Group;
  /** Lamps under the rim, one mesh per colour of the chase. */
  lamps: THREE.MeshBasicMaterial[];
  /** The mouth of the beam. */
  eye: THREE.MeshBasicMaterial;
}

/** A mother ship 196 px across, the middle of its belly at y = 0. */
export function buildMotherShip(): MotherShip {
  const root = new THREE.Group();
  const prof: [number, number][] = [[0, 0], [30, 0], [34, 2], [37, 5], [62, 8], [84, 13.4], [95, 17], [98, 20], [96, 23], [84, 27], [62, 33], [45, 41], [41, 47], [38, 51], [36, 51.6]];
  const hull = shade(lathe(prof, 72, 40), (p, n, o) => {
    const r = Math.hypot(p.x, p.z);
    const a = Math.atan2(p.z, p.x);
    const panel = Math.abs(((a / Math.PI) * 12 + 24) % 1 - 0.5) > 0.46 && r > 44 && r < 94;
    o.set(panel ? HULL_DARK : n.y < -0.1 && r < 38 ? HULL_DARK : r > 93 ? 0x6b6fa0 : HULL);
  });
  root.add(ink(part(hull, 0xffffff, { gloss: 0.5, tex: 'panel' }), 1.4));
  // The dome on top, lit from inside, with ribs and a beacon.
  root.add(part(shade(lathe([[38, 50], [36, 60], [28, 70], [15, 76.6], [0, 78.6]], 40), (p, _n, o) => o.set(0x46e0c0).lerp(new THREE.Color(0xd8ffe8), ease(50, 78, p.y))), 0xffffff, { glow: 0.55, gloss: 0.6 }));
  const b: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) {
    const m = new THREE.Matrix4().makeRotationY((k / 8) * Math.PI * 2);
    b.push(T(tube([[39, 49, 0], [37, 60, 0], [28.6, 70.8, 0], [15, 77.4, 0], [0, 79.4, 0]], 0.9, 20, 6), HULL_DARK, METAL).applyMatrix4(m));
    // Pods under the hull, each on a strut.
    b.push(T(lathe([[0, -5], [4.4, -4], [6, 0], [5, 4], [0, 6]], 20).translate(58, 5, 0), 0x6b6fa0, METAL).applyMatrix4(m), T(ball(2.6, 12, 8).translate(58, -0.4, 0), 0xff62c8, LAMP).applyMatrix4(m));
    b.push(T(block(20, 2.6, 5, 0.8).rotateZ(-0.32).translate(70, 29.5, 0), HULL_DARK, METAL).applyMatrix4(m), T(block(9, 1.2, 3, 0.4).rotateZ(-0.32).translate(68, 31.8, 0), 0x7dffea, LAMP).applyMatrix4(m));
  }
  b.push(T(rodGeo([0, 78, 0], [0, 92, 0], 1, 8, 0.4), HULL_DARK, METAL), T(ball(2.4, 14, 10).translate(0, 93, 0), 0xff4a5a, LAMP));
  for (const [r, y] of [[30, 0.2], [24, -0.6]]) b.push(T(hoop(r, 1.6, 48, 8).translate(0, y, 0), 0x6b6fa0, METAL));
  root.add(part(join(b), 0xffffff));
  const eye = new THREE.MeshBasicMaterial({ color: 0x9dffd0, fog: false });
  eye.userData.own = true;
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(23, 40).rotateX(Math.PI / 2).translate(0, -0.4, 0), eye);
  root.add(mouth);
  const ring = new THREE.Group();
  const lamps = [0xffe27a, 0x7dffea, 0xff7ad0].map((color, k) => {
    const mat = new THREE.MeshBasicMaterial({ color });
    mat.userData.own = true;
    mat.userData.color = color;
    ring.add(new THREE.Mesh(repeat(ball(2.5, 10, 8, [1, 0.8, 1]), Array.from({ length: 8 }, (_, i) => {
      const a = ((i * 3 + k) / 24) * Math.PI * 2;
      return place(Math.cos(a) * 91, 14.8, Math.sin(a) * 91);
    })), mat));
    return mat;
  });
  root.add(ring);
  finish(root, { joints: [ring], skip: [ring, mouth], shade: 0.4, cell: 4 });
  return { root, ring, lamps, eye };
}

export interface Alien {
  root: THREE.Group;
  arms: THREE.Group[];
  legs: THREE.Group[];
  head: THREE.Group;
}

/** A small grey visitor: a big head on next to nothing. Feet at y = 0, 26 high, facing +x. */
export function buildAlien(): Alien {
  const root = new THREE.Group();
  const SKIN = 0x9fd6a0;
  const SHADE = new THREE.Color(0x6fae8c);
  const skin = (g: THREE.BufferGeometry) => shade(g, (_p, n, o) => o.set(SKIN).lerp(SHADE, 0.6 * ease(0.1, -0.9, n.y)));
  const suit = lathe([[0, 6], [2.6, 6.4], [2.4, 9], [2.9, 13], [2, 15.4], [1, 16.4], [0, 16.4]], 20);
  root.add(ink(part(join([T(suit, 0x5a4fb0, { gloss: 0.4 }), T(hoop(2.75, 0.45, 20, 6).translate(0, 8.6, 0), 0xffd23f, CHROME), T(ball(0.9, 10, 8).translate(2.5, 12.6, 0), 0x7dffea, LAMP)]), 0xffffff), 0.3));
  const head = new THREE.Group();
  head.position.y = 16;
  const rings = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const w = 6.6 * Math.sin(Math.PI * (0.05 + 0.93 * t)) ** 0.75 * (0.42 + 0.62 * t);
    return Array.from({ length: 28 }, (_, j) => v3(Math.cos((j / 28) * 6.283) * w * 1.02 - 0.6 * t, t * 11.6, Math.sin((j / 28) * 6.283) * w));
  });
  head.add(ink(part(skin(loft(rings, { caps: true })), 0xffffff, SATIN), 0.35));
  const bits: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    bits.push(T(ball(2.3, 18, 12, [0.7, 1, 1.45]).applyMatrix4(place(3.7, 6, s * 2.9, s * -0.5, s * -0.45)), 0x14101e, GLASS));
    bits.push(T(ball(0.5, 8, 6).translate(5.5, 6.9, s * 2.7), 0xffffff, LAMP));
    bits.push(T(tube([[-0.4, 11, s * 1.6], [-0.6, 14, s * 2.4], [0.4, 16, s * 3.4]], 0.32, 10, 6), SKIN), T(ball(0.9, 10, 8).translate(0.5, 16.4, s * 3.5), 0xff7ad0, LAMP));
  }
  bits.push(T(tube([[3.4, 2.2, -0.9], [3.9, 2, 0], [3.4, 2.2, 0.9]], 0.2, 8, 5), 0x3a5a4c));
  head.add(part(join(bits), 0xffffff));
  root.add(head);
  const limb = (list: V3[], r: number) => skin(tube(list, (t) => r * (1 - 0.3 * t), 12, 8));
  const arms = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0, 14, s * 2.2);
    const f: THREE.BufferGeometry[] = [limb([[0, 0, 0], [0.4, -3.6, s * 1.6], [1.4, -7, s * 1.6]], 0.75)];
    for (const k of [-1, 0, 1]) f.push(skin(tube([[1.4, -6.8, s * 1.6], [2.2 + 0.2 * k, -8.4, s * 1.6 + k * 0.9], [2.6, -9.6, s * 1.6 + k * 1.3]], 0.3, 6, 5)));
    g.add(part(join(f), 0xffffff));
    root.add(g);
    return g;
  });
  const legs = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0, 7, s * 1.3);
    g.add(part(join([limb([[0, 0, 0], [0.5, -3.2, s * 0.3], [0, -6.4, s * 0.4]], 0.95), T(ball(1.2, 10, 6, [1.7, 0.6, 1]).translate(0.8, -6.4, s * 0.4), 0x5a4fb0)]), 0xffffff));
    root.add(g);
    return g;
  });
  finish(root, { joints: [head, ...arms, ...legs], shade: 0.35, cell: 1 });
  return { root, arms, legs, head };
}

export interface Ufo {
  root: THREE.Group;
  ring: THREE.Group;
  dome: THREE.Mesh;
  /** Cracks in the dome, more with every coconut. */
  cracks: THREE.Mesh[];
  /** Splinters of glass still in the rim once it broke. */
  shards: THREE.Object3D;
  gun: THREE.MeshBasicMaterial;
  bulb: THREE.Mesh;
  pilot: Alien;
}

/** The little saucer that hunts the copter, 64 px across; the pilot sits under a glass dome. */
export function buildUfo(): Ufo {
  const root = new THREE.Group();
  const hull = shade(lathe([[0, -9], [8, -9], [11, -7.6], [22, -3], [30, 0], [32, 1.6], [30.6, 3.2], [23, 5.6], [17, 8], [15.6, 9.6], [14.6, 9.6], [14, 6], [0, 5]], 56, 40), (p, n, o) => {
    const r = Math.hypot(p.x, p.z);
    o.set(r > 29 ? YELLOW : r < 15 && n.y > 0 ? 0x33345a : n.y < 0 ? 0x8a2f8c : 0xc552b8);
    if (r < 29 && r > 17 && n.y > 0 && Math.abs((((Math.atan2(p.z, p.x) / Math.PI) * 8 + 16) % 1) - 0.5) > 0.45) o.set(0x7a2f86);
  });
  root.add(ink(part(hull, 0xffffff, { gloss: 0.55, tex: 'panel' }), 0.7));
  const b: THREE.BufferGeometry[] = [T(hoop(15, 1.2, 40, 8).translate(0, 9.4, 0), 0xd6dae8, CHROME), T(block(6, 7, 9, 1.6, Infinity, 2).translate(-5, 9, 0), 0xffd23f, { tex: 'cloth' }), T(block(3, 4, 14, 1).translate(8.6, 7.6, 0), 0x4b4f78, METAL)];
  for (const [z, c] of [[-4, 0xff5a48], [-1.4, 0x7dff6a], [1.4, 0xffd23f], [4, 0x5fd0ff]]) b.push(T(ball(0.7, 8, 6).translate(7.8, 9.8, z), c, LAMP));
  // Three stubby legs with a ball at the end.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    b.push(T(rodGeo([Math.cos(a) * 15, -5, Math.sin(a) * 15], [Math.cos(a) * 20, -13, Math.sin(a) * 20], 1, 8), 0xd6dae8, METAL), T(ball(2, 12, 8).translate(Math.cos(a) * 20, -14, Math.sin(a) * 20), YELLOW, PAINT));
  }
  b.push(T(lathe([[5, -9], [5.4, -11], [4, -13], [2.4, -13.6]], 20), 0x4b4f78, METAL));
  root.add(part(join(b), 0xffffff));
  const ring = new THREE.Group();
  ring.add(part(join(Array.from({ length: 12 }, (_, i) => T(ball(1.5, 10, 6).translate(Math.cos((i / 12) * 6.283) * 26.6, 5.2, Math.sin((i / 12) * 6.283) * 26.6), i % 2 ? 0x7dffea : 0xffe27a, LAMP))), 0xffffff));
  root.add(ring);
  const glass = new ModelMaterial({ color: 0x9ff0e6, transparent: true, opacity: 0.32, depthWrite: false }, { gloss: 0.95 });
  glass.clear = true;
  glass.userData.own = true;
  const dome = new THREE.Mesh(lathe([[14.6, 9.6], [14.4, 16], [12.6, 23], [9, 28.4], [4.6, 31.4], [0, 32.4]], 40), glass);
  dome.renderOrder = 3;
  root.add(dome);
  const cracks = Array.from({ length: 6 }, (_, k) => {
    const list: THREE.BufferGeometry[] = [];
    const on = (a: number, y: number): V3 => {
      const r = 14.9 * Math.sqrt(Math.max(0, 1 - ((y - 9.6) / 23.2) ** 2.4));
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    const a0 = k * 2.4;
    const y0 = 17 + ((k * 5) % 9);
    for (let i = 0; i < 6; i++) {
      const d = (i / 6) * Math.PI * 2 + k;
      let [a, y] = [a0, y0];
      const pts: V3[] = [on(a, y)];
      for (let j = 1; j < 4; j++) {
        a += Math.cos(d + ((j * 7 + i * 3) % 5) * 0.25 - 0.5) * 0.17;
        y += Math.sin(d + ((j * 7 + i * 3) % 5) * 0.25 - 0.5) * 2.4;
        pts.push(on(a, Math.min(31, Math.max(10, y))));
      }
      for (let j = 0; j < 3; j++) list.push(rodGeo(pts[j], pts[j + 1], 0.22 - j * 0.05, 4));
    }
    const m = part(T(join(list), WHITE, { glow: 0.5 }), 0xffffff);
    m.visible = false;
    root.add(m);
    return m;
  });
  const shards = part(join(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2;
    const h = 3 + ((i * 5) % 7);
    return T(plate([[-3.4, 0], [3.4, 0], [((i * 3) % 5) - 2, h]], 0.4, 0.05).applyMatrix4(place(Math.sin(a) * 14.6, 9.6, Math.cos(a) * 14.6, 0, a)), 0xbff8f0, GLASS);
  })), 0xffffff);
  shards.visible = false;
  root.add(shards);
  const gun = new THREE.MeshBasicMaterial({ color: 0x3a1020 });
  gun.userData.own = true;
  const bulb = new THREE.Mesh(ball(3, 16, 12).translate(0, -14, 0), gun);
  root.add(bulb);
  const pilot = buildAlien();
  pilot.root.position.set(-1, 2.6, 0);
  finish(root, { joints: [ring], skip: [ring, dome, bulb, shards, ...cracks], shade: 0.4 });
  root.add(pilot.root);
  return { root, ring, dome, cracks, shards, gun, bulb, pilot };
}

// ---------------------------------------------------------------------------
// Day 3

export interface Bodzilla {
  root: THREE.Group;
  /** Head and neck; the jaw hangs in it. */
  head: THREE.Group;
  jaw: THREE.Group;
  arms: THREE.Group[];
  tail: THREE.Group;
  lids: THREE.Object3D[];
  /** The plates down its back: they light up before it breathes fire. */
  plates: ModelMaterial;
}

/**
 * A Bodzilla up to its waist in the sea, at scale 1, looking along +x: mouth
 * 112 px over the water and 34 px in front of its feet, top of the head at 131.
 */
export function buildBodzilla(color: number, belly: number, glow: number): Bodzilla {
  const root = new THREE.Group();
  const dark = new THREE.Color(color).multiplyScalar(0.62);
  const pale = new THREE.Color(belly);
  const tmp = new THREE.Color();
  /** Scales: a lattice of darker seams, blotches down the back, and a banded belly in front. */
  const hide = (geo: THREE.BufferGeometry, front: number) => shade(geo, (p, n, o) => {
    o.set(color).lerp(dark, 0.55 * ease(0.1, 1, Math.sin(p.y * 0.23 + p.x * 0.11) * Math.sin(p.z * 0.27 + 1) + 0.2 - n.x * 0.35));
    const f = ease(front - 0.1, front + 0.1, n.x - Math.abs(n.z) * 0.25);
    if (f > 0) o.lerp(tmp.copy(pale).multiplyScalar(0.9 + 0.1 * Math.sign(Math.sin(p.y * 0.9))), f);
  });
  const N = 40;
  const oval = (x: number, y: number, rx: number, rz: number, lean = 0) => Array.from({ length: N }, (_, j) => {
    const a = (j / N) * Math.PI * 2;
    const c = Math.cos(a) * rx;
    return v3(x + c * Math.cos(lean), y - c * Math.sin(lean), Math.sin(a) * rz);
  });
  const torso = loft([oval(-16, -60, 42, 40), oval(-15, -20, 41, 39), oval(-13, 0, 40, 38), oval(-9, 22, 37, 35), oval(-4, 42, 32, 32, 0.1), oval(1, 58, 27, 30, 0.2), oval(5, 70, 22, 25, 0.3), oval(9, 82, 18, 18, 0.35), oval(12, 91, 15, 15, 0.35)], { caps: true });
  root.add(ink(part(hide(torso, 0.7), 0xffffff, { tex: 'skin' }), 1.2));

  // Heavy shoulders, and thighs that break the water.
  for (const s of [-1, 1]) {
    root.add(ink(part(hide(ball(1, 30, 22, [15, 17, 13]).applyMatrix4(place(5, 63, s * 21, s * 0.5, 0, 0.35)), 3), 0xffffff, { tex: 'skin' }), 0.9));
    root.add(ink(part(hide(ball(1, 32, 24, [27, 34, 17]).applyMatrix4(place(2, -10, s * 30, s * -0.18, 0, -0.3)), 3), 0xffffff, { tex: 'skin' }), 0.9));
  }

  // Neck and head, turning about the base of the neck.
  const PIVOT = v3(10, 86, 0);
  const head = new THREE.Group();
  head.position.copy(PIVOT);
  const at = (g: THREE.BufferGeometry) => g.translate(-PIVOT.x, -PIVOT.y, 0);
  const neck = loft([oval(9, 80, 17.5, 18, 0.35), oval(13, 92, 15, 15.5, 0.4), oval(14, 103, 14.5, 15, 0.3), oval(13, 114, 13, 14, 0), oval(12, 121, 8, 9, 0)], { caps: true });
  head.add(ink(part(at(hide(neck, 0.6)), 0xffffff, { tex: 'skin' }), 1.1));
  /** A slice of the skull across x: flat underneath, round on top. */
  const slice = (x: number, lo: number, hi: number, w: number, k = 1) => Array.from({ length: N }, (_, j) => {
    const a = (j / N) * Math.PI * 2;
    const s = Math.sin(a);
    const c = Math.cos(a);
    const mid = lo + (hi - lo) * 0.42;
    return v3(x, s > 0 ? mid + (hi - mid) * s : mid + (mid - lo) * -((-s) ** 0.5), Math.sign(c) * Math.abs(c) ** 0.8 * w * k);
  });
  const skull = loft([slice(2, 112, 122, 8), slice(6, 110, 128, 14), slice(14, 110, 131, 16.4), slice(24, 111, 130.4, 15.6), slice(33, 112, 125.6, 13.6), slice(43, 112.4, 123.6, 12.6), slice(51, 112.6, 123.4, 11.4), slice(56, 113.6, 121.6, 8.4), slice(58, 115.4, 119.4, 4)], { caps: true });
  head.add(ink(part(at(hide(skull, 2)), 0xffffff, { tex: 'skin' }), 1.1));
  const b: THREE.BufferGeometry[] = [];
  const lids: THREE.Object3D[] = [];
  const tooth = (x: number, y: number, z: number, h: number, up: boolean) => b.push(T(new THREE.ConeGeometry(1.5, h, 9).rotateX(up ? 0 : Math.PI).translate(x, y + (up ? h / 2 : -h / 2), z), 0xfff8e6, PAINT));
  for (const s of [-1, 1]) {
    // Big yellow eyes under a heavy brow; horns behind them.
    b.push(T(ball(5, 22, 16).translate(25, 126, s * 11.4), 0xfff2a8, GLASS), T(ball(2.4, 16, 12, [0.8, 1.3, 1]).translate(28.4, 126.4, s * 13.2), 0x1a0f14, GLASS), T(ball(0.8, 8, 6).translate(29.8, 128, s * 13.6), 0xffffff, LAMP));
    b.push(T(tube([[17, 130, s * 13], [25, 132.6, s * 14.6], [33, 128.6, s * 13]], (t) => 2.8 * Math.sin(Math.PI * (0.18 + 0.7 * t)), 14, 10), dark));
    for (const [x, y, z, h] of [[4, 127, 9, 11], [0, 121, 11, 8]]) b.push(T(tube([[x, y, s * z], [x - h * 0.6, y + h * 0.55, s * (z + 2)], [x - h * 1.25, y + h * 0.65, s * (z + 3)]], (t) => 2.6 * (1 - t * 0.92), 12, 9), 0xf0e2c0, PAINT));
    b.push(T(ball(1.8, 12, 8, [1.2, 0.8, 0.8]).translate(54.4, 121.6, s * 5), dark), T(ball(1, 10, 6).translate(55.6, 121.9, s * 5.2), 0x2a1418));
    for (let k = 0; k < 6; k++) tooth(27 + k * 5, 113, s * (13.2 - k * 0.72), k === 4 ? 6 : 3.8, false);
    const lid = part(at(T(ball(5.5, 20, 12, [1, 1, 1]).translate(24.9, 126.2, s * 11.3), color, { tex: 'skin' })), 0xffffff);
    lid.visible = false;
    head.add(lid);
    lids.push(lid);
  }
  for (const z of [-4, 0, 4]) tooth(56, 114, z, 3.4, false);
  // The roof of the mouth.
  b.push(T(ball(1, 20, 8, [22, 1.4, 10.4]).translate(33, 111.8, 0), 0xa8324a));
  head.add(part(at(join(b)), 0xffffff));

  const jaw = new THREE.Group();
  const HINGE = v3(11, 110, 0);
  jaw.position.set(HINGE.x - PIVOT.x, HINGE.y - PIVOT.y, 0);
  const inJaw = (g: THREE.BufferGeometry) => g.translate(-HINGE.x, -HINGE.y, 0);
  const bowl = (x: number, top: number, low: number, w: number) => Array.from({ length: N }, (_, j) => {
    const a = (j / N) * Math.PI * 2;
    const s = Math.sin(a);
    return v3(x, s > 0 ? top - 1.4 * (1 - Math.abs(Math.cos(a))) : top + (top - low) * s, Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * w);
  });
  const lower = shade(loft([bowl(6, 111, 100, 11), bowl(12, 111.4, 98, 14.4), bowl(22, 111.6, 101, 14), bowl(34, 111.6, 104, 12.4), bowl(45, 111.8, 105.4, 11), bowl(52, 111.8, 106.8, 8.6), bowl(55, 111.4, 109, 4)], { caps: true }), (_p, n, o) => o.set(n.y > 0.55 ? 0xa8324a : color).lerp(pale, n.y < -0.3 ? 0.85 : 0));
  jaw.add(ink(part(inJaw(lower), 0xffffff, { tex: 'skin' }), 1));
  const j: THREE.BufferGeometry[] = [T(ball(1, 20, 10, [15, 1.8, 6.6]).translate(31, 112.4, 0), 0xf0708a, SATIN)];
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) j.push(T(new THREE.ConeGeometry(1.3, k === 5 ? 5 : 3.4, 9).translate(24 + k * 5, 113, s * (11.8 - k * 0.8)), 0xfff8e6, PAINT));
  jaw.add(part(inJaw(join(j)), 0xffffff));
  head.add(jaw);
  root.add(head);

  // Short arms with claws.
  const arms = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(12, 64, s * 23);
    const limb = tube([[-4, 3, -s * 3], [3, -5, s * 6], [13, -12, s * 6], [23, -9, s * 2]], (t) => 8.6 - 4 * t, 18, 16);
    g.add(ink(part(hide(limb, 3), 0xffffff, { tex: 'skin' }), 0.9));
    const claws: THREE.BufferGeometry[] = [T(ball(5, 14, 10, [1.1, 0.8, 1]).translate(24, -9, s * 1.8), color, { tex: 'skin' })];
    for (const k of [-1, 0, 1]) claws.push(T(tube([[27, -9 + k, s * 1.8 + k * 3], [32, -9, s * 1.6 + k * 4.2], [35, -13, s * 1.4 + k * 4]], (t) => 1.8 * (1 - 0.85 * t), 10, 8), 0xf0e2c0, PAINT));
    g.add(part(join(claws), 0xffffff));
    root.add(g);
    return g;
  });

  // The end of the tail comes up out of the water behind it.
  const tail = new THREE.Group();
  tail.position.set(-46, -14, 0);
  const curl: V3[] = [[8, -14, 0], [-26, -6, 6], [-52, 6, 16], [-72, 24, 20], [-82, 42, 16], [-84, 54, 10]];
  tail.add(ink(part(hide(tube(curl, (t) => 24 * (1 - t) ** 0.9 + 1.4, 40, 24), 3), 0xffffff, { tex: 'skin' }), 1));
  const spikes: THREE.BufferGeometry[] = [];
  const line = new THREE.CatmullRomCurve3(curl.map((p) => v3(...p)));
  for (let k = 1; k < 9; k++) {
    const t = k / 9.4;
    const p = line.getPointAt(t);
    const d = line.getTangentAt(t);
    const r = 24 * (1 - t) ** 0.9 + 1;
    const up = v3(0, 1, 0).addScaledVector(d, -d.y).normalize();
    const m = new THREE.Matrix4().makeBasis(d.clone().negate(), up, d.clone().negate().cross(up)).setPosition(p.addScaledVector(up, r * 0.8));
    spikes.push(leaf(13 * (1 - t * 0.55)).applyMatrix4(m));
  }
  const plates = toonUnique(glow, { gloss: 0.3 });
  plates.userData.own = true;
  plates.emissive.set(glow);
  plates.emissiveIntensity = 0;
  tail.add(new THREE.Mesh(join(spikes), plates));
  root.add(tail);
  // Plates down the back, biggest between the shoulders.
  const spine: [number, number, number, number][] = [[-52, -4, 14, 0.5], [-49, 14, 19, 0.45], [-43, 33, 24, 0.4], [-33, 52, 23, 0.55], [-19, 69, 18, 0.6], [-8, 83, 13, 0.4]];
  const back = spine.flatMap(([x, y, size, lean], i) => [leaf(size).applyMatrix4(place(x + 3, y, 0, 0, 0, lean)), ...(i < 5 ? [-1, 1].map((s) => leaf(size * 0.55).applyMatrix4(place(x + 9, y - 8, s * 12, s * 0.5, 0, lean))) : [])]);
  const backMesh = new THREE.Mesh(join(back), plates);
  backMesh.castShadow = true;
  root.add(backMesh);
  finish(root, { joints: [head, jaw, tail, ...arms], skip: [backMesh, ...lids], shade: 0.5, cell: 5 });
  return { root, head, jaw, arms, tail, lids, plates };
}

/** A dorsal plate like a maple leaf, `h` high, standing on y = 0 and leaning back towards -x. */
function leaf(h: number): THREE.BufferGeometry {
  const pts: [number, number][] = [[-0.36, -0.1], [-0.62, 0.3], [-0.42, 0.36], [-0.7, 0.7], [-0.36, 0.7], [-0.34, 1.12], [-0.06, 0.84], [0.16, 0.92], [0.16, 0.56], [0.4, 0.46], [0.28, 0.2], [0.4, -0.1]];
  const g = plate(pts.map(([x, y]) => [x * h, y * h] as [number, number]), h * 0.12, h * 0.045, 2);
  return g.translate(0, 0, 0);
}

