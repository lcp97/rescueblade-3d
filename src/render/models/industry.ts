import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, banded, block, CHROME, deckGeo, deckLine, ease, finish, GLASS, hoop, HullSpec, ink, join, ladder, LAMP, lathe, loft, METAL, PAINT, part, place, plate, railing, rodGeo, SATIN, shade, shipHull, tinted, torus, truss, tube, v3, V3 } from '../kit';
import { ModelMaterial } from '../toon';
import { buildBarrel } from './coast';

/** Heavy steel and concrete: the oil rig, the shipwreck and the nuclear power plant. */

const T = tinted;
const WHITE = 0xfbf6ea;
const YELLOW = 0xf5b921;
const RED = 0xdc3a2e;
const STEEL = 0x98a2b1;
const STEEL_DARK = 0x596273;
const DARK = 0x2a2d38;
const CONCRETE = 0xd8d0bb;
const CONCRETE_DARK = 0xaea389;
const RUST = 0xa35a34;

type Geos = THREE.BufferGeometry[];

/** Copy of a list of geometries in another frame. */
function put(list: Geos, m: THREE.Matrix4, into: Geos): void {
  for (const g of list) into.push(g.applyMatrix4(m));
}

/** Weathering: streaks and blotches that darken a surface, for concrete and old paint. */
function weather(geo: THREE.BufferGeometry, seed: number, amount: number, streak = 0.05): THREE.BufferGeometry {
  return shade(geo, (p, _n, o) => {
    const a = Math.sin(p.x * 0.31 + seed) + Math.sin(p.z * 0.27 - seed * 1.7) + Math.sin((p.x + p.z) * 0.83 + seed * 0.4) * 0.6;
    const b = Math.sin(p.y * streak + a * 1.3 + seed);
    o.setScalar(1 - amount * (0.5 + 0.25 * b + 0.12 * a));
  });
}

// ---------------------------------------------------------------------------
// Oil rig

/**
 * Offshore oil rig (OilRig.ls), deck `deckY` above the sea on four legs, about
 * 124 px square: drilling derrick, crane, living quarters, a helideck and a
 * flare boom. Origin at sea level; local x is the obstacle's angle.
 */
