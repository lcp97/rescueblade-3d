import * as THREE from 'three';
import { ball, banded, block, CHROME, ease, finish, GLASS, hoop, ink, join, LAMP, lathe, latheX, METAL, PAINT, part, place, plate, rodGeo, shade, tinted, torus, tube } from '../kit';

/** Things that hang from the cable or fly about: treasure, fuel, tools, the weather balloon, the bazooka and its missile. */

const T = tinted;
const GOLD = 0xf6c544;
const IRON = 0x4d515e;
const DARK = 0x2a2d38;
const STEEL = 0xcdd3dc;

/** Pickups.ls #TREASURE: an iron-bound plank chest, its lid ajar on the gold inside. Base at y = 0. */
export function buildChest(): THREE.Group {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  const woods = [0x8a5528, 0x9c6431, 0x7e4c22];
  root.add(ink(part(block(13, 6.4, 8, 0.5).translate(0, 3.5, 0), 0x5e3717), 0.35));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) b.push(T(block(12.6, 1.95, 0.7, 0.22).translate(0, 1.45 + k * 2.08, s * 4), woods[k]));
    for (let k = 0; k < 3; k++) b.push(T(block(0.7, 1.95, 7.6, 0.22).translate(s * 6.5, 1.45 + k * 2.08, 0), woods[(k + 1) % 3]));
  }
  // The lid: five staves round a barrel vault, open by a hand's breadth.
  const lid: THREE.BufferGeometry[] = [];
  const R = 4.3;
  for (let k = 0; k < 7; k++) {
    const a = ((k + 0.5) / 7) * Math.PI;
    lid.push(T(block(13.2, 1.96, 0.8, 0.25).rotateX(-a).translate(0, Math.sin(a) * R * 0.86, Math.cos(a) * R + 0), woods[(k * 2) % 3]));
  }
  for (const s of [-1, 1]) {
    lid.push(T(plate(new THREE.Shape(Array.from({ length: 13 }, (_, i) => new THREE.Vector2(Math.cos((i / 12) * Math.PI) * 4.1, Math.sin((i / 12) * Math.PI) * 3.6))), 0.7, 0.15).rotateY(Math.PI / 2).translate(s * 6.2, 0, 0), woods[1]));
  }
  for (const x of [-4.5, 0, 4.5]) {
    const w = x ? 1.5 : 1.1;
    const arc = Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * 4.95, Math.sin((i / 8) * Math.PI) * 4.35] as [number, number]);
    const inner = [...arc].reverse().map(([a, y]) => [a * 0.88, y * 0.88] as [number, number]);
    lid.push(T(plate([...arc, ...inner], w, 0.12).rotateY(Math.PI / 2).translate(x, 0, 0), x ? GOLD : IRON, CHROME));
    if (x) for (const a of [0.6, 1.57, 2.54]) lid.push(T(ball(0.36, 8, 6).translate(x, Math.sin(a) * 4.4, Math.cos(a) * 5), 0xfff0a8, CHROME));
  }
  lid.push(T(block(2.6, 2.6, 0.7, 0.3).translate(0, -0.2, 4.95), GOLD, CHROME));
  const open = place(0, 7.1, -4.2, -0.34).multiply(place(0, 0, 4.2));
  b.push(join(lid).applyMatrix4(open));
  // Gold bands, iron corners, studs, rings on the ends, and a lock plate.
  for (const x of [-4.5, 4.5]) {
    b.push(T(block(1.5, 6.8, 9.4, 0.25).translate(x, 3.5, 0), GOLD, CHROME));
    for (const y of [1.2, 3.5, 5.8]) for (const s of [-1, 1]) b.push(T(ball(0.36, 8, 6).translate(x, y, s * 4.75), 0xfff0a8, CHROME));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) for (const y of [0.9, 6.1]) b.push(T(block(1.9, 1.8, 1.9, 0.3).translate(sx * 6.2, y, sz * 3.7), IRON, METAL));
    b.push(T(torus(1.2, 0.26, 14, 6).rotateY(Math.PI / 2).translate(sx * 7.2, 3.4, 0), GOLD, CHROME), T(block(0.5, 1, 1.6, 0.2).translate(sx * 6.9, 4.7, 0), IRON, METAL));
  }
  b.push(T(block(2.8, 2.8, 0.6, 0.3).translate(0, 5.1, 4.55), GOLD, CHROME), T(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10).rotateX(Math.PI / 2).translate(0, 5.4, 4.95), DARK), T(block(0.4, 1.1, 0.3, 0.05).translate(0, 4.7, 4.95), DARK));
  // The treasure: a heap of coins, a few gems and a string of pearls over the edge.
  b.push(T(ball(5, 18, 8, [1.14, 0.42, 0.68]).translate(0, 6.3, 0.4), 0xe9a92a, CHROME));
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i / 34);
    const x = Math.cos(a) * r * 5.4;
    const z = Math.sin(a) * r * 3.2 + 0.4;
    b.push(T(new THREE.CylinderGeometry(0.78, 0.78, 0.24, 12).rotateX(Math.sin(i * 7) * 0.8).rotateZ(Math.cos(i * 5) * 0.8).translate(x, 6.5 + 2 * Math.sqrt(Math.max(0, 1 - r * r)), z), i % 4 ? GOLD : 0xffe08a, CHROME));
  }
  for (const [c, x, z] of [[0xe8263f, 2.2, 3], [0x2fae6a, -2, 2.8], [0x3f7be8, 0.2, 3.3]] as const) b.push(T(new THREE.OctahedronGeometry(0.9, 0).translate(x, 7.9, z), c, GLASS));
  for (let i = 0; i < 9; i++) b.push(T(ball(0.34, 8, 6).translate(3.2 + i * 0.12, 7.6 - Math.max(0, i - 3) * 0.55, 3 + Math.min(3, i) * 0.62), 0xfdf6ee, { gloss: 0.8 }));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.6, cell: 0.45 });
}

