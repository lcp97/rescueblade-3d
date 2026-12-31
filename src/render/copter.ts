import * as THREE from 'three';
import { ball, banded, block, boxes, CHROME, finish, geometry, hoop, ink, join, lathe, latheX, loft, METAL, PAINT, part, plate, rodGeo, SATIN, smooth, tinted, torus, tube, v3, V3 } from './kit';
import { buildFigure, hasFigure, hold, loadFigure, release, tintFigure } from './figure';
import { Body, grown, P2, Rect, rounded, Sheet } from './skin';
import { Look, ModelMaterial } from './toon';

/**
 * The rescue helicopter, modelled in code after a modern twin-engined rescue
 * type: a lofted fuselage with a painted skin (doors, frames, rivets, stripe,
 * lettering), real window openings with clear glass, a cockpit with two
 * pilots, an engine cowling with intakes and exhausts, a shrouded tail rotor,
 * skids with floats and steps, and a rescue hoist. Nose along +x, skids at
 * y = -16 (the sim's skid offset).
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
  /** Navigation lights: white strobes and the red beacon. */
  navLights: { strobe: THREE.Mesh[]; beacon: THREE.Mesh };
  /** Where the winch cable leaves the hoist arm, in body coordinates. */
  hoistTip: THREE.Vector3;
  /** Tail fin with its shroud, which rattles when the copter is badly damaged. */
  fin: THREE.Object3D;
  /** The two pilots (the wreck leaves them out: they got away). */
  crew: THREE.Object3D;
  /** The top of the instrument panel as the pilot sees it, shown only from his seat. */
  console: THREE.Object3D;
  /** The drawn outline of the hull, which from inside would frame every window in black. */
  outline: THREE.Object3D[];
  /** Soot, dents and cracks, each shown above a damage level (percent). */
  damage: { mesh: THREE.Object3D; from: number }[];
  /** Mouths of the exhausts, where smoke and flames come out of a damaged engine. */
  exhausts: THREE.Object3D[];
  livery: Livery;
  /** Frees what this copter alone uses: its geometry, its skin and the painted sheet. */
  dispose(): void;
}

/** Paint scheme of an aircraft. */
export interface Livery {
  name: string;
  body: number;
  trim: number;
  /** Lower fuselage and sweep. */
  belly: number;
  /** Pinstripe between the two, and the lettering on the belly colour. */
  stripe: number;
  lettering: number;
  /** Big word on the cabin side, registration on the boom, badge on the cowling. */
  word: string;
  /** Where the word goes and how high it is (x, y, height), and its colour when not the stripe's. */
  wordAt?: [number, number, number];
  wordColor?: number;
  reg: string;
  badge: boolean;
  /** Skids, hub and fittings. */
  dark: number;
  metal: number;
  accent: number;
  glass: number;
  blade: number;
  bladeTip: number;
  /** Colour of the ring the blade tips draw as they turn (yellow when left out). */
  ring?: number;
  /** Gloss and glow of all the paint, 0..1. */
  gloss?: number;
  glow?: number;
  /** false leaves out the two-tone sweep along the side, or the dark cap on the nose. */
  sweep?: boolean;
  nose?: boolean;
  /** Pilots in black, with black helmets. */
  darkCrew?: boolean;
  /** Paints more on the hull, over the base colours and under doors, windows and lettering. */
  paint?: (canvas: HullCanvas) => void;
}

/** What a livery paints on: the sheet, with the fuselage and the engine cowling and where they lie in it. */
export interface HullCanvas {
  sheet: Sheet;
  hull: Body;
  hullRect: Rect;
  cowl: Body;
  cowlRect: Rect;
}

export const RESCUE: Livery = {
  name: 'rescue',
  body: 0xf0642d,
  trim: 0xc23f16,
  belly: 0xfbf6ea,
  stripe: 0x24365e,
  lettering: 0xfbf6ea,
  word: 'RESCUE',
  reg: 'RB-3D',
  badge: true,
  dark: 0x33363f,
  metal: 0xc3c8d0,
  accent: 0xffd23f,
  glass: 0x8fd0ea,
  blade: 0x34373f,
  bladeTip: 0xffd23f,
};

/** YellowCopter.ls: the other helicopters round the island. */
export const YELLOW: Livery = {
  ...RESCUE,
  name: 'yellow',
  body: 0xf5bd1f,
  trim: 0xc98a12,
  belly: 0xfbf6ea,
  stripe: 0xc8321e,
  lettering: 0x2b2d36,
  word: 'COAST',
  reg: 'YC-04',
  accent: 0xe8432b,
};

/** BlackCopter.ls: black all over. */
export const BLACK: Livery = {
  ...RESCUE,
  name: 'black',
  body: 0x23262f,
  trim: 0x14161c,
  belly: 0x191b22,
  stripe: 0x8f1d1d,
  lettering: 0x6d7280,
  word: '',
  reg: 'X-13',
  badge: false,
  dark: 0x14161c,
  metal: 0x474c58,
  accent: 0x8f1d1d,
  glass: 0x5b2a2a,
  blade: 0x1b1d24,
  bladeTip: 0x8f1d1d,
  darkCrew: true,
};

const FUSELAGE = new Body([
  [30.6, 0.4, -3.6, -4.6, 2],
  [29.6, 4.4, -0.4, -7.6, 2.1],
  [27, 7.4, 2.6, -9.6, 2.3],
  [23, 9.7, 6.4, -10.9, 2.5],
  [17.5, 11.4, 10.6, -11.6, 2.7],
  [10, 12.2, 13, -12, 3],
  [0, 12.4, 13.6, -12, 3.1],
  [-10, 12.2, 13.4, -11.6, 3.1],
  [-17, 10.6, 12.9, -8.4, 2.9],
  [-23, 7.4, 12.2, -2.2, 2.6],
  [-29, 4.6, 11.6, 3, 2.3],
  [-37, 3.4, 11.2, 5.4, 2.1],
  [-48, 2.8, 11.2, 6.6, 2],
  [-55, 2.3, 11.8, 7.2, 2],
]);

const COWL = new Body([
  [15, 0.6, 13.2, 12.4, 2],
  [13.4, 3.4, 14.8, 11.4, 2.2],
  [9, 5.8, 17.2, 10.6, 2.5],
  [3, 7.6, 19.4, 10, 2.8],
  [-4, 8.2, 20.2, 10, 3],
  [-12, 7.8, 19.8, 10, 3],
  [-19, 6.4, 18, 10, 2.7],
  [-25, 4, 15, 9.6, 2.3],
  [-30, 1, 12, 9.6, 2],
]);