export function buildOilRig(deckY: number): { root: THREE.Group; flare: THREE.Mesh } {
  const root = new THREE.Group();
  const list: Geos = [];
  const add = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation, look = SATIN as object) => list.push(T(g, color, look));
  const legs: [number, number][] = [[-50, -50], [50, -50], [50, 50], [-50, 50]];

  // Legs: concrete feet at the waterline, yellow columns with ring stiffeners, splash-zone paint.
  const leg = banded(lathe([[7.6, -72], [7.4, 0], [6.2, 5], [6, 6], [6, deckY - 34], [7.4, deckY - 30], [7.4, deckY - 8]], 22), (p) => p.y, [8, 13, 26], (p, _f, o) => o.set(p.y < 8 ? 0x59503f : p.y < 13 ? DARK : p.y < 26 ? RED : YELLOW));
  for (const [x, z] of legs) {
    root.add(ink(part(leg.clone(), 0xffffff, { ...PAINT, tex: 'panel' }, x, 0, z), 0.8));
    add(lathe([[7, -3], [9.6, -2], [9.6, 3], [8.6, 4.4], [6, 4.8]], 22).translate(x, 0, z), 0x6d6a62, { tex: 'concrete' });
    for (const y of [34, 52, 70]) add(hoop(6.2, 0.7, 22, 6).translate(x, y, z), 0xd99f16, PAINT);
  }
  for (let k = 0; k < 4; k++) {
    const [ax, az] = legs[k];
    const [bx, bz] = legs[(k + 1) % 4];
    const my = (5 + deckY - 28) / 2;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    for (const y of [8, deckY - 34]) {
      add(rodGeo([ax, y, az], [mx, my, mz], 1.8, 10), STEEL, PAINT);
      add(rodGeo([bx, y, bz], [mx, my, mz], 1.8, 10), STEEL, PAINT);
    }
    add(ball(3.2, 14, 10).translate(mx, my, mz), STEEL_DARK, PAINT);
    add(rodGeo([ax, 14, az], [bx, 14, bz], 1.5, 10), STEEL, PAINT);
    // Tyres to moor against.
    if (k !== 2) for (const s of [-1, 1]) add(torus(3, 1.1, 14, 7).rotateY(k % 2 ? Math.PI / 2 : 0).translate(mx + (k % 2 ? Math.sign(mx) * 1.6 : s * 26), 12, mz + (k % 2 ? s * 26 : Math.sign(mz) * 1.6)), DARK, {});
  }

  // Lower deck with its machinery, and the main deck on a grid of beams.
  root.add(ink(part(block(112, 3.6, 112, 0.6, 16).translate(0, deckY - 28, 0), 0x707988, { ...SATIN, tex: 'panel' }), 0.7));
  root.add(ink(part(banded(block(124, 6, 124, 0.8, 14).translate(0, deckY - 3, 0), (p) => p.y, [deckY - 0.7, deckY - 4.6], (p, _f, o) => o.set(p.y > deckY - 0.7 ? 0x7b8695 : p.y > deckY - 4.6 ? YELLOW : STEEL_DARK)), 0xffffff, { ...SATIN, tex: 'panel' }), 0.8));
  for (let k = -2; k <= 2; k++) {
    add(new THREE.BoxGeometry(110, 3.4, 1.6).translate(0, deckY - 7.6, k * 26), STEEL_DARK);
    add(new THREE.BoxGeometry(1.6, 3.4, 110).translate(k * 26, deckY - 7.6, 0), STEEL_DARK);
  }
  // Deck plating and walkways painted green, with hazard edging round the drill floor.
  for (const [x, z, w, d] of [[-28, 14, 10, 90], [3, 6, 8, 104], [-28, -6, 60, 8]]) add(new THREE.BoxGeometry(w, 0.3, d).translate(x, deckY + 0.1, z), 0x4f9a70);
  const sq = (h: number, y: number): V3[] => [[-h, y, -h], [h, y, -h], [h, y, h], [-h, y, h]];
  root.add(railing(sq(61.2, deckY), { h: 6.4, gap: 10, bars: 3, r: 0.34, color: YELLOW, closed: true }));
  root.add(railing(sq(55, deckY - 26.2), { h: 6, gap: 13, bars: 2, r: 0.32, color: WHITE, closed: true }));
  // Between the decks: tanks, pump skids, pipe runs, and the wells' risers down to the sea.
  for (const [x, z, c] of [[-22, 30, WHITE], [-2, 30, 0x5fa9c9], [18, 30, WHITE]] as const) {
    add(new THREE.CapsuleGeometry(6.4, 18, 7, 18).rotateX(Math.PI / 2).translate(x, deckY - 18.4, z), c, PAINT);
    for (const s of [-6, 6]) add(block(10, 5, 1.8, 0.3).translate(x, deckY - 24, z + s), STEEL_DARK);
    add(hoop(6.5, 0.4, 18, 5).rotateX(Math.PI / 2).translate(x, deckY - 18.4, z), RED, PAINT);
  }
  for (const [x, z, c] of [[34, -22, 0x4f9a70], [34, -2, RED], [-44, 0, 0x3f78c4]] as const) {
    add(block(18, 11, 13, 1).translate(x, deckY - 20.4, z), c, PAINT);
    for (let i = 0; i < 6; i++) add(block(1, 7, 0.6, 0.1).translate(x - 6 + i * 2.4, deckY - 20.4, z + 6.7), DARK, METAL);
  }
  for (let i = 0; i < 4; i++) {
    const x = -34 + i * 4.4;
    add(rodGeo([x, -20, -28], [x, deckY - 6, -28], 1.2, 9), i % 2 ? 0xe7e1d2 : RUST, PAINT);
    add(lathe([[1.9, 0], [1.9, 2.4]], 10).translate(x, deckY - 40, -28), DARK, METAL);
  }
  for (let i = 0; i < 3; i++) add(tube([[-54, deckY - 12 - i * 2.4, -46], [0, deckY - 12 - i * 2.4, -50], [40, deckY - 12 - i * 2.4, -50], [52, deckY - 12 - i * 2.4, -40], [54, deckY - 12 - i * 2.4, 30]], 0.9, 26, 7), [YELLOW, 0x5fa9c9, 0xd7dbe2][i], PAINT);

  // Derrick: a tapering lattice over the drill floor, with its crown block, monkey board and drill string.
  const dx = -28;
  const dz = -28;
  const dh = 92;
  add(block(30, 8, 30, 1).translate(dx, deckY + 4, dz), 0x4a5160, PAINT);
  add(block(31, 1.4, 31, 0.4).translate(dx, deckY + 7.6, dz), YELLOW, PAINT);
  for (let k = 0; k < 9; k++) for (const s of [-1, 1]) add(block(1.8, 1.5, 0.3, 0.05).translate(dx - 14 + k * 3.5, deckY + 7.6, dz + s * 15.6), DARK);
  root.add(truss([dx, deckY + 8, dz], [dx, deckY + 8 + dh, dz], 24, 6, 9, 1.05, RED, WHITE, PAINT));
  for (const [y, w] of [[36, 20.4], [66, 14]]) {
    add(block(w + 5, 0.9, w + 5, 0.2).translate(dx, deckY + 8 + y, dz), STEEL_DARK);
    const h = (w + 5) / 2;
    root.add(railing([[dx - h, deckY + 8.4 + y, dz - h], [dx + h, deckY + 8.4 + y, dz - h], [dx + h, deckY + 8.4 + y, dz + h], [dx - h, deckY + 8.4 + y, dz + h]], { h: 4, gap: 6, bars: 2, r: 0.24, color: YELLOW, closed: true }));
  }
  add(block(9, 2.4, 9, 0.5).translate(dx, deckY + 8 + dh + 1, dz), RED, PAINT);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(2.6, 2.6, 1, 18).rotateX(Math.PI / 2).translate(dx, deckY + dh + 12.4, dz + s * 1.4), YELLOW, METAL);
  for (const s of [-1, 1]) for (const t of [-1, 1]) add(rodGeo([dx + s * 2.2, deckY + 44, dz + t], [dx + s * 2.2, deckY + dh + 12, dz + t], 0.18, 4), DARK);
  add(block(6.4, 7, 4, 0.8).translate(dx, deckY + 42, dz), YELLOW, PAINT);
  add(tube([[dx + 1.8, deckY + 38, dz], [dx, deckY + 36.4, dz], [dx - 1.8, deckY + 38, dz]], 0.7, 10, 7), DARK, METAL);
  add(rodGeo([dx, deckY + 8, dz], [dx, deckY + 36, dz], 0.9, 9), 0xcdd3dc, METAL);
  add(lathe([[4.4, 0], [4.4, 1.6], [2, 2.4], [1.4, 4]], 18).translate(dx, deckY + 8, dz), STEEL_DARK, METAL);
  add(ball(1.5, 12, 8).translate(dx, deckY + dh + 16, dz), 0xff4a3a, LAMP);
  // Pipe rack beside the derrick, with drill pipe stood in it.
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) add(rodGeo([-54, deckY + 3 + j * 1.7, 4 + i * 1.9 + j], [-20, deckY + 3 + j * 1.7, 4 + i * 1.9 + j], 0.85, 8), (i + j) % 3 ? 0xb7bec9 : RUST, METAL);
  for (const x of [-50, -37, -24]) add(block(1.6, 6, 16, 0.3).translate(x, deckY + 1.4, 10.4), YELLOW, PAINT);

  // Living quarters: two storeys with windows, doors, pipes; the helideck stands on top.
  const qx = 30;
  const qz = 26;
  root.add(ink(part(block(56, 24, 60, 1.6, 10).translate(qx, deckY + 12, qz), WHITE, { ...PAINT, tex: 'panel' }), 0.8));
  for (const y of [1.8, 12.4, 22.6]) add(block(57, y === 12.4 ? 1.2 : 1.8, 61, 0.4).translate(qx, deckY + y, qz), y === 12.4 ? STEEL : 0x2c7a82, PAINT);
  const wall = (m: THREE.Matrix4, half: number, door: boolean) => {
    const w: Geos = [];
    const n = Math.floor((half * 2 - 6) / 9.6);
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 9.6;
      for (const y of [7, 17.4]) {
        if (door && y === 7 && k === 1) {
          w.push(T(block(5.4, 9.4, 1, 0.5).translate(x, 5.8, 0.3), RED, PAINT), T(new THREE.CylinderGeometry(1, 1, 0.5, 12).rotateX(Math.PI / 2).translate(x, 8, 0.9), 0x3a7291, GLASS));
          continue;
        }
        w.push(T(block(6.4, 5.4, 0.9, 0.8).translate(x, y, 0.2), 0xd6dbe3), T(block(5.2, 4.2, 1.2, 0.6).translate(x, y, 0.3), (k * 3 + y) % 5 < 1.5 ? 0xffdf9a : 0x3a7291, (k * 3 + y) % 5 < 1.5 ? { gloss: 0.5, glow: 0.4 } : GLASS));
      }
    }
    put(w, place(qx, deckY, qz).multiply(m), list);
  };
  wall(place(0, 0, 30), 28, true);
  wall(place(0, 0, -30, 0, Math.PI), 28, true);
  wall(place(28, 0, 0, 0, Math.PI / 2), 30, false);
  wall(place(-28, 0, 0, 0, -Math.PI / 2), 30, true);
  // Helideck: an octagon with its markings, edge lights and net.
  const oct = (r: number, y: number) => Array.from({ length: 8 }, (_, j) => v3(qx + Math.sin(((j + 0.5) / 8) * Math.PI * 2) * r, y, qz + Math.cos(((j + 0.5) / 8) * Math.PI * 2) * r));
  const facet = (g: THREE.BufferGeometry) => {
    const f = g.toNonIndexed();
    f.computeVertexNormals();
    return f;
  };
  add(facet(loft([oct(26, deckY + 24), oct(30.4, deckY + 25), oct(30.4, deckY + 26.8), oct(29.8, deckY + 27)], { caps: true, flip: true })), 0x3f5f57);
  const flat = (g: THREE.BufferGeometry, y: number) => g.rotateX(-Math.PI / 2).translate(qx, deckY + y, qz);
  add(flat(new THREE.RingGeometry(28, 29.6, 8, 1, Math.PI / 8), 27.08), WHITE);
  add(flat(new THREE.RingGeometry(17.5, 20, 48), 27.08), YELLOW);
  for (const x of [-5.4, 5.4]) add(flat(new THREE.PlaneGeometry(3.4, 18).translate(x, 0, 0), 27.1), WHITE);
  add(flat(new THREE.PlaneGeometry(9, 3.4), 27.1), WHITE);
  const net = oct(34, deckY + 25.6);
  const edge = oct(30.4, deckY + 25.6);
  for (let k = 0; k < 8; k++) {
    const q = (k + 1) % 8;
    add(rodGeo(net[k], net[q], 0.4, 6), YELLOW);
    add(rodGeo(edge[k].clone().lerp(net[k], 0.5), edge[q].clone().lerp(net[q], 0.5), 0.16, 4), STEEL_DARK);
    for (let i = 0; i < 4; i++) add(rodGeo(edge[k].clone().lerp(edge[q], i / 4), net[k].clone().lerp(net[q], i / 4), 0.24, 4), STEEL_DARK);
    add(ball(0.9, 10, 6).translate(...(edge[k].clone().lerp(edge[q], 0.5).toArray() as V3)).translate(0, 1.6, 0), k % 2 ? 0x6cff8a : 0xffe37a, LAMP);
  }

  // Crane: pedestal, cab, lattice jib over the sea, hook and headache ball.
  const cx = -40;
  const cz = 38;
  add(lathe([[7, 0], [7, 1.4], [4.6, 2.4], [4.2, 17], [5.8, 18.4], [5.8, 20]], 20).translate(cx, deckY, cz), YELLOW, PAINT);
  add(hoop(5.4, 0.7, 20, 6).translate(cx, deckY + 20.4, cz), DARK, METAL);
  const yaw = Math.atan2(-(60 - cz), -95 - cx);
  const crane: Geos = [
    T(block(15, 8.4, 9.6, 1).translate(-1.6, 4.4, 0), YELLOW, PAINT),
    T(block(5.4, 6, 9.8, 0.8).translate(-8, 4.4, 0), DARK, METAL),
    T(block(6.4, 8.6, 5, 0.8).translate(6.6, 5.2, 5.6), WHITE, PAINT),
    T(block(5, 5, 5.4, 0.5).translate(7.4, 6.2, 5.6), 0x3a7291, GLASS),
    T(new THREE.CylinderGeometry(2.6, 2.6, 6.4, 16).rotateX(Math.PI / 2).translate(-3, 10, 0), RUST, METAL),
    T(rodGeo([-4, 8, 3], [-1, 22, 0], 0.7, 7), YELLOW, PAINT),
    T(rodGeo([-4, 8, -3], [-1, 22, 0], 0.7, 7), YELLOW, PAINT),
  ];
  put(crane, place(cx, deckY + 20.6, cz, 0, yaw), list);
  root.add(truss([cx - 4, deckY + 27, cz + 1.6], [-95, deckY + 60, 60], 6, 2.6, 10, 0.75, YELLOW, YELLOW, PAINT));
  for (const s of [-1, 1]) add(rodGeo([cx + 1, deckY + 42.6, cz - 0.4 + s], [-94, deckY + 61, 59.6 + s], 0.2, 4), DARK);
  add(rodGeo([-95, deckY + 60, 60], [-95, deckY + 28, 60], 0.24, 5), DARK);
  add(ball(2, 14, 10).translate(-95, deckY + 27, 60), RED, PAINT);
  add(tube([[-95, deckY + 25.4, 60], [-95, deckY + 23, 60], [-93.4, deckY + 21.6, 60], [-92.4, deckY + 23.2, 60]], 0.6, 12, 7), 0xcdd3dc, METAL);

  // Flare boom off the far corner, held by two stays.
  root.add(truss([54, deckY - 1, -54], [105, deckY + 39, -105], 5, 2.2, 9, 0.7, STEEL, WHITE, PAINT));
  add(rodGeo([55, deckY + 1, -55], [105, deckY + 40, -105], 0.8, 8), RED, PAINT);
  add(lathe([[0.9, -3], [2.2, -1], [2.4, 1], [1.8, 1.2]], 14).translate(105, deckY + 40, -105), DARK, METAL);
  for (const s of [-1, 1]) add(rodGeo([57 + s * 3, deckY + 16, -57 + s * 3], [82, deckY + 21, -82], 0.24, 5), DARK), add(rodGeo([57 + s * 3, deckY, -57 + s * 3], [57 + s * 3, deckY + 16, -57 + s * 3], 0.7, 7), RED, PAINT);
  // Mud tanks, containers and drums on the free corner of the deck.
  for (const [x, z, w, h, d, c] of [[-2, -43, 9, 12, 20, 0x3f78c4], [12, -45, 12, 10, 12, 0x9aa3ae], [28, -47, 14, 11, 9, RED], [28, -33, 14, 10, 9, 0x4f9a70]] as const) {
    add(block(w, h, d, 0.5).translate(x, deckY + h / 2, z), c, { ...PAINT, tex: 'panel' });
    const along = w > d;
    const n = Math.floor((along ? w : d) / 1.9) - 1;
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 1.9;
      for (const s of [-1, 1]) add(along ? block(0.8, h - 2, 0.5, 0.15).translate(x + o, deckY + h / 2, z + s * (d / 2)) : block(0.5, h - 2, 0.8, 0.15).translate(x + s * (w / 2), deckY + h / 2, z + o), new THREE.Color(c).multiplyScalar(0.8));
    }
  }
  for (const [x, z, c] of [[46, -34, 0xf0b429], [52, -30, 0x2f6fd0], [46, -26, 0xdc3a2e]] as const) {
    const d = buildBarrel(c);
    d.position.set(x, deckY, z);
    root.add(d);
  }
  // Lifeboat davits: two empty, the crew is out on the rafts; one orange boat still hangs.
  for (const z of [-36, -20, -4, 12]) add(tube([[-60, deckY - 26, z], [-64, deckY - 18, z], [-67, deckY - 11, z], [-70, deckY - 9.6, z]], 0.9, 14, 7), WHITE, PAINT);
  for (const z of [-4, 12]) add(rodGeo([-70, deckY - 9.6, z], [-70, deckY - 15, z], 0.2, 4), DARK);
  add(ball(1, 26, 14, [4.6, 4.2, 11.6]).translate(-70, deckY - 18.6, 4), 0xf28c28, PAINT);
  add(ball(1, 26, 6, [4.9, 0.8, 11.9]).translate(-70, deckY - 18.8, 4), WHITE, PAINT);
  add(block(3.4, 2.4, 4, 0.6).translate(-70, deckY - 14.2, 8), WHITE, PAINT);
  for (const s of [-1, 1]) for (const z of [0, 4, 8]) add(ball(0.9, 10, 6).scale(0.4, 1, 1).translate(-70 + s * 4.3, deckY - 17.2, z), 0x3a7291, GLASS);
  // Stairs between the decks, a ladder down a leg, floodlights at the corners.
  for (let k = 0; k < 12; k++) add(block(2.6, 0.4, 6, 0.1).translate(58 - 1.8 - k * 2, deckY - 25 + k * 2, -46), 0xbfc6d0);
  for (const s of [-1, 1]) add(rodGeo([57, deckY - 21, -46 + s * 3], [33, deckY + 3, -46 + s * 3], 0.32, 5), YELLOW);
  root.add(ladder(50, 4, 57.4, deckY - 32, 0, 4.4, 0xd7dbe2));
  for (const [x, z] of [[60, 60], [-60, 60], [-60, -60]]) {
    add(rodGeo([x, deckY, z], [x, deckY + 22, z], 0.5, 6), STEEL, PAINT);
    add(block(4, 2.6, 2, 0.4).rotateY(Math.atan2(-x, -z)).rotateX(0).translate(x, deckY + 22.6, z), DARK, METAL);
    add(ball(1, 10, 6).translate(x - Math.sign(x) * 1, deckY + 22.4, z - Math.sign(z) * 1), 0xfff3c4, LAMP);
  }
  root.add(part(join(list), 0xffffff));
  finish(root, { receive: true, shade: 0.6, cell: 3 });
  const flare = new THREE.Mesh(
    new THREE.ConeGeometry(5, 18, 14).translate(0, 9, 0),
    new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  flare.position.set(105, deckY + 40, -105);
  flare.userData.noOutline = true;
  root.add(flare);
  return { root, flare };
}

