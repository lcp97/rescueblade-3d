import * as THREE from 'three';
import { airframe, COWL_RECT, FIN_AT, FIN_RECT, HULL_RECT, loadAirframe } from './airframe';
import { buildFigure, hasFigure, hold, loadFigure, tintFigure } from './figure';
import { geometry, join, part, rodGeo, smooth, tube, v3 } from './kit';
import { Flat, P2, Rect, Sheet, Shell } from './skin';
import { surfaceId, SurfaceName } from './surfaces';
import { bakedToon, ModelMaterial } from './toon';

/**
 * The rescue helicopter: the shapes from Blender (airframe.ts), painted in a
 * livery and put together so that it can fly, open its doors, take damage and
 * fall apart. Nose along +x, skids at y = -16 (the sim's skid offset).
 */

/** Fetches the helicopter's files. buildCopter() needs them there. */
export const loadCopter = async (): Promise<void> => void (await loadAirframe());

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
  /** The drawn outline of the hull, which from inside would frame every window in black. */
  outline: THREE.Object3D[];
  /** Soot, dents and cracks, each shown above a damage level (percent). */
  damage: { mesh: THREE.Object3D; from: number }[];
  /** Mouths of the exhausts, where smoke and flames come out of a damaged engine. */
  exhausts: THREE.Object3D[];
  livery: Livery;
  /** Slides a cabin door (1 starboard, -1 port): 0 shut, 1 wide open. */
  slideDoor(side: 1 | -1, open: number): void;
  /** Frees what this copter alone uses: its colours, its skin and the painted sheet. */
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
  regAt?: [number, number, number];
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
  /** false leaves out the band across the tail fin. */
  tail?: boolean;
  /** Pilots in black, with black helmets. */
  darkCrew?: boolean;
  /** Paints more on the hull, over the base colours and under windows and lettering. */
  paint?: (canvas: HullCanvas) => void;
}

/** What a livery paints on: the sheet, with the fuselage, the engine cowling and the tail fin and where they lie in it. */
export interface HullCanvas {
  sheet: Sheet;
  hull: Shell;
  hullRect: Rect;
  cowl: Shell;
  cowlRect: Rect;
  fin: Flat;
  finRect: Rect;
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


const SHEET_W = 2048;
const SHEET_H = 2048;

const css = (c: number) => `#${new THREE.Color(c).getHexString()}`;

const sheets = new Map<string, Sheet>();

/** A band across the tail fin between two heights, along the sweep of its blade. */
export const acrossFin = (from: number, to: number): P2[] => [[-80, from - 5.5], [-60, from], [-46, from + 3.85], [-46, to + 3.85], [-60, to], [-80, to - 5.5]];

/** A polygon moved out evenly, side by side. */
function outset(pts: P2[], by: number): P2[] {
  const n = pts.length;
  let area = 0;
  pts.forEach(([x, y], i) => (area += x * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * y));
  return pts.map(([x, y], i): P2 => {
    const [ax, ay] = pts[(i + n - 1) % n];
    const [bx, by_] = pts[(i + 1) % n];
    const l = Math.hypot(bx - ax, by_ - ay) || 1;
    const k = (by * Math.sign(area)) / l;
    return [x + (by_ - ay) * k, y - (bx - ax) * k];
  });
}

/** Paints the skin of an aircraft: once per livery, shared by every copy. */
function paintSheet(L: Livery): Sheet {
  const known = sheets.get(L.name);
  if (known) return known;
  const S = new Sheet(SHEET_W, SHEET_H);
  const { hull: F, cowl: C, fin: T, windows } = airframe();
  const R = HULL_RECT;
  const Q = COWL_RECT;
  const N = FIN_RECT;
  const body = css(L.body);
  const trim = css(L.trim);
  const belly = css(L.belly);
  const stripe = css(L.stripe);
  const rubber = '#23252c';
  const gloss = L.gloss ?? 0.3;
  for (const r of [R, Q, N]) S.fill(r, { color: body, gloss, glow: L.glow });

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
    S.side(C, Q, [[14.5, 11.2], [12, 12.3], [2, 13], [-12, 13], [-35, 11.6], [-35, 9], [14.5, 9]], { color: belly });
    S.side(C, Q, [[15.2, 11.2], [12, 12.9], [2, 13.6], [-12, 13.6], [-35, 12.1], [-35, 11.6], [-12, 13], [2, 13], [12, 12.3], [14.5, 11.2]], { color: stripe });
  }
  // Darker nose cap and a coloured band before the tail.
  if (L.nose !== false) S.side(F, R, [[31, 3], [29.4, 3], [29.4, -10], [31, -10]], { color: rubber, gloss: 0.2 });
  if (twoTone) for (const [x, w, c] of [[-42.4, 1.5, belly], [-44.7, 1.1, stripe]] as [number, number, string][]) {
    S.side(F, R, [[x, 14], [x - 2.5, 5], [x - 2.5 - w, 5], [x - w, 14]], { color: c });
  }
  if (L.tail !== false) {
    // The fin: a light band with a stripe under it, along the sweep of its blade.
    S.side(T, N, acrossFin(29.6, 34.4), { color: belly });
    S.side(T, N, acrossFin(28.6, 29.6), { color: stripe });
  }