const SHEET_W = 2048;
const SHEET_H = 1536;
const FUSELAGE_RECT = new Rect(0, 0, 1, 1024 / SHEET_H);
const COWL_RECT = new Rect(0, 1024 / SHEET_H, 0.5, 512 / SHEET_H);

/** Window openings, in side view. */
const DOOR_WINDOW: P2[] = rounded([[21.6, 5.9], [15.2, 9.9], [3.6, 10.7], [3.6, -0.4], [14.6, -1.2], [20.4, 0.2]], 1.6);
const CABIN_WINDOW_A: P2[] = rounded([[-0.2, 10.5], [-6.1, 10.4], [-6.1, 0.6], [-0.2, 0.4]], 1.7);
const CABIN_WINDOW_B: P2[] = rounded([[-7.6, 10.4], [-13, 10.1], [-13, 1.4], [-7.6, 0.7]], 1.7);
const REAR_WINDOW: P2[] = rounded([[-16.6, 9.4], [-19.6, 9], [-18.6, 4.6], [-16.4, 3.6]], 1.1);
const CHIN_WINDOW: P2[] = rounded([[28, -4.6], [23.8, -4.2], [22.4, -7.4], [25.8, -8.3]], 1);
/** Windscreen panes and roof windows, in (x, way round). */
const WINDSCREEN: P2[] = rounded([[28.3, 0.035], [15.8, 0.022], [15.2, 0.17], [17.2, 0.28], [23.2, 0.335], [27.4, 0.36]], 1.2, 5).map(([x, w]) => [x, Math.max(0.02, w)]);
const ROOF_WINDOW: P2[] = [[13.6, 0.06], [13.6, 0.17], [7.4, 0.2], [7.4, 0.12]];

const css = (c: number) => `#${new THREE.Color(c).getHexString()}`;
const mixed = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

const sheets = new Map<string, Sheet>();

/** Paints the skin of an aircraft: once per livery, shared by every copy. */
function paintSheet(L: Livery): Sheet {
  const known = sheets.get(L.name);
  if (known) return known;
  const S = new Sheet(SHEET_W, SHEET_H);
  const F = FUSELAGE;
  const R = FUSELAGE_RECT;
  const body = css(L.body);
  const trim = css(L.trim);
  const belly = css(L.belly);
  const stripe = css(L.stripe);
  const seam = css(mixed(L.body, 0x20141a, 0.62));
  const seamLow = css(mixed(L.belly, 0x20202c, 0.5));
  const rivet = css(mixed(L.body, 0x20141a, 0.3));
  const rubber = '#23252c';
  const gloss = L.gloss ?? 0.3;
  const C = COWL;
  const Q = COWL_RECT;
  S.fill(R, { color: body, gloss, glow: L.glow });
  S.fill(Q, { color: body, gloss, glow: L.glow });

  // The white sweep: under the nose, along the cabin and up into the boom.
  const sweep = (up: number): P2[] => [
    ...smooth([[31, -4.4], [22, -5.2], [8, -4.6], [-6, -3.4], [-16, -0.8], [-24, 3.4], [-32, 7.4], [-42, 9.4], [-55, 10.2]], 40).map(([x, y]) => [x, y + up * (0.35 + 0.65 * Math.min(1, (31 - x) / 30))] as P2),
    [-55, 4],
    [-20, -13],
    [31, -13],
  ];
  const twoTone = L.sweep !== false;
  if (twoTone) {
    S.side(F, R, sweep(2.3), { color: trim });
    S.side(F, R, sweep(1.15), { color: stripe });
    S.side(F, R, sweep(0), { color: belly });
    // The cowling's cap stripe.
    S.side(C, Q, [[16, 12.6], [2, 13], [-12, 13], [-31, 11.6], [-31, 9], [16, 9]], { color: belly });
    S.side(C, Q, [[16, 13.2], [2, 13.6], [-12, 13.6], [-31, 12.1], [-31, 11.6], [-12, 13], [2, 13], [16, 12.6]], { color: stripe });
  }
  // Darker nose cap and a coloured band before the tail.
  if (L.nose !== false) S.side(F, R, [[31, 3], [28.4, 3], [28.9, -10], [31, -10]], { color: rubber, gloss: 0.12 });
  if (twoTone) for (const [x, w, c] of [[-45, 1.5, belly], [-47.4, 1.1, stripe]] as [number, number, string][]) {
    S.side(F, R, [[x, 13], [x - 2.5, 5], [x - 2.5 - w, 5], [x - w, 13]], { color: c });
  }

  L.paint?.({ sheet: S, hull: F, hullRect: R, cowl: C, cowlRect: Q });

  // Door shapes: seams, a light edge under them, and rivets round the frames.
  const frontDoor: P2[] = rounded([[24.2, 2.2], [15.6, 11.3], [2.4, 11.9], [2.4, -9.8], [15.6, -9.9], [23.4, -4]], 1.8);
  const slideDoor: P2[] = rounded([[1.2, 11.9], [-14.2, 11.6], [-14.2, -9], [1.2, -9.8]], 1.8);
  const clam: P2[] = [[-15.4, 13], [-15.4, -9.4]];
  for (const d of [frontDoor, slideDoor]) {
    S.side(F, R, d, { color: seam, line: 0.42 });
    S.side(F, R, d.map(([x, y]) => [x - 0.28, y - 0.28]), { color: '#ffffff', alpha: 0.28, line: 0.16 });
  }
  S.side(F, R, clam, { color: seam, line: 0.34 }, false);
  S.rivets(F, R, grown(frontDoor, 0.8), 1.3, rivet);
  S.rivets(F, R, grown(slideDoor, 0.8), 1.3, rivet);
  for (const x of [-17.4, -26, -34, -42.6]) {
    S.side(F, R, [[x, 13], [x, -9]], { color: seam, line: 0.2, alpha: 0.7 }, false);
    S.rivets(F, R, [[x - 0.6, 12], [x - 0.6, 2]], 0.9, rivet, 0.1);
  }
  S.side(F, R, [[22, -10.3], [-16, -9.9]], { color: seamLow, line: 0.18, alpha: 0.6 }, false);
  // Small hatches: battery, fuel cap, grab handles recesses.
  for (const h of [rounded([[-19, 1.6], [-23, 2.8], [-23, 6.6], [-19, 6.4]], 0.6), rounded([[-29, 6.6], [-32.6, 7], [-32.6, 9.6], [-29, 9.6]], 0.5)]) S.side(F, R, h, { color: seam, line: 0.2 });
  S.side(F, R, rounded([[-18.4, 9.9], [-20.8, 9.7], [-20.8, 7.7], [-18.4, 7.7]], 0.9), { color: rubber, sides: [-1] });

  // Lettering and markings.
  const [wx, wy, wh] = L.wordAt ?? [-5.4, -7.25, 4];
  if (L.word) S.text(F, R, L.word, wx, wy, wh, { color: css(L.wordColor ?? L.stripe), gloss: 0.3, stretch: 0.98 });
  S.text(F, R, L.reg, -37.5, 9.7, 2.1, { color: css(L.lettering), font: '900' });
  S.text(F, R, 'DANGER ◄', -51.4, 8.4, 0.9, { color: css(L.name === 'black' ? 0x8f1d1d : 0xd8262b), font: '900' });
  S.text(F, R, 'NO STEP', 19.2, -8.6, 0.8, { color: seamLow, font: '700' });

  // Windows: dark rubber seals, a painted frame, and the hole for the glass.
  for (const w of [DOOR_WINDOW, CABIN_WINDOW_A, CABIN_WINDOW_B, REAR_WINDOW, CHIN_WINDOW]) {
    S.side(F, R, grown(w, 0.95), { color: trim, gloss: 0.3 });
    S.side(F, R, grown(w, 0.5), { color: rubber, gloss: 0.05 });
    S.side(F, R, w, { cut: true });
  }
  for (const w of [WINDSCREEN, ROOF_WINDOW]) {
    S.round(F, R, w, { color: rubber, gloss: 0.05, line: 1.9 });
    S.round(F, R, w, { cut: true });
  }
  S.round(F, R, [[28.6, 0], [14.4, 0]], { color: rubber, line: 0.7, sides: [1] }, false);

  // Cowling: panel seams, fasteners, louvres.
  const seam2 = seam;
  for (const x of [8.6, -1, -12.6, -20]) {
    S.side(C, Q, [[x, 21], [x, 9.8]], { color: seam2, line: 0.24 }, false);
    S.rivets(C, Q, [[x - 0.7, 19.6], [x - 0.7, 13.8]], 1, rivet, 0.12);
  }
  for (let k = 0; k < 6; k++) S.side(C, Q, rounded([[-3 - k * 1.3, 17.4], [-3.7 - k * 1.3, 17.4], [-4 - k * 1.3, 14.6], [-3.3 - k * 1.3, 14.6]], 0.2), { color: rubber });
  if (L.badge) {
    // Round badge with a white cross on the cowling.
    const ring = (r: number): P2[] => Array.from({ length: 24 }, (_, i) => [-16.3 + Math.cos((i / 12) * Math.PI) * r, 15.4 + Math.sin((i / 12) * Math.PI) * r * 0.95]);
    S.side(C, Q, ring(2.6), { color: belly });
    S.side(C, Q, ring(2.25), { color: stripe });
    S.side(C, Q, [[-16.9, 17], [-15.7, 17], [-15.7, 13.8], [-16.9, 13.8]], { color: belly });
    S.side(C, Q, [[-17.9, 16], [-14.7, 16], [-14.7, 14.8], [-17.9, 14.8]], { color: belly });
  }
  S.map.needsUpdate = S.gloss.needsUpdate = true;
  sheets.set(L.name, S);
  return S;
}

