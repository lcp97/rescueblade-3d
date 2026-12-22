import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, blob, block, CHROME, ease, finish, GLASS, hoop, ink, invert, join, LAMP, lathe, METAL, PAINT, part, place, railing, rodGeo, SATIN, shade, surfaced, tinted, torus, truss, tube, V3, weld } from '../kit';

/** Level 7 snow fields: the research hut, the leaning radio mast, the snowball and the drifts over the researchers. */

const T = tinted;
const SNOW = 0xf7faff;
const SNOW_BLUE = 0xb4cfee;
const ORANGE = 0xee6f33;
const TEAL = 0x2f8596;
const DARK = 0x2a2d38;
const STEEL = 0x98a2b1;

/** Snow colours: white where it faces the sky, blue in the folds and towards its foot. */
function snowy(geo: THREE.BufferGeometry, y0: number, y1: number): THREE.BufferGeometry {
  const white = new THREE.Color(SNOW);
  const blue = new THREE.Color(SNOW_BLUE);
  return surfaced(shade(geo, (p, n, o) => o.copy(blue).lerp(white, Math.min(1, 0.25 + 0.55 * ease(-0.5, 0.7, n.y) + 0.35 * ease(y0, y1, p.y)))), 'snow');
}

/** A quilt of snow lying on a roof: rolling on top, bulging over the eaves. */
function quilt(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  const g = block(w, h, d, h * 0.48, 4, 4);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const roll = Math.sin(x * 0.13 + seed) * 0.9 + Math.sin(z * 0.21 + x * 0.07 - seed) * 0.7;
    const edge = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    // The skirt sags by a different amount all the way round.
    const sag = ease(0.8, 1, edge) * (1.1 + Math.sin(x * 0.42 + z * 0.5 + seed) * 1.1);
    pos.setXYZ(i, x * (1 + 0.012 * Math.sin(z * 0.4 + seed)), y > 0 ? y + roll * (1 - ease(0.7, 1, edge) * 0.6) : y - sag, z * (1 + 0.02 * Math.sin(x * 0.27 - seed)));
  }
  return snowy(weld(g), -h, h * 0.3);
}

