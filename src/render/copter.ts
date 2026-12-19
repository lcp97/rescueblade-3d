import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeRigid } from './merge';
import { addOutline, shadows, toon } from './toon';

/**
 * The rescue helicopter, modelled in code with some care: a lofted fuselage
 * with a rounded-box cross-section, painted per triangle (orange body, white
 * belly and cheat line, tinted glass, door seams), an engine deck with
 * intakes and exhausts, tapered rotor blades, a fenestron-style tail and a
 * rescue hoist. Nose along +x, skids at y = -16 (the sim's skid offset).
 */

export interface CopterModel {
  root: THREE.Group;
  /** Tilt node: pitch and roll are applied here, heading on root. */
  body: THREE.Group;
  rotor: THREE.Group;
  tailRotor: THREE.Group;
  rotorDisc: THREE.Mesh;
  /** Skids and struts: they stay on the ground while the body sinks on the suspension. */
  skids: THREE.Group;
  /** Navigation lights: red (port), green (starboard), white strobes. */
  navLights: { strobe: THREE.Mesh[]; beacon: THREE.Mesh };
  /** Where the winch cable leaves the hoist arm, in body coordinates. */
  hoistTip: THREE.Vector3;
  /** Tail fin, which rattles when the copter is badly damaged. */
  fin: THREE.Mesh;
  /** Soot, dents and cracks, each shown above a damage level (percent). */
  damage: { mesh: THREE.Object3D; from: number }[];
  /** Flames licking out of the exhausts at critical damage. */
  exhaustFire: THREE.Mesh[];
}

const ORANGE = new THREE.Color(0xf0642d);
const ORANGE_DARK = new THREE.Color(0xc84a1e);
const WHITE = new THREE.Color(0xf7f3ea);
const GLASS = new THREE.Color(0x2e5f7a);
const GLASS_LIGHT = new THREE.Color(0x7fc6e6);
const SEAM = new THREE.Color(0x7a2f14);
const DARK = 0x33363f;
const METAL = 0xb9bec7;

/** Fuselage stations: x, half width, top, bottom (body coordinates). */
const STATIONS: [number, number, number, number][] = [
  [29, 0.6, -0.5, -2.5],
  [27.5, 4.5, 3, -6.5],
  [24, 8, 7, -9.5],
  [18, 10.6, 10.5, -11],
  [10, 11.8, 13, -11.6],
  [0, 12, 13.6, -11.6],
  [-10, 11.6, 13.4, -11],
  [-16, 9.6, 12.6, -8],
  [-21, 6, 11.4, -1.5],
  [-27, 3.9, 10.6, 3.2],
  [-40, 3.1, 10.4, 4.8],
  [-52, 2.6, 10.6, 5.8],
  [-58, 2.4, 11.6, 6.2],
  [-61, 1.2, 11.2, 7.6],
];

function sampleStations(x: number): [number, number, number] {
  const s = STATIONS;
  if (x >= s[0][0]) return [s[0][1], s[0][2], s[0][3]];
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i];
    const b = s[i + 1];
    if (x <= a[0] && x >= b[0]) {
      // Catmull-Rom through neighbouring stations for smooth curves.
      const p0 = s[Math.max(0, i - 1)];
      const p3 = s[Math.min(s.length - 1, i + 2)];
      const t = (a[0] - x) / (a[0] - b[0]);
      const cr = (k: number) => {
        const v0 = p0[k];
        const v1 = a[k];
        const v2 = b[k];
        const v3 = p3[k];
        const t2 = t * t;
        const t3 = t2 * t;
        return 0.5 * (2 * v1 + (-v0 + v2) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (-v0 + 3 * v1 - 3 * v2 + v3) * t3);
      };
      return [Math.max(0.3, cr(1)), cr(2), cr(3)];
    }
  }
  const l = s[s.length - 1];
  return [l[1], l[2], l[3]];
}