/** Pickups.ls #FUEL: a pressed-steel jerrycan with its cross, three handles and a sprung cap. Base at y = 0. */
export function buildFuelCan(): THREE.Group {
  const root = new THREE.Group();
  const RED = 0xe0302c;
  const DEEP = 0xb32020;
  const s = new THREE.Shape();
  s.moveTo(-3.6, 0);
  s.lineTo(3.6, 0);
  s.quadraticCurveTo(4.6, 0, 4.6, 1);
  s.lineTo(4.6, 9.4);
  s.quadraticCurveTo(4.5, 10.4, 3.8, 11);
  s.lineTo(2.6, 11.9);
  s.lineTo(-3.4, 11.9);
  s.quadraticCurveTo(-4.6, 11.8, -4.6, 10.6);
  s.lineTo(-4.6, 1);
  s.quadraticCurveTo(-4.6, 0, -3.6, 0);
  root.add(ink(part(plate(s, 4.8, 0.6, 5), RED, PAINT), 0.35));
  const b: THREE.BufferGeometry[] = [];
  // The seam round the middle, and the pressed cross with a drop of fuel.
  b.push(T(plate(s, 0.5, 0.05, 5).scale(1.045, 1.03, 1).translate(0, -0.18, 0), DEEP, PAINT));
  for (const k of [-1, 1]) {
    const z = k * 2.5;
    for (const r of [0.74, -0.74]) b.push(T(block(9.4, 0.95, 0.6, 0.28).rotateZ(r).translate(0, 5.5, z), DEEP, PAINT));
    for (const [x, y, w, h] of [[0, 9.6, 7.2, 0.7], [0, 1.4, 7.2, 0.7], [-3.8, 5.5, 0.7, 8.2], [3.8, 5.5, 0.7, 8.2]]) b.push(T(block(w, h, 0.5, 0.2).translate(x, y, z), DEEP, PAINT));
    b.push(T(new THREE.CylinderGeometry(2.1, 2.1, 0.7, 22).rotateX(Math.PI / 2).translate(0, 5.5, k * 2.6), 0xffd23f, PAINT));
    const drop = new THREE.Shape();
    drop.moveTo(0, 1.4);
    drop.bezierCurveTo(0.3, 0.6, 0.95, 0.1, 0.95, -0.45);
    drop.absarc(0, -0.45, 0.95, 0, -Math.PI, true);
    drop.bezierCurveTo(-0.95, 0.1, -0.3, 0.6, 0, 1.4);
    b.push(T(plate(drop, 0.3, 0.05, 6).translate(0, 5.5, k * 3), DARK));
  }
  for (const z of [-1.4, 0, 1.4]) b.push(T(tube([[-3.4, 11.4, z], [-3.2, 13, z], [-2.4, 13.6, z], [-0.6, 13.6, z], [0.4, 13, z], [0.6, 11.4, z]], 0.42, 16, 7), RED, PAINT));
  b.push(T(lathe([[1.4, -0.6], [1.4, 0.9], [1.65, 1], [1.65, 1.9], [1.2, 2.3], [0, 2.35]], 16).rotateZ(-0.62).translate(3.3, 11.4, 0), GOLD, CHROME));
  b.push(T(tube([[2, 12, 0.9], [2.6, 13.5, 0.9], [3.9, 14, 0], [2.6, 13.5, -0.9], [2, 12, -0.9]], 0.2, 14, 5), STEEL, CHROME));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.5, cell: 0.4 });
}