// ---------------------------------------------------------------------------
// Shipwreck

/** ShipWreck.ls: a rusting freighter run aground, listing, its mast and bow broken. Bow at +x, deck at y 26. */
export function buildShipWreck(): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const rand = rng(77);
  const old = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: object = SATIN) => list.push(weather(T(g, color, look), rand() * 9, 0.22, 0.3));
  const spec: HullSpec = {
    stations: [
      { x: -150, beam: 24, deck: 31, keel: -16, flare: 0.8 },
      { x: -118, beam: 29, deck: 28.5, keel: -30, flare: 0.92 },
      { x: -50, beam: 30, deck: 26.5, keel: -32, flare: 0.96 },
      { x: 50, beam: 30, deck: 26.5, keel: -32, flare: 0.94 },
      { x: 108, beam: 23, deck: 31, keel: -30, flare: 0.62 },
      { x: 158, beam: 0.8, deck: 42, keel: -14, flare: 0.1 },
    ],
    around: 14,
    along: 56,
    bands: [
      { color: 0x8d3f2c, to: 0.5 },
      { color: 0xded6c4, to: 2.6 },
      { color: 0x3c5068, to: (x) => 20 + ease(90, 150, x) * 14 },
      { color: 0xd9cfba, to: 99 },
    ],
  };
  const hull = shade(shipHull(spec), (p, _n, o) => {
    // Rust: weeping down from the deck and creeping up from the waterline.
    const n = Math.sin(p.x * 0.21) + Math.sin(p.x * 0.53 + 1) * 0.7 + Math.sin(p.x * 0.09 + p.y * 0.2) * 0.8;
    const r = Math.max(0, Math.min(0.85, 0.28 * n + ease(14, -2, p.y) * 0.5 - 0.1));
    o.setRGB(1, 1, 1).lerp(new THREE.Color(1.5, 0.72, 0.42), r);
  });
  root.add(ink(part(hull, 0xffffff, { gloss: 0.1, tex: 'hull' }), 1));
  const line = deckLine(spec, 0.4, 0);
  const deck = shade(deckGeo(deckLine(spec, 1.6, -0.8), 14), (p, _n, o) => o.set(0x9a7350).multiplyScalar(0.86 + 0.1 * Math.sin(p.x * 0.7) + 0.08 * Math.sin(p.z * 2.1)));
  root.add(part(deck, 0xffffff, { tex: 'wood' }));
  for (const side of [line.port, line.starboard]) old(tube(side, 0.95, 60, 6), 0xd9cfba);
  // Bulwark forward, and torn railings along the sides.
  for (const side of [line.port, line.starboard]) {
    root.add(railing(side.slice(2, 11), { h: 6, gap: 8, bars: 2, r: 0.4, color: 0xbfae92 }));
    const torn = side.slice(12, 16).map(([x, y, z], i) => [x, y - (i === 2 ? 2 : 0), z + Math.sign(z) * (i === 2 ? 3 : 0)] as V3);
    root.add(railing(torn, { h: 6, gap: 9, bars: 2, r: 0.4, color: RUST }));
  }
  // Portholes, a gash in the side and plates peeled round it, the anchor and its hawse.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) old(new THREE.CylinderGeometry(2, 2, 1.2, 14).rotateX(Math.PI / 2).translate(-104 + k * 14, 15.5, s * 29.6), DARK, GLASS), old(torus(2.1, 0.5, 14, 6).translate(-104 + k * 14, 15.5, s * 30.1), 0xcfae7a, METAL);
    old(new THREE.CylinderGeometry(2.4, 2.4, 3, 12).rotateX(Math.PI / 2).translate(128, 24, s * 13), DARK);
    old(tube([[128, 23, s * 15], [128, 14, s * 14], [129, 8, s * 13]], 0.7, 10, 6), 0x5b4a40);
    old(plate([[-5, 0], [-3.6, -4], [0, -5.6], [3.6, -4], [5, 0], [3, -2], [1, -3], [1, 6], [-1, 6], [-1, -3], [-3, -2]], 1.6, 0.3).translate(129, 5, s * 13.4), 0x5b4a40, METAL);
  }
  const gash = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const r = i % 2 ? 1 : 0.72;
    return [Math.cos(a) * 15 * r, Math.sin(a) * 9.6 * r] as [number, number];
  });
  list.push(T(plate(gash, 1.6, 0.1).translate(26, 7, 29.6), 0x1b1a20));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    old(plate([[-3, 0], [3, 0], [0.6, 5.4]], 0.7, 0.1).applyMatrix4(place(26 + Math.cos(a) * 12.6, 7 + Math.sin(a) * 8, 30.4, 0.7, 0, a - Math.PI / 2)), i % 2 ? 0x8d4a30 : 0x4a5c70);
  }

  // Bridge aft: three stepped storeys with broken windows, a funnel and radar.
  const house = (x: number, y: number, w: number, h: number, d: number) => {
    root.add(ink(part(weather(block(w, h, d, 1, 8).translate(x, y + h / 2, 0), x + h, 0.2, 0.3), 0xe7dfce, { ...SATIN, tex: 'hull' }), 0.8));
    old(block(w + 2.6, 1.4, d + 2.6, 0.4).translate(x, y + h, 0), 0x7a4a34);
  };
  house(-117, 27, 46, 15, 48);
  house(-116, 42, 36, 13, 40);
  house(-112, 55, 26, 13, 44);
  const pane = (x: number, y: number, z: number, ry: number, w = 5, h = 5) => {
    const broken = rand() < 0.4;
    list.push(T(block(w + 1.2, h + 1.2, 0.8, 0.4).applyMatrix4(place(x, y, z, 0, ry)), 0x7d6e5e), T(block(w, h, 1.1, 0.1).applyMatrix4(place(x, y, z, 0, ry)), broken ? 0x17181f : 0x4c7f97, broken ? {} : GLASS));
  };
  for (let k = 0; k < 5; k++) pane(-98.8, 62.4, -17 + k * 8.5, Math.PI / 2, 6.4, 5.4);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) pane(-120 + k * 8.4, 62.4, s * 22.2, 0, 5.8, 5.4);
    for (let k = 0; k < 4; k++) pane(-129 + k * 8.6, 49, s * 20.2, 0, 4, 4);
    for (let k = 0; k < 5; k++) pane(-134 + k * 8.6, 35, s * 24.2, 0, 4, 4);
    // Wings of the bridge on struts.
    old(block(10, 1.4, 9, 0.4).translate(-106, 55, s * 26), 0x7a4a34);
    old(rodGeo([-106, 55, s * 29], [-106, 44, s * 21], 0.7, 6), 0xbfae92);
    root.add(railing([[-111, 55.6, s * 30], [-101, 55.6, s * 30], [-101, 55.6, s * 22]], { h: 5, gap: 5, bars: 2, r: 0.32, color: 0xd9cfba }));
  }
  for (let k = 0; k < 4; k++) pane(-93.8, 34.6, -16.5 + k * 11, Math.PI / 2, 4.4, 4.4);
  old(block(1, 9.6, 5.4, 0.3).translate(-93.8, 32.6, 0), 0x7a4a34);
  const funnel = banded(loft([0, 0.35, 0.7, 1].map((t) => Array.from({ length: 24 }, (_, j) => v3(-128 - t * 5 + Math.sin((j / 24) * Math.PI * 2) * (8.4 - t), 54 + t * 30, Math.cos((j / 24) * Math.PI * 2) * (6.2 - t * 0.6)))), { flip: true }), (p) => p.y, [64, 69, 78], (p, _f, o) => o.set(p.y < 64 ? 0xd9cfba : p.y < 69 ? 0xc4452f : p.y < 78 ? 0xd9cfba : DARK));
  root.add(ink(part(weather(funnel, 3, 0.25, 0.3), 0xffffff, { ...SATIN, tex: 'panel' }), 0.7));
  list.push(T(new THREE.CylinderGeometry(6.6, 6.6, 0.4, 24).scale(1.08, 1, 0.8).translate(-132.8, 83.2, 0), 0x17181f));
  old(rodGeo([-112, 68, 0], [-110, 82, 1], 0.8, 8), 0xcfc4ae);
  old(block(1.6, 1.6, 12, 0.4).rotateY(0.5).rotateX(0.24).translate(-110, 82.6, 1), 0xd9cfba);

  // Hatches: one closed, one with its covers slid off, one gaping.
  for (const [k, x] of [-40, 20, 80].entries()) {
    const w = 36;
    const d = k === 2 ? 26 : 34;
    for (const s of [-1, 1]) {
      old(block(w, 5, 2, 0.4).translate(x, 29.6, s * (d / 2)), 0x6f7d86);
      old(block(2, 5, d, 0.4).translate(x + s * (w / 2), 29.6, 0), 0x6f7d86);
    }
    list.push(T(new THREE.BoxGeometry(w - 2, 0.4, d - 2).translate(x, 28.4, 0), 0x15161c));
    for (let i = 0; i < 4; i++) {
      if (k === 1 && i > 1) continue;
      if (k === 2 && i > 0) continue;
      old(block(8.6, 1.8, d + 1, 0.4).translate(x - 13.2 + i * 8.8, 32.6, 0), i % 2 ? 0x9b5638 : 0xa86a46, { ...SATIN, tex: 'rust' });
    }
    if (k === 1) {
      old(block(8.6, 1.8, d + 1, 0.4).rotateX(0.5).rotateY(0.3).translate(x + 5, 30, 4), 0x9b5638);
      old(block(8.6, 1.8, d + 1, 0.4).rotateZ(-0.24).translate(x + 27, 31, -2), 0xa86a46);
    }
  }
  // Masts: the after one stands with its booms, the forward one has snapped and hangs over the side.
  old(lathe([[2.6, 0], [2.2, 20], [1.6, 52], [1, 54]], 12).translate(-9, 26, 0), 0xd9b25a);
  old(block(3, 2.4, 20, 0.6).translate(-9, 62, 0), 0xd9b25a);
  for (const s of [-1, 1]) {
    old(rodGeo([-9, 34, s * 2], [22, 58, s * 15], 0.9, 8), 0xd9b25a);
    old(rodGeo([-9, 34, s * 2], [-38, 56, s * 12], 0.9, 8), 0xd9b25a);
    for (const [x, y, z] of [[22, 58, 15], [-38, 56, 12]]) list.push(T(rodGeo([-9, 62, s * 9], [x, y, s * z], 0.2, 4), 0x3a3630));
    list.push(T(tube([[22, 58, s * 15], [24, 44, s * 16], [22, 36, s * 15]], 0.22, 8, 4), 0x3a3630));
    list.push(T(rodGeo([-9, 76, 0], [-60, 30, s * 26], 0.2, 4), 0x3a3630));
  }
  old(lathe([[2.4, 0], [2.1, 17]], 12).translate(50, 26, 0), 0xd9b25a);
  for (let i = 0; i < 5; i++) old(plate([[-0.8, 0], [0.8, 0], [0, 5]], 0.5, 0.05).applyMatrix4(place(50 + Math.sin(i * 1.26) * 1.9, 42.4, Math.cos(i * 1.26) * 1.9, 0, i * 1.26)), RUST);
  old(rodGeo([49, 42, 3], [58, 27, 47], 2, 10, 1), 0xd9b25a);
  old(rodGeo([45, 33, 22], [62, 38, 24], 0.8, 8), 0xd9b25a);
  list.push(T(tube([[57, 28, 44], [66, 20, 40], [74, 27, 30]], 0.24, 12, 4), 0x3a3630));
  // Winches, bollards and vents on the deck; the windlass on the forecastle.
  for (const x of [50, -9]) for (const s of [-1, 1]) old(new THREE.CylinderGeometry(2.4, 2.4, 5, 14).rotateX(Math.PI / 2).translate(x, 29.4, s * 9), RUST, METAL), old(block(5, 2, 7, 0.4).translate(x, 27.2, s * 9), 0x6f7d86);
  for (const [x, z] of [[-66, 22], [-66, -22], [104, 14], [104, -14], [116, 9], [116, -9]]) old(lathe([[1.6, 0], [1.6, 3.4], [2.4, 4], [2.4, 4.8], [0, 5]], 12).translate(x, x > 100 ? 30 : 26, z), 0x4b4f59, METAL);
  for (const [x, z] of [[-70, 12], [-70, -12]]) old(tube([[x, 25, z], [x, 34, z], [x + 1, 37, z], [x + 4.4, 37.6, z]], (t) => 1.7 + t * t * 1.5, 16, 12, { caps: false }), 0xd9cfba), list.push(T(new THREE.CylinderGeometry(2.8, 2.8, 0.3, 12).rotateZ(Math.PI / 2 - 0.1).translate(x + 4, 37.6, z), 0x17181f));
  old(new THREE.CylinderGeometry(3, 3, 14, 16).rotateX(Math.PI / 2).translate(126, 38, 0), RUST, METAL);
  old(block(8, 4, 9, 0.6).translate(126, 35.6, 0), 0x6f7d86);
  // Containers that broke loose, one of them open over the rail.
  const box = (m: THREE.Matrix4, c: number) => {
    const g: Geos = [T(block(26, 10.4, 10, 0.5), c, { ...PAINT, tex: 'panel' })];
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) g.push(T(block(1.1, 8.4, 0.6, 0.15).translate(-11.5 + i * 2.3, 0, s * 5.05), new THREE.Color(c).multiplyScalar(0.82), PAINT));
    for (const s of [-1, 1]) g.push(T(block(0.6, 8.6, 0.6, 0.1).translate(13.1, 0, s * 1.4), 0xd7dbe2, METAL), T(block(0.5, 9, 4.4, 0.1).translate(13, 0, s * 2.4), new THREE.Color(c).multiplyScalar(0.9), PAINT));
    for (const x of [-12.6, 12.6]) for (const y of [-4.8, 4.8]) for (const z of [-4.6, 4.6]) g.push(T(block(1.4, 1.4, 1.4, 0.2).translate(x, y, z), 0x5b4a40));
    list.push(weather(join(g), c % 7, 0.24, 0.4).applyMatrix4(m));
  };
  box(place(-40, 38.6, -6, 0, 0.06), 0xc4452f);
  box(place(-41, 38.6, 7, 0, -0.08), 0x3f78a4);
  box(place(-38, 47.8, 0, 0.12, 0.3, 0.05), 0xd9a63a);
  box(place(84, 34, 12, 0.2, 0.9, 0.18), 0x4f8f6a);
  // Seaweed and barnacles at the waterline, a lost lifebuoy.
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const x = -130 + i * 8.6;
    list.push(T(ball(1 + rand() * 1.6, 7, 5, [1.6, 0.8, 0.5]).translate(x, -1 + rand() * 4, s * (28.6 - ease(60, 108, x) * 11)), rand() < 0.5 ? 0x4f7a3a : 0x3f6433));
  }
  root.add(part(join(list), 0xffffff));
  // Aground: down by the stern and heeled to one side.
  const all = new THREE.Group();
  root.rotation.set(0, 0, 0);
  all.add(root);
  finish(root, { receive: true, shade: 0.62, cell: 3 });
  root.rotation.set(0.035, 0, 0.012);
  return all;
}

