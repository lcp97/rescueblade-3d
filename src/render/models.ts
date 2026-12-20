import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../sim/island';
import { mergeRigid } from './merge';
import { addOutline, shadows, toon, toonDouble, toonUnique } from './toon';

/**
 * Cartoon models built in code from smooth primitives (lathes, tubes,
 * capsules, rounded boxes). Sizes are in original stage pixels, like the
 * simulation. Colours follow the original bitmaps (orange and white rescue
 * copter, red bell buoy, grey Rescue Control tower).
 */

const ORANGE = 0xf0642d;
const WHITE = 0xf7f3ea;
const DARK = 0x3a3d4a;
const WOOD = 0x9b6a3c;

function mesh(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.position.set(x, y, z);
  return m;
}

/** A smooth solid of revolution around the x axis from (x, radius) control points. */
function latheX(points: [number, number][], segments = 32, samples = 48): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([x, r]) => new THREE.Vector2(r, x)));
  const pts = curve.getSpacedPoints(samples).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, segments).rotateZ(-Math.PI / 2);
}

/** Solid of revolution around y from (radius, y) points. */
function latheY(points: [number, number][], segments = 24, samples = 24): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getSpacedPoints(samples).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, segments);
}

/** Cylinder between two points. */
function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, color: THREE.ColorRepresentation, segs = 8): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = mesh(new THREE.CylinderGeometry(radius, radius, len, segs), color);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}


export { buildCopter } from './copter';
import { buildPerson, Person } from './people';
export type { CopterModel } from './copter';

/** Red bell buoy, about 64 px tall like the original sprite. Waterline at y = 0. */
export function buildBuoy(): { root: THREE.Group; tilt: THREE.Group; lamp: THREE.Mesh } {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const RED = 0xd8262b;
  const float = mesh(latheY([[0, -7], [11, -7], [14.5, -3], [15, 2], [13, 6.5], [8, 8.5], [0, 8.5]], 32), RED);
  tilt.add(float);
  const band = mesh(new THREE.TorusGeometry(14.3, 1.6, 10, 40).rotateX(Math.PI / 2), WHITE, 0, 1.5, 0);
  tilt.add(band);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    tilt.add(rod(new THREE.Vector3(Math.cos(a) * 9, 7, Math.sin(a) * 9), new THREE.Vector3(Math.cos(a) * 4.5, 40, Math.sin(a) * 4.5), 1.1, RED));
  }
  tilt.add(mesh(new THREE.TorusGeometry(7.2, 1.1, 8, 32).rotateX(Math.PI / 2), RED, 0, 21, 0));
  tilt.add(mesh(new THREE.TorusGeometry(5, 1.1, 8, 28).rotateX(Math.PI / 2), RED, 0, 38, 0));
  const bell = mesh(latheY([[0, 0], [6.5, 0], [6, 1.5], [4, 5], [2.8, 8.5], [1.5, 10], [0, 10]], 24), 0xe8b93a, 0, 22, 0);
  tilt.add(bell);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.4, 20, 14), toonUnique(0xfff2a8));
  lamp.position.y = 43;
  tilt.add(lamp);
  tilt.add(mesh(new THREE.ConeGeometry(3.6, 3, 20), RED, 0, 47.5, 0));
  addOutline(float, 1);
  addOutline(bell, 0.7);
  shadows(root, true, false);
  mergeRigid(root, [tilt], [lamp]);
  return { root, tilt, lamp };
}

function padTexture(isBase: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a4f5c';
  g.fillRect(0, 0, 512, 512);
  const rand = rng(isBase ? 5 : 6);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = `rgba(255,255,255,${rand() * 0.05})`;
    g.fillRect(rand() * 512, rand() * 512, 3, 3);
  }
  g.strokeStyle = isBase ? '#f0642d' : '#ffd23f';
  g.lineWidth = 30;
  g.beginPath();
  g.arc(256, 256, 205, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = 'bold 300px Trebuchet MS, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('H', 256, 272);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface PadModel {
  root: THREE.Group;
  lights: THREE.Mesh[];
  /** Windsock pivot at the top of its pole (base pad only): yaw it into the wind, droop it when calm. */
  sock: THREE.Object3D | null;
}

/** Helipad: a low platform with an H decal and edge lights. Top at y = 0. */
export function buildHelipad(radius: number, isBase: boolean): PadModel {
  const root = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(radius, radius + 5, 8, 64), 0x9da3ad, 0, -4, 0);
  base.receiveShadow = true;
  root.add(base);
  root.add(mesh(new THREE.TorusGeometry(radius, 1.2, 8, 64).rotateX(Math.PI / 2), 0xc8ccd3, 0, 0, 0));
  const top = new THREE.Mesh(new THREE.CircleGeometry(radius - 1, 64), new THREE.MeshToonMaterial({ map: padTexture(isBase) }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.3;
  top.receiveShadow = true;
  root.add(top);
  const lights: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10), toonUnique(0xffd23f));
    l.position.set(Math.cos(a) * (radius + 2), 1.4, Math.sin(a) * (radius + 2));
    root.add(l);
    lights.push(l);
  }
  addOutline(base, 1);
  let sockPivot: THREE.Group | null = null;
  if (isBase) {
    root.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 32, 10), WHITE, radius + 10, 16, 0));
    sockPivot = new THREE.Group();
    sockPivot.position.set(radius + 10, 31, 0);
    // Cone along +x from the pivot, with red and white bands.
    const bands = [ORANGE, WHITE, ORANGE, WHITE, ORANGE];
    bands.forEach((c, i) => {
      const r0 = 3.8 - i * 0.4;
      const r1 = 3.8 - (i + 1) * 0.4;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 3.2, 16, 1, true).rotateZ(-Math.PI / 2), toonDouble(c));
      band.position.x = 1.6 + i * 3.2;
      sockPivot!.add(band);
    });
    root.add(sockPivot);
  }
  mergeRigid(root, sockPivot ? [sockPivot] : [], lights);
  return { root, lights, sock: sockPivot };
}

function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d8462b';
  g.beginPath();
  g.roundRect(4, 4, 504, 184, 22);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = 'bold 68px Trebuchet MS, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('RESCUE', 256, 84);
  g.fillText('CONTROL', 256, 160);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Oil drum with rolled hoops and a bung on the lid. */
export function buildBarrel(color: THREE.ColorRepresentation): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(latheY([[0, 0], [5, 0], [5.4, 0.6], [5.4, 11.4], [5, 12], [0, 12]], 24), color));
  for (const y of [0.8, 4, 8, 11.2]) g.add(mesh(new THREE.TorusGeometry(5.45, 0.35, 6, 24).rotateX(Math.PI / 2), color, 0, y, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.6, 10), 0x2a2d38, 2.4, 12.1, 0));
  return g;
}

/** Wooden crate: frame, planks with gaps, diagonal brace. */
export function buildCrate(size = 10): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(size * 0.94, size * 0.94, size * 0.94), 0x8a5a2b));
  const planks: number[][] = [];
  const h = size / 2;
  const n = 4;
  for (let k = 0; k < n; k++) {
    const y = -h + (size / n) * (k + 0.5);
    for (const [z, ry] of [
      [h - 0.3, 0],
      [-h + 0.3, 0],
    ] as const)
      planks.push([0, y, z, size - 0.4, size / n - 0.5, 0.6, ry]);
    for (const x of [h - 0.3, -h + 0.3]) planks.push([x, y, 0, 0.6, size / n - 0.5, size - 0.4, 0]);
  }
  planks.push([0, h - 0.3, 0, size - 0.4, 0.6, size - 0.4, 0]);
  g.add(boxes(planks, 0xc08a52));
  const frame: number[][] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) frame.push([sx * (h - 0.6), 0, sz * (h - 0.6), 1.6, size + 0.2, 1.6, 0]);
  g.add(boxes(frame, 0x9b6a3c));
  return g;
}

/** Rescue Control HQ (scenery 1 and 2 of the original map). Footprint 2*hw x 2*hd, origin on the ground. */
export function buildHQ(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const blockH = height - 30;
  const block = mesh(new RoundedBoxGeometry(hw * 2, blockH, hd * 2, 3, 3), 0xb3b5a8, 0, blockH / 2, 0);
  root.add(block);
  for (let i = 0; i < 2; i++) {
    const y = blockH * (0.35 + i * 0.33);
    root.add(mesh(new RoundedBoxGeometry(hw * 2 + 1.5, 8, hd * 2 + 1.5, 2, 1.5), 0x2e6b6f, 0, y, 0));
    root.add(mesh(new RoundedBoxGeometry(hw * 2 + 2.5, 2, hd * 2 + 2.5, 2, 0.8), 0x8a8d80, 0, y - 6, 0));
  }
  const tower = mesh(new RoundedBoxGeometry(44, 22, 36, 3, 3), 0xb3b5a8, -hw + 30, height - 19, 0);
  const band = mesh(new RoundedBoxGeometry(47, 9, 39, 3, 2), 0x3b8f96, -hw + 30, height - 15, 0);
  const roof = mesh(new RoundedBoxGeometry(52, 3, 44, 2, 1.2), 0x7d8076, -hw + 30, height - 7, 0);
  root.add(tower, band, roof);
  const dishGeo = new THREE.SphereGeometry(9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.4);
  for (const [x, z, rx] of [
    [18, -14, 0.9],
    [38, 16, -0.7],
  ] as const) {
    const d = mesh(dishGeo, WHITE, x, blockH + 6, z);
    d.rotation.x = rx;
    root.add(d, mesh(new THREE.CylinderGeometry(1.2, 1.6, 6, 8), 0x8a8d80, x, blockH + 2, z));
  }
  for (const [x, z, h] of [
    [-hw + 18, 10, 28],
    [-hw + 42, -10, 20],
    [hw - 12, -20, 24],
  ] as const) {
    root.add(mesh(new THREE.CylinderGeometry(0.7, 0.9, h, 8), 0xdfe3ea, x, height - 4 + h / 2, z));
    root.add(mesh(new THREE.SphereGeometry(1.6, 10, 8), 0xe8262b, x, height - 4 + h, z));
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(56, 21), new THREE.MeshToonMaterial({ map: signTexture(), transparent: true }));
  sign.position.set(16, blockH * 0.84, hd + 1.8);
  sign.userData.noOutline = true;
  root.add(sign);
  root.add(mesh(new RoundedBoxGeometry(14, 20, 2, 2, 0.8), 0x2a2d38, -20, 10, hd + 0.6));
  root.add(mesh(new THREE.CapsuleGeometry(9, 22, 8, 20).rotateZ(Math.PI / 2), WHITE, hw - 24, 9, hd + 16));
  [0xd8462b, 0x2f6fd0, 0xd8462b, 0xf0b429].forEach((c, i) => {
    const b = buildBarrel(c);
    b.position.set(hw + 10 + (i % 2) * 12, 0, -hd + 8 + Math.floor(i / 2) * 12);
    root.add(b);
  });
  for (const [x, z, s, r] of [
    [-hw - 10, hd - 6, 12, 0.2],
    [-hw - 12, hd - 20, 10, -0.3],
    [-hw - 11, hd - 13, 9, 0.5],
  ] as const) {
    const c = buildCrate(s);
    c.position.set(x, s / 2, z);
    c.rotation.y = r;
    root.add(c);
  }
  addOutline(block, 1.2);
  addOutline(tower, 1);
  hqDetails(root, hw, hd, blockH);
  shadows(root, true, true);
  mergeRigid(root);
  return root;
}