/** Research hut (SNOWCA_1): an orange and a teal cabin on skids under thick snow, icicles, a stove pipe and warm windows. */
export function buildSnowCabin(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const list: THREE.BufferGeometry[] = [];
  const rand = rng(31);
  const cabins = [
    { x: hw * 0.4, w: hw * 1.2, h: height - 1, d: hd * 2, c: ORANGE, dark: 0xc9531f },
    { x: -hw * 0.6, w: hw * 0.8 - 1, h: height * 0.9, d: hd * 2 - 3, c: TEAL, dark: 0x216472 },
  ];
  for (const { x, w, h, d, c, dark } of cabins) {
    root.add(ink(part(block(w, h - 4, d, 2.4, 9, 3).translate(x, 4 + (h - 4) / 2, 0), c, { ...PAINT, tex: 'panel' }), 0.9));
    // Pressed ribs, a white belt, corner posts, and the skids underneath.
    for (const s of [-1, 1]) {
      for (let k = 0; k < Math.floor(w / 4.4) - 1; k++) list.push(T(block(1.1, h - 10, 0.8, 0.3).translate(x - w / 2 + 4.6 + k * 4.4, 4 + (h - 4) / 2, (s * d) / 2), dark, PAINT));
      list.push(T(block(w - 3, 2.2, 0.9, 0.3).translate(x, 8.6, s * (d / 2 + 0.1)), 0xfdf7ea, PAINT));
      list.push(T(block(w + 5, 3, 3.4, 0.8).translate(x, 2, s * d * 0.3), 0x5d6672, METAL));
    }
    for (let k = 0; k < 4; k++) list.push(T(block(2.4, 5, d * 0.7, 0.4).translate(x - w * 0.36 + k * w * 0.24, 4, 0), 0x5d6672, METAL));
  }
  // Windows: rounded frames, warm light, snow on the sills.
  const window = (x: number, y: number, m: THREE.Matrix4, w = 9, h = 8.4) => {
    const g = [
      T(block(w + 2.6, h + 2.6, 1.6, 1.3, Infinity, 1), 0xfdf7ea, PAINT),
      T(block(w, h, 2, 0.8), 0xffce72, { gloss: 0.6, glow: 0.55 }),
      T(block(0.8, h, 2.4, 0.2), 0xfdf7ea),
      T(block(w, 0.8, 2.4, 0.2), 0xfdf7ea),
      snowy(ball(1, 14, 8, [w * 0.62, 1.5, 1.6]).translate(0, -h / 2 - 0.9, 1.2), -9, -4),
    ];
    for (const q of g) list.push(q.translate(x, y, 0).applyMatrix4(m));
  };
  const front = place(0, 0, hd + 0.2);
  const back = place(0, 0, -hd - 0.2, 0, Math.PI);
  for (const x of [hw * 0.1, hw * 0.42, hw * 0.75]) window(x, height * 0.55, front);
  for (const x of [-hw * 0.7, -hw * 0.2, hw * 0.4]) window(x, height * 0.55, back);
  window(0, height * 0.55, place(hw + 0.2, 0, 0, 0, Math.PI / 2), 12);
  // Door with a porthole, a lamp over it, a grated step and a rail; a sign beside it.
  const dx = -hw * 0.6;
  const dz = hd - 1.3;
  list.push(T(block(13, 22, 1.6, 1.4).translate(dx, 15.4, dz), 0xfdf7ea, PAINT), T(block(10.4, 19.4, 2, 1).translate(dx, 14.8, dz + 0.3), 0xd8342c, PAINT));
  list.push(T(new THREE.CylinderGeometry(2.6, 2.6, 0.8, 20).rotateX(Math.PI / 2).translate(dx, 19, dz + 1.3), 0xffce72, { gloss: 0.6, glow: 0.55 }), T(torus(2.7, 0.5, 20, 6).translate(dx, 19, dz + 1.5), 0xfdf7ea, PAINT));
  list.push(T(ball(0.8, 10, 8).translate(dx + 3.6, 13.6, dz + 1.8), 0xd9dee6, CHROME));
  list.push(T(ball(1.6, 12, 8).translate(dx, 28.6, dz + 2.4), 0xfff0b8, LAMP), T(lathe([[2.8, 0], [1.6, 2], [0.6, 2.4]], 16).translate(dx, 28.6, dz + 2.4), DARK, METAL));
  for (let k = 0; k < 2; k++) list.push(T(block(15 + k * 3, 1.6, 6 + k * 5, 0.4).translate(dx, 4.4 - k * 2.2, dz + 3.6 + k * 1.6), STEEL, METAL));
  for (const s of [-1, 1]) list.push(T(tube([[dx + s * 8, 3, dz + 9], [dx + s * 8, 12, dz + 8], [dx + s * 8, 14, dz + 5], [dx + s * 8, 14, dz + 1]], 0.55, 16, 6), 0xffc72a, PAINT));
  // Skis and poles leaning on the wall, a red sled, oil drums half in the snow.
  for (let k = 0; k < 2; k++) list.push(T(tube([[-hw * 0.24 + k * 2.6, 1, hd + 6], [-hw * 0.24 + k * 2.6, 20, hd + 1.6], [-hw * 0.24 + k * 2.6, 22.6, hd + 2.6]], 0.85, 14, 6, { squash: 0.35 }), 0xffc72a, PAINT));
  const sx = hw * 0.62;
  for (const s of [-1, 1]) list.push(T(tube([[sx - 9, 1.6, hd + 13 + s * 3], [sx + 6, 1.6, hd + 13 + s * 3], [sx + 10, 3, hd + 13 + s * 3], [sx + 10.6, 5.6, hd + 13 + s * 2.4]], 0.55, 18, 6), 0xc9833f, PAINT));
  for (let k = 0; k < 4; k++) list.push(T(block(3.4, 0.7, 8, 0.2).translate(sx - 7 + k * 4.2, 3.4, hd + 13), 0xd8342c, PAINT));
  list.push(T(block(8, 5, 6, 0.8).translate(sx - 2, 6.4, hd + 13), 0x6f8f4c), T(block(8.3, 0.9, 6.3, 0.2).translate(sx - 2, 6.4, hd + 13), 0xe9d9b0));
  for (const [x, z, c] of [[hw + 9, 9, 0x2f6fd0], [hw + 10, -1, 0xd8342c]] as const) {
    list.push(T(lathe([[0, 0], [4.2, 0], [4.4, 0.6], [4.2, 4], [4.4, 4.6], [4.2, 5.2], [4.2, 8.6], [4.4, 9.2], [4.2, 9.8], [4.2, 13], [0, 13]], 22).translate(x, 0, z), c, PAINT));
    list.push(snowy(ball(1, 14, 7, [4.3, 1.6, 4.3]).translate(x, 13, z), 10, 16));
  }
  // Snow: two quilts, drifts against the walls, a cap on the pipe.
  const roofs = cabins.map(({ x, w, h, d }, k) => quilt(w + 5, 8, d + 6, k * 3 + 1).translate(x, h + 1, 0));
  root.add(ink(part(join(roofs), 0xffffff, SATIN), 0.8));
  for (const [x, z, r, s] of [[hw * 0.9, hd + 3, 9, 1], [-hw - 3, -4, 11, 2], [hw * 0.1, -hd - 3, 12, 3], [hw + 4, -hd + 2, 10, 4], [-hw * 0.16, hd + 1.4, 6, 5]]) {
    list.push(snowy(blob(r, 2, 0.1, s, [1.5, 0.5, 0.9]).translate(x, 0, z), 0, 6));
  }
  // Icicles in a ragged row under the eaves.
  for (const { x, w, h, d } of cabins) for (const s of [-1, 1]) for (let k = 0; k < w / 3.2; k++) {
    if (rand() < 0.35) continue;
    const l = 2.4 + rand() * 5;
    list.push(T(new THREE.ConeGeometry(0.62, l, 6).rotateX(Math.PI).translate(x - w / 2 + 1.6 + k * 3.2 + rand(), h - 3 - l / 2, s * (d / 2 + 2.2)), 0xd3efff, GLASS));
  }
  // Stove pipe with its cowl, a whip aerial and a small dish on the roof.
  const px = -hw * 0.55;
  const pz = -hd * 0.3;
  list.push(T(lathe([[2.4, height - 4], [2.4, height + 13], [3, height + 13.4], [3, height + 14.6], [2, height + 14.8]], 18).translate(px, 0, pz), 0x4b515f, METAL), T(hoop(2.5, 0.5, 18, 6).translate(px, height + 7, pz), STEEL, CHROME));
  for (let k = 0; k < 3; k++) list.push(T(rodGeo([px + Math.sin(k * 2.1) * 2, height + 14, pz + Math.cos(k * 2.1) * 2], [px + Math.sin(k * 2.1) * 2, height + 17.6, pz + Math.cos(k * 2.1) * 2], 0.3, 5), 0x4b515f));
  list.push(T(new THREE.ConeGeometry(4, 2.4, 18).translate(px, height + 18.6, pz), 0x4b515f, METAL), snowy(ball(1, 12, 6, [3, 1.2, 3]).translate(px, height + 19.4, pz), height + 16, height + 21));
  list.push(T(rodGeo([hw * 0.86, height, -hd * 0.6], [hw * 0.86, height + 26, -hd * 0.6], 0.5, 7, 0.2), 0xe4e8ee, METAL), T(ball(0.9, 10, 6).translate(hw * 0.86, height + 26, -hd * 0.6), 0xff4a3a, LAMP));
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.5, cell: 1.9, floor: 0 });
}