// ---------------------------------------------------------------------------
// Power plant

/** Cooling tower (COOLIN_1): a concrete hyperboloid on slanted legs, ribbed and stained, with a grated deck on top to stand on. */
export function buildCoolingTower(radius: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const k0 = 0.1;
  // The shell stands on its ring of legs; the ground is under y = 5 or so.
  const rad = (y: number) => {
    const t = y / height;
    const waist = 0.76;
    const a = 0.655;
    return radius * a * Math.sqrt(1 + ((t - waist) * (t - waist)) / 0.445) * (t > 0.96 ? 1 + (t - 0.96) * 0.5 : 1);
  };
  const foot = height * k0;
  const prof = Array.from({ length: 31 }, (_, i) => foot + ((height - foot) * i) / 30).map((y) => [rad(y), y] as [number, number]);
  const shell = lathe(prof, 72, 80);
  const pos = shell.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    // Slender ribs up the outside.
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    const f = 1 + 0.006 * Math.cos(a * 36);
    pos.setX(i, pos.getX(i) * f);
    pos.setZ(i, pos.getZ(i) * f);
  }
  const painted = banded(shell, (p) => p.y, [height * 0.8, height * 0.87, height * 0.935], (p, _f, o) => o.set(p.y > height * 0.935 ? RED : p.y > height * 0.87 ? 0xf6f0e2 : p.y > height * 0.8 ? RED : CONCRETE));
  shade(painted, (p, _n, o) => {
    const a = Math.atan2(p.x, p.z);
    const rib = 0.93 + 0.07 * Math.cos(a * 36);
    const stain = Math.max(0, Math.sin(a * 7 + 1) * 0.6 + Math.sin(a * 17) * 0.4) * ease(height * 0.35, height, p.y) * 0.24;
    const low = ease(height * 0.34, foot, p.y) * 0.16;
    o.setRGB(rib - stain - low, rib - stain * 1.05 - low, rib - stain * 1.2 - low * 1.2);
  });
  root.add(ink(part(painted, 0xffffff, { tex: 'bigConcrete' }), 1));
  for (const t of [0.34, 0.56]) list.push(T(hoop(rad(height * t) + 0.3, 0.8, 72, 6).translate(0, height * t, 0), CONCRETE_DARK));
  // Legs, the basin they stand in, and the dark packing seen between them.
  list.push(T(lathe([[radius + 4, -8], [radius + 4, 2.6], [radius + 3.2, 3.4], [radius + 1, 3.4], [radius + 0.8, 1]], 64), CONCRETE_DARK));
  list.push(T(new THREE.CylinderGeometry(radius * 0.9, radius * 0.94, foot + 1, 40, 1, true).translate(0, foot / 2, 0), 0x39424f));
  const n = 26;
  for (let i = 0; i < n; i++) {
    const p = (k: number, r: number, y: number): V3 => [Math.sin((k / n) * Math.PI * 2) * r, y, Math.cos((k / n) * Math.PI * 2) * r];
    for (const s of [-0.5, 0.5]) list.push(T(rodGeo(p(i + 0.5 + s, radius + 0.4, 0), p(i + 0.5, rad(foot), foot + 1.6), 1.5, 8, 1.3), CONCRETE));
  }
  list.push(T(hoop(rad(foot), 1.9, 72, 8).translate(0, foot + 0.6, 0), CONCRETE_DARK));
  // Grated deck across the mouth, a little below the lip, with a rail to stand behind.
  const rt = rad(height);
  const top = height;
  list.push(T(new THREE.CylinderGeometry(rt - 1, rt - 1, 2, 48).translate(0, top - 1, 0), STEEL_DARK, SATIN));
  for (let i = -6; i <= 6; i++) {
    const x = i * 5;
    const half = Math.sqrt(Math.max(0, (rt - 3) ** 2 - x * x));
    list.push(T(new THREE.BoxGeometry(0.9, 0.3, half * 2).translate(x, top + 0.05, 0), 0x7d8798), T(new THREE.BoxGeometry(half * 2, 0.3, 0.9).translate(0, top + 0.08, x), 0x7d8798));
  }
  list.push(T(new THREE.RingGeometry(rt * 0.3, rt * 0.3 + 1.6, 40).rotateX(-Math.PI / 2).translate(0, top + 0.3, 0), YELLOW));
  list.push(T(lathe([[rt - 1.4, top - 1], [rt - 1.4, top + 0.5], [rt + 0.9, top + 0.5], [rt + 0.9, top - 2]], 64), 0xf6f0e2));
  root.add(railing(Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * Math.PI * 2) * (rt - 0.4), top + 0.4, Math.sin((i / 28) * Math.PI * 2) * (rt - 0.4)] as V3), { h: 7, gap: 9, bars: 3, r: 0.36, color: YELLOW, closed: true }));
  for (let i = 0; i < 4; i++) {
    const a = 0.8 + (i * Math.PI) / 2;
    list.push(T(rodGeo([Math.sin(a) * rt, top, Math.cos(a) * rt], [Math.sin(a) * rt, top + 11, Math.cos(a) * rt], 0.5, 6), STEEL_DARK), T(ball(1.4, 12, 8).translate(Math.sin(a) * rt, top + 11.6, Math.cos(a) * rt), 0xff4a3a, LAMP));
  }
  // Caged ladder up the side facing the sea (+z), following the curve of the shell.
  for (const s of [-1, 1]) list.push(T(tube(Array.from({ length: 14 }, (_, i) => {
    const y = 2 + ((height + 3) * i) / 13;
    return [s * 2.4, y, (y < foot ? radius + 2 - (y / foot) * (radius + 2 - rad(foot)) : rad(Math.min(height, y))) + 2.4] as V3;
  }), 0.45, 40, 6), STEEL_DARK, METAL));
  for (let y = 4; y < height + 2; y += 3) list.push(T(new THREE.BoxGeometry(4.8, 0.5, 0.5).translate(0, y, (y < foot ? radius + 2 - (y / foot) * (radius + 2 - rad(foot)) : rad(Math.min(height, y))) + 2.4), STEEL_DARK, METAL));
  for (let y = 24; y < height; y += 7.5) list.push(T(torus(3.2, 0.24, 12, 5, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, y, rad(y) + 2.4), YELLOW));
  // Feed pipes into the foot.
  for (const s of [-1, 1]) {
    list.push(T(tube([[s * 14, 8, radius - 6], [s * 14, 8, radius + 8], [s * 14, 4, radius + 12], [s * 14, -6, radius + 12]], 3.4, 16, 14, { caps: false }), 0x4f93a4, PAINT));
    list.push(T(hoop(3.7, 0.8, 16, 6).rotateX(Math.PI / 2).translate(s * 14, 8, radius + 5), STEEL_DARK, METAL));
  }
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.5, cell: 3, floor: 0 });
}