/** Merges boxes (x, y, z, w, h, d, rotY) into one mesh of one colour. */
function boxes(list: number[][], color: THREE.ColorRepresentation, round = 0): THREE.Mesh {
  const geos = list.map(([x, y, z, w, h, d, ry = 0]) => {
    const g = round > 0 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(round, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
    g.rotateY(ry);
    g.translate(x, y, z);
    return g.index ? g.toNonIndexed() : g;
  });
  for (const g of geos) {
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  return mesh(mergeGeometries(geos), color);
}

/** Windows, pilasters, entrance, roof railing and roof clutter for Rescue Control. */
function hqDetails(root: THREE.Group, hw: number, hd: number, blockH: number): void {
  const glass: number[][] = [];
  const frames: number[][] = [];
  const sills: number[][] = [];
  const rows = [blockH * 0.18, blockH * 0.52];
  // Long sides (±z) and short sides (±x), skipping the door and the sign.
  const faces: [number, number, number, number][] = [
    [0, hd + 0.4, hw * 2, 0],
    [0, -hd - 0.4, hw * 2, Math.PI],
    [hw + 0.4, 0, hd * 2, Math.PI / 2],
    [-hw - 0.4, 0, hd * 2, -Math.PI / 2],
  ];
  for (const [fx, fz, len, ry] of faces) {
    const n = Math.floor(len / 13);
    const ux = Math.cos(ry);
    const uz = -Math.sin(ry);
    for (const y of rows) {
      for (let k = 0; k < n; k++) {
        const along = (k - (n - 1) / 2) * 13;
        const x = fx + ux * along;
        const z = fz + uz * along;
        if (ry === 0 && y < blockH * 0.3 && x > -30 && x < -10) continue; // door
        if (ry === 0 && y > blockH * 0.45 && x > -14 && x < 46) continue; // sign
        frames.push([x, y, z, 8.4, 7.4, 1, ry]);
        glass.push([x - uz * 0.35, y + 0.3, z + ux * 0.35, 7, 6, 0.6, ry]);
        sills.push([x - uz * 0.5, y - 4, z + ux * 0.5, 9.4, 0.9, 1.6, ry]);
      }
    }
    // Pilasters at the corners of each window bay.
    for (let k = 0; k <= n; k += 2) {
      const along = (k - n / 2) * 13;
      sills.push([fx + ux * along, blockH / 2, fz + uz * along, 2.2, blockH, 1.4, ry]);
    }
  }
  root.add(boxes(frames, 0xe9ebe3), boxes(glass, 0x5d8fa8), boxes(sills, 0x9a9d90));
  // Entrance: glass double door, canopy on posts, steps.
  root.add(boxes([[-20, 9, hd + 1.2, 12, 17, 0.6]], 0x6fa3bd));
  root.add(boxes([[-20, 9, hd + 1.4, 0.6, 17, 0.8], [-20, 17.6, hd + 1.4, 13, 1, 0.8]], 0xe9ebe3));
  root.add(boxes([[-20, 21, hd + 7, 22, 1.6, 14]], 0x2e6b6f, 0.6));
  for (const sx of [-29, -11]) root.add(mesh(new THREE.CylinderGeometry(0.7, 0.7, 20, 8), 0xdfe3ea, sx, 11, hd + 13));
  root.add(boxes([[-20, 0.6, hd + 5, 18, 1.2, 8], [-20, 1.6, hd + 3, 16, 1.2, 4]], 0xc9c4b4));
  // Roof railing round the main block.
  const rail: number[][] = [];
  const top = blockH + 0.5;
  for (const [x0, z0, x1, z1] of [
    [-hw, -hd, hw, -hd],
    [hw, -hd, hw, hd],
    [hw, hd, -hw, hd],
    [-hw, hd, -hw, -hd],
  ]) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    rail.push([(x0 + x1) / 2, top + 5, (z0 + z1) / 2, len, 0.6, 0.6, ry]);
    rail.push([(x0 + x1) / 2, top + 2.5, (z0 + z1) / 2, len, 0.4, 0.4, ry]);
    for (let t = 0; t <= len; t += 8) {
      rail.push([x0 + ((x1 - x0) * t) / len, top + 2.7, z0 + ((z1 - z0) * t) / len, 0.6, 5.4, 0.6, 0]);
    }
  }
  root.add(boxes(rail, 0xdfe3ea));
  // Air conditioners and a solar array on the roof.
  root.add(boxes([[6, top + 2.5, 18, 10, 5, 8], [hw - 20, top + 2.5, -4, 8, 5, 8]], 0xc9ced6, 0.8));
  root.add(boxes([[6, top + 5.2, 18, 7, 0.4, 5], [hw - 20, top + 5.2, -4, 5, 0.4, 5]], 0x3a3d4a));
  const panelGeo: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.BoxGeometry(12, 0.6, 7).rotateX(-0.45).translate(hw - 18, top + 3.2, hd - 30 + k * 9);
    panelGeo.push(g);
  }
  const panels = mesh(mergeGeometries(panelGeo), 0x2a4f8f);
  root.add(panels);
  // Flagpole with a flag.
  root.add(mesh(new THREE.CylinderGeometry(0.6, 0.8, 46, 8), 0xdfe3ea, hw + 14, 23, hd + 10));
  const flag = mesh(new THREE.BoxGeometry(14, 9, 0.3), 0xe8262b, hw + 21, 40, hd + 10);
  root.add(flag);
  root.add(mesh(new THREE.BoxGeometry(14.2, 2.4, 0.4), WHITE, hw + 21, 40, hd + 10));
  root.add(mesh(new THREE.BoxGeometry(2.4, 9.2, 0.4), WHITE, hw + 21, 40, hd + 10));
}

/** Pushes a sphere's vertices in and out with smooth noise, for leafy, uneven shapes. */
function lumpy(geo: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const g = mergeVertices(geo.deleteAttribute('uv').deleteAttribute('normal'));
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 0.9 + seed) * Math.cos(v.y * 1.1 - seed * 0.7) * Math.sin(v.z * 0.8 + seed * 1.3) +
      0.5 * Math.sin(v.x * 2.3 - seed) * Math.sin(v.z * 2.1 + seed);
    v.multiplyScalar(1 + (n * amount) / v.length());
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A tapering, slightly ringed trunk along a curve. */
function trunk(curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number, rings: number, color: number): THREE.Mesh {
  const tubular = 28;
  const radial = 10;
  const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const c = curve.getPointAt(t);
    // Ringed bark: a sharp ridge at every ring.
    const ring = Math.abs(Math.sin(t * rings * Math.PI));
    const r = (r0 + (r1 - r0) * t) * (0.94 + 0.12 * Math.pow(ring, 0.35));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, toon(color));
}

/** A drooping palm frond: a curved strip with a V-shaped cross-section. */
function frondGeometry(length: number, width: number, droop: number): THREE.BufferGeometry {
  const segs = 30;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = s * length;
    const y = Math.sin(s * Math.PI * 0.55) * length * 0.28 - s * s * length * droop;
    // Feathery edge: long and short leaflets alternate, swept towards the tip.
    const leaflet = i % 2 === 0 ? 1 : 0.5;
    const w = Math.sin(Math.PI * Math.min(1, s * 1.08)) * width * (1 - s * 0.35) * (s > 0.06 ? leaflet * 1.25 : 1);
    const fold = w * 0.35;
    const sweep = i % 2 === 0 ? w * 0.45 : 0;
    pos.push(x + sweep, y - fold, -w, x, y, 0, x + sweep, y - fold, w);
    if (i < segs) {
      const a = i * 3;
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Palm tree with a curved, ringed trunk and drooping fronds. Origin at the base. */
export function buildPalm(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const lean = 6 + rand() * 6;
  const top = new THREE.Vector3(lean * 1.3, 48, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.2, 16, 0),
    new THREE.Vector3(lean * 0.7, 33, 0),
    top,
  ]);
  root.add(trunk(curve, 3.6, 2.1, 9, WOOD));
  const crown = new THREE.Group();
  crown.position.copy(top);
  const greens = [0x3fa34d, 0x4cb85a, 0x359446];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const geo = frondGeometry(24 + rand() * 6, 4.5, 0.55 + rand() * 0.2);
    const leaf = new THREE.Mesh(geo, toonDouble(greens[i % greens.length]));
    leaf.rotation.order = 'YZX';
    leaf.rotation.y = (i / n) * Math.PI * 2 + rand() * 0.3;
    leaf.rotation.z = (rand() - 0.5) * 0.4;
    crown.add(leaf);
  }
  const nut = toon(0x6b4423);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 1), nut);
    c.position.set(Math.cos(i * 2.1) * 2.4, -2.2, Math.sin(i * 2.1) * 2.4);
    crown.add(c);
  }
  root.add(crown);
  shadows(root, true, false);
  return root;
}

/**
 * A cargo ship run aground and listing (ShipWreck.ls): rusty hull with the
 * bow up, a broken mast, the bridge, railings and scattered crates. Keel
 * along x, about 300 px long; origin at the waterline, deck near y = 26.
 */