/**
 * Radio mast (SNOWCO_1): a red and white lattice tower with dishes and
 * aerials, hinged at its foot. The returned `mast` rotates round z to lean.
 */
export function buildCommTower(height: number): { root: THREE.Group; mast: THREE.Group } {
  const root = new THREE.Group();
  const foot: THREE.BufferGeometry[] = [];
  foot.push(T(block(18, 6, 18, 1.4).translate(0, 2, 0), 0x8f95a0, { tex: 'concrete' }));
  for (const s of [-1, 1]) foot.push(T(block(13, 6, 1.6, 0.5).translate(0, 6, s * 4.6), 0x5d6672, METAL), T(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 14).rotateX(Math.PI / 2).translate(0, 6.6, s * 5.6), 0xcdd3dc, CHROME));
  for (const [x, z, r, k] of [[-9, 6, 6, 1], [9, 5, 7, 2], [6, -9, 6.4, 3], [-8, -8, 5.4, 4]]) foot.push(snowy(blob(r, 2, 0.1, k, [1.2, 0.55, 1.1]).translate(x, 0.6, z), 0, 5));
  root.add(part(join(foot), 0xffffff));
  const mast = new THREE.Group();
  mast.position.y = 4;
  const bands = 6;
  const w = (t: number) => 8.6 - 5 * t;
  for (let k = 0; k < bands; k++) {
    const c = k % 2 ? 0xfbf6ea : 0xe0382c;
    mast.add(truss([0, 3 + ((height - 3) * k) / bands, 0], [0, 3 + ((height - 3) * (k + 1)) / bands, 0], w(k / bands), w((k + 1) / bands), 3, 0.8 - k * 0.06, c, c, PAINT));
  }
  const m: THREE.BufferGeometry[] = [];
  m.push(T(block(10, 2.4, 10, 0.5).translate(0, 3, 0), 0x5d6672, METAL), T(new THREE.CylinderGeometry(1.6, 1.6, 10.6, 14).rotateX(Math.PI / 2).translate(0, 2.6, 0), 0x5d6672, METAL));
  // Dishes on brackets, drum antennas, a platform, whips and the lamp.
  const dish = (y: number, r: number, ry: number, off: number) => {
    const bowl = Array.from({ length: 8 }, (_, k) => [(r * k) / 7, r * 0.34 * (k / 7) ** 2] as [number, number]);
    const g = join([
      T(invert(lathe(bowl, 28)), 0xfbf8f0, SATIN),
      T(lathe(bowl.map(([a, b]) => [a, b - 0.4] as [number, number]), 28), 0xc4ccd8, SATIN),
      T(hoop(r, 0.42, 28, 6).translate(0, r * 0.34, 0), 0xe0382c, PAINT),
      T(lathe([[1.1, r * 0.8], [1.1, r * 0.95], [0.4, r * 1.1]], 12), 0xe0382c, PAINT),
      ...[0, 1, 2].map((k) => T(rodGeo([Math.sin(k * 2.09) * r * 0.92, r * 0.3, Math.cos(k * 2.09) * r * 0.92], [0, r * 0.88, 0], 0.22, 5), STEEL)),
      T(rodGeo([0, -off, 0], [0, 0, 0], 0.9, 8), 0x5d6672, METAL),
    ]);
    m.push(g.applyMatrix4(place(0, y, 0, 0, ry).multiply(place(0, 0, off, Math.PI / 2 - 0.12))));
  };
  dish(height * 0.72, 7.6, 0, 7);
  dish(height * 0.52, 5.4, 2.2, 6.6);
  dish(height * 0.84, 4.4, -1.9, 5);
  for (const [y, a] of [[height * 0.62, -0.9], [height * 0.42, 1.2]]) m.push(T(lathe([[0, -1.4], [2.6, -1.4], [3, -1], [3, 1], [2.6, 1.6], [0, 1.9]], 20).rotateX(Math.PI / 2).translate(0, 0, 6.6).applyMatrix4(place(0, y, 0, 0, a)), 0xe4e8ee, PAINT));
  const py = height * 0.92;
  m.push(T(lathe([[1, py], [5.6, py], [5.6, py + 0.8], [1, py + 0.8]], 20), 0x5d6672, METAL));
  mast.add(railing(Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2) * 5.2, py + 0.8, Math.sin((i / 8) * Math.PI * 2) * 5.2] as V3), { h: 4, gap: 5, bars: 2, r: 0.24, color: 0xffc72a, closed: true }));
  for (const [x, z, h] of [[2.6, 2.4, 12], [-2.8, 1.6, 9], [0.4, -3, 14]]) m.push(T(rodGeo([x, py, z], [x, py + h, z], 0.3, 6, 0.14), 0xe4e8ee, METAL));
  m.push(T(lathe([[1.8, height - 1], [1.8, height], [1.1, height + 0.6]], 14), DARK, METAL), T(ball(1.8, 16, 10).translate(0, height + 1.6, 0), 0xff3a2c, LAMP));
  // Ladder up one side, rime on the windward braces.
  for (const s of [-0.9, 0.9]) m.push(T(rodGeo([s, 4, -4.7], [s, height * 0.92, -2.2], 0.22, 5), STEEL, METAL));
  for (let y = 7; y < height * 0.9; y += 3) m.push(T(rodGeo([-0.9, y, -4.7 + (2.5 * y) / height], [0.9, y, -4.7 + (2.5 * y) / height], 0.18, 4), STEEL, METAL));
  mast.add(part(join(m), 0xffffff));
  root.add(mast);
  finish(root, { joints: [mast], receive: true, shade: 0.4, cell: 2 });
  return { root, mast };
}