/** Trefoil drawn on a canvas at (x, y). */
function trefoil(g: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string, paper: string): void {
  g.fillStyle = ink;
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, a - Math.PI / 6, a + Math.PI / 6);
    g.closePath();
    g.fill();
  }
  g.fillStyle = paper;
  g.beginPath();
  g.arc(x, y, r * 0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = ink;
  g.beginPath();
  g.arc(x, y, r * 0.2, 0, Math.PI * 2);
  g.fill();
}

/** Trefoil as a solid badge: three blades and a hub, facing +z, radius `r`. */
function trefoilGeo(r: number, depth: number): Geos {
  const out: Geos = [T(new THREE.CylinderGeometry(r * 1.32, r * 1.32, depth, 26).rotateX(Math.PI / 2), 0xffc72a, PAINT), T(new THREE.CylinderGeometry(r * 0.2, r * 0.2, depth + 0.5, 14).rotateX(Math.PI / 2), DARK)];
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Shape();
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    s.absarc(0, 0, r, a - Math.PI / 6, a + Math.PI / 6, false);
    s.absarc(0, 0, r * 0.32, a + Math.PI / 6, a - Math.PI / 6, true);
    out.push(T(plate(s, depth + 0.4, 0.05, 8), DARK));
  }
  return out;
}