export function buildShipWreck(): THREE.Group {
  const root = new THREE.Group();
  const HULL = 0x7a2a22;
  const RUST = 0x9c5a2e;
  const DECKC = 0x5d5f63;
  // Hull: a lofted box, pointed at the bow (+x), square stern.
  const shape = new THREE.Shape();
  shape.moveTo(-150, -28);
  shape.lineTo(110, -28);
  shape.quadraticCurveTo(150, -20, 158, 0);
  shape.quadraticCurveTo(150, 20, 110, 28);
  shape.lineTo(-150, 28);
  shape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: 60, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 2 });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, -34, 0);
  root.add(mesh(hullGeo, HULL));
  // Rust streaks and the white boot line at the waterline.
  root.add(boxes([[-20, 2, 29.5, 250, 3, 1], [-20, 2, -29.5, 250, 3, 1]], WHITE));
  root.add(boxes([[-60, 14, 30, 6, 18, 1], [10, 12, 30, 5, 22, 1], [80, 15, 30, 4, 14, 1], [-110, 13, -30, 6, 20, 1], [40, 12, -30, 5, 16, 1]], RUST));
  // Deck with hatches.
  root.add(boxes([[0, 26.5, 0, 296, 1.2, 54]], DECKC));
  root.add(boxes([[-40, 29, 0, 40, 4, 34], [20, 29, 0, 40, 4, 34], [80, 29, 0, 34, 4, 30]], 0x2f6f5a, 1));
  // A torn-open hatch and a hole in the side, water rushing in.
  root.add(boxes([[20, 33, 10, 30, 1.5, 14]], 0x2f6f5a));
  root.add(mesh(new THREE.CircleGeometry(9, 14), 0x1d1a1a, 50, 8, 30.6));
  // Bridge at the stern.
  root.add(boxes([[-120, 42, 0, 34, 30, 46]], WHITE, 2));
  root.add(boxes([[-112, 52, 0, 20, 10, 48]], WHITE, 1));
  const wins: number[][] = [];
  for (let k = -2; k <= 2; k++) wins.push([-102.6, 52, k * 8, 0.8, 5, 6]);
  root.add(boxes(wins, 0x2b4f66));
  root.add(mesh(new THREE.CylinderGeometry(5, 6, 18, 12), 0x2a2d38, -130, 66, 0));
  root.add(boxes([[-130, 72, 0, 11, 3, 11]], 0xd8262b));
  // Broken foremast, leaning over.
  const mast = rod(new THREE.Vector3(100, 27, 0), new THREE.Vector3(118, 82, 14), 2.2, 0xb9bec7, 8);
  root.add(mast);
  root.add(rod(new THREE.Vector3(110, 58, 7), new THREE.Vector3(96, 66, -16), 1.2, 0xb9bec7, 6));
  // Railings.
  const rail: number[][] = [];
  for (let k = -7; k <= 6; k++) rail.push([k * 20, 31, 27, 0.8, 8, 0.8], [k * 20, 31, -27, 0.8, 8, 0.8]);
  rail.push([-10, 35, 27, 280, 0.8, 0.8], [-10, 35, -27, 280, 0.8, 0.8]);
  root.add(boxes(rail, WHITE));
  // Loose containers on deck, one tipped over.
  root.add(boxes([[60, 36, -14, 26, 12, 12]], 0x2f6fd0, 1));
  const c2 = boxes([[0, 0, 0, 26, 12, 12]], 0xf2b51c, 1);
  c2.position.set(-70, 34, 12);
  c2.rotation.set(0.2, 0.4, 0.5);
  root.add(c2);
  addOutline(root, 0.8);
  shadows(root, true, true);
  mergeRigid(root);
  return root;
}

/** A palm on fire (Flames.ls on member 139): charred trunk and scorched, drooping fronds. */
export function buildBurntPalm(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const lean = 5 + rand() * 6;
  const top = new THREE.Vector3(lean * 1.3, 48, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.2, 16, 0),
    new THREE.Vector3(lean * 0.7, 33, 0),
    top,
  ]);
  root.add(trunk(curve, 3.8, 2.2, 9, 0x3b2d24));
  const crown = new THREE.Group();
  crown.position.copy(top);
  const burnt = [0x4a3a2a, 0x2e2620, 0x5c4630];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const geo = frondGeometry(14 + rand() * 8, 3.5, 0.9 + rand() * 0.3);
    const leaf = new THREE.Mesh(geo, toonDouble(burnt[i % burnt.length]));
    leaf.rotation.order = 'YZX';
    leaf.rotation.y = (i / n) * Math.PI * 2 + rand() * 0.5;
    leaf.rotation.z = -0.3 + (rand() - 0.5) * 0.4;
    crown.add(leaf);
  }
  root.add(crown);
  // Scorched ground round the foot.
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(26, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x1d1714, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scorch.position.y = 0.6;
  scorch.userData.noOutline = true;
  root.add(scorch);
  shadows(root, true, false);
  return root;
}

/** Round broadleaf tree for the island interior. */
export function buildTree(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 12, 0.5), new THREE.Vector3(0, 24, 0)]);
  root.add(trunk(curve, 3.2, 2, 3, 0x7a5230));
  const greens = [0x4f9b3a, 0x5fae45, 0x3f8a33];
  const blobs = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < blobs; i++) {
    const r = 8 + rand() * 6;
    const a = rand() * Math.PI * 2;
    const d = i === 0 ? 0 : 6 + rand() * 5;
    const b = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(r, 2), r * 0.12, seed * 7 + i), toon(greens[i % greens.length]));
    b.position.set(Math.cos(a) * d, 28 + rand() * 10 - d * 0.3, Math.sin(a) * d);
    root.add(b);
  }
  // A few small leafy clumps on top catch the light.
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2;
    const b = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(4 + rand() * 2, 2), 0.6, seed * 13 + i), toon(0x74c04e));
    b.position.set(Math.cos(a) * 7, 40 + rand() * 6, Math.sin(a) * 7);
    root.add(b);
  }
  shadows(root, true, false);
  return root;
}

export function buildBush(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const mat = toon(0x4f9b3a);
  for (const [x, y, z, s] of [
    [0, 5, 0, 7.5],
    [7, 3.5, 3, 5.5],
    [-6, 3.5, -2, 5],
    [2, 3, -6, 4.5],
  ] as const) {
    const b = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(s, 2), s * 0.1, seed * 5 + x), mat);
    b.position.set(x, y, z);
    b.scale.y = 0.85;
    root.add(b);
  }
  const color = [0xff6f91, 0xffd23f, 0xffffff, 0xe8262b][Math.floor(rand() * 4)];
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), toon(color));
    f.position.set(Math.cos(a) * (5 + rand() * 2.5), 4 + rand() * 6, Math.sin(a) * (5 + rand() * 2.5));
    root.add(f);
  }
  shadows(root, true, false);
  return root;
}

/** Smooth, slightly lumpy boulder. */
export function buildRock(seed = 1, color = 0x9c9488): THREE.Group {
  const rand = rng(seed);
  const src = new THREE.IcosahedronGeometry(8, 2);
  src.deleteAttribute('normal');
  src.deleteAttribute('uv');
  const geo = mergeVertices(src);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const k = [rand() * 6, rand() * 6, rand() * 6];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1 + 0.16 * Math.sin(x * 0.5 + k[0]) * Math.cos(z * 0.45 + k[1]) + 0.08 * Math.sin(y * 0.7 + k[2]);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  geo.computeVertexNormals();
  const root = new THREE.Group();
  const r = new THREE.Mesh(geo, toon(color));
  r.scale.set(1.3, 0.75, 1);
  r.position.y = 3;
  root.add(r);
  shadows(root, true, false);
  return root;
}

/** Tuft of grass blades. */
export function buildGrass(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const greens = [0x6cbf45, 0x5aab3a, 0x7fd055];
  for (let i = 0; i < 6; i++) {
    const h = 5 + rand() * 4;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.7, h, 3, 1, true).translate(0, h / 2, 0), toonDouble(greens[i % 3]));
    const a = rand() * Math.PI * 2;
    blade.position.set(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5);
    blade.rotation.set(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35);
    root.add(blade);
  }
  return root;
}

/** A small clump of flowers in one colour. */
export function buildFlowers(seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  const color = [0xff6f91, 0xffd23f, 0xffffff, 0xb57bff, 0xff8a3d][seed % 5];
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * 3;
    const h = 4 + rand() * 3;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, h, 3, 1, true).translate(0, h / 2, 0), toon(0x4f9b3a));
    stem.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 0), toon(color));
    head.position.set(Math.cos(a) * d, h, Math.sin(a) * d);
    head.scale.y = 0.6;
    root.add(stem, head);
  }
  return root;
}

/** Beach umbrella with a towel. Origin on the sand. */
export function buildUmbrella(color: THREE.ColorRepresentation): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 18, 8), WHITE, 0, 9, 0));
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(11, 4, 24, 1, true), toonDouble(color));
  canopy.position.y = 18;
  root.add(canopy);
  const stripe = new THREE.Mesh(new THREE.ConeGeometry(11.05, 4, 8, 1, true, 0, Math.PI / 4), toonDouble(WHITE));
  stripe.position.y = 18;
  root.add(stripe);
  const towel = mesh(new RoundedBoxGeometry(8, 0.4, 16, 1, 0.2), color, 6, 0.3, 2);
  towel.rotation.y = 0.3;
  root.add(towel);
  shadows(root, true, false);
  return root;
}

/** Wooden pier along +x from the origin, deck at y = 0. */
export function buildPier(length: number): THREE.Group {
  const root = new THREE.Group();
  const width = 18;
  for (let x = 0; x < length; x += 5) {
    root.add(mesh(new RoundedBoxGeometry(4.4, 1.6, width, 1, 0.4), x % 10 === 0 ? 0xa8764a : 0x9b6a3c, x + 2.5, 0, 0));
  }
  for (let x = 4; x < length; x += 24) {
    for (const z of [-width / 2 + 1, width / 2 - 1]) {
      root.add(mesh(new THREE.CylinderGeometry(1.4, 1.6, 34, 10), 0x6b4423, x, -15, z));
      root.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 7, 8), 0x6b4423, x, 4, z));
    }
  }
  shadows(root, true, true);
  mergeRigid(root);
  return root;
}

/** Moored motor boat: flared hull with a stripe, deck, cabin with windows, windscreen, rail, outboard. Bow along +x. */
export function buildBoat(color: THREE.ColorRepresentation): THREE.Group {
  const root = new THREE.Group();
  const hullGeo = latheX([[-18, 6.5], [-12, 8.2], [2, 8.4], [12, 6], [17, 2.5], [19.5, 0]], 32, 40);
  // Flatten the bottom and keep the top as a deck line.
  const p = hullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setY(i, y < 0 ? y * 0.45 : Math.min(y * 0.6, 3.4));
  }
  hullGeo.computeVertexNormals();
  const hull = mesh(hullGeo, WHITE, 0, 1.2, 0);
  root.add(hull);
  root.add(mesh(new THREE.TorusGeometry(1, 0.45, 6, 40).scale(18.6, 8.3, 1).rotateX(Math.PI / 2), color, -0.2, 2.6, 0));
  root.add(mesh(latheX([[-17.5, 6.6], [-12, 7.8], [2, 8], [12, 5.6], [17, 2]], 24, 24).scale(1, 0.05, 1), 0xd8c39a, 0, 4.5, 0));
  // Cabin with windows and a windscreen.
  root.add(mesh(new RoundedBoxGeometry(11, 6, 10, 2, 1.5), WHITE, -5, 8, 0));
  root.add(mesh(new RoundedBoxGeometry(11.6, 1, 10.6, 1, 0.4), color, -5, 11.2, 0));
  root.add(boxes([[-5, 8.4, 5.05, 8, 2.6, 0.3], [-5, 8.4, -5.05, 8, 2.6, 0.3]], 0x2b4f66));
  const screen = mesh(new THREE.BoxGeometry(0.4, 3.4, 9).rotateZ(-0.5), 0x7fc6e6, 1.6, 9.6, 0);
  root.add(screen);
  // Bow rail.
  const rail: number[][] = [];
  for (let x = 2; x <= 14; x += 4) {
    const w = x < 10 ? 7.6 : 5.5 - (x - 10) * 0.9;
    for (const sz of [-1, 1]) rail.push([x, 6.2, sz * w, 0.35, 3, 0.35, 0]);
  }
  root.add(boxes(rail, 0xc9ced6));
  for (const sz of [-1, 1]) root.add(rod(new THREE.Vector3(2, 7.6, sz * 7.6), new THREE.Vector3(15, 7.6, sz * 2.5), 0.25, 0xc9ced6, 5));
  // Outboard motor and fenders.
  root.add(mesh(new RoundedBoxGeometry(4, 6, 4, 2, 1.2), 0x2a2d38, -19.5, 5, 0));
  root.add(mesh(new THREE.BoxGeometry(1.2, 6, 1.6), 0x2a2d38, -20, 0, 0));
  for (const x of [-8, 4]) root.add(mesh(new THREE.CapsuleGeometry(1.1, 2.4, 4, 8), 0x2f6fd0, x, 2.6, 8.4));
  addOutline(hull, 0.7);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** Sailing boat: hull with a stripe, cabin, mast and boom, mainsail and jib, rigging. Bow along +x. */
