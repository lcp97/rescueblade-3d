import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from '../sim/island';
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
const GLASS = 0x7fd8ff;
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

/** Rounded flat panel (fin, stabiliser) extruded with a bevel. */
function panel(shape: THREE.Shape, depth: number, color: THREE.ColorRepresentation): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.6,
    bevelSize: 0.6,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  return mesh(geo, color);
}

export interface CopterModel {
  root: THREE.Group;
  /** Tilt node: pitch and roll are applied here, heading on root. */
  body: THREE.Group;
  rotor: THREE.Group;
  tailRotor: THREE.Group;
  rotorDisc: THREE.Mesh;
  /** Skids and struts: they stay on the ground while the body sinks on the suspension. */
  skids: THREE.Group;
}

/** Rescue helicopter. Nose along +x, skids at y = -16 (the sim's skid offset). */
export function buildCopter(): CopterModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Fuselage and tail boom in one smooth lathe, boom bent upwards.
  const profile: [number, number][] = [
    [-61, 0],
    [-60, 1.8],
    [-48, 2.5],
    [-30, 3.6],
    [-18, 6.5],
    [-10, 10.5],
    [-2, 13],
    [8, 13],
    [16, 11.6],
    [22, 8.6],
    [26, 4.4],
    [27.6, 0],
  ];
  const bend = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) * 0.88);
      if (x < -12) p.setY(i, p.getY(i) + (-12 - x) * 0.13);
    }
    g.computeVertexNormals();
    return g;
  };
  const hull = mesh(bend(latheX(profile, 32, 64)), ORANGE);
  body.add(hull);
  const stripe = mesh(
    bend(latheX([[-9, 12.2], [-7, 12.6], [-3, 13.05], [-1, 13.1]], 32, 8)).scale(1.015, 1.015, 1.015),
    WHITE,
  );
  body.add(stripe);
  const nose = mesh(bend(latheX([[18, 11.2], [22, 8.7], [26, 4.5], [27.8, 0]], 32, 16)).scale(1.012, 1.012, 1.012), WHITE);
  body.add(nose);

  // Cockpit glass and side windows.
  const glass = mesh(new THREE.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), GLASS, 12, 3, 0);
  glass.scale.set(11, 8.5, 10);
  glass.rotation.z = -0.75;
  body.add(glass);
  for (const side of [-1, 1]) {
    const win = mesh(new THREE.SphereGeometry(1, 20, 12), 0x2b4f66, 1, 4, side * 11.2);
    win.scale.set(5.5, 3.6, 0.9);
    body.add(win);
  }

  // Engine cowling on the roof.
  const cowl = mesh(new THREE.CapsuleGeometry(4.6, 15, 8, 18).rotateZ(Math.PI / 2), ORANGE, -3, 11.5, 0);
  cowl.scale.z = 0.95;
  body.add(cowl);

  // Fin and stabiliser.
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(5, 0);
  finShape.quadraticCurveTo(4, 9, 8, 16);
  finShape.quadraticCurveTo(3, 17, 0, 14);
  finShape.lineTo(-2, 3);
  finShape.closePath();
  const fin = panel(finShape, 1.4, ORANGE);
  fin.position.set(-63, 6, 0);
  body.add(fin);
  const stabShape = new THREE.Shape();
  stabShape.moveTo(-4, -9);
  stabShape.quadraticCurveTo(0, -10, 4, -8);
  stabShape.lineTo(4, 8);
  stabShape.quadraticCurveTo(0, 10, -4, 9);
  stabShape.closePath();
  const stab = panel(stabShape, 1.2, WHITE);
  stab.rotation.x = Math.PI / 2;
  stab.position.set(-48, 7.2, 0);
  body.add(stab);

  // Skids: curved tubes on struts, in their own group for the suspension.
  const skids = new THREE.Group();
  body.add(skids);
  for (const side of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-21, -15, side * 10),
      new THREE.Vector3(0, -15.2, side * 10),
      new THREE.Vector3(15, -15, side * 10),
      new THREE.Vector3(20, -12.5, side * 10),
      new THREE.Vector3(21.5, -10.5, side * 10),
    ]);
    skids.add(new THREE.Mesh(new THREE.TubeGeometry(path, 24, 1.3, 8, false), toon(DARK)));
    for (const sx of [-9, 10]) {
      skids.add(rod(new THREE.Vector3(sx, -15, side * 10), new THREE.Vector3(sx + 1, -6, side * 6.5), 1, DARK));
    }
  }

  // Main rotor.
  body.add(mesh(new THREE.CylinderGeometry(1.8, 2.6, 6, 12), DARK, 0, 17, 0));
  const rotor = new THREE.Group();
  rotor.position.set(0, 20.5, 0);
  const bladeGeo = new THREE.CapsuleGeometry(1.8, 38, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.28, 1).translate(22, 0, 0);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    const blade = new THREE.Mesh(bladeGeo, toon(DARK));
    blade.rotation.x = 0.08;
    arm.add(blade);
    rotor.add(arm);
  }
  rotor.add(mesh(new THREE.SphereGeometry(3.2, 16, 10), ORANGE));
  body.add(rotor);
  const rotorDisc = new THREE.Mesh(
    new THREE.CircleGeometry(43, 48),
    new THREE.MeshBasicMaterial({ color: 0x2a2d38, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.y = 21;
  rotorDisc.userData.noOutline = true;
  body.add(rotorDisc);

  // Tail rotor.
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-59, 13, 2.4);
  const tailBlade = new THREE.CapsuleGeometry(1, 13, 4, 8).scale(1, 1, 0.4);
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(tailBlade, toon(WHITE));
    b.rotation.z = (i * Math.PI) / 2;
    tailRotor.add(b);
  }
  tailRotor.add(mesh(new THREE.SphereGeometry(1.6, 10, 8), DARK));
  body.add(tailRotor);

  addOutline(hull, 1.1);
  addOutline(cowl, 0.8);
  addOutline(fin, 0.8);
  shadows(root, true, false);
  rotorDisc.castShadow = false;
  return { root, body, skids, rotor, tailRotor, rotorDisc };
}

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