/** Livery: what colour the fuselage is at (x, v = -1 bottom..1 top, u = -1 port..1 starboard). */
function livery(x: number, v: number, u: number): THREE.Color {
  const side = Math.abs(u);
  // Windscreen wrapping round the nose, with a centre post.
  if (x > 12 && x < 26 && v > -0.05 + (26 - x) * 0.012 && !(side < 0.06 && v > 0.2)) {
    return v > 0.55 && side < 0.6 ? GLASS_LIGHT : GLASS;
  }
  // Cabin windows and the sliding-door window.
  if (side > 0.72 && v > 0.12 && v < 0.62) {
    if (x > -1 && x < 9) return GLASS;
    if (x > -13.2 && x < -4.6) return GLASS;
  }
  // Sliding-door seams.
  if (side > 0.7 && v > -0.62 && v < 0.75 && (Math.abs(x + 14.4) < 0.55 || Math.abs(x + 3.4) < 0.55)) return SEAM;
  if (side > 0.7 && Math.abs(v - 0.75) < 0.035 && x > -14.4 && x < -3.4) return SEAM;
  // White belly and a cheat line along the whole side.
  if (v < -0.42 && x > -22) return WHITE;
  if (Math.abs(v - (x < -20 ? 0.05 : -0.08)) < 0.07) return WHITE;
  // Darker nose cap and tail tip.
  if (x > 27 || x < -59) return ORANGE_DARK;
  return ORANGE;
}

/** Lofted fuselage painted per triangle. */
function fuselage(): THREE.Mesh {
  const nx = 150;
  const na = 56;
  const x0 = STATIONS[0][0];
  const x1 = STATIONS[STATIONS.length - 1][0];
  const grid: THREE.Vector3[][] = [];
  const uv: [number, number][][] = [];
  const n = 3.2; // superellipse exponent: boxy with round corners
  for (let i = 0; i <= nx; i++) {
    // Denser sections at the nose and around the cabin.
    const t = i / nx;
    const x = x0 + (x1 - x0) * t;
    const [hw, top, bot] = sampleStations(x);
    const cy = (top + bot) / 2;
    const hh = Math.max(0.3, (top - bot) / 2);
    const ring: THREE.Vector3[] = [];
    const ringUV: [number, number][] = [];
    for (let j = 0; j < na; j++) {
      const a = (j / na) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const z = hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      const y = cy + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
      ring.push(new THREE.Vector3(x, y, z));
      ringUV.push([Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]);
    }
    grid.push(ring);
    uv.push(ringUV);
  }
  const pos: number[] = [];
  const col: number[] = [];
  let quadColor = ORANGE;
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    const pa = grid[a[0]][a[1] % na];
    const pb = grid[b[0]][b[1] % na];
    const pc = grid[c[0]][c[1] % na];
    pos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
    for (let k = 0; k < 3; k++) col.push(quadColor.r, quadColor.g, quadColor.b);
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < na; j++) {
      // One colour per quad, from its centre, so paint edges follow the grid.
      const p = grid[i][j].clone().add(grid[i + 1][(j + 1) % na]).multiplyScalar(0.5);
      const ua = uv[i][j];
      const ub = uv[i + 1][(j + 1) % na];
      quadColor = livery(p.x, (ua[1] + ub[1]) / 2, (ua[0] + ub[0]) / 2);
      tri([i, j], [i, j + 1], [i + 1, j]);
      tri([i + 1, j], [i, j + 1], [i + 1, j + 1]);
    }
  }
  // Caps at both ends.
  for (const i of [0, nx]) {
    const c = grid[i].reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(na);
    for (let j = 0; j < na; j++) {
      const a = grid[i][j];
      const b = grid[i][(j + 1) % na];
      if (i === 0) pos.push(c.x, c.y, c.z, b.x, b.y, b.z, a.x, a.y, a.z);
      else pos.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      for (let k = 0; k < 3; k++) col.push(ORANGE_DARK.r, ORANGE_DARK.g, ORANGE_DARK.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Smooth normals across the painted triangles.
  geo.computeVertexNormals();
  const welded = smoothNormals(geo);
  const mat = toon(0xffffff).clone();
  mat.vertexColors = true;
  const m = new THREE.Mesh(welded, mat);
  return m;
}

/** Averages normals of coincident vertices so a non-indexed mesh shades smoothly. */
function smoothNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  const acc = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const v = acc.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
    acc.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = acc.get(key(i))!.clone().normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

function mesh(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.position.set(x, y, z);
  return m;
}

function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, color: THREE.ColorRepresentation, segs = 8): THREE.Mesh {
  const d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), segs), toon(color));
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/** A tapered, slightly twisted blade from root (x = 0) to tip, chord along z. */
function bladeGeometry(length: number, rootChord: number, tipChord: number, thick: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -rootChord / 2);
  shape.lineTo(length - tipChord, -tipChord / 2);
  shape.quadraticCurveTo(length, -tipChord / 2, length, tipChord * 0.1);
  shape.lineTo(length - tipChord * 0.4, tipChord / 2);
  shape.lineTo(0, rootChord / 2);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.4, bevelSize: thick * 0.4, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  g.rotateX(Math.PI / 2);
  return g;
}