export function buildSailboat(): THREE.Group {
  const root = new THREE.Group();
  const hullGeo = latheX([[-20, 6], [-12, 8], [4, 8], [14, 5], [22, 0]], 32, 40);
  const p = hullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setY(i, y < 0 ? y * 0.6 : Math.min(y * 0.6, 3.2));
  }
  hullGeo.computeVertexNormals();
  const hull = mesh(hullGeo, WHITE, 0, 1, 0);
  root.add(hull);
  root.add(mesh(new THREE.TorusGeometry(1, 0.4, 6, 40).scale(20.5, 7.9, 1).rotateX(Math.PI / 2), 0x2f6fd0, 0, 2.4, 0));
  root.add(mesh(new RoundedBoxGeometry(12, 3.5, 8, 2, 1.2), WHITE, -6, 5.6, 0));
  root.add(boxes([[-6, 6, 4.05, 8, 1.4, 0.3], [-6, 6, -4.05, 8, 1.4, 0.3]], 0x2b4f66));
  root.add(mesh(new THREE.CylinderGeometry(0.55, 0.7, 54, 8), 0xdfe3ea, 1, 30, 0));
  root.add(rod(new THREE.Vector3(1, 9, 0), new THREE.Vector3(-20, 9.5, 0), 0.45, 0xdfe3ea, 6));
  const main = new THREE.Shape();
  main.moveTo(0, 0);
  main.quadraticCurveTo(-10, 24, 0, 48);
  main.lineTo(-19, 0.5);
  main.closePath();
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(main, 16), toonDouble(0xfffbf0));
  sm.position.set(0.5, 9.5, 0);
  sm.rotation.y = 0.18;
  root.add(sm);
  const jib = new THREE.Shape();
  jib.moveTo(0, 0);
  jib.lineTo(0, 40);
  jib.quadraticCurveTo(10, 18, 18, 0);
  jib.closePath();
  const jm = new THREE.Mesh(new THREE.ShapeGeometry(jib, 12), toonDouble(0xf2ece0));
  jm.position.set(2, 6, 0);
  jm.rotation.y = -0.25;
  root.add(jm);
  // Stripes on the mainsail.
  root.add(mesh(new THREE.BoxGeometry(14, 1.2, 0.2).rotateZ(0.05), 0xe8262b, -8, 18, 1.3));
  root.add(rod(new THREE.Vector3(1, 56, 0), new THREE.Vector3(21, 3, 0), 0.15, 0x8a8f99, 4));
  root.add(rod(new THREE.Vector3(1, 56, 0), new THREE.Vector3(-19, 4, 0), 0.15, 0x8a8f99, 4));
  root.add(mesh(new THREE.ConeGeometry(1.2, 3, 3).rotateZ(-Math.PI / 2), 0xe8262b, 2.5, 57, 0));
  addOutline(hull, 0.7);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** Lighthouse with red and white bands; origin at the base. */
export function buildLighthouse(height: number): { root: THREE.Group; beam: THREE.Group } {
  const root = new THREE.Group();
  const bands = 5;
  const bandH = (height - 22) / bands;
  for (let i = 0; i < bands; i++) {
    const r0 = 15 - (i / bands) * 5;
    const r1 = 15 - ((i + 1) / bands) * 5;
    root.add(mesh(new THREE.CylinderGeometry(r1, r0, bandH, 28), i % 2 ? WHITE : 0xd8262b, 0, bandH * (i + 0.5), 0));
  }
  const gallery = height - 22;
  root.add(mesh(new THREE.CylinderGeometry(13, 13, 2, 28), DARK, 0, gallery + 1, 0));
  root.add(mesh(new THREE.TorusGeometry(12.5, 0.6, 6, 28).rotateX(Math.PI / 2), DARK, 0, gallery + 5, 0));
  root.add(mesh(new THREE.CylinderGeometry(7, 7, 10, 20), 0xfff2a8, 0, gallery + 7, 0));
  root.add(mesh(new THREE.ConeGeometry(9.5, 9, 24), 0xd8262b, 0, gallery + 16.5, 0));
  root.add(mesh(new THREE.SphereGeometry(1.6, 10, 8), DARK, 0, gallery + 21.5, 0));
  root.add(mesh(new RoundedBoxGeometry(6, 9, 1.5, 2, 0.6), 0x2a2d38, 0, 4.5, 14.6));
  // Door frame, little windows up the tower, gallery railing and lantern bars.
  root.add(boxes([[0, 9.6, 14.9, 8, 1.2, 1.4], [-3.5, 4.8, 14.9, 1, 9.6, 1.4], [3.5, 4.8, 14.9, 1, 9.6, 1.4]], WHITE));
  const wins: number[][] = [];
  for (let k = 0; k < 4; k++) {
    const y = 22 + k * ((gallery - 30) / 3);
    const r = 15 - (y / (height - 22)) * 5 + 0.3;
    const a = k * 1.9 + 0.6;
    wins.push([Math.sin(a) * r, y, Math.cos(a) * r, 3, 5, 0.8, a]);
  }
  root.add(boxes(wins, 0x2b4f66));
  const posts: number[][] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    posts.push([Math.cos(a) * 12.5, gallery + 3.2, Math.sin(a) * 12.5, 0.5, 4.4, 0.5]);
  }
  root.add(boxes(posts, DARK));
  root.add(mesh(new THREE.TorusGeometry(12.5, 0.4, 6, 28).rotateX(Math.PI / 2), DARK, 0, gallery + 2.6, 0));
  const bars: number[][] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    bars.push([Math.cos(a) * 7.1, gallery + 7, Math.sin(a) * 7.1, 0.7, 10, 0.7]);
  }
  root.add(boxes(bars, DARK));
  // Keeper's cottage at the foot.
  root.add(boxes([[20, 6, -4, 16, 12, 14]], WHITE, 1));
  const cottageRoof = mesh(new THREE.ConeGeometry(12.5, 8, 4).rotateY(Math.PI / 4).scale(1.05, 1, 0.92), 0xd8262b, 20, 16, -4);
  root.add(cottageRoof);
  root.add(boxes([[28.2, 4.5, -4, 0.8, 9, 5]], 0x2a2d38));
  root.add(boxes([[20, 7, 3.2, 5, 4, 0.6], [20, 7, -11.2, 5, 4, 0.6]], 0x2b4f66));
  shadows(root, true, false);
  mergeRigid(root);
  // Rotating light beams (two opposite cones), not shadow casters.
  const beam = new THREE.Group();
  beam.position.y = gallery + 7;
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  for (const dir of [1, -1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(18, 180, 20, 1, true).translate(0, -90, 0), beamMat);
    cone.rotation.z = (dir * Math.PI) / 2;
    beam.add(cone);
  }
  root.add(beam);
  return { root, beam };
}

/** Cartoon seagull: white body and head, grey back, black wing tips, yellow beak with a red spot. Faces +x. */
export function buildSeagull(): { root: THREE.Group; wings: THREE.Object3D[] } {
  const root = new THREE.Group();
  root.add(mesh(latheX([[-6.5, 0], [-5, 1], [-2, 2.1], [1.5, 2.2], [4, 1.6], [5, 0]], 16, 16), WHITE));
  root.add(mesh(latheX([[-5, 0], [-2, 1.4], [2, 1.4], [3.5, 0]], 12, 10).scale(1, 0.5, 1.15), 0xa9b0bb, 0, 1.4, 0));
  root.add(mesh(new THREE.SphereGeometry(1.8, 14, 10), WHITE, 5, 1.4, 0));
  for (const s of [-1, 1]) {
    root.add(mesh(new THREE.SphereGeometry(0.35, 8, 6), 0x1d1a2b, 5.9, 2, s * 1.35));
  }
  root.add(mesh(new THREE.ConeGeometry(0.55, 2.8, 8).rotateZ(-Math.PI / 2), 0xf0b429, 7.9, 1.1, 0));
  root.add(mesh(new THREE.SphereGeometry(0.22, 6, 4), 0xe8262b, 7.8, 0.75, 0));
  // Tail fan, tucked feet.
  const tail = new THREE.Shape();
  tail.moveTo(0, -1.6);
  tail.lineTo(-4, -2);
  tail.lineTo(-4.4, 0);
  tail.lineTo(-4, 2);
  tail.lineTo(0, 1.6);
  tail.closePath();
  const tm = new THREE.Mesh(new THREE.ShapeGeometry(tail), toonDouble(WHITE));
  tm.rotation.x = Math.PI / 2;
  tm.position.set(-5.5, 0.8, 0);
  root.add(tm);
  for (const s of [-1, 1]) root.add(mesh(new THREE.ConeGeometry(0.4, 2, 5).rotateZ(Math.PI / 2), 0xf09a3a, -3.5, -1.2, s * 0.8));
  const wingShape = new THREE.Shape();
  wingShape.moveTo(-2.4, 0);
  wingShape.quadraticCurveTo(0.5, 9, -1.5, 17);
  wingShape.lineTo(-3.5, 16);
  wingShape.lineTo(-4.8, 13);
  wingShape.lineTo(-6, 11.5);
  wingShape.quadraticCurveTo(-4.6, 5, -5.2, 0);
  wingShape.closePath();
  const tipShape = new THREE.Shape();
  tipShape.moveTo(-0.2, 12);
  tipShape.quadraticCurveTo(-0.6, 15, -1.5, 17);
  tipShape.lineTo(-3.5, 16);
  tipShape.lineTo(-4.8, 13);
  tipShape.lineTo(-5.4, 12);
  tipShape.closePath();
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.4, side * 1.4);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape, 10), toonDouble(0xb9c0ca));
    w.rotation.x = side * (Math.PI / 2);
    pivot.add(w);
    const tipM = new THREE.Mesh(new THREE.ShapeGeometry(tipShape, 6), toonDouble(0x2a2d38));
    tipM.rotation.x = side * (Math.PI / 2);
    tipM.position.y = 0.05;
    pivot.add(tipM);
    root.add(pivot);
    wings.push(pivot);
  }
  shadows(root, true, false);
  mergeRigid(root, wings);
  return { root, wings };
}

/** A soft, puffy cloud. */
const CLOUD_MATERIAL = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xc8d8e8, emissiveIntensity: 0.55 });
const CLOUD_PUFF = new THREE.SphereGeometry(1, 20, 14);