/** Reactor building (NUCLEA_1): a turbine hall under a great white dome with ribs, gantry and an annex. */
export function buildReactor(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const baseH = height * 0.42;
  root.add(ink(part(weather(block(hw * 2, baseH, hd * 2, 2, 8).translate(0, baseH / 2, 0), 2, 0.12), CONCRETE, { tex: 'concrete' }), 1));
  list.push(T(block(hw * 2 + 3, 7, hd * 2 + 3, 0.8, 14).translate(0, 1.5, 0), 0x8f8871));
  list.push(T(block(hw * 2 + 3, 4.4, hd * 2 + 3, 0.9, 14).translate(0, baseH - 1.4, 0), 0x2c7a82, SATIN), T(block(hw * 2 + 4, 1.2, hd * 2 + 4, 0.4, 14).translate(0, baseH + 1.2, 0), WHITE));
  const wall = (m: THREE.Matrix4, half: number, front: boolean) => {
    const w: Geos = [];
    const n = Math.round((half * 2) / 15);
    const bw = (half * 2) / n;
    for (let k = 0; k <= n; k++) w.push(T(block(3, baseH - 4, 3, 0.6).translate(-half + bw * k + (k === 0 ? 1.5 : k === n ? -1.5 : 0), baseH / 2, 0.6), 0xc6bda5));
    for (let k = 0; k < n; k++) {
      const x = -half + bw * (k + 0.5);
      const door = front && k === Math.floor(n / 2);
      if (door) {
        w.push(T(block(bw - 3, 22, 1.8, 0.5).translate(x, 11, 0.6), 0x596273, METAL), T(block(bw - 5.4, 19, 2.4, 0.4).translate(x, 10, 0.7), 0xe08a2a, PAINT));
        for (let i = 0; i < 4; i++) w.push(T(block(bw - 5, 0.8, 2.8, 0.2).translate(x, 4 + i * 4.6, 0.7), 0xb86a18, PAINT));
        put(trefoilGeo(3, 0.6), place(x, 28.4, 1.8), w);
      } else {
        w.push(T(block(bw - 5, 11, 1.2, 0.3).translate(x, baseH - 13, 0.2), WHITE), T(block(bw - 6.6, 9.4, 1.6, 0.1).translate(x, baseH - 13, 0.3), 0x3a7291, GLASS));
        for (let i = 1; i < 3; i++) w.push(T(block(0.5, 9.4, 2, 0.1).translate(x - (bw - 6.6) / 2 + ((bw - 6.6) * i) / 3, baseH - 13, 0.3), WHITE));
        for (let i = 0; i < 5; i++) w.push(T(block(bw - 6, 1, 1.2, 0.2).rotateX(0.5).translate(x, 9 + i * 2, 0.6), 0x8f9aa8, METAL));
      }
    }
    put(w, m, list);
  };
  wall(place(0, 0, hd), hw, true);
  wall(place(0, 0, -hd, 0, Math.PI), hw, false);
  wall(place(hw, 0, 0, 0, Math.PI / 2), hd, false);
  wall(place(-hw, 0, 0, 0, -Math.PI / 2), hd, false);

  // The dome: a drum, a band of windows, and a ribbed shell (scorched on one side in the original bitmap).
  const r = Math.min(hw, hd) * 0.92;
  const rise = height - baseH;
  const drum = 9;
  list.push(T(lathe([[r + 2.6, baseH], [r + 2.6, baseH + 2.6], [r + 0.8, baseH + 3.4], [r + 0.8, baseH + drum - 1], [r + 1.8, baseH + drum - 0.6], [r + 1.8, baseH + drum + 1.4], [r - 0.4, baseH + drum + 1.6]], 64), 0xdedace, SATIN));
  for (let i = 0; i < 24; i++) list.push(T(block(5.4, 3, 1.2, 0.4).applyMatrix4(place(Math.sin((i / 24) * Math.PI * 2) * (r + 0.6), baseH + 5.8, Math.cos((i / 24) * Math.PI * 2) * (r + 0.6), 0, (i / 24) * Math.PI * 2)), 0x3a7291, GLASS));
  const domeH = rise - drum;
  const shell = lathe(Array.from({ length: 19 }, (_, i) => [Math.cos((i / 18) * (Math.PI / 2)) * r, baseH + drum + Math.sin((i / 18) * (Math.PI / 2)) * domeH] as [number, number]), 64, 80);
  shade(shell, (p, _n, o) => {
    const a = Math.atan2(p.x, p.z);
    const d = Math.hypot(a - 0.7, (p.y - baseH - 26) * 0.035) + 0.08 * Math.sin(a * 23) + 0.05 * Math.sin(p.y * 0.9);
    o.set(0xfaf7ee).lerp(new THREE.Color(0x6a6461), ease(0.42, 0.1, d) * 0.7);
  });
  root.add(ink(part(shell, 0xffffff, { gloss: 0.3, tex: 'bigConcrete' }), 1));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + 0.1;
    list.push(T(tube(Array.from({ length: 9 }, (_, i) => {
      const e = (i / 8) * 1.42;
      return [Math.sin(a) * Math.cos(e) * (r + 0.2), baseH + drum + Math.sin(e) * (domeH + 0.2), Math.cos(a) * Math.cos(e) * (r + 0.2)] as V3;
    }), 0.7, 14, 6), 0xd3cfc2, SATIN));
  }
  for (const e of [0.42, 0.86]) list.push(T(hoop(Math.cos(e) * r + 0.3, 0.65, 64, 6).translate(0, baseH + drum + Math.sin(e) * domeH, 0), 0xd3cfc2, SATIN));
  // On the crown, below the roof height the game lands on: a cap with a flat ring to stand by.
  list.push(T(lathe([[11, height - 4], [11, height - 1.2], [10.4, height - 0.4], [0, height - 0.1]], 32), 0x2c7a82, SATIN), T(new THREE.RingGeometry(5.6, 7.4, 32).rotateX(-Math.PI / 2).translate(0, height + 0.1, 0), YELLOW));
  // Panels blown out of the dome, with the lattice showing.
  for (const [a, e, s] of [[0.62, 0.42, 7], [0.86, 0.5, 6], [0.7, 0.72, 5], [1.02, 0.34, 5]]) {
    const p = v3(Math.sin(a) * Math.cos(e) * r, baseH + drum + Math.sin(e) * domeH, Math.cos(a) * Math.cos(e) * r);
    const m = new THREE.Matrix4().lookAt(p, v3(0, baseH + drum - 6, 0), v3(0, 1, 0)).setPosition(p);
    const g = plate([[-0.55, -0.5], [0.1, -0.6], [0.6, -0.3], [0.5, 0.35], [0.1, 0.62], [-0.5, 0.42]].map(([x, y]) => [x * s, y * s] as [number, number]), 1.4, 0.1);
    list.push(T(g.applyMatrix4(m), 0x1d1e26));
  }
  // Annex with its vent stack; roof plant; pipes along the wall.
  const ah = baseH + 18;
  const ax = -hw + 10;
  const az = -hd + 14;
  root.add(ink(part(weather(block(26, ah, 22, 1.2, 8).translate(ax, ah / 2, az), 5, 0.12), 0xc6bda5, { tex: 'concrete' }), 0.8));
  list.push(T(block(28, 2, 24, 0.5).translate(ax, ah - 0.4, az), RED, PAINT));
  for (let i = 0; i < 3; i++) for (const y of [ah - 9, ah - 18]) list.push(T(block(5, 5.4, 1.2, 0.4).translate(ax - 7 + i * 7, y, az + 11), 0x3a7291, GLASS), T(block(1.2, 5.4, 5, 0.4).translate(ax - 13, y, az - 6 + i * 6), 0x3a7291, GLASS));
  list.push(T(banded(lathe([[3.4, ah], [2.8, ah + 26], [3.3, ah + 26.4], [3.3, ah + 29], [2.5, ah + 29]], 18).translate(ax - 6, 0, az - 4), (p) => p.y, []), WHITE, PAINT));
  for (const y of [12, 19]) list.push(T(new THREE.CylinderGeometry(3.12, 3.2, 3.4, 18).translate(ax - 6, ah + y, az - 4), RED, PAINT));
  for (const [x, z] of [[hw - 10, hd - 9], [hw - 10, -hd + 9], [-hw + 10, hd - 9]]) {
    list.push(T(block(12, 6, 10, 0.8).translate(x, baseH + 4, z), 0xdfe3ea, SATIN), T(new THREE.CylinderGeometry(3.6, 3.6, 0.8, 18).translate(x, baseH + 7.2, z), DARK, METAL));
    for (let k = 0; k < 3; k++) list.push(T(block(6.6, 0.4, 0.8, 0.1).rotateY(k * 1.05).translate(x, baseH + 7.6, z), 0x8d95a3));
  }
  for (const [dz, c] of [[0, 0x4f93a4], [5.4, 0xe08a2a]] as const) {
    list.push(T(tube([[hw + 4, -4, -14 + dz], [hw + 4, 16, -14 + dz], [hw + 4, 20, -10 + dz], [hw + 4, 20, 20 + dz], [hw + 4, 16, 24 + dz], [hw + 4, -4, 24 + dz]], 2.1, 40, 12, { caps: false }), c, PAINT));
    for (const z of [-4, 8]) list.push(T(hoop(2.5, 0.6, 14, 6).rotateX(Math.PI / 2).translate(hw + 4, 20, z + dz), STEEL_DARK, METAL));
  }
  root.add(railing([[-hw + 24, baseH + 1.6, -hd], [hw, baseH + 1.6, -hd], [hw, baseH + 1.6, hd], [-hw, baseH + 1.6, hd], [-hw, baseH + 1.6, -hd + 26]], { h: 5.6, gap: 9, bars: 2, r: 0.32, color: YELLOW }));
  root.add(ladder(hw - 24, 0, hd + 3.4, baseH + 7, 0, 4.4, STEEL_DARK));
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.55, cell: 2.6, floor: 0 });
}

/** Danger sign of the fuel rod test lab. */
function dangerTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffc72a';
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#d42a20';
  g.fillRect(0, 0, 512, 124);
  g.strokeStyle = '#23262f';
  g.lineWidth = 18;
  g.strokeRect(9, 9, 494, 494);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fffaf0';
  g.font = '900 92px "Trebuchet MS", Arial, sans-serif';
  g.fillText('DANGER', 256, 70, 440);
  trefoil(g, 256, 276, 128, '#23262f', '#ffc72a');
  g.fillStyle = '#23262f';
  g.font = '900 48px "Trebuchet MS", Arial, sans-serif';
  g.fillText('FUEL ROD TEST', 256, 456, 440);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Fuel rod test lab (NUCLEA_2): a panelled hall with a loading bay, a danger sign and two tall chimneys. */