/** Colours geometry already carries (for painted parts joined under one white mesh). */
const T = tinted;

/** Tapered, cambered and twisted rotor blade from x = 0 to its tip, chord along z. */
function bladeGeo(length: number, rootChord: number, tipChord: number, thick: number, twist: number, droop: number): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cuff = Math.min(1, t / 0.12);
    const sweep = t > 0.92 ? ((t - 0.92) / 0.08) ** 2 : 0;
    const chord = (rootChord + (tipChord - rootChord) * t) * (0.45 + 0.55 * cuff) * (1 - 0.45 * sweep);
    const th = thick * (1.7 - 0.7 * cuff) * (1 - 0.35 * t);
    const a = twist * (1 - t);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < 10; j++) {
      const q = (j / 10) * Math.PI * 2;
      // Teardrop: round leading edge at -z, thin trailing edge.
      const c = Math.cos(q);
      const z = (c * chord) / 2;
      const y = Math.sin(q) * (th / 2) * (0.62 - 0.38 * c);
      ring.push(v3(t * length, y * Math.cos(a) - z * Math.sin(a) - droop * t * t, z * Math.cos(a) + y * Math.sin(a) + sweep * chord * 0.35));
    }
    rings.push(ring);
  }
  return loft(rings, { caps: true, flip: true });
}

/** A pilot from the waist up: flight suit, harness, white helmet with a dark visor. */
function pilot(suit: number, helmet: number, stripe: number): THREE.BufferGeometry {
  const parts = [
    T(lathe(smooth([[0, 0], [2.3, 0.1], [2.5, 2], [2.35, 4], [1.5, 5.6], [0.8, 6.1], [0, 6.2]], 16), 14).scale(0.85, 1, 1.12), suit),
    T(new THREE.CylinderGeometry(0.75, 0.85, 1, 8).translate(0, 6.4, 0), 0xe0a27a),
    T(ball(1.75, 14, 10).translate(0.15, 8.1, 0), 0xe9b48c),
    T(ball(2.1, 18, 12, [1, 1.02, 1]).translate(-0.25, 8.55, 0), helmet, { gloss: 0.4 }),
    T(ball(2.16, 16, 8, [1, 0.62, 0.86]).translate(0.16, 8.45, 0), 0x20242f, { gloss: 0.9 }),
    T(block(0.5, 0.5, 4.36, 0.2).translate(-0.4, 9.9, 0), stripe, { gloss: 0.3 }),
    // Boom microphone.
    T(tube([[-0.2, 7.4, 1.9], [1.2, 6.9, 1.7], [1.95, 6.9, 0.7]], 0.13, 6, 5), 0x23252c),
  ];
  for (const s of [-1, 1]) {
    // Upper arm down, forearm forward to the controls.
    parts.push(T(tube([[0, 5, s * 2.4], [0.6, 2.8, s * 3.1], [3.2, 1.7, s * 2.2], [5, 1.9, s * 1.3]], (t) => 0.95 - 0.3 * t, 10, 8), suit));
    parts.push(T(ball(0.8, 8, 6).translate(5.3, 2, s * 1.2), 0x2a2d38));
    parts.push(T(block(0.35, 5.4, 0.7, 0.1).rotateZ(0.08).translate(2, 3, s * 1), 0xffd23f));
    parts.push(T(ball(0.75, 8, 6).translate(-0.3, 8.3, s * 1.95), 0x23252c));
  }
  return join(parts);
}