export function buildBarrel(color: THREE.ColorRepresentation): THREE.Mesh {
  return mesh(latheY([[0, 0], [5, 0], [5.6, 3], [5.8, 6], [5.6, 9], [5, 12], [0, 12]], 20), color);
}

export function buildCrate(size = 10): THREE.Mesh {
  return mesh(new RoundedBoxGeometry(size, size, size, 2, 1.2), 0xb07a45);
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
  shadows(root, true, true);
  return root;
}

/** A tapering, slightly ringed trunk along a curve. */
function trunk(curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number, rings: number, color: number): THREE.Mesh {
  const tubular = 12;
  const radial = 8;
  const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const c = curve.getPointAt(t);
    const r = (r0 + (r1 - r0) * t) * (1 + 0.07 * Math.sin(t * rings * Math.PI * 2));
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
  const segs = 12;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = s * length;
    const y = Math.sin(s * Math.PI * 0.55) * length * 0.28 - s * s * length * droop;
    const w = Math.sin(Math.PI * Math.min(1, s * 1.08)) * width * (1 - s * 0.35);
    const fold = w * 0.35;
    pos.push(x, y - fold, -w, x, y, 0, x, y - fold, w);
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
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), toon(greens[i % greens.length]));
    b.position.set(Math.cos(a) * d, 28 + rand() * 10 - d * 0.3, Math.sin(a) * d);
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
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), mat);
    b.position.set(x, y, z);
    b.scale.y = 0.85;
    root.add(b);
  }
  const color = [0xff6f91, 0xffd23f, 0xffffff, 0xe8262b][Math.floor(rand() * 4)];
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 0), toon(color));
    f.position.set(Math.cos(a) * 6.5, 5 + rand() * 5, Math.sin(a) * 6.5);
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
  return root;
}

/** Small motor boat. Bow along +x, waterline at y = 0. */
export function buildBoat(color: THREE.ColorRepresentation): THREE.Group {
  const root = new THREE.Group();
  const hull = mesh(latheX([[-18, 6], [-10, 8], [4, 8], [14, 5], [19, 0]], 24, 24), color);
  hull.scale.set(1, 0.55, 1);
  hull.position.y = 1;
  root.add(hull);
  root.add(mesh(new RoundedBoxGeometry(32, 1.5, 13, 2, 0.6), WHITE, -1, 3.8, 0));
  root.add(mesh(new RoundedBoxGeometry(10, 7, 10, 2, 2), WHITE, -5, 8, 0));
  root.add(mesh(new RoundedBoxGeometry(10.4, 3, 10.4, 2, 1), 0x3b8f96, -5, 9, 0));
  addOutline(hull, 0.8);
  shadows(root, true, false);
  return root;
}