export function buildCloud(rand: () => number): THREE.Group {
  const root = new THREE.Group();
  const mat = CLOUD_MATERIAL;
  const geo = CLOUD_PUFF;
  const n = 4 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const s = 26 + rand() * 34;
    const p = new THREE.Mesh(geo, mat);
    p.position.set((i - n / 2) * 34 + rand() * 18, rand() * 16 - (i === 0 || i === n - 1 ? 8 : 0), rand() * 36 - 18);
    p.scale.set(s, s * 0.7, s);
    root.add(p);
  }
  return root;
}

/**
 * The winch man (CableGuy.ls): orange flight suit with reflective bands and a
 * yellow harness, white helmet, both hands up on the cable. Origin at his
 * centre, 5 px above his feet as in the sim.
 */
export function buildWinchMan(): { root: THREE.Group; legs: THREE.Object3D[] } {
  const root = new THREE.Group();
  const p = buildPerson({ skin: 0xf2c29a, top: ORANGE, bottom: ORANGE, shoes: 0x2a2d38, hair: null, helmet: true, suit: true });
  p.root.position.y = -5;
  p.arms[0].rotation.z = -(Math.PI - 0.35);
  p.arms[1].rotation.z = Math.PI - 0.35;
  for (const e of p.elbows) e.rotation.x = -0.4;
  root.add(p.root);
  return { root, legs: p.legs };
}

/** Pickups.ls #TREASURE: a plank chest with iron corners, gold bands, studs and a lock. Base at y = 0. */
export function buildChest(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.BoxGeometry(13.6, 6.8, 8.6), 0x7a4a22, 0, 3.4, 0));
  const planks: number[][] = [];
  for (let k = 0; k < 3; k++) {
    const y = 1.2 + k * 2.2;
    planks.push([0, y, 4.35, 13.2, 1.9, 0.4, 0], [0, y, -4.35, 13.2, 1.9, 0.4, 0]);
  }
  root.add(boxes(planks, 0x9b6a3c));
  const lid = mesh(new THREE.CylinderGeometry(4.4, 4.4, 13.6, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), 0x9b6a3c, 0, 6.8, 0);
  root.add(lid);
  for (const x of [-4.5, 4.5]) {
    root.add(mesh(new THREE.BoxGeometry(1.4, 7, 9.2), 0xf2c94c, x, 3.4, 0));
    root.add(mesh(new THREE.CylinderGeometry(4.75, 4.75, 1.4, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), 0xf2c94c, x, 6.8, 0));
  }
  const corners: number[][] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corners.push([sx * 6.6, 3.4, sz * 4.1, 1, 7, 1, 0]);
  root.add(boxes(corners, 0x4a4d57));
  const studs: THREE.BufferGeometry[] = [];
  for (const x of [-4.5, 4.5]) for (const y of [1, 3.4, 5.8]) studs.push(new THREE.SphereGeometry(0.35, 6, 4).translate(x, y, 4.75));
  root.add(mesh(mergeGeometries(studs), 0xfff0a8));
  root.add(mesh(new RoundedBoxGeometry(2.6, 3, 1, 1, 0.3), 0xf2c94c, 0, 6.1, 4.6));
  root.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 8).rotateX(Math.PI / 2), 0x2a2d38, 0, 6.3, 5.15));
  addOutline(root, 0.35);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** Pickups.ls #FUEL: a red jerrycan with embossed X, triple handle and a spout. Base at y = 0. */
export function buildFuelCan(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(9, 12, 5, 3, 1.2), 0xd92b2b, 0, 6, 0));
  for (const sz of [-1, 1]) {
    for (const r of [0.6, -0.6]) {
      const x = mesh(new RoundedBoxGeometry(10, 0.8, 0.6, 1, 0.25).rotateZ(r), 0xb01f1f, 0, 5.6, sz * 2.55);
      root.add(x);
    }
    root.add(mesh(new THREE.TorusGeometry(1, 0.18, 4, 12).scale(4, 5, 1), 0xb01f1f, 0, 5.6, sz * 2.55));
  }
  for (const x of [-2.6, -0.6, 1.4]) root.add(rod(new THREE.Vector3(x, 12, 0), new THREE.Vector3(x, 13.6, 0), 0.45, 0xd92b2b, 6));
  root.add(rod(new THREE.Vector3(-3, 13.6, 0), new THREE.Vector3(1.8, 13.6, 0), 0.5, 0xd92b2b, 6));
  root.add(mesh(new THREE.CylinderGeometry(1.1, 1.3, 2.2, 12), 0xf2c94c, 3.2, 12.8, 0));
  root.add(mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.8, 12), 0x2a2d38, 3.2, 14.1, 0));
  addOutline(root, 0.35);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** Pickups.ls #TOOLS: a blue metal toolbox with latches, a handle and tools sticking out. Base at y = 0. */
export function buildToolbox(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(13, 5.5, 6.5, 2, 0.6), 0x2f6fd6, 0, 2.75, 0));
  root.add(mesh(new RoundedBoxGeometry(13.2, 2, 6.7, 2, 0.5), 0x2a5fbf, 0, 6, 0));
  root.add(mesh(new THREE.BoxGeometry(13.3, 0.4, 6.8), 0x9aa7b8, 0, 5, 0));
  for (const x of [-4.5, 4.5]) root.add(mesh(new RoundedBoxGeometry(1.6, 2, 0.5, 1, 0.2), 0xc9ced6, x, 5, 3.45));
  root.add(rod(new THREE.Vector3(-3, 7, 0), new THREE.Vector3(-3, 8.6, 0), 0.4, 0x2a2d38, 6));
  root.add(rod(new THREE.Vector3(3, 7, 0), new THREE.Vector3(3, 8.6, 0), 0.4, 0x2a2d38, 6));
  root.add(rod(new THREE.Vector3(-3.4, 8.6, 0), new THREE.Vector3(3.4, 8.6, 0), 0.6, 0x2a2d38, 6));
  // A spanner and a screwdriver poking out.
  root.add(rod(new THREE.Vector3(-5, 6.6, 1.5), new THREE.Vector3(-1, 10, 2), 0.45, 0xc9ced6, 6));
  root.add(mesh(new THREE.TorusGeometry(0.9, 0.35, 6, 10, 4.5), 0xc9ced6, -0.8, 10.4, 2));
  root.add(rod(new THREE.Vector3(4, 6.6, -1.5), new THREE.Vector3(5.4, 9.5, -1.8), 0.2, 0xc9ced6, 5));
  root.add(rod(new THREE.Vector3(5.4, 9.5, -1.8), new THREE.Vector3(6, 11.5, -2), 0.55, 0xffd23f, 6));
  root.add(mesh(new RoundedBoxGeometry(5, 2, 0.2, 1, 0.1), 0xf7f3ea, 0, 2.8, 3.3));
  addOutline(root, 0.35);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** A survivor waiting for rescue (Survivor.ls), shouting and waving. Feet at y = 0. */
export function buildSurvivor(shirt: number, hair = 0x5a3a22, skin = 0xf2c29a): Person {
  return buildPerson({ skin, top: shirt, bottom: 0x2f4fa8, shoes: 0xf7f3ea, hair, shout: true });
}

/** Orange inflatable life raft (LifeRaft.ls), tube radius `r` (10 for one person). Deck at y = 3. */
export function buildRaft(r = 10): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.TorusGeometry(r, 3, 10, 28).rotateX(Math.PI / 2), ORANGE, 0, 1.5, 0));
  root.add(mesh(new THREE.CylinderGeometry(r, r, 1, 24), 0x3a3d4a, 0, 0.6, 0));
  root.add(mesh(new THREE.TorusGeometry(r + 0.2, 0.5, 6, 28).rotateX(Math.PI / 2), WHITE, 0, 3.2, 0));
  // Grab line looped round the tube, and a paddle.
  const loops = Math.round(8 * (r / 10));
  for (let k = 0; k < loops; k++) {
    const a = (k / loops) * Math.PI * 2;
    const loop = mesh(new THREE.TorusGeometry(1.6, 0.25, 4, 10, Math.PI), 0xf7f3ea, Math.cos(a) * (r + 3), 1.4, Math.sin(a) * (r + 3));
    loop.rotation.set(0, -a + Math.PI / 2, Math.PI);
    root.add(loop);
  }
  root.add(rod(new THREE.Vector3(-6, 1.6, -4), new THREE.Vector3(6, 2.2, 3), 0.4, 0xc9a26b, 6));
  root.add(mesh(new RoundedBoxGeometry(4, 0.4, 2.4, 1, 0.2), 0xf0b429, 7, 2.3, 3.6));
  addOutline(root, 0.5);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}


/**
 * Offshore oil rig (OilRig.ls), deck `deckY` above the sea on four legs, about
 * 124 px square: drilling derrick, crane, living quarters, a helideck and a
 * flare boom. Origin at sea level; local x is the obstacle's angle.
 */