  if (L.badge) {
    // Round badge with a white cross on the cowling.
    const [bx, by] = [-1.4, 16];
    const ring = (r: number): P2[] => Array.from({ length: 28 }, (_, i): P2 => [bx + Math.cos((i / 14) * Math.PI) * r, by + Math.sin((i / 14) * Math.PI) * r]);
    S.side(C, Q, ring(2.35), { color: belly });
    S.side(C, Q, ring(2), { color: stripe });
    for (const [w, h] of [[0.5, 1.4], [1.4, 0.5]]) S.side(C, Q, [[bx - w, by - h], [bx + w, by - h], [bx + w, by + h], [bx - w, by + h]], { color: belly });
  }

  L.paint?.({ sheet: S, hull: F, hullRect: R, cowl: C, cowlRect: Q, fin: T, finRect: N });

  // Lettering and markings.
  const [wx, wy, wh] = L.wordAt ?? [-6.6, -6.4, 3.4];
  if (L.word) S.text(F, R, L.word, wx, wy, wh, { color: css(L.wordColor ?? L.stripe), gloss: 0.3, stretch: 0.98 });
  const [rx, ry, rh] = L.regAt ?? [-32.2, 9.9, 2.1];
  S.text(F, R, L.reg, rx, ry, rh, { color: css(L.lettering), font: '900' });
  S.text(F, R, 'NO STEP', 19.2, -8.9, 0.75, { color: '#4a4a55', font: '700' });

  // Windows: a painted frame round the seals.
  for (const w of windows) S.side(F, R, outset(w, 1.05), { color: trim, gloss: 0.3 });
  S.bleed(R);
  S.map.needsUpdate = S.gloss.needsUpdate = true;
  sheets.set(L.name, S);
  return S;
}

/** What the points of the fittings can be (ROLES in scripts/blender/copter/bag.py, in the same order). */
const ROLES = ['body', 'belly', 'trim', 'stripe', 'dark', 'metal', 'accent', 'blade', 'tip', 'chrome', 'rubber', 'lining', 'floor', 'seat', 'bench', 'panel',
  'steel', 'hot', 'soot', 'black', 'green', 'blue', 'amber', 'white', 'red', 'lamp', 'port', 'starboard', 'orange', 'lens', 'grey', 'strap', 'sky', 'earth'] as const;
type Role = (typeof ROLES)[number];
type RoleLook = [color: number, gloss: number, glow?: number, tex?: SurfaceName];