/** Sailing boat with a white sail. Bow along +x. */
export function buildSailboat(): THREE.Group {
  const root = new THREE.Group();
  const hull = mesh(latheX([[-20, 6], [-10, 8], [6, 7.5], [16, 4], [22, 0]], 24, 24), WHITE);
  hull.scale.set(1, 0.6, 0.9);
  hull.position.y = 1;
  root.add(hull);
  root.add(mesh(new THREE.CylinderGeometry(0.8, 0.9, 52, 8), 0x8a6a4a, 0, 27, 0));
  const sail = new THREE.Shape();
  sail.moveTo(0, 0);
  sail.quadraticCurveTo(-12, 22, 0, 48);
  sail.lineTo(-22, 2);
  sail.closePath();
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(sail, 12), toonDouble(0xfffbf0));
  sm.position.set(-1, 4, 0);
  sm.rotation.y = 0.15;
  root.add(sm);
  addOutline(hull, 0.8);
  shadows(root, true, false);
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
  shadows(root, true, false);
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

/** Cartoon seagull: white body, grey wings that flap. Faces +x. */
export function buildSeagull(): { root: THREE.Group; wings: THREE.Object3D[] } {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CapsuleGeometry(2, 6, 6, 12).rotateZ(Math.PI / 2), WHITE));
  root.add(mesh(new THREE.SphereGeometry(1.9, 12, 10), WHITE, 4.5, 1.2, 0));
  root.add(mesh(new THREE.ConeGeometry(0.6, 2.6, 8).rotateZ(-Math.PI / 2), 0xf0b429, 6.8, 1, 0));
  const wingShape = new THREE.Shape();
  wingShape.moveTo(-2, 0);
  wingShape.quadraticCurveTo(0, 12, -4, 16);
  wingShape.lineTo(-6, 12);
  wingShape.quadraticCurveTo(-4, 5, -5, 0);
  wingShape.closePath();
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.8, side * 1.2);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape, 8), toonDouble(0xc9ced6));
    w.rotation.x = side * (Math.PI / 2);
    pivot.add(w);
    root.add(pivot);
    wings.push(pivot);
  }
  return { root, wings };
}

/** A soft, puffy cloud. */
export function buildCloud(rand: () => number): THREE.Group {
  const root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xc8d8e8, emissiveIntensity: 0.55 });
  const geo = new THREE.SphereGeometry(1, 20, 14);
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
 * The winch man (CableGuy.ls): orange rescue suit, white helmet, arms up on
 * the cable. Origin at his centre, 5 px above his feet as in the sim.
 */
export function buildWinchMan(): { root: THREE.Group; legs: THREE.Object3D[] } {
  const root = new THREE.Group();
  const body = mesh(new THREE.CapsuleGeometry(2.6, 4.5, 6, 12), ORANGE, 0, 2.5, 0);
  root.add(body);
  root.add(mesh(new THREE.SphereGeometry(2.4, 16, 12), 0xf2c29a, 0, 8.6, 0));
  const helmet = mesh(new THREE.SphereGeometry(2.7, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), WHITE, 0, 8.9, 0);
  root.add(helmet);
  root.add(mesh(new THREE.BoxGeometry(2.2, 0.8, 0.6), DARK, 0, 8.9, 2.25));
  // Harness and arms reaching up to the hook.
  root.add(mesh(new THREE.TorusGeometry(2.8, 0.45, 6, 16).rotateX(Math.PI / 2), 0xffd23f, 0, 3.5, 0));
  for (const s of [-1, 1]) {
    root.add(rod(new THREE.Vector3(s * 2.4, 5.5, 0), new THREE.Vector3(s * 1, 12, 0.3), 0.8, ORANGE));
    root.add(mesh(new THREE.SphereGeometry(0.9, 8, 6), 0xf2c29a, s * 1, 12.2, 0.3));
  }
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 1.2, 0, 0);
    leg.add(mesh(new THREE.CapsuleGeometry(0.95, 3.2, 4, 8), ORANGE, 0, -2.2, 0));
    leg.add(mesh(new RoundedBoxGeometry(1.8, 1.2, 2.8, 1, 0.4), DARK, 0, -4.6, 0.5));
    root.add(leg);
    legs.push(leg);
  }
  addOutline(root, 0.35);
  shadows(root, true, false);
  return { root, legs };
}