export function buildOilRig(deckY: number): { root: THREE.Group; flare: THREE.Mesh } {
  const root = new THREE.Group();
  const STEEL = 0x8f97a3;
  const YELLOW = 0xf2b51c;
  const RED = 0xd8262b;
  // Legs with cross bracing, down into the sea.
  const legs: [number, number][] = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
  for (const [x, z] of legs) {
    root.add(mesh(new THREE.CylinderGeometry(6, 7.5, deckY + 70, 14), YELLOW, x, (deckY - 70) / 2, z));
    root.add(mesh(new THREE.CylinderGeometry(9, 9, 6, 14), 0x5a5f69, x, 2, z));
  }
  for (let k = 0; k < 4; k++) {
    const [ax, az] = legs[k];
    const [bx, bz] = legs[(k + 1) % 4];
    for (const [y0, y1] of [[5, deckY - 25], [deckY - 25, 5]] as [number, number][]) {
      root.add(rod(new THREE.Vector3(ax, y0, az), new THREE.Vector3(bx, y1, bz), 1.6, STEEL, 6));
    }
    root.add(rod(new THREE.Vector3(ax, deckY - 25, az), new THREE.Vector3(bx, deckY - 25, bz), 1.8, STEEL, 6));
  }
  // Two decks.
  root.add(boxes([[0, deckY - 6, 0, 124, 6, 124]], 0x6d7480, 1));
  root.add(boxes([[0, deckY - 28, 0, 112, 4, 112]], 0x6d7480));
  root.add(boxes([[0, deckY - 2.6, 0, 125, 1.2, 125]], YELLOW));
  // Railing round the main deck.
  const posts: number[][] = [];
  for (let k = -6; k <= 6; k++) {
    const v = k * 10;
    posts.push([v, deckY + 3, 62, 0.8, 6, 0.8], [v, deckY + 3, -62, 0.8, 6, 0.8], [62, deckY + 3, v, 0.8, 6, 0.8], [-62, deckY + 3, v, 0.8, 6, 0.8]);
  }
  posts.push([0, deckY + 6, 62, 124, 0.8, 0.8], [0, deckY + 6, -62, 124, 0.8, 0.8], [62, deckY + 6, 0, 0.8, 0.8, 124], [-62, deckY + 6, 0, 0.8, 0.8, 124]);
  root.add(boxes(posts, YELLOW));
  // Derrick: a tapering lattice tower over the drill floor.
  const dx = -28;
  const dz = -28;
  const dh = 92;
  root.add(boxes([[dx, deckY + 4, dz, 30, 8, 30]], 0x4a4f59, 1));
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (cx: number, cz: number, y: number) => {
    const w = 12 - (y / dh) * 9;
    return new THREE.Vector3(dx + cx * w, deckY + 8 + y, dz + cz * w);
  };
  for (const [cx, cz] of corners) root.add(rod(at(cx, cz, 0), at(cx, cz, dh), 1.1, RED, 6));
  for (let lvl = 0; lvl < 6; lvl++) {
    const y0 = (lvl / 6) * dh;
    const y1 = ((lvl + 1) / 6) * dh;
    for (let k = 0; k < 4; k++) {
      const [ax, az] = corners[k];
      const [bx, bz] = corners[(k + 1) % 4];
      root.add(rod(at(ax, az, y1), at(bx, bz, y1), 0.6, WHITE, 4));
      root.add(rod(at(ax, az, y0), at(bx, bz, y1), 0.5, WHITE, 4));
    }
  }
  root.add(boxes([[dx, deckY + 8 + dh + 2, dz, 9, 4, 9]], RED, 1));
  // Living quarters with windows, and a helideck on top.
  const qx = 30;
  const qz = 26;
  root.add(boxes([[qx, deckY + 12, qz, 56, 24, 60]], WHITE, 2));
  const wins: number[][] = [];
  for (let k = 0; k < 5; k++) {
    wins.push([qx - 22 + k * 11, deckY + 15, qz - 30.2, 6, 5, 0.8]);
    wins.push([qx - 28.2, deckY + 15, qz - 24 + k * 12, 0.8, 5, 6]);
  }
  root.add(boxes(wins, 0x2b4f66));
  root.add(mesh(new THREE.CylinderGeometry(30, 30, 3, 8).rotateY(Math.PI / 8), 0x3a3d4a, qx, deckY + 25.5, qz));
  const deckRing = mesh(new THREE.TorusGeometry(25, 1.2, 6, 32).rotateX(Math.PI / 2), YELLOW, qx, deckY + 27.2, qz);
  root.add(deckRing);
  // The H, painted on the helideck.
  root.add(boxes([[qx - 7, deckY + 27.3, qz, 3, 0.4, 18], [qx + 7, deckY + 27.3, qz, 3, 0.4, 18], [qx, deckY + 27.3, qz, 14, 0.4, 3]], WHITE));
  // Crane on a pedestal, jib reaching out over the sea.
  root.add(mesh(new THREE.CylinderGeometry(4, 5, 22, 12), YELLOW, -40, deckY + 11, 38));
  root.add(boxes([[-40, deckY + 24, 38, 12, 8, 10]], YELLOW, 1));
  root.add(rod(new THREE.Vector3(-40, deckY + 26, 38), new THREE.Vector3(-95, deckY + 60, 60), 1.8, YELLOW, 6));
  root.add(rod(new THREE.Vector3(-95, deckY + 60, 60), new THREE.Vector3(-95, deckY + 25, 60), 0.3, 0x2b2d33, 4));
  root.add(boxes([[-95, deckY + 23, 60, 3, 4, 3]], RED));
  // Flare boom off the far corner, with its flame.
  root.add(rod(new THREE.Vector3(55, deckY, -55), new THREE.Vector3(105, deckY + 40, -105), 1.6, STEEL, 6));
  root.add(boxes([[-10, deckY + 6, -40, 22, 12, 16], [12, deckY + 5, -45, 12, 10, 12]], 0x9aa3ae, 1));
  // Empty lifeboat davits: the crew is out on the rafts.
  for (const z of [-20, 0]) root.add(boxes([[-63, deckY - 12, z, 3, 14, 3]], WHITE));
  addOutline(root, 0.6);
  shadows(root, true, true);
  mergeRigid(root);
  const flare = new THREE.Mesh(
    new THREE.ConeGeometry(5, 18, 10).translate(0, 9, 0),
    new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  flare.position.set(105, deckY + 40, -105);
  flare.userData.noOutline = true;
  root.add(flare);
  return { root, flare };
}

/** Beach clutter: a spiral shell, a starfish, a piece of driftwood, pebbles. Origin on the sand. */
export function buildBeachBits(kind: 'shell' | 'star' | 'wood' | 'pebbles', seed = 1): THREE.Group {
  const rand = rng(seed);
  const root = new THREE.Group();
  if (kind === 'shell') {
    const c = [0xffd9c2, 0xf6e7d0, 0xffb8a8][seed % 3];
    root.add(mesh(new THREE.ConeGeometry(1.4, 3.2, 10).rotateZ(Math.PI / 2.4), c, 0, 1, 0));
    root.add(mesh(new THREE.TorusGeometry(1, 0.45, 6, 12), c, 1, 1, 0));
  } else if (kind === 'star') {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 ? 1.1 : 3;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 1 }).rotateX(-Math.PI / 2);
    root.add(mesh(g, [0xff7b54, 0xf2a03d, 0xe85d75][seed % 3], 0, 0.2, 0));
  } else if (kind === 'wood') {
    const len = 14 + rand() * 8;
    const log = mesh(new THREE.CapsuleGeometry(1.3, len, 4, 8).rotateZ(Math.PI / 2), 0xa89a86, 0, 1, 0);
    root.add(log);
    root.add(rod(new THREE.Vector3(len * 0.2, 1, 0), new THREE.Vector3(len * 0.35, 1.5, 4), 0.6, 0xa89a86));
  } else {
    for (let i = 0; i < 5; i++) {
      const p = mesh(new THREE.IcosahedronGeometry(0.8 + rand() * 0.9, 1), [0xb8b0a2, 0x9c9488, 0xd2c9b8][i % 3], (rand() - 0.5) * 7, 0.4, (rand() - 0.5) * 7);
      p.scale.y = 0.6;
      root.add(p);
    }
  }
  return root;
}

// ---------------------------------------------------------------------------
// Level 6 power plant (members 141-162 of the original Gfx cast).

const CONCRETE = 0xcfc39a;
const CONCRETE_DARK = 0xa89c78;
const STEEL = 0x8a96a6;
const STEEL_DARK = 0x5d6672;
const HAZARD = 0xf2c21b;

/** Cooling tower (COOLIN_1): a concrete hyperboloid with a ladder and a grated deck on top to stand on. */
export function buildCoolingTower(radius: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const shell = latheY(
    [
      [radius, 0],
      [radius * 0.86, height * 0.3],
      [radius * 0.66, height * 0.72],
      [radius * 0.7, height * 0.95],
      [radius * 0.74, height],
    ],
    36,
    32,
  );
  const m = new THREE.Mesh(shell, toonDouble(CONCRETE));
  root.add(m);
  // Stained bands near the top.
  root.add(mesh(new THREE.CylinderGeometry(radius * 0.745, radius * 0.72, 8, 36, 1, true), CONCRETE_DARK, 0, height - 6, 0));
  (root.children[1] as THREE.Mesh).material = toonDouble(CONCRETE_DARK);
  // Deck across the top, and its railing.
  root.add(mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 2, 36), STEEL_DARK, 0, height - 1, 0));
  const rail = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.73, 0.8, 6, 48).rotateX(Math.PI / 2), toon(HAZARD));
  rail.position.y = height + 7;
  root.add(rail);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    root.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 7, 6), HAZARD, Math.cos(a) * radius * 0.73, height + 3.5, Math.sin(a) * radius * 0.73));
  }
  // Ladder up the side facing the sea (+z).
  const steps = 26;
  for (let i = 0; i < steps; i++) {
    const y = (i / steps) * height;
    const r = radius * (1 - 0.34 * Math.sin((i / steps) * Math.PI * 0.62)) + 1.5;
    root.add(mesh(new THREE.BoxGeometry(8, 1, 1), STEEL_DARK, 0, y, r));
  }
  return root;
}

/** Reactor building (NUCLEA_1): a block with a big white dome and a side annex. */
export function buildReactor(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const baseH = height * 0.42;
  root.add(mesh(new RoundedBoxGeometry(hw * 2, baseH, hd * 2, 3, 3), CONCRETE, 0, baseH / 2, 0));
  root.add(mesh(new RoundedBoxGeometry(hw * 2 + 2, 5, hd * 2 + 2, 2, 1.5), CONCRETE_DARK, 0, baseH - 2, 0));
  const r = Math.min(hw, hd) * 0.92;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xeeeeea));
  dome.position.y = baseH;
  dome.scale.y = (height - baseH) / r;
  root.add(dome);
  root.add(mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 6, 32), 0xd9d9d2, 0, baseH + 3, 0));
  // Dark window panels on the dome (scorched in the original bitmap).
  for (let i = 0; i < 5; i++) {
    const p = mesh(new THREE.BoxGeometry(7, 7, 2), DARK, r * 0.55 + (i % 3) * 6, baseH + 14 + Math.floor(i / 3) * 9, r * 0.66);
    p.lookAt(0, baseH + 10, 0);
    root.add(p);
  }
  root.add(mesh(new RoundedBoxGeometry(26, baseH + 18, 22, 2, 2), CONCRETE_DARK, -hw + 10, (baseH + 18) / 2, -hd + 14));
  root.add(mesh(new RoundedBoxGeometry(14, 18, 2, 2, 0.8), 0x2a2d38, 0, 9, hd + 0.6));
  return root;
}

/** Danger sign texture for the fuel rod test lab. */
function dangerTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f2c21b';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#222';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = '#c4261d';
  g.font = 'bold 22px sans-serif';
  g.textAlign = 'center';
  g.fillText('DANGER', 64, 28);
  g.fillStyle = '#222';
  g.beginPath();
  g.arc(64, 74, 9, 0, Math.PI * 2);
  g.fill();
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
    g.beginPath();
    g.moveTo(64, 74);
    g.arc(64, 74, 36, a - 0.5, a + 0.5);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#f2c21b';
  g.beginPath();
  g.arc(64, 74, 13, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#222';
  g.beginPath();
  g.arc(64, 74, 8, 0, Math.PI * 2);
  g.fill();
  g.font = 'bold 11px sans-serif';
  g.fillText('FUEL ROD TEST', 64, 122);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fuel rod test lab (NUCLEA_2): a block with a danger sign and two tall chimneys. */
export function buildRodLab(hw: number, hd: number, height: number, stacks: [number, number, number][]): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(hw * 2, height, hd * 2, 3, 3), 0xe2ded2, 0, height / 2, 0));
  root.add(mesh(new RoundedBoxGeometry(hw * 2 + 3, 6, hd * 2 + 3, 2, 2), CONCRETE_DARK, 0, height - 2, 0));
  root.add(mesh(new RoundedBoxGeometry(hw * 2 + 8, 14, hd + 10, 2, 2), CONCRETE, 0, 7, hd * 0.5 + 6));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshToonMaterial({ map: dangerTexture() }));
  sign.position.set(-8, height * 0.55, hd + 1.6);
  sign.userData.noOutline = true;
  root.add(sign);
  for (const [x, z, h] of stacks) {
    root.add(mesh(new THREE.CylinderGeometry(7, 9, h, 16), CONCRETE, x, height + h / 2, z));
    root.add(mesh(new THREE.CylinderGeometry(7.6, 7.6, 5, 16), 0x4a4440, x, height + h - 2, z));
  }
  return root;
}