/** Snow lump (SNOWLU_1) over a buried researcher, 26 px wide at the foot and 32 px high; scale y with how much is left. */
export function buildSnowLump(): THREE.Mesh {
  const g = lathe([[27.5, -2], [26, 0], [23.4, 2.4], [20.6, 6], [18.4, 10.4], [16.2, 15.6], [13.4, 21], [9.8, 26.4], [5.4, 30.4], [2.4, 31.8], [0, 32]], 56, 80);
  // Folds where the snow has slid, winding down from the top: how far each spot stands out.
  const fold = (x: number, y: number, z: number): number => {
    const a = Math.atan2(x, z);
    return 0.075 * Math.sin(a * 3 + y * 0.12) + 0.06 * Math.sin(a * 5 - y * 0.21 + 2) + 0.035 * Math.sin(a * 8 + y * 0.3 + 1);
  };
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const k = 1 + fold(x, y, z);
    pos.setXYZ(i, x * k, y, z * k);
  }
  const mound = shade(weld(g), (p, n, o) => {
    const hollow = ease(0.03, -0.11, fold(p.x, p.y, p.z)) * ease(32, 24, p.y);
    o.set(SNOW).lerp(new THREE.Color(SNOW_BLUE), Math.min(1, 0.75 * hollow + 0.55 * ease(16, 0, p.y) + 0.25 * ease(0.5, -0.1, n.y)));
  });
  // Clods stuck to its flanks, and others that have rolled down to its foot.
  const clod = (a: number, d: number, y: number, r: number, i: number) => blob(r, 3, 0.12, i + 1, [1.15, 0.8, 1]).translate(Math.sin(a) * d, y, Math.cos(a) * d);
  const clods = [0.4, 1.1, 1.5, 2.9, 3.3, 4.1, 5.4].map((a, i) => clod(a, 26 + (i % 2) * 5, 0.8, 2.2 + (i % 3) * 1.1, i));
  for (const [a, d, y, r] of [[0.2, 16.5, 15, 3], [2.1, 13.5, 20.5, 2.4], [3.8, 18.5, 10, 3.4], [5.1, 11, 25, 2.2]]) clods.push(clod(a, d, y, r, Math.round(y)));
  return part(join([mound, ...clods.map((c) => snowy(c, -2, 24))]), 0xffffff, { tex: 'snow' });
}

