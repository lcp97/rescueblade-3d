import * as THREE from 'three';
import { addOutline, shadows, toon, toonUnique } from './toon';

/**
 * Low-poly cartoon models built from primitives. Sizes are in original stage
 * pixels, like the simulation. Colours follow the original bitmaps (orange
 * and white rescue copter, red bell buoy, grey Rescue Control tower).
 */

const ORANGE = 0xf0642d;
const WHITE = 0xf7f3ea;
const DARK = 0x3a3d4a;
const GLASS = 0x7fd8ff;

function mesh(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.position.set(x, y, z);
  return m;
}

export interface CopterModel {
  root: THREE.Group;
  /** Tilt node: pitch and roll are applied here, heading on root. */
  body: THREE.Group;
  rotor: THREE.Group;
  tailRotor: THREE.Group;
  rotorDisc: THREE.Mesh;
}

/** Rescue helicopter. Nose along +x, skids at y = -16 (the sim's skid offset). */
export function buildCopter(): CopterModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Fuselage: a squashed, slightly faceted egg.
  const hull = mesh(new THREE.SphereGeometry(1, 10, 7), ORANGE, 2, 0, 0);
  hull.scale.set(24, 13, 12);
  body.add(hull);
  const stripe = mesh(new THREE.CylinderGeometry(12.6, 12.6, 5, 10, 1, true), WHITE, -6, 0, 0);
  stripe.rotation.z = Math.PI / 2;
  stripe.scale.set(1, 1, 1.02);
  body.add(stripe);
  const glass = mesh(new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), GLASS, 13, 2, 0);
  glass.scale.set(12, 9, 10.5);
  glass.rotation.z = -0.9;
  body.add(glass);

  // Tail boom, fin and stabiliser.
  const boom = mesh(new THREE.CylinderGeometry(2.4, 5.5, 34, 7), ORANGE, -36, 3, 0);
  boom.rotation.z = Math.PI / 2 + 0.08;
  body.add(boom);
  const fin = mesh(new THREE.BoxGeometry(9, 16, 2), ORANGE, -53, 10, 0);
  fin.rotation.z = -0.35;
  body.add(fin);
  const finTip = mesh(new THREE.BoxGeometry(6, 4, 2.4), WHITE, -56, 17, 0);
  finTip.rotation.z = -0.35;
  body.add(finTip);
  const stab = mesh(new THREE.BoxGeometry(7, 1.6, 16), WHITE, -46, 4, 0);
  body.add(stab);

  // Skids.
  for (const side of [-1, 1]) {
    const skid = mesh(new THREE.CylinderGeometry(1.3, 1.3, 40, 6), DARK, 0, -15, side * 10);
    skid.rotation.z = Math.PI / 2;
    body.add(skid);
    for (const sx of [-8, 10]) {
      const strut = mesh(new THREE.CylinderGeometry(1, 1, 9, 5), DARK, sx, -10.5, side * 8.5);
      strut.rotation.x = side * 0.35;
      body.add(strut);
    }
  }

  // Main rotor.
  const mast = mesh(new THREE.CylinderGeometry(2, 3, 7, 6), DARK, 0, 14, 0);
  body.add(mast);
  const rotor = new THREE.Group();
  rotor.position.set(0, 18, 0);
  for (let i = 0; i < 4; i++) {
    const blade = mesh(new THREE.BoxGeometry(42, 0.8, 3.6), DARK, 21, 0, 0);
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    arm.add(blade);
    rotor.add(arm);
  }
  rotor.add(mesh(new THREE.SphereGeometry(3, 6, 4), ORANGE));
  body.add(rotor);
  const rotorDisc = new THREE.Mesh(
    new THREE.CircleGeometry(43, 24),
    new THREE.MeshBasicMaterial({ color: 0x2a2d38, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.y = 18.5;
  rotorDisc.userData.noOutline = true;
  body.add(rotorDisc);

  // Tail rotor.
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-55, 9, 2.5);
  for (let i = 0; i < 2; i++) {
    const b = mesh(new THREE.BoxGeometry(1.2, 15, 2.2), WHITE);
    b.rotation.z = (i * Math.PI) / 2;
    tailRotor.add(b);
  }
  body.add(tailRotor);

  addOutline(hull, 1.1);
  addOutline(fin, 1);
  addOutline(glass, 0.8);
  shadows(root, true, false);
  rotorDisc.castShadow = false;
  return { root, body, rotor, tailRotor, rotorDisc };
}

/** Red bell buoy, about 64 px tall like the original sprite. Waterline at y = 0. */
export function buildBuoy(): { root: THREE.Group; tilt: THREE.Group; lamp: THREE.Mesh } {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const float = mesh(new THREE.CylinderGeometry(11, 14, 12, 8), 0xd8262b, 0, 0, 0);
  tilt.add(float);
  const band = mesh(new THREE.CylinderGeometry(11.5, 11.5, 3, 8), WHITE, 0, 5, 0);
  tilt.add(band);
  // Lattice tower: four legs and two rings.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const leg = mesh(new THREE.CylinderGeometry(1, 1.3, 34, 4), 0xd8262b, Math.cos(a) * 6, 23, Math.sin(a) * 6);
    leg.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
    tilt.add(leg);
  }
  tilt.add(mesh(new THREE.TorusGeometry(7, 1.2, 4, 8).rotateX(Math.PI / 2), 0xd8262b, 0, 22, 0));
  const bell = mesh(new THREE.CylinderGeometry(3, 6, 8, 8), 0xe8b93a, 0, 27, 0);
  tilt.add(bell);
  tilt.add(mesh(new THREE.TorusGeometry(5, 1.2, 4, 8).rotateX(Math.PI / 2), 0xd8262b, 0, 38, 0));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), toonUnique(0xfff2a8));
  lamp.position.y = 43;
  tilt.add(lamp);
  addOutline(float, 1);
  addOutline(bell, 0.8);
  shadows(root, true, false);
  return { root, tilt, lamp };
}