/** Pickups.ls #TOOLS: a cantilever toolbox with its trays open and the tools standing in them. Base at y = 0. */
export function buildToolbox(): THREE.Group {
  const root = new THREE.Group();
  const BLUE = 0x2f73e0;
  const DEEP = 0x2459b4;
  const b: THREE.BufferGeometry[] = [];
  root.add(ink(part(block(13, 4.6, 6.4, 0.5).translate(0, 2.4, 0), BLUE, PAINT), 0.35));
  b.push(T(block(13.3, 0.7, 6.7, 0.25).translate(0, 0.5, 0), DEEP, PAINT), T(block(13.3, 0.6, 6.7, 0.25).translate(0, 4.6, 0), 0xffd23f, PAINT));
  // Two trays swung out on their arms.
  for (const s of [-1, 1]) {
    b.push(T(block(13, 2.1, 3.1, 0.4).translate(0, 6.1, s * 2.4), BLUE, PAINT));
    b.push(T(block(12, 0.6, 2.2, 0.1).translate(0, 7, s * 2.4), 0x1c2f55));
    b.push(T(block(13.2, 0.4, 3.3, 0.15).translate(0, 5.2, s * 2.4), DEEP, PAINT));
    for (const x of [-5.6, 5.6]) b.push(T(rodGeo([x, 3.4, s * 3.35], [x, 6.4, s * 4.05], 0.28, 6), STEEL, CHROME), T(ball(0.42, 8, 6).translate(x, 6.4, s * 4.05), GOLD, CHROME), T(ball(0.42, 8, 6).translate(x, 3.4, s * 3.35), GOLD, CHROME));
    b.push(T(block(5.4, 2, 0.4, 0.15).translate(0, 2.6, s * 3.25), 0xfbf6ea), T(block(4.4, 0.4, 0.5, 0.05).translate(0, 3, s * 3.3), 0xe0302c), T(block(4.4, 0.3, 0.5, 0.05).translate(0, 2.2, s * 3.3), DARK));
    b.push(T(block(1.4, 1.8, 0.6, 0.2).translate(-4.6, 4.2, s * 3.3), STEEL, CHROME), T(block(1.4, 1.8, 0.6, 0.2).translate(4.6, 4.2, s * 3.3), STEEL, CHROME));
  }
  // Handle on two posts, with a rubber grip.
  for (const x of [-5.2, 5.2]) b.push(T(block(0.8, 5.4, 0.8, 0.2).translate(x, 7.4, 0), STEEL, CHROME));
  b.push(T(rodGeo([-5.6, 10, 0], [5.6, 10, 0], 0.42, 10), STEEL, CHROME), T(new THREE.CapsuleGeometry(0.85, 5, 4, 12).rotateZ(Math.PI / 2).translate(0, 10, 0), DARK));
  // Spanner, screwdriver, hammer, pliers.
  b.push(T(rodGeo([-5, 6.4, 2.2], [-2.4, 9.8, 3], 0.4, 6), STEEL, CHROME), T(torus(0.9, 0.42, 14, 6, 4.6).rotateZ(-1.6).translate(-1.9, 10.4, 3.15), STEEL, CHROME));
  b.push(T(rodGeo([1.4, 6.6, 2.6], [2.4, 9.2, 2.8], 0.22, 6), STEEL, CHROME), T(rodGeo([2.4, 9.2, 2.8], [3.3, 11.8, 3], 0.62, 8, 0.75), 0xf28c28, PAINT));
  b.push(T(rodGeo([3, 6.4, -2.4], [4.4, 10.6, -2.8], 0.45, 8), 0xa06a38), T(block(3.4, 1.4, 1.3, 0.3).rotateZ(-0.3).translate(4.6, 11, -2.85), IRON, METAL));
  for (const s of [-1, 1]) b.push(T(tube([[-3.4 + s * 0.3, 6.4, -2.4], [-3.4 + s * 1, 8.2, -2.5], [-3.4 + s * 0.3, 9.8, -2.6]], 0.36, 8, 6), 0xe0302c, PAINT));
  b.push(T(rodGeo([-3.4, 9.6, -2.6], [-3.4, 11.2, -2.7], 0.5, 6, 0.24), STEEL, CHROME));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.6, cell: 0.4 });
}