/** Transformer (TRANSF_1): a steel tank with cooling fins and three red insulators. */
export function buildTransformer(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const bodyH = height * 0.62;
  root.add(mesh(new RoundedBoxGeometry(hw * 2, bodyH, hd * 2, 2, 2), STEEL, 0, bodyH / 2, 0));
  for (let i = 0; i < 9; i++) {
    root.add(mesh(new THREE.BoxGeometry(2, bodyH * 0.8, 6), STEEL_DARK, -hw + 6 + i * ((hw * 2 - 12) / 8), bodyH * 0.45, hd + 2));
  }
  for (const x of [-hw * 0.65, 0, hw * 0.65]) {
    for (let k = 0; k < 4; k++) root.add(mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.4, 12), 0xb8322a, x, bodyH + 2 + k * 3.4, 0));
    root.add(mesh(new THREE.CylinderGeometry(1, 1, height - bodyH - 12, 6), 0xdfe3ea, x, bodyH + 14 + (height - bodyH - 12) / 2, 0));
    root.add(mesh(new THREE.SphereGeometry(2.4, 10, 8), 0xdfe3ea, x, height, 0));
  }
  // Fence posts with yellow warning plates.
  for (const [x, z] of [
    [-hw - 8, hd + 8],
    [hw + 8, hd + 8],
  ]) {
    root.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 18, 6), STEEL_DARK, x, 9, z));
    root.add(mesh(new THREE.BoxGeometry(8, 6, 0.6), HAZARD, x, 15, z + 0.6));
  }
  return root;
}

/** Steam valve (STEAMV_1): a fat pipe junction coming out of the ground; the wheel is returned to turn it. */
export function buildSteamValve(hw: number, height: number): { root: THREE.Group; wheel: THREE.Group; nozzle: THREE.Vector3 } {
  const root = new THREE.Group();
  const pipe = 0x6d9aa0;
  root.add(mesh(new THREE.CylinderGeometry(7, 7, hw * 2, 16).rotateZ(Math.PI / 2), pipe, 0, 8, 0));
  for (const x of [-hw, hw]) {
    root.add(mesh(new THREE.CylinderGeometry(8, 8, 8, 16), pipe, x, 4, 0));
    root.add(mesh(new THREE.CylinderGeometry(9.5, 9.5, 2, 16).rotateZ(Math.PI / 2), 0x55777c, x * 0.8, 8, 0));
  }
  root.add(mesh(new THREE.CylinderGeometry(9, 9, height - 6, 16), pipe, 0, (height - 6) / 2, 0));
  root.add(mesh(new THREE.CylinderGeometry(10.5, 10.5, 3, 16), 0x55777c, 0, height - 6, 0));
  root.add(mesh(new THREE.CylinderGeometry(4, 6, 6, 12), 0x55777c, 0, height - 2, 0));
  const wheel = new THREE.Group();
  wheel.position.set(0, height - 12, 11);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(7, 1, 6, 20), toon(0xc4261d)));
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(14, 1, 1), toon(0xc4261d));
    s.rotation.z = (k * Math.PI) / 3;
    wheel.add(s);
  }
  root.add(wheel);
  return { root, wheel, nozzle: new THREE.Vector3(0, height, 0) };
}

/** Fuel rod pods (FUELRO_4): two concrete wells with steel lids, side by side. */
export function buildRodPod(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(hw * 2, height, hd * 2, 3, 3), CONCRETE_DARK, 0, height / 2, 0));
  for (const x of [-hw * 0.5, hw * 0.5]) {
    root.add(mesh(new THREE.CylinderGeometry(hd * 0.95, hd, 6, 24), 0xb6bccb, x, height + 2, 0));
  }
  // Hazard stripes round the base.
  for (let i = 0; i < 8; i++) root.add(mesh(new THREE.BoxGeometry(6, 4, 0.8), i % 2 ? DARK : HAZARD, -hw + 6 + i * ((hw * 2 - 12) / 7), 4, hd + 0.4));
  return root;
}

/** A fuel rod (FUELRO_1): a steel cradle with a radiation badge; the glowing core is a separate mesh. */
export function buildFuelRod(length: number): { root: THREE.Group; core: THREE.Mesh } {
  const root = new THREE.Group();
  for (const [x, z] of [
    [-2.6, -1.5],
    [2.6, -1.5],
    [0, 3],
  ]) {
    root.add(mesh(new THREE.CylinderGeometry(0.9, 0.9, length - 10, 8), STEEL_DARK, x, (length - 10) / 2, z));
  }
  root.add(mesh(new RoundedBoxGeometry(9, 12, 9, 2, 2), STEEL, 0, length - 8, 0));
  root.add(mesh(new THREE.CylinderGeometry(3, 3, 0.8, 16).rotateX(Math.PI / 2), HAZARD, 0, length - 8, 4.7));
  root.add(mesh(new THREE.TorusGeometry(2.4, 0.6, 6, 12), STEEL_DARK, 0, length + 1, 0));
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, length - 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xd8ff3a, transparent: true, opacity: 0.9 }),
  );
  core.position.y = (length - 16) / 2 + 1;
  core.userData.noOutline = true;
  root.add(core);
  return { root, core };
}

// ---------------------------------------------------------------------------
// Level 7 snow fields (members 173-189).

const SNOW = 0xf4f8ff;

/** Research hut (SNOWCA_1): orange and teal cabins with snow on the roof and a stove pipe. */
export function buildSnowCabin(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(hw * 1.2, height, hd * 2, 2, 2), 0xd9774a, hw * 0.4, height / 2, 0));
  root.add(mesh(new RoundedBoxGeometry(hw * 0.8, height * 0.9, hd * 2 - 2, 2, 2), 0x2f7f93, -hw * 0.6, height * 0.45, 0));
  root.add(mesh(new RoundedBoxGeometry(hw * 2 + 6, 6, hd * 2 + 6, 2, 2.5), SNOW, 0, height + 2, 0));
  root.add(mesh(new THREE.CylinderGeometry(2.4, 2.4, 14, 10), 0x3a3d4a, -hw * 0.55, height + 8, -hd * 0.3));
  for (const x of [hw * 0.1, hw * 0.75]) root.add(mesh(new THREE.BoxGeometry(8, 8, 1), 0x1d2a3a, x, height * 0.55, hd + 0.4));
  root.add(mesh(new THREE.BoxGeometry(9, 16, 1), 0x1d1a18, -hw * 0.6, 8, hd + 0.3));
  return root;
}

/**
 * Radio mast (SNOWCO_1): a lattice tower with a dish, hinged at its foot. The
 * returned `mast` group rotates around z to lean.
 */
export function buildCommTower(height: number): { root: THREE.Group; mast: THREE.Group } {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(16, 6, 16, 2, 1.5), 0x8a8d80, 0, 3, 0));
  const mast = new THREE.Group();
  mast.position.y = 4;
  const w = 5;
  for (const [x, z] of [
    [-w, -w],
    [w, -w],
    [w, w],
    [-w, w],
  ]) {
    mast.add(mesh(new THREE.CylinderGeometry(0.7, 0.9, height, 6), 0x9aa7b6, x * (1 - 0.3), height / 2, z * (1 - 0.3)));
  }
  for (let y = 8; y < height; y += 10) {
    mast.add(mesh(new THREE.BoxGeometry(w * 1.6, 0.6, 0.6), 0x7d8a99, 0, y, w * 0.7));
    mast.add(mesh(new THREE.BoxGeometry(w * 1.6, 0.6, 0.6), 0x7d8a99, 0, y, -w * 0.7));
    mast.add(mesh(new THREE.BoxGeometry(0.6, 0.6, w * 1.6), 0x7d8a99, w * 0.7, y + 5, 0));
    mast.add(mesh(new THREE.BoxGeometry(0.6, 0.6, w * 1.6), 0x7d8a99, -w * 0.7, y + 5, 0));
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), toonDouble(0xe8ecf2));
  dish.position.set(0, height * 0.72, 6);
  dish.rotation.x = Math.PI / 2;
  mast.add(dish);
  mast.add(mesh(new THREE.SphereGeometry(1.8, 10, 8), 0xe8262b, 0, height + 1, 0));
  root.add(mast);
  return { root, mast };
}

/** Snow lump (SNOWLU_1) over a buried researcher; scale y with how much is left. */
export function buildSnowLump(): THREE.Mesh {
  const m = new THREE.Mesh(latheY([
    [26, 0],
    [20, 6],
    [10, 22],
    [0, 32],
  ]), toon(SNOW));
  return m;
}

/** The snowball (SNOWBA_2): a lumpy white sphere of radius 1, scaled to its size. */
export function buildSnowball(): THREE.Mesh {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const rand = rng(77);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + (rand() - 0.5) * 0.08;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(mergeVertices(geo), toon(0xeef3fb, { flat: false }));
}

/** Weather balloon (WEATHE_1): an orange blimp with a finned tail and an instrument pod. */
export function buildWeatherBalloon(): THREE.Group {
  const root = new THREE.Group();
  const hull = new THREE.Mesh(latheX([
    [-22, 0],
    [-16, 9],
    [0, 12],
    [16, 9],
    [22, 0],
  ]), toon(0xf07a1c));
  root.add(hull);
  for (let k = 0; k < 4; k++) {
    const fin = mesh(new THREE.BoxGeometry(10, 0.8, 9), 0xd45f10, -20, 0, 0);
    fin.rotation.x = (k * Math.PI) / 2;
    fin.position.set(-19, Math.sin((k * Math.PI) / 2) * 6, Math.cos((k * Math.PI) / 2) * 6);
    root.add(fin);
  }
  root.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 14, 4), 0x3a3d4a, 0, -19, 0));
  root.add(mesh(new RoundedBoxGeometry(6, 5, 6, 1, 1), 0xf7f3ea, 0, -27, 0));
  return root;
}