function rolesOf(L: Livery): Record<Role, RoleLook> {
  const gloss = L.gloss ?? 0.26;
  const glow = L.glow ?? 0;
  return {
    body: [L.body, gloss, glow],
    belly: [L.belly, gloss, glow],
    trim: [L.trim, gloss, glow],
    stripe: [L.stripe, gloss, glow],
    accent: [L.accent, gloss, glow],
    dark: [L.dark, 0.32],
    metal: [L.metal, 0.4, 0, 'metal'],
    blade: [L.blade, 0.12],
    tip: [L.bladeTip, 0.16],
    chrome: [0xc9ced6, 0.7],
    rubber: [0x1f2127, 0.06],
    lining: [0x596070, 0.02],
    floor: [0x3f434d, 0.04],
    seat: [0x5b6170, 0.05],
    bench: [0x2f4f8f, 0.06],
    panel: [0x272a33, 0.08],
    steel: [0x85807b, 0.45, 0, 'metal'],
    hot: [0x8f7358, 0.55, 0, 'metal'],
    soot: [0x26221f, 0.05],
    black: [0x101217, 0.12],
    green: [0x5ad08c, 0.1, 0.6],
    blue: [0x2f7ea6, 0.1, 0.6],
    amber: [0xffb84a, 0.1, 0.7],
    white: [0xf2f2ec, 0.25],
    red: [0xd8262b, 0.2],
    lamp: [0xfff2c4, 0.3, 0.95],
    port: [0xff4a3a, 0.4, 1],
    starboard: [0x4aff7a, 0.4, 1],
    orange: [0xe0522c, 0.12],
    lens: [0x14161c, 0.95],
    grey: [0x8a8f99, 0.3],
    strap: [0x2b2d36, 0.05],
    sky: [0x3f86b4, 0.1, 0.55],
    earth: [0x7a5a38, 0.1, 0.5],
  };
}

/** Attributes every copter shares: they outlive any one of them. */
const shared = new WeakSet<object>();

/** A geometry of its own on the shared points. */
function borrow(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === 'look') continue;
    shared.add(a);
    out.setAttribute(name, a);
  }
  shared.add(g.index!);
  out.setIndex(g.index);
  if (!g.boundingSphere) g.computeBoundingSphere();
  out.boundingSphere = g.boundingSphere!.clone();
  return out;
}

/** Frees a geometry, but not what other copters still draw. */
function giveBack(g: THREE.BufferGeometry): void {
  for (const [name, a] of Object.entries(g.attributes)) if (shared.has(a)) g.deleteAttribute(name);
  if (g.index && shared.has(g.index)) g.setIndex(null);
  g.dispose();
}

const SHADE = new THREE.Color(0x2c2540);

/** Colours and gloss of the fittings in this livery. */
function dressed(g: THREE.BufferGeometry, roles: Record<Role, RoleLook>): THREE.BufferGeometry {
  const out = borrow(g);
  const look = g.attributes.look.array;
  const n = look.length / 2;
  const table = ROLES.map((r) => {
    const [color, gloss, glow, tex] = roles[r];
    return { c: new THREE.Color(color), surf: [Math.round(gloss * 255), Math.round((glow ?? 0) * 255), surfaceId(tex ?? 'none'), 0], lit: glow ?? 0 };
  });
  const color = new Uint16Array(n * 3);
  const surf = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const { c, surf: s, lit } = table[look[i * 2]];
    const k = (1 - look[i * 2 + 1] / 255) * (1 - lit);
    color[i * 3] = c.r * (1 - k + k * SHADE.r) * 65535;
    color[i * 3 + 1] = c.g * (1 - k + k * SHADE.g) * 65535;
    color[i * 3 + 2] = c.b * (1 - k + k * SHADE.b) * 65535;
    surf.set(s, i * 4);
  }
  out.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
  out.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  return out;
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

/** Where the exhausts end, and the height the rotor turns at. */
const EXHAUST = v3(-25.4, 18.2, 6.7);
const HUB_Y = 23.5;