export function buildCopter(): CopterModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hull = fuselage();
  body.add(hull);
  const exhaustFire: THREE.Mesh[] = [];

  // Engine deck: fairing, two intakes with grilles, exhausts, mast.
  const deck = mesh(new RoundedBoxGeometry(30, 7, 15, 3, 3), 0xf0642d, -5, 15.6, 0);
  body.add(deck);
  body.add(mesh(new RoundedBoxGeometry(31, 1.2, 15.6, 2, 0.5), 0xf7f3ea, -5, 12.6, 0));
  for (const side of [-1, 1]) {
    body.add(mesh(new RoundedBoxGeometry(5, 3.6, 1.2, 2, 0.5), 0x2a2d38, 4, 16, side * 7.4));
    for (let k = 0; k < 4; k++) body.add(mesh(new THREE.BoxGeometry(0.4, 3, 0.4), 0x8a8f99, 2.3 + k * 1.2, 16, side * 7.95));
    const ex = mesh(new THREE.CylinderGeometry(1.6, 2, 5, 14, 1, true).rotateZ(Math.PI / 2 - 0.25), 0x4a4d57, -21, 16.5, side * 4.5);
    body.add(ex);
    body.add(mesh(new THREE.CircleGeometry(1.5, 14).rotateY(-Math.PI / 2), 0x14151a, -23.5, 17.1, side * 4.5));
    // Flame out of the exhaust, pointing back (cone tip along -x), hidden until critical damage.
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 11, 8).translate(0, 5.5, 0).rotateZ(Math.PI / 2 - 0.25),
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    flame.position.set(-23.6, 17.1, side * 4.5);
    flame.userData.noOutline = true;
    flame.visible = false;
    body.add(flame);
    exhaustFire.push(flame);
  }
  // Panel lines on the deck.
  for (const x of [-12, 2]) body.add(mesh(new THREE.BoxGeometry(0.3, 6.8, 15.2), 0xc84a1e, x, 15.7, 0));
  body.add(mesh(new THREE.CylinderGeometry(1.8, 2.6, 5, 14), DARK, 0, 20.5, 0));

  // Main rotor: hub, pitch links, four tapered blades with yellow tips.
  const rotor = new THREE.Group();
  rotor.position.set(0, 23.5, 0);
  rotor.add(mesh(new THREE.CylinderGeometry(3.6, 3.6, 2, 20), METAL));
  rotor.add(mesh(new THREE.SphereGeometry(2.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xf0642d, 0, 1, 0));
  const bladeGeo = bladeGeometry(40, 3.2, 2.6, 0.5);
  const tipGeo = new THREE.BoxGeometry(3.4, 0.8, 3).translate(39, 0, 0);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    arm.add(mesh(new RoundedBoxGeometry(6, 1.4, 2.4, 2, 0.5), METAL, 4, 0, 0));
    const blade = new THREE.Mesh(bladeGeo, toon(0x2a2d38));
    blade.position.x = 5;
    blade.rotation.x = 0.06;
    arm.add(blade);
    const tip = new THREE.Mesh(tipGeo, toon(0xffd23f));
    tip.position.x = 5;
    tip.rotation.x = 0.06;
    arm.add(tip);
    arm.add(rod(new THREE.Vector3(2.5, -2.4, 1.2), new THREE.Vector3(3.5, 0, 1.2), 0.3, METAL, 5));
    rotor.add(arm);
  }
  body.add(rotor);
  const rotorDisc = new THREE.Mesh(
    new THREE.CircleGeometry(45, 48),
    new THREE.MeshBasicMaterial({ color: 0x2a2d38, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.y = 23.6;
  rotorDisc.userData.noOutline = true;
  body.add(rotorDisc);

  // Tail: swept fin, horizontal stabiliser with end plates, tail rotor on the port side.
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(7, 0);
  finShape.quadraticCurveTo(5, 10, 9, 18);
  finShape.lineTo(4, 19);
  finShape.quadraticCurveTo(0, 12, -3, 2);
  finShape.closePath();
  const fin = new THREE.Mesh(
    new THREE.ExtrudeGeometry(finShape, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 2 }).translate(0, 0, -0.7),
    toon(0xf0642d),
  );
  fin.position.set(-63, 8, 0);
  body.add(fin);
  body.add(mesh(new RoundedBoxGeometry(5, 4, 2.4, 2, 0.8), 0xf7f3ea, -57, 24.5, 0));
  const stab = mesh(new RoundedBoxGeometry(7, 0.9, 22, 2, 0.4), 0xf7f3ea, -49, 9.5, 0);
  body.add(stab);
  for (const side of [-1, 1]) {
    body.add(mesh(new RoundedBoxGeometry(5, 5, 0.8, 2, 0.35), 0xf0642d, -49.5, 10.5, side * 11));
  }
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-58, 16, -2.6);
  const tb = bladeGeometry(7, 1.6, 1.2, 0.35).rotateX(-Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(tb, toon(0xf7f3ea));
    b.rotation.z = (i * Math.PI * 2) / 3;
    tailRotor.add(b);
  }
  tailRotor.add(mesh(new THREE.CylinderGeometry(1.4, 1.4, 1.6, 12).rotateX(Math.PI / 2), DARK));
  // Red tips on the tail rotor blades.
  for (let i = 0; i < 3; i++) {
    const t = mesh(new THREE.BoxGeometry(1.6, 1.4, 0.6), 0xe8262b);
    const a = (i * Math.PI * 2) / 3;
    t.position.set(Math.cos(a) * 7.2, Math.sin(a) * 7.2, 0);
    t.rotation.z = a;
    tailRotor.add(t);
  }
  body.add(tailRotor);
  body.add(mesh(new THREE.CylinderGeometry(1, 1.2, 2.4, 10).rotateX(Math.PI / 2), DARK, -58, 16, -1.6));

  // Skids: curved tubes on cross tubes, in their own group for the suspension.
  const skids = new THREE.Group();
  body.add(skids);
  for (const side of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-22, -15, side * 11),
      new THREE.Vector3(0, -15.2, side * 11),
      new THREE.Vector3(15, -15, side * 11),
      new THREE.Vector3(20.5, -12.8, side * 11),
      new THREE.Vector3(22, -10.5, side * 11),
    ]);
    skids.add(new THREE.Mesh(new THREE.TubeGeometry(path, 32, 1.2, 10, false), toon(DARK)));
    skids.add(mesh(new THREE.SphereGeometry(1.2, 10, 8), DARK, -22, -15, side * 11));
  }
  for (const x of [-10, 9]) {
    const cross = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, -15, -11),
      new THREE.Vector3(x + 0.5, -10, -10),
      new THREE.Vector3(x + 1, -9.5, 0),
      new THREE.Vector3(x + 0.5, -10, 10),
      new THREE.Vector3(x, -15, 11),
    ]);
    skids.add(new THREE.Mesh(new THREE.TubeGeometry(cross, 20, 0.9, 8, false), toon(DARK)));
  }

  // Door rail, handles, steps.
  for (const side of [-1, 1]) {
    const z = side * 12.15;
    body.add(rod(new THREE.Vector3(-15, 10.6, z), new THREE.Vector3(-2, 10.8, z), 0.35, METAL, 6));
    body.add(mesh(new RoundedBoxGeometry(2.6, 0.7, 0.7, 1, 0.3), METAL, -6, 1, side * 12.25));
    body.add(mesh(new RoundedBoxGeometry(9, 0.8, 2.6, 1, 0.3), DARK, -8, -10.6, side * 12.6));
  }

  // Rescue hoist on the starboard side above the door.
  const hoistTip = new THREE.Vector3(-8.5, 11.5, 19.5);
  body.add(rod(new THREE.Vector3(-8.5, 15, 7), new THREE.Vector3(-8.5, 15.6, 19), 1.1, METAL));
  body.add(rod(new THREE.Vector3(-8.5, 12.5, 12.4), new THREE.Vector3(-8.5, 15.2, 17), 0.6, METAL));
  body.add(mesh(new THREE.CylinderGeometry(2.2, 2.2, 4.6, 16).rotateX(Math.PI / 2), 0xffd23f, -8.5, 15.6, 14.4));
  body.add(mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.6, 16).rotateX(Math.PI / 2), DARK, -8.5, 15.6, 12));
  body.add(mesh(new THREE.TorusGeometry(1.6, 0.45, 8, 16), DARK, -8.5, 13.8, 19.4));

  // Searchlight and FLIR ball under the nose, antennas, pitot tubes, mirror.
  const lamp = mesh(new THREE.SphereGeometry(2.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), DARK, 14, -10.8, 4);
  lamp.rotation.z = Math.PI;
  body.add(lamp);
  body.add(mesh(new THREE.CircleGeometry(2, 16).rotateX(Math.PI / 2), 0xfff6c8, 14, -11, 4));
  body.add(mesh(new THREE.SphereGeometry(2.4, 16, 12), 0xd8dbe0, 22, -7.5, -2));
  body.add(mesh(new THREE.CircleGeometry(1.2, 14).rotateY(Math.PI / 2), 0x14151a, 24.4, -7.5, -2));
  body.add(rod(new THREE.Vector3(-26, 10.4, 0), new THREE.Vector3(-33, 17, 0), 0.3, DARK, 5));
  body.add(rod(new THREE.Vector3(-5, -11.5, 0), new THREE.Vector3(-5, -14.5, 0), 0.3, DARK, 5));
  for (const side of [-1, 1]) body.add(rod(new THREE.Vector3(24, 2, side * 4), new THREE.Vector3(29.5, 2.2, side * 4), 0.25, METAL, 5));

  // Lights.
  const light = (color: number, x: number, y: number, z: number, r = 1.1) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color }));
    l.position.set(x, y, z);
    l.userData.noOutline = true;
    body.add(l);
    return l;
  };
  light(0xff3030, -49.5, 13.5, -11.6, 0.9);
  light(0x30ff60, -49.5, 13.5, 11.6, 0.9);
  const strobe = [light(0xffffff, -57, 26.6, 0, 0.9), light(0xffffff, 2, -12, 0, 0.8)];
  const beacon = light(0xff3030, -16, 19.6, 0, 1.2);

  // Markings: RESCUE on the boom, registration on the fin.
  for (const side of [-1, 1]) {
    body.add(label('RESCUE', '#ffffff', '#7a2a10', -38, 8.3, side * 3.6, side, 15, 3.6));
    body.add(label('RB-01', '#2a2d38', '', -61, 16, side * 1.3, side, 7, 2.2));
  }
  body.add(label('✚', '#e8262b', '#ffffff', -5, 15.6, 7.6, 1, 4, 4));
  body.add(label('✚', '#e8262b', '#ffffff', -5, 15.6, -7.6, -1, 4, 4));

  addOutline(hull, 1);
  addOutline(deck, 0.7);
  addOutline(fin, 0.7);
  addOutline(stab, 0.5);
  shadows(root, true, false);
  rotorDisc.castShadow = false;
  const damage = damageMarks(body);
  // Merge what moves together (hull, each blade, tail rotor, skids, fin). The
  // lights, the rotor disc, the flames and the damage marks stay on their own:
  // they are switched on and off while flying.
  const arms = rotor.children.filter((c) => c.children.length > 0);
  mergeRigid(root, [body, rotor, ...arms, tailRotor, skids, fin], [...strobe, beacon]);
  return { root, body, skids, rotor, tailRotor, rotorDisc, navLights: { strobe, beacon }, hoistTip, fin, damage, exhaustFire };
}