function padTexture(isBase: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a4f5c';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = isBase ? '#f0642d' : '#ffd23f';
  g.lineWidth = 16;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = 'bold 150px Trebuchet MS, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('H', 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface PadModel {
  root: THREE.Group;
  lights: THREE.Mesh[];
}

/** Helipad: a low platform with an H decal and edge lights. Top at y = 0. */
export function buildHelipad(radius: number, isBase: boolean): PadModel {
  const root = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(radius, radius + 4, 8, 16), 0x9da3ad, 0, -4, 0);
  base.receiveShadow = true;
  root.add(base);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 2, 32),
    new THREE.MeshToonMaterial({ map: padTexture(isBase) }),
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.3;
  top.receiveShadow = true;
  root.add(top);
  const lights: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(2.6, 6, 4), toonUnique(0xffd23f));
    l.position.set(Math.cos(a) * (radius - 1), 1.5, Math.sin(a) * (radius - 1));
    root.add(l);
    lights.push(l);
  }
  addOutline(base, 1);
  if (isBase) {
    // Windsock on a pole.
    const pole = mesh(new THREE.CylinderGeometry(0.8, 0.8, 30, 5), WHITE, radius + 8, 15, 0);
    const sock = mesh(new THREE.ConeGeometry(3.5, 14, 6, 1, true), ORANGE, radius + 8, 28, 7);
    sock.rotation.x = Math.PI / 2;
    root.add(pole, sock);
  }
  return { root, lights };
}

function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d8462b';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px Trebuchet MS, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('RESCUE', 128, 42);
  g.fillText('CONTROL', 128, 80);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Rescue Control HQ (scenery 1 and 2 of the original map). Footprint 2*hw x 2*hd, origin on the ground. */