/** Level 7 weather balloon (member 188, WEATHE_1): a striped blimp with fins, ropes and an instrument pod. */
export function buildWeatherBalloon(): THREE.Group {
  const root = new THREE.Group();
  const N = 44;
  const profile: [number, number][] = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    return [Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.62) * 12, 22 - t * 44];
  });
  const hull = lathe(profile.map(([r, y]) => [Math.max(0, r), y] as [number, number]), 48, 80).rotateZ(-Math.PI / 2);
  // Panels: the envelope bulges between its seams.
  const pos = hull.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getY(i));
    const k = 1 - 0.02 * Math.pow(Math.abs(Math.cos(a * 6)), 6);
    pos.setXYZ(i, pos.getX(i), pos.getY(i) * k, pos.getZ(i) * k);
  }
  const skin = banded(hull, (p) => p.x, [-19, -11, -7, 7, 11, 19], (p, _f, o) => {
    const x = Math.abs(p.x);
    o.set(x > 19 ? 0xe8463a : x > 11 ? 0xfdf8ee : x > 7 ? 0xe8463a : 0xfdf8ee);
  });
  root.add(ink(part(skin, 0xffffff, { gloss: 0.3, tex: 'canvas' }), 0.5));
  const b: THREE.BufferGeometry[] = [];
  // Inflated tail fins at the back (-x).
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const fin = new THREE.Shape();
    fin.moveTo(-11, 7);
    fin.bezierCurveTo(-15, 12, -19, 15.4, -23, 15.6);
    fin.quadraticCurveTo(-25, 13, -23, 10);
    fin.quadraticCurveTo(-21, 6, -20, 3);
    b.push(T(plate(fin, 1.7, 0.7, 10).applyMatrix4(place(0, 0, 0, a)), 0xe8463a, { gloss: 0.3 }));
  }
  b.push(T(ball(1.4, 12, 8).translate(22, 0, 0), GOLD, CHROME));
  // Badge: a cloud and a sun on each flank.
  for (const s of [-1, 1]) {
    const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.scale(1, 1, 0.3).applyMatrix4(place(x, y, s * (11.5 - Math.abs(y) * 0.12 + z)));
    b.push(T(at(ball(2.6, 18, 10), 2.2, 2.2, -0.2), 0xffc52e));
    for (const [x, y, r] of [[-2.4, -0.6, 2], [0.2, 0.2, 2.5], [2.6, -0.8, 1.9]]) b.push(T(at(ball(r, 16, 10), x, y, 0.2), 0x7fb8e6));
  }
  // Net of ropes down to a ring, and the instrument pod.
  b.push(T(hoop(3.2, 0.3, 20, 6).translate(0, -20, 0), IRON, METAL));
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * Math.PI * 2;
    const x = Math.cos(a) * 11;
    const z = Math.sin(a) * 7.4;
    b.push(T(tube([[x, -8.2, z], [x * 0.7, -14, z * 0.66], [Math.cos(a) * 3.2, -20, Math.sin(a) * 3.2]], 0.17, 6, 4), 0x6e6658));
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.78;
    b.push(T(rodGeo([Math.cos(a) * 3.2, -20, Math.sin(a) * 3.2], [Math.cos(a) * 2.6, -23.6, Math.sin(a) * 2.6], 0.17, 4), 0x6e6658));
  }
  b.push(T(block(8.4, 6.6, 6.4, 1.2, Infinity, 3).translate(0, -27, 0), 0xf28c28, PAINT), T(block(8.7, 1.2, 6.7, 0.4).translate(0, -27.4, 0), 0xfdf8ee, PAINT), T(block(8.8, 0.8, 6.8, 0.3).translate(0, -23.9, 0), IRON, METAL));
  for (const s of [-1, 1]) {
    b.push(T(new THREE.CylinderGeometry(1.5, 1.5, 0.5, 20).rotateX(Math.PI / 2).translate(-1.6, -25.4, s * 3.3), 0xfdf8ee), T(torus(1.5, 0.28, 20, 6).translate(-1.6, -25.4, s * 3.5), IRON, METAL), T(rodGeo([-1.6, -25.4, s * 3.7], [-0.8, -24.6, s * 3.7], 0.14, 4), 0xe0302c));
    b.push(T(new THREE.CylinderGeometry(1, 1, 0.5, 16).rotateX(Math.PI / 2).translate(2, -25.4, s * 3.3), 0x3a7291, GLASS));
    b.push(T(ball(0.4, 8, 6).translate(2, -29, s * 3.3), 0x6cff7a, LAMP), T(ball(0.4, 8, 6).translate(0.4, -29, s * 3.3), 0xffc52e, LAMP));
  }
  // Anemometer on an arm, aerial below.
  b.push(T(rodGeo([4, -27, 0], [8.4, -26, 0], 0.26, 6), STEEL, CHROME), T(rodGeo([8.4, -26, 0], [8.4, -23.4, 0], 0.24, 6), STEEL, CHROME));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094;
    b.push(T(rodGeo([8.4, -23.4, 0], [8.4 + Math.cos(a) * 1.9, -23.4, Math.sin(a) * 1.9], 0.12, 4), STEEL, CHROME), T(ball(0.62, 10, 6).translate(8.4 + Math.cos(a) * 2.1, -23.4, Math.sin(a) * 2.1), 0xe8463a, PAINT));
  }
  b.push(T(rodGeo([-2, -30, 0], [-2, -36, 0], 0.18, 5), DARK), T(ball(0.5, 8, 6).translate(-2, -36.2, 0), 0xff4a3a, LAMP));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.45, cell: 1.1 });
}