/** Pickups.ls #TREASURE: a chest with gold bands. Base at y = 0. */
export function buildChest(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(14, 7, 9, 2, 0.8), 0x8a5a2b, 0, 3.5, 0));
  const lid = mesh(new THREE.CylinderGeometry(4.5, 4.5, 14, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), 0x9b6a3c, 0, 7, 0);
  root.add(lid);
  for (const x of [-4.5, 4.5]) {
    root.add(mesh(new THREE.BoxGeometry(1.4, 7.4, 9.4), 0xf2c94c, x, 3.5, 0));
    root.add(mesh(new THREE.CylinderGeometry(4.7, 4.7, 1.4, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), 0xf2c94c, x, 7, 0));
  }
  root.add(mesh(new RoundedBoxGeometry(2.4, 2.8, 1, 1, 0.3), 0xf2c94c, 0, 6.2, 4.7));
  addOutline(root, 0.4);
  shadows(root, true, false);
  return root;
}

/** Pickups.ls #FUEL: a red jerrycan. Base at y = 0. */
export function buildFuelCan(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(9, 12, 5, 2, 1.2), 0xd92b2b, 0, 6, 0));
  root.add(mesh(new THREE.BoxGeometry(5, 0.6, 5.2), 0xb01f1f, 0, 6, 0));
  root.add(mesh(new THREE.CylinderGeometry(1, 1.2, 2.6, 10), 0xf2c94c, 3, 13, 0));
  const handle = mesh(new THREE.TorusGeometry(2, 0.6, 6, 12, Math.PI), DARK, -1.5, 12, 0);
  root.add(handle);
  addOutline(root, 0.4);
  shadows(root, true, false);
  return root;
}

/** Pickups.ls #TOOLS: a blue toolbox with a spanner on top. Base at y = 0. */
export function buildToolbox(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new RoundedBoxGeometry(13, 6.5, 6.5, 2, 0.8), 0x2f6fd6, 0, 3.25, 0));
  root.add(mesh(new THREE.BoxGeometry(13.2, 0.8, 6.7), 0x9aa7b8, 0, 5.2, 0));
  root.add(mesh(new THREE.TorusGeometry(2.6, 0.6, 6, 12, Math.PI), DARK, 0, 6.5, 0));
  const spanner = rod(new THREE.Vector3(-4, 7.2, 1.5), new THREE.Vector3(3, 7.2, -1), 0.6, 0xc9ced6);
  root.add(spanner);
  addOutline(root, 0.4);
  shadows(root, true, false);
  return root;
}

/**
 * A survivor waiting for rescue (Survivor.ls): shirt and shorts, both arms
 * waving. Feet at y = 0. `arms` are pivots at the shoulders.
 */
export function buildSurvivor(shirt: THREE.ColorRepresentation): { root: THREE.Group; arms: THREE.Object3D[] } {
  const root = new THREE.Group();
  for (const s of [-1, 1]) {
    root.add(mesh(new THREE.CapsuleGeometry(0.9, 3.6, 4, 8), 0xf2c29a, s * 1.2, 2.6, 0));
  }
  root.add(mesh(new RoundedBoxGeometry(5, 3, 3.2, 1, 0.8), 0x2f4fa8, 0, 5.8, 0));
  root.add(mesh(new THREE.CapsuleGeometry(2.4, 3.2, 6, 12), shirt, 0, 9.2, 0));
  root.add(mesh(new THREE.SphereGeometry(2.3, 16, 12), 0xf2c29a, 0, 14.2, 0));
  root.add(mesh(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), 0x5a3a22, 0, 14.6, -0.2));
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 2.6, 11.4, 0);
    arm.add(mesh(new THREE.CapsuleGeometry(0.8, 4, 4, 8), shirt, 0, 2.6, 0));
    arm.add(mesh(new THREE.SphereGeometry(0.9, 8, 6), 0xf2c29a, 0, 5.4, 0));
    root.add(arm);
    arms.push(arm);
  }
  addOutline(root, 0.35);
  shadows(root, true, false);
  return { root, arms };
}

/** Orange inflatable life raft (LifeRaft.ls). Deck at y = 3. */
export function buildRaft(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.TorusGeometry(10, 3, 10, 28).rotateX(Math.PI / 2), ORANGE, 0, 1.5, 0));
  root.add(mesh(new THREE.CylinderGeometry(10, 10, 1, 24), 0x3a3d4a, 0, 0.6, 0));
  root.add(mesh(new THREE.TorusGeometry(10.2, 0.5, 6, 28).rotateX(Math.PI / 2), WHITE, 0, 3.2, 0));
  addOutline(root, 0.5);
  shadows(root, true, false);
  return root;
}