/** "DECON 01" with the radiation trefoil, for the side of the decontamination ship. */
function deconTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6f7480';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f2c21b';
  g.fillRect(6, 6, 52, 52);
  g.fillStyle = '#1d1a2b';
  g.beginPath();
  g.arc(32, 32, 5, 0, Math.PI * 2);
  g.fill();
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 - Math.PI / 2;
    g.beginPath();
    g.moveTo(32, 32);
    g.arc(32, 32, 22, a - 0.5, a + 0.5);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#f2c21b';
  g.beginPath();
  g.arc(32, 32, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1d1a2b';
  g.beginPath();
  g.arc(32, 32, 5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f7f3ea';
  g.font = 'bold 34px sans-serif';
  g.textBaseline = 'middle';
  g.fillText('DECON 01', 70, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The decontamination ship DECON 01 (ShipGreenPace.ls), the level 8 base.
 * Bow at +x, deck at y = 34, bridge aft at x = -86, the hold amidships at
 * x = -8; the helideck at x = +80 is the base pad, placed by the world.
 */
export function buildDeconShip(): THREE.Group {
  const root = new THREE.Group();
  const HULL = 0x6f7480;
  const SUPER = 0xc9ccd3;
  const shape = new THREE.Shape();
  shape.moveTo(-132, -34);
  shape.lineTo(100, -34);
  shape.quadraticCurveTo(140, -30, 158, 0);
  shape.quadraticCurveTo(140, 30, 100, 34);
  shape.lineTo(-132, 34);
  shape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: 64, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 2 });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, -30, 0);
  root.add(mesh(hullGeo, HULL));
  // Red antifouling at the waterline and a white boot line.
  root.add(boxes([[0, -2, 35.5, 262, 6, 1], [0, -2, -35.5, 262, 6, 1]], 0xb3352b));
  root.add(boxes([[0, 2, 35.6, 262, 2, 1], [0, 2, -35.6, 262, 2, 1]], WHITE));
  root.add(boxes([[0, 33.6, 0, 300, 1.2, 66]], 0x50545e));
  // DECON 01 on both sides.
  const tex = deconTexture();
  for (const side of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(64, 16), new THREE.MeshToonMaterial({ map: tex }));
    p.position.set(20, 20, side * 36.2);
    if (side < 0) p.rotation.y = Math.PI;
    p.userData.noOutline = true;
    root.add(p);
  }
  // Bridge and funnel aft.
  root.add(boxes([[-86, 34 + 18, 0, 66, 36, 52]], SUPER, 2));
  root.add(boxes([[-80, 34 + 44, 0, 44, 16, 56]], SUPER, 2));
  const wins: number[][] = [];
  for (let k = -3; k <= 3; k++) wins.push([-57.6, 78, k * 7, 0.8, 6, 5]);
  for (let k = -4; k <= 4; k++) wins.push([-80 + k * 9, 60, 26.3, 6, 6, 0.8], [-80 + k * 9, 60, -26.3, 6, 6, 0.8]);
  root.add(boxes(wins, 0x2b4f66));
  root.add(mesh(new THREE.CylinderGeometry(7, 8, 26, 14), 0x3a3d4a, -108, 34 + 50, 0));
  root.add(boxes([[-108, 34 + 62, 0, 17, 4, 17]], 0xf2c21b));
  // Mast with radar.
  root.add(rod(new THREE.Vector3(-74, 86, 0), new THREE.Vector3(-74, 120, 0), 1.4, 0xb9bec7, 6));
  root.add(boxes([[-74, 112, 0, 22, 2, 3]], 0x3a3d4a));
  root.add(mesh(new THREE.SphereGeometry(2, 8, 6), 0xe8262b, -74, 121, 0));
  // The hold: an open hatch with hazard stripes round it.
  root.add(boxes([[-8, 35.5, 0, 66, 3, 48]], 0xf2c21b));
  const stripes: number[][] = [];
  for (let k = -5; k <= 5; k++) stripes.push([-8 + k * 6, 37.2, 23.5, 3, 0.6, 1.5, 0.6], [-8 + k * 6, 37.2, -23.5, 3, 0.6, 1.5, 0.6]);
  root.add(boxes(stripes, 0x1d1a2b));
  root.add(boxes([[-8, 36.4, 0, 56, 2, 40]], 0x14161c));
  // Railings round the deck.
  const rail: number[][] = [];
  for (let k = -6; k <= 6; k++) rail.push([k * 20, 38, 33, 0.8, 8, 0.8], [k * 20, 38, -33, 0.8, 8, 0.8]);
  rail.push([0, 42, 33, 250, 0.8, 0.8], [0, 42, -33, 250, 0.8, 0.8]);
  root.add(boxes(rail, WHITE));
  addOutline(root, 0.8);
  shadows(root, true, true);
  return root;
}

/** The surfaced submarine (SUBMAR_2): bow at +x, deck at y = 12, conning tower at x = -62. */
export function buildSubmarine(): THREE.Group {
  const root = new THREE.Group();
  const DARK = 0x3d3a4a;
  const hull = new THREE.Mesh(latheX([
    [-122, 0],
    [-100, 10],
    [-40, 16],
    [80, 16],
    [112, 11],
    [124, 0],
  ]), toon(DARK));
  hull.scale.set(1, 1, 1.05);
  hull.position.y = -4;
  root.add(hull);
  root.add(boxes([[0, 11.5, 0, 200, 1.5, 9]], 0x55516a));
  // Conning tower with periscopes and planes.
  root.add(boxes([[-62, 12 + 16, 0, 32, 32, 14]], DARK, 4));
  root.add(boxes([[-62, 34, 0, 40, 1.6, 4]], DARK));
  root.add(rod(new THREE.Vector3(-58, 44, 0), new THREE.Vector3(-58, 62, 0), 1, 0x8b8a96, 6));
  root.add(rod(new THREE.Vector3(-66, 44, 0), new THREE.Vector3(-66, 56, 0), 0.8, 0x8b8a96, 6));
  // Missile hatches on the fore deck, where the warheads sit.
  for (const x of [18, 38, 57]) root.add(mesh(new THREE.CylinderGeometry(6, 6, 3, 14), 0x6b8a7a, x, 13, 0));
  // Tail fins and propeller.
  root.add(boxes([[-112, -4, 0, 14, 1.4, 34], [-112, -4, 0, 14, 26, 1.4]], DARK));
  root.add(mesh(new THREE.CylinderGeometry(4, 4, 1.5, 8).rotateZ(Math.PI / 2), 0xb08a3a, -124, -4, 0));
  addOutline(root, 0.8);
  shadows(root, true, true);
  mergeRigid(root);
  return root;
}

/** A nuclear warhead (member 191): green-grey cone with a radiation band. Base at y = 0. */
export function buildWarhead(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(latheY([
    [5, 0],
    [5.2, 6],
    [4, 11],
    [0.5, 16],
  ]), 0x4f6f55));
  root.add(mesh(new THREE.CylinderGeometry(5.3, 5.3, 2, 14), 0xf2c21b, 0, 4, 0));
  root.add(mesh(new THREE.CylinderGeometry(3, 3, 2, 10), 0x3a3d4a, 0, -0.5, 0));
  addOutline(root, 0.4);
  shadows(root, true, false);
  mergeRigid(root);
  return root;
}

/** The black helicopter's claw (Claw_001): a hub with four hooked prongs; opening sets how wide. */
export function buildClaw(): { root: THREE.Group; prongs: THREE.Group[] } {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CylinderGeometry(4, 5, 6, 10), 0x2b3550, 0, 0, 0));
  const prongs: THREE.Group[] = [];
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Group();
    p.rotation.y = (k * Math.PI) / 2;
    const arm = new THREE.Group();
    arm.position.set(3.5, -3, 0);
    arm.add(boxes([[1.5, -4, 0, 1.6, 8, 2], [0, -9, 0, 4, 1.6, 2]], 0x8b8a96));
    p.add(arm);
    root.add(p);
    prongs.push(arm);
  }
  addOutline(root, 0.3);
  return { root, prongs };
}

/** A whale (WHALE_1): head at +x, back just out of the water at y = 0. */
export function buildWhale(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const top = mesh(latheX([
    [-60, 2],
    [-40, 12],
    [0, 22],
    [40, 22],
    [62, 10],
    [66, 0],
  ]), 0x2f4f55);
  top.scale.set(1, 0.8, 1);
  body.add(top);
  const belly = mesh(latheX([
    [-50, 2],
    [-30, 10],
    [0, 18],
    [40, 18],
    [58, 6],
  ]), 0xe3e7ea);
  belly.scale.set(1, 0.7, 1.02);
  belly.position.y = -6;
  body.add(belly);
  // Flukes and flippers.
  body.add(boxes([[-68, 0, 0, 16, 1.6, 38]], 0x2f4f55));
  body.add(boxes([[22, -12, 20, 18, 1.6, 8, 0.4], [22, -12, -20, 18, 1.6, 8, -0.4]], 0x2f4f55));
  // Eyes.
  body.add(mesh(new THREE.SphereGeometry(1.6, 8, 6), 0x111111, 48, 2, 14));
  body.add(mesh(new THREE.SphereGeometry(1.6, 8, 6), 0x111111, 48, 2, -14));
  addOutline(body, 0.6);
  shadows(root, true, false);
  return { root, body };
}

/** An iceberg (ICEBER_1): a flat top at y = 40, ragged sides plunging into the sea. */
export function buildIceberg(seed: number, radius: number, top: number): THREE.Group {
  const root = new THREE.Group();
  const rand = rng(seed);
  const geo = new THREE.CylinderGeometry(radius, radius * 0.55, top + 70, 11, 4);
  geo.translate(0, top - (top + 70) / 2, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const bumps = Array.from({ length: 11 * 5 }, () => 0.82 + rand() * 0.3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = bumps[Math.abs(Math.round((a / (Math.PI * 2)) * 11 + Math.round(y / 30) * 11)) % bumps.length];
    const flatTop = y >= top - 0.01 ? 1 : k;
    pos.setXYZ(i, x * flatTop, y + (y >= top - 0.01 ? 0 : (rand() - 0.5) * 4), z * flatTop);
  }
  geo.computeVertexNormals();
  const ice = new THREE.Mesh(geo.toNonIndexed(), toon(0xd8f2f6, { flat: true }));
  root.add(ice);
  // A snow cap and a few ridges on top.
  root.add(mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.9, 2, 11), 0xf7fbff, 0, top + 0.6, 0));
  root.add(boxes([[radius * 0.4, top + 4, -radius * 0.3, 18, 8, 12, 0.5], [-radius * 0.45, top + 3, radius * 0.35, 14, 6, 10, -0.3]], 0xeaf7fa, 2));
  addOutline(root, 0.6);
  shadows(root, true, true);
  return root;
}

/** A homing missile (MISSIL_1): along +x, with its exhaust flame. */
export function buildMissile(): { root: THREE.Group; flame: THREE.Mesh } {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 12, 8).rotateZ(Math.PI / 2), 0xd8d8de));
  root.add(mesh(new THREE.ConeGeometry(1.6, 4, 8).rotateZ(-Math.PI / 2), 0xe8262b, 8, 0, 0));
  root.add(boxes([[-5, 0, 0, 3, 6, 0.6], [-5, 0, 0, 3, 0.6, 6]], 0x3a3d4a));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(1.8, 8, 8).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb02e }));
  flame.position.x = -10;
  flame.userData.noOutline = true;
  root.add(flame);
  return { root, flame };
}

/** A bazooka on the gunner's shoulder (member 201). */
export function buildBazooka(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CylinderGeometry(1.4, 1.4, 16, 8).rotateZ(Math.PI / 2), 0x4a5a3a));
  root.add(mesh(new THREE.CylinderGeometry(2, 1.4, 3, 8).rotateZ(Math.PI / 2), 0x3a3d4a, 8, 0, 0));
  return root;
}