export function buildRodLab(hw: number, hd: number, height: number, stacks: [number, number, number][]): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  root.add(ink(part(weather(block(hw * 2, height, hd * 2, 1.6, 8).translate(0, height / 2, 0), 1, 0.1), 0xeae5d8, { tex: 'corrugated' }), 1));
  // Wall cladding: vertical seams, a coloured skirt, a window band under the roof.
  const wall = (m: THREE.Matrix4, half: number, front: boolean) => {
    const w: Geos = [];
    for (let x = -half + 5; x < half - 2; x += 5) w.push(T(block(0.7, height - 12, 0.9, 0.2).translate(x, height / 2 + 2, 0), 0xd3ccba));
    const n = Math.floor((half * 2) / 11);
    for (let k = 0; k < n; k++) w.push(T(block(8.4, 7.4, 1, 0.4).translate((k - (n - 1) / 2) * 11, height - 13, 0.2), WHITE), T(block(7, 6, 1.4, 0.2).translate((k - (n - 1) / 2) * 11, height - 13, 0.3), k % 4 === 1 ? 0xffdf9a : 0x3a7291, k % 4 === 1 ? { gloss: 0.5, glow: 0.4 } : GLASS));
    if (!front) for (let k = 0; k < 2; k++) {
      const x = (k - 0.5) * half;
      w.push(T(block(14, 16, 1.6, 0.4).translate(x, height * 0.42, 0.4), 0x8f9aa8, METAL));
      for (let i = 0; i < 6; i++) w.push(T(block(12, 1.2, 1.6, 0.2).rotateX(0.5).translate(x, height * 0.42 - 6 + i * 2.4, 1.2), 0x5d6672, METAL));
    }
    put(w, m, list);
  };
  wall(place(0, 0, hd), hw, true);
  wall(place(0, 0, -hd, 0, Math.PI), hw, false);
  wall(place(hw, 0, 0, 0, Math.PI / 2), hd, false);
  wall(place(-hw, 0, 0, 0, -Math.PI / 2), hd, false);
  list.push(T(block(hw * 2 + 2.6, 9, hd * 2 + 2.6, 0.8, 14).translate(0, 3, 0), 0x8f8871));
  list.push(T(block(hw * 2 + 3, 5, hd * 2 + 3, 0.9, 14).translate(0, height - 2.4, 0), 0x2c7a82, SATIN), T(block(hw * 2 + 4, 1.2, hd * 2 + 4, 0.4, 14).translate(0, height + 0.2, 0), WHITE));
  list.push(T(new THREE.BoxGeometry(hw * 2 - 2, 0.6, hd * 2 - 2).translate(0, height + 0.2, 0), 0xb7b2a4, { tex: 'gravel' }));
  // Loading bay across the front with roller doors and striped bollards.
  const bz = hd * 0.5 + 6 + (hd + 10) / 2;
  list.push(T(block(hw * 2 + 8, 14, hd + 10, 1, 14).translate(0, 7, hd * 0.5 + 6), CONCRETE, { tex: 'concrete' }));
  list.push(T(block(hw * 2 + 10, 1.8, hd + 12, 0.5, 14).translate(0, 14.6, hd * 0.5 + 6), RED, PAINT));
  for (let k = 0; k < 4; k++) {
    const x = -36 + k * 24;
    list.push(T(block(17, 12, 1.6, 0.4).translate(x, 6.4, bz), 0x596273, METAL));
    for (let i = 0; i < 5; i++) list.push(T(block(14.6, 2, 2, 0.3).translate(x, 1.8 + i * 2.1, bz + 0.3), k === 2 ? 0xe08a2a : 0xdfe3ea, SATIN));
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) list.push(T(new THREE.CylinderGeometry(0.9, 0.9, 1.7, 10).translate(x + s * 9.6, 0.8 + i * 1.7, bz + 4), i % 2 ? DARK : YELLOW, PAINT));
  }
  const board = block(43, 43, 1.8, 0.6).translate(-8, height * 0.55, hd + 1.6);
  list.push(T(board, 0x596273, METAL));
  // Chimneys: tapered, banded, with catwalks and warning lamps.
  for (const [x, z, h] of stacks) {
    const top = height + h;
    const flue = banded(lathe([[9.4, height - 2], [9.4, height + 3], [8.4, height + 5], [6.4, top - 5], [7.4, top - 4], [7.4, top - 0.4], [6.8, top], [5.4, top], [5.2, top - 4]], 30), (p) => p.y, [height + 5, top - 32, top - 24, top - 16, top - 8], (p, _f, o) => {
      const y = top - p.y;
      o.set(p.y < height + 5 ? CONCRETE_DARK : y < 8 ? RED : y < 16 ? WHITE : y < 24 ? RED : y < 32 ? WHITE : CONCRETE);
    });
    root.add(ink(part(weather(flue.translate(x, 0, z), x, 0.12), 0xffffff, { ...SATIN, tex: 'brick' }), 0.9));
    list.push(T(new THREE.CylinderGeometry(5.6, 5.6, 0.6, 24).translate(x, top - 3, z), 0x17181f));
    const cy = height + h * 0.55;
    const cr = 8.4 - 2 * 0.52;
    list.push(T(lathe([[cr - 0.4, cy], [cr + 3.4, cy], [cr + 3.4, cy + 0.9], [cr - 0.4, cy + 0.9]], 28).translate(x, 0, z), STEEL_DARK, METAL));
    root.add(railing(Array.from({ length: 12 }, (_, i) => [x + Math.cos((i / 12) * Math.PI * 2) * (cr + 3), cy + 0.8, z + Math.sin((i / 12) * Math.PI * 2) * (cr + 3)] as V3), { h: 4.4, gap: 6, bars: 2, r: 0.26, color: YELLOW, closed: true }));
    for (let k = 0; k < 3; k++) list.push(T(ball(1, 10, 6).translate(x + Math.sin(k * 2.1) * 7.6, top - 1, z + Math.cos(k * 2.1) * 7.6), 0xff4a3a, LAMP));
    root.add(ladder(x, height + 2, z + 8.6, h - 6, 0, 3.6, STEEL_DARK));
  }
  // Roof plant and ducts, clear of where the workers wait.
  for (const [x, z] of [[hw - 12, -hd + 12], [hw - 12, hd - 12]]) {
    list.push(T(block(14, 7, 11, 0.9).translate(x, height + 4, z), 0xdfe3ea, SATIN), T(new THREE.CylinderGeometry(4, 4, 0.8, 18).translate(x, height + 7.8, z), DARK, METAL));
    for (let k = 0; k < 3; k++) list.push(T(block(7.4, 0.4, 0.9, 0.1).rotateY(k * 1.05).translate(x, height + 8.2, z), 0x8d95a3));
  }
  list.push(T(tube([[hw - 12, height + 4, -hd + 18], [hw - 12, height + 4, 0], [hw - 12, height + 4, hd - 18]], 2.6, 10, 12), 0xb8c0cc, METAL));
  root.add(railing([[-hw, height + 0.6, -hd], [hw, height + 0.6, -hd], [hw, height + 0.6, hd], [-hw, height + 0.6, hd]], { h: 6, gap: 9, bars: 2, r: 0.32, color: YELLOW, closed: true }));
  root.add(part(join(list), 0xffffff));
  finish(root, { receive: true, shade: 0.55, cell: 2.8, floor: 0 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new ModelMaterial({ map: dangerTexture() }));
  sign.position.set(-8, height * 0.55, hd + 2.7);
  sign.userData.noOutline = true;
  sign.receiveShadow = true;
  root.add(sign);
  return root;
}

/** Transformer (TRANSF_1): a finned steel tank with three porcelain bushings, a conservator and warning plates. */
export function buildTransformer(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const bodyH = height * 0.62;
  const TANK = 0x7f9c93;
  list.push(T(block(hw * 2 + 8, 5, hd * 2 + 10, 0.6).translate(0, 0.5, 0), CONCRETE_DARK));
  root.add(ink(part(block(hw * 2, bodyH - 3, hd * 2, 1.6, 9).translate(0, bodyH / 2 + 1.5, 0), TANK, { ...PAINT, tex: 'panel' }), 0.8));
  list.push(T(block(hw * 2 + 2.4, 2, hd * 2 + 2.4, 0.5).translate(0, bodyH - 1.4, 0), 0x5f7a72, PAINT));
  const bolts = Math.floor((hw * 2) / 6);
  for (let i = 0; i <= bolts; i++) for (const s of [-1, 1]) list.push(T(new THREE.CylinderGeometry(0.6, 0.6, 0.7, 6).translate(-hw + 1 + (i * (hw * 2 - 2)) / bolts, bodyH - 0.2, s * (hd + 0.4)), 0xcdd3dc, METAL));
  // Radiator banks front and back, on headers.
  for (const s of [-1, 1]) {
    for (const [cx, n] of [[-hw * 0.5, 6], [hw * 0.5, 6]]) {
      for (let i = 0; i < n; i++) list.push(T(block(1.3, bodyH * 0.74, 7, 0.45).translate(cx + (i - (n - 1) / 2) * 3.1, bodyH * 0.48, s * (hd + 4.4)), 0x6d8a81, PAINT));
      for (const y of [0.18, 0.78]) list.push(T(rodGeo([cx - 9.4, bodyH * y, s * (hd + 3.4)], [cx + 9.4, bodyH * y, s * (hd + 3.4)], 1.3, 10), 0x5f7a72, PAINT));
    }
    list.push(T(block(7, 9, 1.4, 0.4).translate(0, bodyH * 0.45, s * (hd + 0.6)), 0xdfe3ea, SATIN));
    // Lightning-bolt plate.
    list.push(T(plate([[-4.4, -3.4], [4.4, -3.4], [0, 4.4]], 0.8, 0.2).translate(0, bodyH * 0.76, s * (hd + 0.8)), 0xffc72a, PAINT));
    list.push(T(plate([[0.5, 2.6], [-1.2, 0], [-0.1, 0], [-0.7, -2.4], [1.2, 0.5], [0.1, 0.5]], 1.2, 0.05).translate(0, bodyH * 0.76 - 0.4, s * (hd + 0.9)), DARK));
  }
  // Bushings: a stack of glazed skirts, a cap and a corona ring; the busbar links them.
  const from = bodyH - 1;
  const skirts = 7;
  const prof: [number, number][] = [[4.6, 0], [4.6, 1.8], [2.4, 2.4]];
  const step = (height - bodyH - 7) / skirts;
  for (let k = 0; k < skirts; k++) {
    const y = 2.6 + k * step;
    const r = 4.2 - k * 0.24;
    prof.push([2, y], [r, y + step * 0.3], [r, y + step * 0.45], [1.9, y + step * 0.9]);
  }
  for (const x of [-hw * 0.65, 0, hw * 0.65]) {
    list.push(T(lathe(prof, 20, 40).translate(x, from, 0), 0xa9382c, { gloss: 0.75 }));
    list.push(T(lathe([[1.6, height - 6], [1.6, height - 1.4], [0.7, height - 1]], 12).translate(x, 0, 0), 0xdfe3ea, CHROME), T(hoop(2.7, 0.45, 18, 7).translate(x, height - 3, 0), 0xdfe3ea, CHROME), T(ball(1.8, 14, 10).translate(x, height, 0), 0xdfe3ea, CHROME));
  }
  for (const s of [-1, 1]) list.push(T(tube([[0, height, 0], [s * hw * 0.32, height - 3.4, 0], [s * hw * 0.65, height, 0]], 0.4, 12, 6), 0xd08a4a, METAL));
  // Conservator tank on brackets behind, control box, conduit.
  list.push(T(new THREE.CapsuleGeometry(3.4, hw * 1.1, 6, 16).rotateZ(Math.PI / 2).translate(0, bodyH + 6, -hd + 1), TANK, PAINT));
  for (const s of [-1, 1]) list.push(T(block(1.6, 5, 4, 0.3).translate(s * hw * 0.4, bodyH + 1.6, -hd + 1), 0x5f7a72, PAINT));
  list.push(T(block(3, 13, 8, 0.6).translate(hw + 1.6, 12, 0), 0xdfe3ea, SATIN), T(block(0.8, 2, 2, 0.3).translate(hw + 3.2, 14, 0), RED, PAINT), T(ball(0.7, 8, 6).translate(hw + 3.2, 17, 0), 0x6cff8a, LAMP));
  list.push(T(tube([[hw + 1.6, 18, 0], [hw + 1.6, bodyH - 4, 0], [hw - 2, bodyH + 2, 0], [hw * 0.65, bodyH + 1, 0]], 0.7, 14, 7), DARK));
  // Fence posts with yellow warning plates.
  for (const x of [-hw - 8, hw + 8]) {
    list.push(T(rodGeo([x, -3, hd + 8], [x, 18, hd + 8], 0.9, 8), STEEL_DARK, METAL), T(block(9, 7, 0.8, 0.5).translate(x, 15, hd + 9), 0xffc72a, PAINT));
    list.push(T(plate([[0.7, 2.7], [-1.6, -0.1], [-0.2, -0.1], [-0.9, -2.7], [1.6, 0.6], [0.2, 0.6]], 0.5, 0.05).translate(x, 15, hd + 9.5), DARK));
  }
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.55, cell: 1.6, floor: 0 });
}