/** A point on the hull at station x and angle a (0 = starboard, PI/2 = top), with its outward normal. */
function hullPoint(x: number, a: number): { p: THREE.Vector3; n: THREE.Vector3 } {
  const [hw, top, bot] = sampleStations(x);
  const n = 3.2;
  const cy = (top + bot) / 2;
  const hh = Math.max(0.3, (top - bot) / 2);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const z = hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
  const y = cy + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
  const normal = new THREE.Vector3(0, s / Math.max(0.3, hh), c / Math.max(0.3, hw)).normalize();
  return { p: new THREE.Vector3(x, y, z).addScaledVector(normal, 0.15), n: normal };
}

/**
 * Visible damage (remake): soot patches and dents spread over the hull, then
 * cracks across the windscreen. Each mark appears past its own damage level
 * and all of them go away when the toolbox repairs the copter.
 */
function damageMarks(body: THREE.Group): { mesh: THREE.Object3D; from: number }[] {
  const marks: { mesh: THREE.Object3D; from: number }[] = [];
  const soot = new THREE.MeshBasicMaterial({ color: 0x2a2420, transparent: true, opacity: 0.55, depthWrite: false });
  const dent = new THREE.MeshBasicMaterial({ color: 0x8a3a1a, transparent: true, opacity: 0.5, depthWrite: false });
  const crack = new THREE.MeshBasicMaterial({ color: 0xe8f6ff });
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots: [number, number, number, THREE.Material][] = [];
  for (let i = 0; i < 14; i++) {
    const x = -50 + rand() * 72;
    const side = rand() < 0.5 ? 0 : Math.PI;
    const a = side + (rand() - 0.5) * 1.6;
    spots.push([x, a, 1.4 + rand() * 2.4, i % 3 === 0 ? dent : soot]);
  }
  spots.forEach(([x, a, r, mat], i) => {
    const { p, n } = hullPoint(x, a);
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 10), mat);
    m.position.copy(p);
    m.lookAt(p.clone().add(n));
    m.scale.set(1, 0.6 + (i % 4) * 0.15, 1);
    m.userData.noOutline = true;
    body.add(m);
    marks.push({ mesh: m, from: 12 + i * 5 });
  });
  // Cracks across the windscreen, on both sides of the nose.
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    const origin = hullPoint(20, side > 0 ? 0.45 : Math.PI - 0.45);
    for (let k = 0; k < 5; k++) {
      const len = 2.5 + k * 0.8;
      const line = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.18).translate(len / 2, 0, 0), crack);
      line.rotation.set(0, 0, (k / 5) * Math.PI * 2 + 0.3);
      line.userData.noOutline = true;
      g.add(line);
    }
    g.position.copy(origin.p);
    g.lookAt(origin.p.clone().add(origin.n));
    body.add(g);
    marks.push({ mesh: g, from: 45 });
  }
  for (const m of marks) m.mesh.visible = false;
  return marks;
}