/** The snowball (SNOWBA_2): packed snow of radius 1 with clods, twigs and pebbles rolled into it; scaled to its size. */
export function buildSnowball(): THREE.Mesh {
  const rand = rng(77);
  const at = (r: number) => {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    return new THREE.Vector3(Math.cos(a) * s * r, u * r, Math.sin(a) * s * r);
  };
  const core = shade(blob(0.97, 5, 0.035, 4), (p, _n, o) => o.set(SNOW_BLUE).lerp(new THREE.Color(SNOW), ease(0.93, 1, p.length())));
  const list = [core];
  for (let i = 0; i < 16; i++) {
    const p = at(0.9);
    const r = 0.13 + rand() * 0.14;
    list.push(T(blob(r, 2, 0.12, i).translate(p.x, p.y, p.z), i % 3 ? SNOW : 0xe3eefb, { tex: 'snowball' }));
  }
  for (let i = 0; i < 7; i++) {
    const p = at(0.94);
    const q = p.clone().multiplyScalar(1.12).add(at(0.12));
    list.push(T(rodGeo(p, q, 0.018, 5, 0.01), 0x6b4a30));
  }
  for (let i = 0; i < 7; i++) {
    const p = at(0.96);
    list.push(T(ball(0.045 + rand() * 0.03, 8, 6).translate(p.x, p.y, p.z), 0x7d8594));
  }
  return part(join(list), 0xffffff, { ...SATIN, tex: 'snowball' });
}