/** A pilot at the controls (scripts/make-people.py), with a stripe in the copter's colour over the helmet. */
function seated(z: number, stripe: number, evil: boolean): THREE.Object3D {
  const p = buildFigure('pilot')!;
  if (evil) tintFigure(p, 'pilot', 0x55586a);
  p.root.rotation.y = Math.PI / 2;
  p.root.position.set(7.6, -11.3, z);
  for (const i of [0, 1]) {
    const s = i ? 1 : -1;
    p.legs[i].rotation.set(-1.4, 0, s * 0.08);
    p.knees[i].rotation.x = 1.15;
    hold(p, i, v3(s * 1.1, 10.2, 4.6), v3(s, -0.6, 0));
  }
  const arc = Array.from({ length: 9 }, (_, k) => {
    const a = 0.5 + (k / 8) * 2.1;
    return v3(0, 2.15 + Math.sin(a) * 1.66, 0.05 + Math.cos(a) * 1.92);
  });
  p.head.add(part(tube(arc, 0.34, 12, 6, { squash: 0.3 }), stripe, { gloss: 0.3 }));
  return p.root;
}

/** Bucket seat with a headrest. */
function seat(color: number): THREE.BufferGeometry {
  return join([
    T(block(5.4, 1.4, 5.4, 0.5).translate(0.6, 0, 0), color),
    T(block(1.5, 8, 5.2, 0.6).rotateZ(0.16).translate(-2.8, 4, 0), color),
    T(block(1.2, 2, 3, 0.5).rotateZ(0.12).translate(-3.4, 8.8, 0), color),
    T(block(4, 2.6, 4, 0.3).translate(0.4, -2, 0), 0x2a2d38),
  ]);
}