export function buildHQ(hw: number, hd: number, height: number): THREE.Group {
  const root = new THREE.Group();
  const block = mesh(new THREE.BoxGeometry(hw * 2, height - 30, hd * 2), 0xa7a99d, 0, (height - 30) / 2, 0);
  root.add(block);
  for (let i = 1; i <= 2; i++) {
    root.add(mesh(new THREE.BoxGeometry(hw * 2 + 2, 3, hd * 2 + 2), 0x7d8076, 0, i * ((height - 30) / 3), 0));
  }
  // Control tower with a glass band.
  const tower = mesh(new THREE.BoxGeometry(44, 22, 36), 0xa7a99d, -hw + 30, height - 19, 0);
  const band = mesh(new THREE.BoxGeometry(46, 9, 38), 0x2e6b6f, -hw + 30, height - 16, 0);
  const roof = mesh(new THREE.BoxGeometry(50, 3, 42), 0x7d8076, -hw + 30, height - 7, 0);
  root.add(tower, band, roof);
  // Dishes and antennas.
  const dishGeo = new THREE.SphereGeometry(9, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const [x, z, rx] of [
    [18, -14, 0.9],
    [38, 16, -0.7],
  ] as const) {
    const d = mesh(dishGeo, WHITE, x, height - 26, z);
    d.rotation.x = rx;
    root.add(d);
  }
  for (const [x, z, h] of [
    [-hw + 18, 10, 26],
    [-hw + 42, -10, 18],
    [hw - 12, -20, 22],
  ] as const) {
    root.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, h, 4), 0xdfe3ea, x, height - 4 + h / 2, z));
  }
  // Sign facing the sea side (+z local).
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(56, 21), new THREE.MeshToonMaterial({ map: signTexture() }));
  sign.position.set(16, (height - 30) * 0.55, hd + 0.6);
  sign.userData.noOutline = true;
  root.add(sign);
  // Fuel tank.
  const tank = mesh(new THREE.CapsuleGeometry(9, 22, 4, 8), WHITE, hw - 24, 9, hd + 14);
  tank.rotation.z = Math.PI / 2;
  root.add(tank);
  addOutline(block, 1.2);
  addOutline(tower, 1);
  shadows(root, true, true);
  return root;
}

/** Palm tree with a curved trunk. Origin at the base. */
export function buildPalm(): THREE.Group {
  const root = new THREE.Group();
  const trunkMat = toon(0x9b6a3c);
  let x = 0;
  let y = 0;
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(3 - i * 0.25, 3.5 - i * 0.25, 9, 5), trunkMat);
    const lean = 0.06 + i * 0.05;
    seg.position.set(x + Math.sin(lean) * 4.5, y + 4.5, 0);
    seg.rotation.z = -lean;
    root.add(seg);
    x += Math.sin(lean) * 9;
    y += Math.cos(lean) * 9;
  }
  const crown = new THREE.Group();
  crown.position.set(x, y, 0);
  const leafMat = toon(0x3fa34d);
  const leafGeo = new THREE.ConeGeometry(4.5, 26, 3, 1);
  leafGeo.translate(0, 13, 0);
  leafGeo.scale(1, 1, 0.35);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = (i / 7) * Math.PI * 2;
    leaf.rotation.x = 1.25 + (i % 2) * 0.25;
    crown.add(leaf);
  }
  const nut = toon(0x6b4423);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 0), nut);
    c.position.set(Math.cos(i * 2.1) * 2.6, -2.5, Math.sin(i * 2.1) * 2.6);
    crown.add(c);
  }
  root.add(crown);
  shadows(root, true, false);
  return root;
}

export function buildBush(): THREE.Group {
  const root = new THREE.Group();
  const mat = toon(0x4f9b3a);
  for (const [x, y, z, s] of [
    [0, 6, 0, 8],
    [7, 4, 3, 6],
    [-6, 4, -2, 5.5],
  ] as const) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), mat);
    b.position.set(x, y, z);
    root.add(b);
  }
  shadows(root, true, false);
  return root;
}

export function buildRock(): THREE.Group {
  const root = new THREE.Group();
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(8, 0), toon(0x9c9488));
  r.scale.set(1.3, 0.8, 1);
  r.position.y = 3;
  root.add(r);
  shadows(root, true, false);
  return root;
}

/** A puffy low-poly cloud. */
export function buildCloud(rand: () => number): THREE.Group {
  const root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0xc8d8e8, emissiveIntensity: 0.55 });
  const n = 3 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const s = 30 + rand() * 40;
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), mat);
    p.position.set((i - n / 2) * 38 + rand() * 20, rand() * 18, rand() * 40 - 20);
    p.scale.y = 0.65;
    root.add(p);
  }
  return root;
}