/** A flat text label just off a side of the hull (side +1 starboard, -1 port). */
function label(text: string, fill: string, stroke: string, x: number, y: number, z: number, side: number, w: number, h: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const ctx = canvas.getContext('2d')!;
  ctx.font = `900 ${Math.floor(canvas.height * 0.8)}px Arial Black, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.lineWidth = canvas.height * 0.12;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2 + 2);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.FrontSide }),
  );
  m.position.set(x, y, z);
  m.rotation.y = side > 0 ? 0 : Math.PI;
  m.userData.noOutline = true;
  return m;
}


/**
 * Repaints a copter built by buildCopter in another livery (YellowCopter.ls
 * flies a yellow one): the orange body and its darker trim are swapped in the
 * baked vertex colours and in any material that still carries them.
 */
export function repaintCopter(model: CopterModel, body: number, trim: number): void {
  const pairs: [THREE.Color, THREE.Color][] = [
    [ORANGE, new THREE.Color(body)],
    [ORANGE_DARK, new THREE.Color(trim)],
  ];
  const close = (r: number, g: number, b: number, c: THREE.Color) =>
    Math.abs(r - c.r) < 0.02 && Math.abs(g - c.g) < 0.02 && Math.abs(b - c.b) < 0.02;
  model.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const col = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (col) {
      // Geometry may be shared with the player's copter: repaint a copy.
      m.geometry = m.geometry.clone();
      const a = m.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        for (const [from, to] of pairs) {
          if (close(a.getX(i), a.getY(i), a.getZ(i), from)) {
            a.setXYZ(i, to.r, to.g, to.b);
            break;
          }
        }
      }
      a.needsUpdate = true;
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const out = mats.map((mat) => {
      const c = (mat as THREE.MeshToonMaterial).color;
      if (!c) return mat;
      for (const [from, to] of pairs) {
        if (close(c.r, c.g, c.b, from)) {
          const copy = (mat as THREE.MeshToonMaterial).clone();
          copy.color.copy(to);
          return copy;
        }
      }
      return mat;
    });
    m.material = Array.isArray(m.material) ? out : out[0];
  });
}