export function buildCopter(L: Livery = RESCUE): CopterModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const sheet = paintSheet(L);
  sheet.users++;
  const paint: Look = { gloss: L.gloss ?? PAINT.gloss, glow: L.glow };
  const add = (geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: Look = {}, x = 0, y = 0, z = 0, to: THREE.Object3D = body): THREE.Mesh => {
    const m = part(geo, color, look, x, y, z);
    to.add(m);
    return m;
  };

  // -- Hull: fuselage and cowling in one textured mesh, windows cut out ------
  const white = (g: THREE.BufferGeometry) => g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  const skin = new ModelMaterial({ map: sheet.map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }, { tex: 'paint' });
  skin.glossMap = sheet.gloss;
  skin.inside = new THREE.Color(0x454a57);
  const hull = new THREE.Mesh(white(FUSELAGE.geometry(FUSELAGE_RECT, 76, 48)), skin);
  body.add(hull);
  const cowl = new THREE.Mesh(white(COWL.geometry(COWL_RECT, 40, 30)), skin);
  body.add(cowl);
  // Outline in the ink of the paint underneath, with the same holes for the windows.
  const inkMat = new THREE.MeshBasicMaterial({ map: sheet.map, color: 0x241a2a, alphaTest: 0.5, side: THREE.BackSide });
  const outline: THREE.Object3D[] = [];
  for (const g of [FUSELAGE.geometry(FUSELAGE_RECT, 48, 32, 0.55), COWL.geometry(COWL_RECT, 24, 20, 0.5)]) {
    const m = new THREE.Mesh(g, inkMat);
    m.userData.noOutline = true;
    outline.push(m);
    body.add(m);
  }
  // Clear glass just under the frames.
  const glassMat = new ModelMaterial({ color: L.glass, transparent: true, opacity: 0.34, depthWrite: false }, { gloss: 0.95 });
  glassMat.clear = true;
  const glass = new THREE.Mesh(FUSELAGE.geometry(FUSELAGE_RECT, 44, 36, -0.22, -20.5, 29.2), glassMat);
  glass.userData.noOutline = true;
  glass.renderOrder = 1;
  body.add(glass);

  // -- Cockpit and cabin -----------------------------------------------------
  const cabin: THREE.BufferGeometry[] = [
    T(block(38, 1, 19, 0.3).translate(4, -8.8, 0), 0x4b505c),
    T(block(1, 19, 18, 0.3).translate(-15.6, 1.4, 0), 0x6b7180),
    // Instrument panel with screens, and the centre console.
    T(block(3, 4.6, 15, 0.8).rotateZ(0.35).translate(21.4, -4.4, 0), 0x2a2d36),
    T(block(7, 3.4, 3, 0.6).translate(16.6, -6.4, 0), 0x2a2d36),
    T(seat(0x5b6170).translate(7.4, -4.2, 5), 0xffffff),
    T(seat(0x5b6170).translate(7.4, -4.2, -5), 0xffffff),
    // Bench, first aid cabinet and stretcher in the cabin.
    T(block(3.4, 1.6, 17, 0.5).translate(-12.6, -4, 0), 0x2f4f8f),
    T(block(1.4, 6, 17, 0.5).translate(-14.6, -0.4, 0), 0x2f4f8f),
    T(block(12, 1.2, 4.6, 0.5).translate(-4.4, -5.4, -5.6), 0xe04a2a),
    T(block(3, 1, 4, 0.4).translate(-8.6, -4.5, -5.6), 0xf7f3ea),
    T(block(2.6, 3.4, 3.4, 0.3).translate(-1.4, -6.5, 6.8), 0xf7f3ea),
    T(block(0.3, 2, 0.7, 0.05).translate(-0.05, -6.5, 6.8), 0xd8262b),
    T(block(0.3, 0.7, 2, 0.05).translate(-0.05, -6.5, 6.8), 0xd8262b),
  ];
  for (const [z, c] of [[-4.8, 0x7fe0a0], [-1.7, 0x7fc6e6], [1.7, 0x7fc6e6], [4.8, 0xffc46a]] as const) {
    cabin.push(T(block(0.3, 2.1, 2.3, 0.1).rotateZ(0.35).translate(19.95, -3.7, z), c, { glow: 0.8 }));
  }
  for (const z of [-5, 5]) cabin.push(T(rodGeo([14, -8, z], [13.2, -2.6, z], 0.25, 6), 0x23252c), T(ball(0.6, 8, 6).translate(13.2, -2.3, z), 0x23252c));
  add(join(cabin), 0xffffff);
  // What the pilot has before him, higher than the one that is seen from outside.
  /** A lit patch on the panel: how far across and up it, its size, and how far it stands out. */
  const dial = (z: number, up: number, w: number, h: number, color: number, out = 0.05) =>
    T(block(0.2, h, w, 0.03).translate(-out, up, 0).rotateZ(-0.55).translate(18.52, 1.0, z), color, { glow: out ? 0.6 : 0.2 });
  const console3d = part(
    join([
      T(block(4.6, 2.6, 15.6, 1).rotateZ(-0.1).translate(21.2, 0.3, 0), 0x262932),
      T(block(2.4, 4.4, 14.6, 0.6).rotateZ(-0.55).translate(19.6, 0.4, 0), 0x343843),
      ...[-5, -1.7, 1.7, 5].map((z) => dial(z, 0, 2.8, 2.5, 0x10151d, 0)),
      // An artificial horizon, engine bars, a map with the copter on it, and lines of text.
      dial(5, 0.5, 2.3, 1, 0x3f86b4), dial(5, -0.5, 2.3, 1, 0x7a5a38), dial(5, 0, 1.3, 0.14, 0xf2efe4, 0.12),
      ...[0.7, 1.3, 1, 1.6].map((h, i) => dial(2.5 - i * 0.53, (h - 1.9) / 2, 0.3, h, i === 3 ? 0xd9a441 : 0x58b883)),
      dial(-1.7, 0, 2.3, 2, 0x1f5c7c), dial(-1.5, -0.1, 1.1, 0.9, 0x4d8f4a, 0.09), dial(-1.4, 0, 0.25, 0.25, 0xf2efe4, 0.12),
      ...[2, 1.3, 1.7, 0.9].map((w, i) => dial(-3.9 - w / 2, 0.75 - i * 0.48, w, 0.18, 0x58b883)),
      ...[-3.35, 0, 3.35].map((z) => dial(z, 1.75, 0.36, 0.2, 0xe0503c, 0)),
    ]),
    0xffffff,
  );
  console3d.userData.noOutline = console3d.userData.noMerge = true;
  console3d.visible = false;
  const crew = new THREE.Group();
  const evil = !!L.darkCrew;
  const seats = [[5, L.accent], [-5, L.stripe]] as const;
  /** Puts the pilots in their seats, once their files are there. */
  const board = () => {
    const pilots = seats.map(([z, st]) => seated(z, st, evil));
    release(crew);
    crew.clear();
    crew.add(...pilots);
  };
  const boarded = hasFigure('pilot');
  if (!boarded) {
    // Until then, two who are put together in code.
    for (const [z, st] of seats) add(pilot(evil ? 0x23262f : 0x2f4fa0, evil ? 0x2f333f : 0xf7f3ea, st), 0xffffff, {}, 8, -3.5, z, crew);
    loadFigure('pilot').then(board, () => {});
  }
  body.add(crew);

  // -- Engine deck: intakes, exhausts, mast fairing --------------------------
  const exhausts: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    // Intake scoop: a rounded lip round a dark mouth with a mesh of bars.
    const lip = tube([[8.4, 14.6, side * 7], [8.4, 17.6, side * 5.6], [7.4, 18.6, side * 4], [6.6, 17.2, side * 6.9], [6.6, 14.2, side * 8]].map((p) => v3(...(p as V3))), 0.55, 24, 6, { closed: true });
    add(lip, L.body, paint);
    const mouth = [v3(8.3, 14.7, side * 6.9), v3(8.3, 17.5, side * 5.6), v3(7.4, 18.4, side * 4.1), v3(6.6, 17.2, side * 6.8), v3(6.6, 14.4, side * 7.9)];
    const pos = mouth.flatMap((p) => [p.x + 0.1, p.y, p.z + side * 0.15]);
    const fan = [0, 1, 2, 0, 2, 3, 0, 3, 4];
    if (side > 0) fan.reverse();
    add(geometry(pos, fan), 0x191a20);
    for (let k = 1; k < 5; k++) {
      const t = k / 5;
      add(rodGeo([6.7 + 1.6 * t, 14.5, side * (8 - t)], [6.7 + 1.6 * t, 17.5, side * (7 - 1.3 * t)], 0.14, 5), L.metal, METAL);
    }
    // Exhaust: a flared pipe turned out and up, black inside.
    const pipe = tube([[-15, 16, side * 4], [-19, 16.6, side * 4.6], [-23.8, 17.6, side * 5]], (t) => 1.9 + 0.45 * t, 12, 14, { caps: false });
    add(pipe, 0x6b6560, METAL);
    add(tube([[-20, 16.8, side * 4.7], [-24.1, 17.7, side * 5.05]], 2.45, 2, 14, { caps: false }), 0x8a7a68, CHROME);
    const hole = new THREE.CircleGeometry(2.3, 14).rotateY(-Math.PI / 2).rotateZ(-0.2);
    add(hole, 0x0e0e12, {}, -23.6, 17.6, side * 5);
    const outlet = new THREE.Object3D();
    outlet.position.set(-24.4, 17.9, side * 5);
    body.add(outlet);
    exhausts.push(outlet);
  }
  // Mast fairing and swashplate.
  add(lathe(smooth([[4.6, 19], [3.6, 20.2], [2.4, 21], [1.7, 22.6]], 10), 20), L.trim, paint);
  add(lathe([[1.3, 20], [1.3, 23]], 12), L.metal, METAL);
  add(lathe([[0, 21.3], [2.7, 21.3], [2.9, 21.6], [2.7, 22], [0, 22]], 18), L.dark, METAL);

  // -- Main rotor ------------------------------------------------------------
  const rotor = new THREE.Group();
  rotor.position.set(0, 23.5, 0);
  add(lathe([[0, -1.3], [2.6, -1.3], [2.9, -0.9], [2.9, 0.5], [2.2, 1], [0, 1]], 20), L.metal, METAL, 0, 0, 0, rotor);
  add(lathe(smooth([[2.5, 0.9], [2.4, 1.7], [1.5, 2.5], [0, 2.7]], 10), 18), L.body, paint, 0, 0, 0, rotor);
  add(hoop(2.52, 0.18, 20, 5), L.belly, paint, 0, 1.05, 0, rotor);
  // Yellow tips, a white ring before them, and a steel strip along the leading edge.
  const bladePainted = banded(bladeGeo(40, 3.5, 2.9, 0.62, 0.14, 1.1), (p) => p.x, [34.9, 36.2, 37.4], (p, x, out) => {
    out.set(x > 37.4 ? L.bladeTip : x > 34.9 && x < 36.2 ? L.belly : L.blade);
    if (x < 34.9 && p.z < -1.3) out.lerp(new THREE.Color(L.metal), 0.7);
  });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    add(block(5, 1.3, 2.7, 0.45).translate(4, 0, 0), L.metal, METAL, 0, 0, 0, arm);
    add(boxes([[6.6, 0, 0, 1.6, 1.7, 3.1]], L.dark, METAL, 0.4).geometry, L.dark, METAL, 0, 0, 0, arm);
    for (const z of [-0.8, 0.8]) add(new THREE.CylinderGeometry(0.34, 0.34, 2, 6), 0x8f959f, CHROME, 6.6, 0, z, arm);
    // Lead-lag damper and pitch link.
    add(rodGeo([2.6, -0.3, -1.7], [6.2, -0.3, -1.9], 0.42, 7), L.dark, METAL, 0, 0, 0, arm);
    add(rodGeo([2.1, -2, 1.7], [4.6, -0.2, 1.8], 0.24, 6), L.metal, CHROME, 0, 0, 0, arm);
    const b = add(bladePainted, 0xffffff, SATIN, 5.2, 0, 0, arm);
    b.rotation.x = 0.05;
    rotor.add(arm);
  }
  body.add(rotor);
  const rotorDisc = new THREE.Mesh(new THREE.CircleGeometry(46, 56), new THREE.MeshBasicMaterial({ map: discTexture(L.ring ?? 0xffd65a), color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.y = 23.6;
  rotorDisc.userData.noOutline = true;
  body.add(rotorDisc);

  // -- Tail: shrouded rotor in a swept fin, stabiliser with end plates -------
  const fin = new THREE.Group();
  const FX = -58;
  const FY = 16;
  fin.position.set(FX, FY, 0);
  const finShape = new THREE.Shape();
  finShape.moveTo(9.5, -3.6);
  finShape.bezierCurveTo(8.6, -7.4, 5, -10.2, 0, -10.4);
  finShape.bezierCurveTo(-5.6, -10.4, -9.6, -6.4, -9.9, 0);
  finShape.bezierCurveTo(-10, 4, -9.8, 6, -10.6, 9);
  finShape.lineTo(-13.6, 17.6);
  finShape.quadraticCurveTo(-13.8, 18.9, -12.4, 19);
  finShape.lineTo(-8.4, 19);
  finShape.quadraticCurveTo(-7.2, 18.9, -6.6, 17.8);
  finShape.bezierCurveTo(-4.4, 13, -0.6, 10.2, 4, 7.6);
  finShape.bezierCurveTo(7.6, 5.2, 9.8, 1.6, 9.5, -3.6);
  const duct = new THREE.Path();
  duct.absarc(0, 0, 7.5, 0, Math.PI * 2, true);
  finShape.holes.push(duct);
  const finGeo = banded(plate(finShape, 3.4, 0.9, 20), (p) => p.y - 0.25 * p.x, [11.6, 12.5, 16.2], (_p, y, out) => {
    out.set(y > 16.2 ? L.body : y > 12.5 ? L.belly : y > 11.6 ? L.stripe : L.body);
  });
  fin.add(ink(part(finGeo, 0xffffff, paint), 0.6));
  // Duct lip, stator vanes, the gearbox in the middle on three struts.
  add(torus(7.55, 0.55, 36, 6), L.belly, paint, 0, 0, 1.75, fin);
  add(torus(7.55, 0.55, 36, 6), L.belly, paint, 0, 0, -1.75, fin);
  add(latheX(smooth([[0, -2], [1.7, -1.6], [1.9, 0], [1.7, 1], [0, 1.4]], 12), 14).rotateY(Math.PI / 2), L.dark, METAL, 0, 0, 0.6, fin);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    add(rodGeo([Math.cos(a) * 1.5, Math.sin(a) * 1.5, 1], [Math.cos(a) * 7.6, Math.sin(a) * 7.6, 1.1], 0.32, 6), L.metal, METAL, 0, 0, 0, fin);
  }
  // Rudder seam and tail bumper.
  add(boxes([[-7.6, 13.2, 0, 0.3, 11, 3.6, 0, 0, 0.32]], L.trim).geometry, L.trim, {}, 0, 0, 0, fin);
  add(tube([[-3, -10.2, 0], [-5.4, -12.4, 0], [-9.6, -13, 0]], 0.4, 10, 6), L.dark, METAL, 0, 0, 0, fin);
  body.add(fin);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(FX, FY, -0.7);
  const tb = bladeGeo(5.6, 1.7, 1.3, 0.34, 0.5, 0).rotateX(Math.PI / 2 - 0.5);
  for (let i = 0; i < 8; i++) {
    // Uneven spacing, like the quiet shrouded rotors.
    const g = tb.clone().translate(1.4, 0, 0).rotateZ((i / 8) * Math.PI * 2 + (i % 2) * 0.16);
    add(g, i % 4 === 0 ? L.accent : 0xdfe3ea, SATIN, 0, 0, 0, tailRotor);
  }
  add(new THREE.CylinderGeometry(1.7, 1.7, 1.1, 14).rotateX(Math.PI / 2), L.dark, METAL, 0, 0, 0, tailRotor);
  body.add(tailRotor);

  // Stabiliser: a wing section with swept end plates.
  const stabHalf = (side: number) => {
    const rings = [0, 0.5, 1].map((t) => {
      const z = side * (2 + 10.4 * t);
      const c = 6.4 - 1.6 * t;
      return Array.from({ length: 10 }, (_, j) => {
        const q = (j / 10) * Math.PI * 2;
        return v3(-43 - 1.4 * t + (Math.cos(q) * c) / 2, 9 + Math.sin(q) * 0.55 * (0.7 + 0.3 * Math.cos(q)), z);
      });
    });
    return loft(rings, { caps: true, flip: side < 0 });
  };
  body.add(ink(part(join([stabHalf(1), stabHalf(-1)]), L.belly, paint), 0.4));
  for (const side of [-1, 1]) {
    const end = banded(plate([[3.4, -2.6], [-1, -3.6], [-3.6, -2.4], [-5.6, 5], [-3, 5.4], [0.8, 3]], 0.8, 0.3), (p) => p.y, [2, 3], (_p, y, out) => out.set(y > 3 ? L.stripe : y > 2 ? L.belly : L.body));
    const m = ink(part(end, 0xffffff, paint, -43.6, 9.4, side * 12.6), 0.4);
    m.rotation.x = side * 0.1;
    body.add(m);
  }

  // -- Skids: tubes with shoes, steps and folded floats ----------------------
  const skids = new THREE.Group();
  body.add(skids);
  for (const side of [-1, 1]) {
    const z = side * 11.4;
    add(tube([[-22.4, -15, z], [-10, -15.1, z], [8, -15.1, z], [16, -14.9, z], [20.4, -13, z], [22.4, -10.4, z]], 1.1, 34, 10), L.dark, METAL, 0, 0, 0, skids);
    add(tube([[-18, -16, z], [0, -16.05, z], [13, -16, z]], 0.5, 12, 6, { squash: 1.6 }), 0x8a8f99, METAL, 0, 0, 0, skids);
    // Emergency floats, packed along the skids.
    for (const [x, l] of [[11, 8.4], [-15.4, 8.4]]) {
      add(new THREE.CapsuleGeometry(1.55, l - 3, 6, 12).rotateZ(Math.PI / 2), L.accent, paint, x, -12.9, z + side * 0.2, skids);
      for (const dx of [-2.4, 0, 2.4]) add(new THREE.TorusGeometry(1.6, 0.18, 5, 14).rotateY(Math.PI / 2), L.dark, {}, x + dx, -12.9, z + side * 0.2, skids);
    }
    // Step along the cabin door.
    add(block(17, 0.6, 2.4, 0.25).translate(-3, -12.6, side * 13.2), L.dark, METAL, 0, 0, 0, skids);
    for (let k = 0; k < 8; k++) add(block(0.35, 0.2, 2.2, 0.05).translate(-10 + k * 2, -12.2, side * 13.2), 0x8a8f99, METAL, 0, 0, 0, skids);
  }
  for (const x of [-9.4, 8.6]) {
    add(tube([[x, -15, -11.4], [x + 0.3, -12.6, -11], [x + 0.6, -10.4, -7.6], [x + 0.6, -10.2, 0], [x + 0.6, -10.4, 7.6], [x + 0.3, -12.6, 11], [x, -15, 11.4]], 0.95, 28, 8, { squash: 1.4 }), L.dark, METAL, 0, 0, 0, skids);
  }

  // -- Doors, hoist and fittings ---------------------------------------------
  for (const side of [-1, 1]) {
    const on = (x: number, y: number, lift = 0.35) => FUSELAGE.side(x, y, side, lift);
    // Sliding door rail and handles.
    add(tube([on(1, 11.6), on(-6, 11.5), on(-14, 11.2), on(-20, 10.6)], 0.36, 14, 6), L.metal, CHROME);
    for (const [x, y] of [[0.2, -1.6], [4.4, -2.6]]) add(tube([on(x + 1.1, y, 0.1), on(x + 0.9, y, 0.8), on(x - 0.9, y, 0.8), on(x - 1.1, y, 0.1)], 0.22, 8, 5), L.metal, CHROME);
    // Hinges of the front door.
    for (const y of [8.4, -5.4]) add(block(1, 1.4, 0.6, 0.2), L.dark, METAL, 22.4 - (y > 0 ? 3 : 0), y - (y > 0 ? 1.4 : 0), on(22.4 - (y > 0 ? 3 : 0), y - (y > 0 ? 1.4 : 0)).z);
    // Pitot tube, mirror and windscreen wiper.
    add(tube([on(27, -1.6, 0), on(27.4, -1.4, 1.2), v3(31.5, -1.2, on(27.4, -1.4, 1.2).z)], 0.2, 8, 5), L.metal, CHROME);
    const w0 = FUSELAGE.point(27.6, side * 0.1).addScaledVector(FUSELAGE.normal(27.6, side * 0.1), 0.3);
    const w1 = FUSELAGE.point(20, side * 0.19).addScaledVector(FUSELAGE.normal(20, side * 0.19), 0.4);
    add(rodGeo(w0, w1, 0.13, 5), 0x1c1d23);
    // Position lights on the cabin side, red to port and green to starboard.
    add(ball(0.75, 10, 8, [1.4, 1, 0.8]).translate(0, 0, 0), side > 0 ? 0x4aff7a : 0xff4a3a, { glow: 1 }, ...on(-15.2, -4.4, 0.2).toArray());
  }
  // Hoist over the starboard door: arm, drum housing, motor, pulley.
  const hoistTip = new THREE.Vector3(-8.5, 11.5, 19.5);
  add(tube([[-8.5, 14.6, 8.4], [-8.5, 17, 11], [-8.5, 17.2, 15], [-8.5, 16, 19.4]], (t) => 1.15 - 0.35 * t, 14, 8), L.belly, paint);
  add(rodGeo([-8.5, 11.6, 12.4], [-8.5, 16.2, 16], 0.5, 7), L.metal, CHROME);
  body.add(ink(part(new THREE.CapsuleGeometry(2.3, 3.4, 6, 14).rotateX(Math.PI / 2), L.accent, paint, -8.5, 15.4, 13.2), 0.35));
  for (const z of [11.6, 14.8]) add(new THREE.TorusGeometry(2.34, 0.22, 5, 18), L.dark, METAL, -8.5, 15.4, z);
  add(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 10).rotateZ(Math.PI / 2), L.dark, METAL, -6, 15.6, 13);
  add(torus(1.5, 0.42, 18, 7).rotateY(0), L.dark, METAL, -8.5, 14.2, 19.5);
  add(new THREE.CylinderGeometry(1.2, 1.2, 0.5, 14).rotateX(Math.PI / 2), L.metal, CHROME, -8.5, 14.2, 19.5);
  add(boxes([[-8.5, 14.8, 18.9, 0.7, 3, 0.3], [-8.5, 14.8, 20.1, 0.7, 3, 0.3]], L.accent, paint).geometry, L.accent, paint);

  // Searchlight, camera ball, wire cutters, aerials.
  add(lathe(smooth([[2.3, 0], [2.4, 1.2], [1.6, 2.6], [0, 3]], 8), 16), L.dark, METAL, 13, -13.8, 4.6);
  add(new THREE.CylinderGeometry(2, 2, 0.2, 18), 0xfff2c4, { glow: 1 }, 13, -13.85, 4.6);
  add(rodGeo([13, -11, 4.6], [13, -9.6, 4.6], 0.7, 8), L.dark, METAL);
  add(ball(2.3, 18, 12), 0xe4e7ec, METAL, 23.4, -11.6, -2.4);
  add(new THREE.CylinderGeometry(1.2, 1.4, 1.6, 12), L.dark, METAL, 23.4, -9.8, -2.4);
  add(new THREE.CylinderGeometry(1, 1, 0.5, 14).rotateZ(Math.PI / 2), 0x14161c, { gloss: 0.95 }, 25.5, -11.8, -2.4);
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 10).rotateZ(Math.PI / 2), 0xc4261d, { gloss: 0.9 }, 25.2, -10.6, -1.6);
  add(plate([[0, 0], [3.6, 0], [4.8, 4.4], [4.2, 4.6]], 0.4, 0.1), L.dark, METAL, 12.6, 12.7, 0);
  add(plate([[0, 0], [2.6, 0], [4.8, -3.6], [4.2, -3.8]], 0.4, 0.1), L.dark, METAL, 24.6, -10.2, 0);
  add(plate([[0, 0], [2.8, 0], [1, 4], [0, 4]], 0.4, 0.12), L.belly, paint, -32, 11.2, 0);
  add(plate([[0, 0], [2.4, 0], [0.6, -3], [-0.2, -3]], 0.4, 0.12), L.belly, paint, -2, -11.8, 0);
  add(tube([[-34, 11, 1.4], [-34, 13.4, 1.6], [-50, 13.6, 1.4], [-50, 11.4, 1]], 0.14, 20, 5, { tension: 0.1 }), L.metal, CHROME);

  // -- Lights ----------------------------------------------------------------
  const light = (color: number, x: number, y: number, z: number, r = 1.1) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color }));
    l.position.set(x, y, z);
    l.userData.noOutline = true;
    body.add(l);
    return l;
  };
  add(new THREE.CylinderGeometry(1.2, 1.4, 0.8, 12), L.dark, METAL, -20, 18.1, 0);
  const strobe = [light(0xffffff, -70.6, 35.4, 0, 0.8), light(0xffffff, 2, -12.7, 0, 0.8)];
  const beacon = light(0xff3030, -20, 19, 0, 1.1);

  const damage = damageMarks(body);
  // Merge what moves together (body, each blade, tail rotor, skids, fin). The
  // lights, the rotor disc, the flames and the damage marks stay on their own:
  // they are switched on and off while flying.
  const arms = rotor.children.filter((c) => c.children.length > 0);
  finish(root, { joints: [body, rotor, ...arms, tailRotor, skids, fin, crew], skip: [...strobe, beacon], cell: 1.35, shade: 0.55 });
  if (boarded) board();
  body.add(console3d);
  rotorDisc.castShadow = false;
  glass.castShadow = false;
  const dispose = () => {
    release(root);
    for (const m of [skin, inkMat, glassMat, rotorDisc.material]) (m as THREE.Material).dispose();
    // The last one to wear this livery: painted afresh if it is worn again.
    if (--sheet.users > 0) return;
    sheets.delete(L.name);
    sheet.dispose();
  };
  return { root, body, skids, rotor, tailRotor, rotorDisc, navLights: { strobe, beacon }, hoistTip, fin, crew, console: console3d, outline, damage, exhausts, livery: L, dispose };
}