/** Bazooka missile, nose along +x, about 12 px long; the flame is a separate mesh behind it. */
export function buildMissile(): { root: THREE.Group; flame: THREE.Mesh } {
  const root = new THREE.Group();
  const b: THREE.BufferGeometry[] = [];
  b.push(T(latheX([[0.9, -6.4], [1.15, -5.6], [1.15, 2.4], [1.75, 3], [1.75, 4.8]], 18), 0xf3efe4, PAINT));
  b.push(T(latheX([[1.75, 4.6], [1.6, 5.6], [1.1, 6.8], [0.45, 7.6], [0, 7.75]], 18, 60), 0xe0302c, PAINT));
  b.push(T(latheX([[1.8, 3.2], [1.8, 4]], 18), DARK), T(latheX([[1.2, -4.8], [1.2, -4]], 18), 0xffc52e, PAINT));
  for (let k = 0; k < 4; k++) b.push(T(plate([[-6.2, 0.9], [-7.4, 3.2], [-5.4, 3.2], [-2.8, 1]], 0.34, 0.08).applyMatrix4(place(0, 0, 0, Math.PI / 4 + (k * Math.PI) / 2)), 0xe0302c, PAINT));
  b.push(T(latheX([[1.25, -7.4], [0.8, -6.2]], 14), IRON, METAL));
  root.add(ink(part(join(b), 0xffffff), 0.2));
  finish(root, { shade: 0 });
  const flame = new THREE.Mesh(
    shade(latheX([[0, -9], [0.7, -6], [1.5, -2], [1.2, 0], [0, 0.4]], 14, 80), (p, _n, o) => o.set(0xff5a1a).lerp(new THREE.Color(0xfff3b0), ease(-8, -1, p.x))),
    new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  flame.position.x = -7.2;
  flame.userData.noOutline = true;
  root.add(flame);
  return { root, flame };
}

/** Shoulder-held bazooka, muzzle along +x, 16 px long: tube, sight, grips and shoulder pad. */
export function buildBazooka(): THREE.Group {
  const root = new THREE.Group();
  const GREEN = 0x5c7440;
  const b: THREE.BufferGeometry[] = [];
  root.add(ink(part(latheX([[1.45, -8], [1.75, -7.8], [1.1, -5.6], [1.1, 5.2], [1.55, 5.6], [1.55, 7.8], [1.3, 8]], 18), GREEN, PAINT), 0.25));
  for (const [x, w] of [[-3.6, 0.8], [1.8, 0.8]]) b.push(T(latheX([[1.22, x], [1.22, x + w]], 18), 0xffc52e, PAINT));
  b.push(T(new THREE.CylinderGeometry(1.25, 1.25, 0.2, 18).rotateZ(Math.PI / 2).translate(7.9, 0, 0), 0x15161c), T(new THREE.CylinderGeometry(1.4, 1.4, 0.2, 18).rotateZ(Math.PI / 2).translate(-7.95, 0, 0), 0x15161c));
  b.push(T(block(0.9, 2.6, 0.9, 0.25).rotateZ(0.2).translate(1.2, -2.1, 0), DARK), T(block(0.9, 2.2, 0.9, 0.25).rotateZ(-0.1).translate(4, -1.9, 0), DARK), T(torus(0.6, 0.14, 12, 5, Math.PI).rotateZ(Math.PI).translate(2.3, -1.2, 0), DARK));
  b.push(T(block(3.4, 0.9, 2, 0.35).translate(-2.4, -1.4, 0), 0x3a3d33), T(block(2.4, 1, 0.8, 0.2).translate(1.8, 1.5, 0.7), DARK, METAL));
  b.push(T(latheX([[0.55, 0.4], [0.65, 0.5], [0.65, 3], [0.55, 3.1]], 12).translate(0, 2.1, 0.7), DARK, METAL), T(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 12).rotateZ(Math.PI / 2).translate(3.1, 2.1, 0.7), 0x5fb8e0, GLASS));
  root.add(part(join(b), 0xffffff));
  return finish(root, { shade: 0.4, cell: 0.4 });
}


/** Water nozzle under the belly (WaterNozzle.ls): a brass monitor on a swivel, its mouth 9 px down. */
export function buildNozzle(): THREE.Group {
  const root = new THREE.Group();
  root.add(
    part(
      join([
        T(ball(1.9, 14, 10), IRON, METAL),
        T(lathe([[1.1, -9.2], [1.5, -9], [1.5, -8.2], [1.05, -7.8], [1.3, -5], [1.9, -2.6], [1.9, -0.6]], 18), 0xe0b040, CHROME),
        T(hoop(1.95, 0.35, 18, 6).translate(0, -2.4, 0), 0xe0302c, PAINT),
        T(new THREE.CylinderGeometry(1, 1, 0.3, 14).translate(0, -8.95, 0), 0x17181f),
        ...[-1, 1].map((s) => T(tube([[s * 1.6, -1, 0], [s * 3, -2.4, 0], [s * 2.8, -4.6, 0], [s * 1.4, -5.4, 0]], 0.3, 10, 6), IRON, METAL)),
      ]),
      0xffffff,
    ),
  );
  return finish(root, { shade: 0 });
}