export function buildCopter(L: Livery = RESCUE): CopterModel {
  const A = airframe();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const sheet = paintSheet(L);
  sheet.users++;
  const roles = rolesOf(L);

  // -- Materials ---------------------------------------------------------------
  const skin = new ModelMaterial({ map: sheet.map, normalMap: A.relief, aoMap: A.shade, aoMapIntensity: 0 }, { tex: 'none' });
  skin.glossMap = sheet.gloss;
  // The outline is in the ink of the paint underneath.
  const inkMat = new THREE.MeshBasicMaterial({ map: sheet.map, color: 0x241a2a, side: THREE.BackSide });
  const glassMat = new ModelMaterial({ color: L.glass, transparent: true, opacity: 0.3, depthWrite: false }, { gloss: 0.95 });
  glassMat.clear = true;
  const metal = bakedToon();

  const outline: THREE.Object3D[] = [];
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D = body): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = mat !== inkMat && mat !== glassMat;
    to.add(m);
    return m;
  };
  const painted = (geo: THREE.BufferGeometry, line: THREE.BufferGeometry, to: THREE.Object3D = body) => {
    put(borrow(geo), skin, to);
    outline.push(put(borrow(line), inkMat, to));
  };
  const fittings = (geo: THREE.BufferGeometry, to: THREE.Object3D = body) => put(dressed(geo, roles), metal, to);
  const pane = (geo: THREE.BufferGeometry, to: THREE.Object3D = body) => {
    put(borrow(geo), glassMat, to).renderOrder = 1;
  };
  const group = (x: number, y: number, z: number, to: THREE.Object3D = body) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    to.add(g);
    return g;
  };

  // -- Airframe ------------------------------------------------------------------
  painted(A.skin.hull, A.ink.hull);
  painted(A.skin.cowl, A.ink.cowl);
  // The small fittings throw no shadow that anyone could tell from that of the hull.
  fittings(A.body).castShadow = false;
  pane(A.glass);
  const fin = group(FIN_AT.x, FIN_AT.y, 0);
  painted(A.skin.fin, A.ink.fin, fin);
  fittings(A.finParts, fin).castShadow = false;
  const doors = [0, 1].map((i) => {
    const d = group(0, 0, 0);
    painted(A.skin.doors[i], A.ink.doors[i], d);
    fittings(A.doorParts[i], d).castShadow = false;
    pane(A.doorGlass[i], d);
    return d;
  });
  const slideDoor = (side: 1 | -1, open: number) => {
    const d = doors[side > 0 ? 0 : 1];
    // Out of its frame first, then back along the rail, turning in with the narrowing hull.
    const out = THREE.MathUtils.smoothstep(open, 0, 0.22);
    const back = THREE.MathUtils.smoothstep(open, 0.12, 1);
    d.position.set(-14.6 * back, -0.35 * back, side * (1.15 * out - 1.4 * back));
    d.rotation.y = side * -0.13 * back;
  };

  const crew = new THREE.Group();
  const seats = [[5, L.accent], [-5, L.stripe]] as const;
  /** Puts the pilots in their seats, once their files are there. */
  const board = () => crew.add(...seats.map(([z, st]) => seated(z, st, !!L.darkCrew)));
  if (hasFigure('pilot')) board();
  else loadFigure('pilot').then(board, () => {});
  body.add(crew);

  const exhausts = [-1, 1].map((side) => {
    const o = new THREE.Object3D();
    o.position.set(EXHAUST.x, EXHAUST.y, EXHAUST.z * side);
    body.add(o);
    return o;
  });

  // -- What turns ------------------------------------------------------------------
  const rotor = group(0, HUB_Y, 0);
  fittings(A.hub, rotor);
  const armGeo = dressed(A.arm, roles);
  for (let i = 0; i < 4; i++) {
    const arm = group(0, 0, 0, rotor);
    arm.rotation.y = (i * Math.PI) / 2;
    put(armGeo, metal, arm);
  }
  const rotorDisc = new THREE.Mesh(new THREE.CircleGeometry(46, 56), new THREE.MeshBasicMaterial({ map: discTexture(L.ring ?? 0xffd65a), color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.y = HUB_Y + 0.1;
  body.add(rotorDisc);
  const tailRotor = group(FIN_AT.x, FIN_AT.y, -0.9);
  fittings(A.tailRotor, tailRotor);

  const skids = group(0, 0, 0);
  fittings(A.skids, skids);

  // -- Lights ----------------------------------------------------------------------
  const light = (color: number, x: number, y: number, z: number, r: number) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color }));
    l.position.set(x, y, z);
    body.add(l);
    return l;
  };
  const strobe = [light(0xffffff, -70.4, 36.7, 0, 0.75), light(0xffffff, 5.4, -12.9, 0, 0.8)];
  const beacon = light(0xff3030, -20, 19, 0, 1.05);

  const damage = damageMarks(body);
  const dispose = () => {
    root.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
      else if (o instanceof THREE.Mesh) giveBack(o.geometry);
    });
    for (const m of [skin, inkMat, glassMat, rotorDisc.material, strobe[0].material, strobe[1].material, beacon.material]) (m as THREE.Material).dispose();
    // The last one to wear this livery: painted afresh if it is worn again.
    if (--sheet.users > 0) return;
    sheets.delete(L.name);
    sheet.dispose();
  };
  return { root, body, skids, rotor, tailRotor, rotorDisc, navLights: { strobe, beacon }, hoistTip: v3(-8.5, 11.4, 19.5), fin, crew, outline, damage, exhausts, livery: L, slideDoor, dispose };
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