const discs = new Map<number, THREE.CanvasTexture>();
/** Blurred blades: faint streaks, denser at the root, with the painted tips as a thin ring. */
function discTexture(ring: number): THREE.CanvasTexture {
  const known = discs.get(ring);
  if (known) return known;
  const tip = `rgba(${(ring >> 16) & 255},${(ring >> 8) & 255},${ring & 255},`;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  grad.addColorStop(0, 'rgba(40,43,54,0.9)');
  grad.addColorStop(0.25, 'rgba(40,43,54,0.55)');
  grad.addColorStop(0.86, 'rgba(40,43,54,0.8)');
  grad.addColorStop(0.93, `${tip}1)`);
  grad.addColorStop(0.985, `${tip}0.9)`);
  grad.addColorStop(1, `${tip}0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const disc = new THREE.CanvasTexture(c);
  discs.set(ring, disc);
  disc.colorSpace = THREE.SRGBColorSpace;
  return disc;
}

/** A patch lying on the fuselage: a disc in (x, way round) lifted just off the skin. */
function patch(x: number, s: number, r: number, seed: number): THREE.BufferGeometry {
  const [hw, top, bot] = FUSELAGE.at(x);
  // Way round per px, from the section's girth.
  const k = 1 / (((hw + (top - bot) / 2) / 2) * Math.PI);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const n = 14;
  const rings = 3;
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const wob = 1 + 0.28 * Math.sin(a * 3 + seed) + 0.16 * Math.sin(a * 5 - seed * 2);
      const q = (i / rings) * r * (i === rings ? wob : 1);
      const px = Math.min(28, Math.max(-54, x + Math.cos(a) * q));
      const w = s + Math.sin(a) * q * k;
      const p = FUSELAGE.point(px, w).addScaledVector(FUSELAGE.normal(px, w), 0.16);
      pos.push(p.x, p.y, p.z);
      col.push(1, 1, 1, i === rings ? 0 : 1);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j;
      const b = i * n + ((j + 1) % n);
      idx.push(a, b, a + n, b, b + n, a + n);
    }
  }
  const g = geometry(pos, idx);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/**
 * Visible damage (remake): soot patches and dents spread over the hull, then
 * cracks across the windscreen. Each mark appears past its own damage level
 * and all of them go away when the toolbox repairs the copter.
 */
function damageMarks(body: THREE.Group): { mesh: THREE.Object3D; from: number }[] {
  const marks: { mesh: THREE.Object3D; from: number }[] = [];
  const soot = new THREE.MeshBasicMaterial({ color: 0x211c1a, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  const dent = new THREE.MeshBasicMaterial({ color: 0x6b3018, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const crack = new THREE.MeshBasicMaterial({ color: 0xf2fbff });
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const x = -50 + rand() * 72;
    const side = rand() < 0.5 ? 1 : -1;
    const m = new THREE.Mesh(patch(x, side * (0.24 + rand() * 0.42), 1.8 + rand() * 2.8, i), i % 3 === 0 ? dent : soot);
    m.userData.noOutline = true;
    body.add(m);
    marks.push({ mesh: m, from: 12 + i * 5 });
  }
  // Cracks across the windscreen, on both sides of the nose: rays from the hit with a web between them.
  for (const side of [1, -1]) {
    const lines: THREE.BufferGeometry[] = [];
    const on = (x: number, s: number) => FUSELAGE.point(x, s).addScaledVector(FUSELAGE.normal(x, s), 0.2);
    const cx = 22;
    const cs = side * 0.2;
    const ray = (a: number, r: number) => on(cx + Math.cos(a) * r, cs + Math.sin(a) * r * 0.03);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      const len = 2.6 + ((k * 37) % 5) * 0.6;
      lines.push(tube([ray(a, 0), ray(a + 0.12, len * 0.5), ray(a - 0.05, len)], (t) => 0.13 * (1 - t * 0.7), 5, 4));
      const b = ((k + 1) / 7) * Math.PI * 2 + 0.3;
      lines.push(rodGeo(ray(a, 1.3), ray(b, 1.4), 0.07, 4));
    }
    const m = new THREE.Mesh(join(lines), crack);
    m.userData.noOutline = true;
    body.add(m);
    marks.push({ mesh: m, from: 45 });
  }
  for (const m of marks) m.mesh.visible = false;
  return marks;
}