/** Steam valve (STEAMV_1): a fat pipe junction coming out of the ground; the wheel is returned to turn it. */
export function buildSteamValve(hw: number, height: number): { root: THREE.Group; wheel: THREE.Group; nozzle: THREE.Vector3 } {
  const root = new THREE.Group();
  const list: Geos = [];
  const PIPE = 0x4f93a4;
  const FLANGE = 0x39687a;
  // The run of pipe, bending into the ground at both ends.
  root.add(ink(part(tube([[-hw - 4, -8, 0], [-hw - 3, 2, 0], [-hw + 3, 8, 0], [0, 8, 0], [hw - 3, 8, 0], [hw + 3, 2, 0], [hw + 4, -8, 0]], 6.6, 40, 20, { caps: false }), PIPE, PAINT), 0.7));
  root.add(ink(part(lathe([[9.6, 0], [9.6, 2], [8.4, 3], [8.4, height - 13], [9.4, height - 10], [9.4, height - 8]], 26), PIPE, PAINT), 0.7));
  const flange = (m: THREE.Matrix4, r: number, bolts: number) => {
    list.push(T(lathe([[r - 1, -1.8], [r, -1.6], [r, -0.25], [r - 0.6, 0], [r, 0.25], [r, 1.6], [r - 1, 1.8]], 26).applyMatrix4(m), FLANGE, PAINT));
    for (let k = 0; k < bolts; k++) list.push(T(new THREE.CylinderGeometry(0.75, 0.75, 4.6, 6).applyMatrix4(m.clone().multiply(place(Math.sin((k / bolts) * Math.PI * 2) * (r - 1.4), 0, Math.cos((k / bolts) * Math.PI * 2) * (r - 1.4)))), 0xcdd3dc, METAL));
  };
  for (const s of [-1, 1]) flange(place(s * hw * 0.72, 8, 0, 0, 0, Math.PI / 2), 9.6, 8);
  flange(place(0, height - 7, 0), 11.4, 10);
  list.push(T(lathe([[8.6, height - 5.4], [6, height - 3.4], [4.4, height - 1.6], [5, height - 1], [5, height], [3.6, height], [3.4, height - 3]], 22), FLANGE, PAINT));
  list.push(T(new THREE.CylinderGeometry(3.6, 3.6, 0.4, 18).translate(0, height - 2, 0), 0x17181f));
  for (const [y, c] of [[14, 0xffc72a], [17, DARK]] as const) list.push(T(new THREE.CylinderGeometry(8.55, 8.55, 2.4, 26).translate(0, y, 0), c, PAINT));
  // The valve's bonnet and spindle, a pressure gauge, a plinth.
  list.push(T(lathe([[5, 0], [5, 2.6], [3, 3.4], [2.4, 5], [1.1, 5.4], [1.1, 11.4]], 18).rotateX(Math.PI / 2).translate(0, height - 12, 7), FLANGE, PAINT));
  list.push(T(tube([[6, height - 6, 4], [10, height - 3, 7], [10, height + 1, 7]], 0.7, 10, 7), 0xd08a4a, METAL));
  list.push(T(new THREE.CylinderGeometry(3.4, 3.4, 1.8, 20).rotateX(Math.PI / 2).translate(10, height + 4, 7), 0xd9a63a, CHROME), T(new THREE.CylinderGeometry(2.8, 2.8, 0.4, 20).rotateX(Math.PI / 2).translate(10, height + 4, 7.9), WHITE), T(rodGeo([10, height + 4, 8.3], [11.6, height + 5.4, 8.3], 0.24, 4), RED));
  list.push(T(block(24, 5, 24, 0.8).translate(0, -0.6, 0), CONCRETE_DARK));
  for (const s of [-1, 1]) list.push(T(lathe([[9.4, -3], [9.4, 1.6], [8.4, 2.4], [6.8, 2.4]], 22).translate(s * (hw + 3.2), 0, 0), CONCRETE_DARK));
  root.add(part(join(list), 0xffffff));
  const wheel = new THREE.Group();
  wheel.position.set(0, height - 12, 17.4);
  const w: Geos = [T(torus(7.4, 1, 30, 9), 0xe23a2c, PAINT), T(lathe([[2.2, -1], [2.2, 1], [1.2, 1.4], [0, 1.5]], 14).rotateX(Math.PI / 2), 0xb3261b, PAINT)];
  for (let k = 0; k < 5; k++) w.push(T(tube([[0, 0, 0], [Math.cos(k * 1.257) * 3.8, Math.sin(k * 1.257) * 3.8, -0.8], [Math.cos(k * 1.257) * 7.2, Math.sin(k * 1.257) * 7.2, 0]], 0.75, 6, 6), 0xe23a2c, PAINT));
  wheel.add(ink(part(join(w), 0xffffff), 0.5));
  root.add(wheel);
  finish(root, { joints: [wheel], receive: true, shade: 0.55, cell: 1.4, floor: 0 });
  return { root, wheel, nozzle: new THREE.Vector3(0, height, 0) };
}

/** Fuel rod pods (FUELRO_4): two concrete wells with steel collars, side by side, round a walkway. */
export function buildRodPod(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  root.add(ink(part(weather(block(hw * 2, height + 6, hd * 2, 1.4, 8).translate(0, height / 2 - 3, 0), 4, 0.12), CONCRETE_DARK, { tex: 'concrete' }), 0.9));
  list.push(T(block(hw * 2 + 1.6, 1.8, hd * 2 + 1.6, 0.5).translate(0, height - 0.6, 0), WHITE));
  // Collars of the wells: a machined ring, a glowing lip and the dark water below.
  for (const x of [-hw * 0.5, hw * 0.5]) {
    const r = hd * 0.95;
    list.push(T(lathe([[r + 1.4, height - 0.5], [r + 1.4, height + 1], [r, height + 2], [r - 1.6, height + 2], [r - 2, height + 0.6]], 40), 0xc4cbd8, METAL).translate(x, 0, 0));
    list.push(T(new THREE.CylinderGeometry(r - 1.8, r - 1.8, 0.4, 36).translate(x, height + 0.4, 0), 0x1c3a3f, { gloss: 0.8 }));
    list.push(T(hoop(r - 3.4, 0.5, 36, 6).translate(x, height + 0.9, 0), 0xb8ff4a, { glow: 0.9 }));
    for (let k = 0; k < 12; k++) list.push(T(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 6).translate(x + Math.sin(k * 0.5236) * (r + 0.2), height + 1.9, Math.cos(k * 0.5236) * (r + 0.2)), 0x596273, METAL));
    // Cradle arms across the well, where the rods stand.
    for (const s of [-1, 1]) list.push(T(block(r * 2 - 2, 1.4, 1.8, 0.3).translate(x, height + 1.4, s * 5.4), 0xe08a2a, PAINT));
  }
  list.push(T(block(9, 1.4, 11, 0.4).translate(0, height + 0.8, 0), 0xe08a2a, PAINT));
  // Hazard stripes round the base, slanted; trefoil badges between them.
  const n = 14;
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const x = -hw + 5 + (i * (hw * 2 - 10)) / (n - 1);
      list.push(T(plate([[-3.4, -2.6], [0.4, -2.6], [3.4, 2.6], [-0.4, 2.6]], 0.8, 0.1).translate(x, 3.4, s * (hd + 0.3)), i % 2 ? DARK : 0xffc72a, PAINT));
    }
    for (const x of [-hw * 0.5, hw * 0.5]) put(trefoilGeo(3.4, 0.8), place(x, height * 0.62, s * (hd + 0.4), 0, s < 0 ? Math.PI : 0), list);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    list.push(T(rodGeo([sx * (hw - 2), height, sz * (hd - 2)], [sx * (hw - 2), height + 7, sz * (hd - 2)], 0.8, 8), 0x596273, METAL), T(ball(1.5, 12, 8).translate(sx * (hw - 2), height + 7.6, sz * (hd - 2)), 0xffb02a, LAMP));
  }
  list.push(T(block(6, 9, 5, 0.6).translate(-hw - 4, 4.5, 6), 0xdfe3ea, SATIN), T(block(0.6, 3, 3.4, 0.1).translate(-hw - 7.1, 6.4, 6), 0x5fd0ff, { glow: 0.7, gloss: 0.6 }));
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.55, cell: 1.8, floor: 0 });
}

/** A fuel rod (FUELRO_1): a caged glass tube with a lifting eye; the glowing core is a separate mesh. */
export function buildFuelRod(length: number): { root: THREE.Group; core: THREE.Mesh } {
  const root = new THREE.Group();
  const list: Geos = [];
  const top = length - 15;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    list.push(T(rodGeo([Math.sin(a) * 4.3, 1, Math.cos(a) * 4.3], [Math.sin(a) * 4.3, top, Math.cos(a) * 4.3], 0.62, 8), 0xc4cbd8, METAL));
  }
  for (let y = 9; y < top - 2; y += 10) list.push(T(hoop(4.4, 0.55, 20, 6).translate(0, y, 0), 0x596273, METAL));
  list.push(T(lathe([[0, -0.4], [3.6, -0.2], [4.8, 1], [4.8, 3.2], [4, 3.8], [0, 3.8]], 20), 0x596273, METAL));
  // Head: a steel cap with a hazard band and badges, and a swivel eye.
  const head = lathe([[4.2, top - 1], [5.2, top], [5.2, length - 5], [4, length - 3], [1.6, length - 2.4], [1.4, length - 1]], 24);
  root.add(ink(part(banded(head, (p) => p.y, [length - 13, length - 5.4], (p, _f, o) => o.set(p.y > length - 13 && p.y < length - 5.4 ? 0xffc72a : 0xc4cbd8)), 0xffffff, METAL), 0.4));
  for (let k = 0; k < 3; k++) put(trefoilGeo(1.9, 0.5), new THREE.Matrix4().makeRotationY(k * 2.094).multiply(place(0, length - 9.2, 5.2)), list);
  list.push(T(torus(2.4, 0.62, 18, 8).translate(0, length + 1, 0), 0xe08a2a, PAINT));
  root.add(part(join(list), 0xffffff));
  finish(root, { shade: 0.5, cell: 0.8 });
  const core = new THREE.Mesh(
    new THREE.CapsuleGeometry(3, top - 9, 5, 16),
    new THREE.MeshBasicMaterial({ color: 0xd8ff3a, transparent: true, opacity: 0.9 }),
  );
  core.position.y = top / 2 + 1.4;
  core.userData.noOutline = true;
  root.add(core);
  return { root, core };
}