/** A patch lying on the skin: a disc in (x, way round) lifted just off it. */
function patch(on: Shell, x: number, s: number, r: number, seed: number): THREE.BufferGeometry {
  // Way round per px, from the section's girth.
  const k = 1 / on.girth(x);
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
      const px = Math.min(on.x1 - 1, Math.max(on.x0 + 1, x + Math.cos(a) * q));
      const w = s + Math.sin(a) * q * k;
      const p = on.point(px, w).addScaledVector(on.normal(px, w), 0.2);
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

/** Where the marks go: (x, way round, size) on the hull or the cowling, clear of the windows and of the doors that slide. */
const MARKS: [cowl: boolean, x: number, s: number, r: number][] = [
  [false, 24.6, 0.33, 2.4],
  [false, -30, -0.3, 3],
  [true, -2, 0.62, 3.4],
  [false, 8, -0.78, 2.6],
  [false, -24, 0.62, 3.2],
  [true, -17, -0.4, 3.6],
  [false, 13, 0.8, 3],
  [false, -42, 0.35, 2.4],
  [true, 9, -0.35, 2.8],
  [false, -21, -0.7, 3.4],
  [false, -37, -0.55, 2.6],
  [false, 18, -0.72, 3],
  [true, -10, 0.25, 3.8],
  [false, 5, 0.86, 3.2],
];

/**
 * Visible damage (remake): soot patches and dents spread over the hull, then
 * cracks across the windscreen. Each mark appears past its own damage level
 * and all of them go away when the toolbox repairs the copter.
 */
function damageMarks(body: THREE.Group): { mesh: THREE.Object3D; from: number }[] {
  const { hull, cowl } = airframe();
  const marks: { mesh: THREE.Object3D; from: number }[] = [];
  const soot = new THREE.MeshBasicMaterial({ color: 0x211c1a, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  const dent = new THREE.MeshBasicMaterial({ color: 0x6b3018, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const crack = new THREE.MeshBasicMaterial({ color: 0xf2fbff });
  MARKS.forEach(([up, x, s, r], i) => {
    const m = new THREE.Mesh(patch(up ? cowl : hull, x, s, r, i), i % 3 === 0 ? dent : soot);
    body.add(m);
    marks.push({ mesh: m, from: 12 + i * 5 });
  });
  // Cracks across the windscreen, on both sides of the nose: rays from the hit with a web between them.
  for (const side of [1, -1]) {
    const lines: THREE.BufferGeometry[] = [];
    const on = (x: number, s: number) => hull.point(x, s).addScaledVector(hull.normal(x, s), 0.05);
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
    body.add(m);
    marks.push({ mesh: m, from: 45 });
  }
  for (const m of marks) m.mesh.visible = false;
  return marks;
}
