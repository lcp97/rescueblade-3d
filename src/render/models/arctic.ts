import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, banded, blob, block, CHROME, deckGeo, deckLine, ease, finish, GLASS, hoop, HullSpec, ink, join, ladder, LAMP, lathe, latheX, loft, METAL, PAINT, part, place, plate, railing, rodGeo, SATIN, shade, shipHull, tinted, torus, truss, tube, v3, V3 } from '../kit';
import { ModelMaterial } from '../toon';

/** Level 8 out at sea: the DECON ship, the submarine and its warheads, the claw, the whale and the icebergs. */

const T = tinted;
const WHITE = 0xfbf7ee;
const NAVY = 0x33486b;
const YELLOW = 0xffc72a;
const RED = 0xdc3a2e;
const DARK = 0x2a2d38;
const STEEL_DARK = 0x596273;

type Geos = THREE.BufferGeometry[];

function put(list: Geos, m: THREE.Matrix4, into: Geos): void {
  for (const g of list) into.push(g.applyMatrix4(m));
}

/** "DECON 01" in stencilled white on the colour of the hull. */
function deconTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#33486b';
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#ffc72a';
  g.fillRect(20, 214, 984, 16);
  g.fillStyle = '#fbf7ee';
  g.font = '900 190px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('DECON 01', 512, 112, 960);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The decontamination ship DECON 01 (ShipGreenPace.ls), the level 8 base.
 * Bow at +x, deck at y = 34, bridge aft at x = -86, the hold amidships at
 * x = -8; the helideck at x = +80 is the base pad, placed by the world.
 */
export function buildDeconShip(): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const D = 34;
  const spec: HullSpec = {
    stations: [
      { x: -134, beam: 31, deck: D, keel: -20, flare: 0.9 },
      { x: -100, beam: 34, deck: D, keel: -30, flare: 0.97 },
      { x: 0, beam: 34.4, deck: D, keel: -30, flare: 0.985 },
      { x: 84, beam: 33.6, deck: D, keel: -30, flare: 0.9 },
      { x: 126, beam: 22, deck: D + 1, keel: -28, flare: 0.5 },
      { x: 160, beam: 0.8, deck: D + 5, keel: -10, flare: 0.1 },
    ],
    around: 14,
    along: 60,
    bands: [
      { color: 0xb8362c, to: 1.6 },
      { color: WHITE, to: 4 },
      { color: NAVY, to: (x) => 28.6 + ease(90, 160, x) * 4 },
      { color: YELLOW, to: (x) => 30.6 + ease(90, 160, x) * 4 },
      { color: WHITE, to: 99 },
    ],
  };
  root.add(ink(part(shipHull(spec), 0xffffff, { ...PAINT, tex: 'hull' }), 1));
  const line = deckLine(spec, 0.4, 0, 40);
  root.add(part(shade(deckGeo(deckLine(spec, 1.4, -0.3, 40), 10), (p, _n, o) => o.set(0x5f8a7d).multiplyScalar(0.96 + 0.05 * Math.sin(p.x * 0.35))), 0xffffff, { tex: 'panel' }));
  const at = (x: number): number => {
    let k = 0;
    while (k < line.starboard.length - 2 && line.starboard[k + 1][0] < x) k++;
    return line.starboard[k][2];
  };
  for (const side of [line.port, line.starboard]) {
    list.push(T(tube(side, 0.9, 80, 6), WHITE, PAINT));
    // Rails aft of the helideck, and round the bow.
    root.add(railing(side.filter((p) => p[0] < 32).map(([x, y, z]) => [x, y, z - Math.sign(z) * 0.8] as V3), { h: 7, gap: 9, bars: 3, r: 0.36, color: 0xf2f4f7 }));
    root.add(railing(side.filter((p) => p[0] > 128).map(([x, y, z]) => [x, y, z] as V3), { h: 6, gap: 7, bars: 3, r: 0.34, color: 0xf2f4f7 }));
  }
  root.add(railing([line.port[0], line.starboard[0]].map(([x, y, z]) => [x + 0.8, y, z * 0.96] as V3), { h: 7, gap: 9, bars: 3, r: 0.36, color: 0xf2f4f7 }));
  for (const s of [-1, 1]) {
    // Portholes, fenders, discharge ports, anchor.
    for (let k = 0; k < 6; k++) {
      const x = -124 + k * 13;
      list.push(T(torus(2.3, 0.55, 16, 6).translate(x, 19, s * (at(x) + 0.1)), WHITE, PAINT), T(new THREE.CylinderGeometry(2.2, 2.2, 0.8, 16).rotateX(Math.PI / 2).translate(x, 19, s * at(x)), 0x3a7291, GLASS));
    }
    for (const x of [-90, -50, 66, 92]) list.push(T(tube([[x, D - 1, s * (at(x) + 1)], [x, 16, s * (at(x) + 2.6)]], 0.3, 4, 4), DARK), T(new THREE.CapsuleGeometry(2.4, 7, 6, 14).translate(x, 11, s * (at(x) + 2.8)), 0xf0742d, PAINT));
    list.push(T(plate([[-5, 0], [-3.6, -4], [0, -5.6], [3.6, -4], [5, 0], [3, -2], [1, -3], [1, 6], [-1, 6], [-1, -3], [-3, -2]], 1.6, 0.3).applyMatrix4(place(134, 20, s * 12.4, 0, s * 0.62)), DARK, METAL));
    // Struts holding up the edge of the helideck, which is wider than the ship.
    for (const x of [52, 80, 108]) list.push(T(rodGeo([x, 14, s * at(x) * 0.98], [x, D, s * 43], 1.3, 10), WHITE, PAINT), T(rodGeo([x, D - 0.6, s * 20], [x, D - 0.6, s * 43.6], 1.2, 8), WHITE, PAINT));
  }

  // Superstructure aft: two storeys, the bridge with wings, a funnel, a radar mast.
  const house = (x: number, y: number, w: number, h: number, d: number, r = 1.6) => root.add(ink(part(block(w, h, d, r, 9).translate(x, y + h / 2, 0), WHITE, { ...PAINT, tex: 'panel' }), 0.9));
  house(-86, D, 66, 19, 52);
  house(-87, D + 19, 60, 17, 46);
  house(-80, D + 36, 44, 16, 50, 2.4);
  for (const [x, y, w, d] of [[-86, D + 19, 69, 55], [-86, D + 36, 65, 51], [-80, D + 52, 48, 54]]) list.push(T(block(w, 1.5, d, 0.5).translate(x, y, 0), 0x2f7f86, PAINT));
  list.push(T(block(66.6, 3.4, 52.6, 0.4).translate(-86, D + 3, 0), NAVY, PAINT), T(block(44.6, 2, 50.6, 0.4).translate(-80, D + 38.4, 0), YELLOW, PAINT));
  const lit = (k: number) => (k % 4 === 1 ? T(block(5, 5, 1.4, 0.9), 0xffd98a, { gloss: 0.6, glow: 0.45 }) : T(block(5, 5, 1.4, 0.9), 0x3a7291, GLASS));
  for (const s of [-1, 1]) {
    const turn = s < 0 ? Math.PI : 0;
    for (let k = 0; k < 6; k++) {
      const x = -112 + k * 10.6;
      if (k === 4) {
        put([T(block(8, 14, 1.2, 0.8), 0x2f7f86, PAINT), T(new THREE.CylinderGeometry(1.5, 1.5, 1.7, 14).rotateX(Math.PI / 2).translate(0, 3, 0), 0x3a7291, GLASS)], place(x, D + 8.4, s * 26.2, 0, turn), list);
      } else put([T(block(6.6, 6.6, 1, 1.2), 0xd3d9e2, PAINT), lit(k)], place(x, D + 11, s * 26.2, 0, turn), list);
      put([T(block(6.6, 6.6, 1, 1.2), 0xd3d9e2, PAINT), lit(k + 2)], place(x + 2, D + 28, s * 23.2, 0, turn), list);
    }
    // The bridge's side windows, and its wings.
    put([T(block(34, 7, 1.4, 0.8), 0x3a7291, GLASS), ...[-1.5, -0.5, 0.5, 1.5].map((k) => T(block(1, 7, 1.8, 0.2).translate(k * 8.4, 0, 0), WHITE))], place(-78, D + 45.4, s * 25.2, 0, turn), list);
    list.push(T(block(14, 1.6, 9, 0.5).translate(-68, D + 36, s * 29), 0x2f7f86, PAINT), T(rodGeo([-68, D + 35, s * 32], [-68, D + 22, s * 24], 0.8, 8), WHITE, PAINT));
    root.add(railing([[-75, D + 36.8, s * 32.8], [-61.4, D + 36.8, s * 32.8], [-61.4, D + 36.8, s * 25]], { h: 6, gap: 6, bars: 2, r: 0.32, color: 0xf2f4f7 }));
    // Enclosed lifeboats on davits.
    list.push(T(ball(1, 26, 14, [11, 4.2, 4]).translate(-96, D + 25.6, s * 29), 0xf0742d, PAINT), T(ball(1, 26, 6, [11.3, 0.9, 4.3]).translate(-96, D + 25, s * 29), WHITE, PAINT), T(block(5, 2.6, 3.6, 0.8).translate(-101, D + 30, s * 29), 0xf0742d, PAINT));
    for (const x of [-104, -88]) list.push(T(tube([[x, D + 19, s * 24], [x, D + 30, s * 25], [x, D + 33.4, s * 28], [x, D + 31.6, s * 30]], 0.8, 14, 7), 0xd3d9e2, PAINT));
  }
  for (let k = -2; k <= 2; k++) {
    list.push(T(block(1.5, 7.4, 8.4, 0.5).translate(-57.8, D + 45.4, k * 9.2), 0x3a7291, GLASS));
    if (k < 2) list.push(T(block(1.9, 7.6, 1, 0.2).translate(-57.8, D + 45.4, k * 9.2 + 4.6), WHITE));
    list.push(T(block(1.2, 6.6, 6.6, 1.2).translate(-56.8, D + 28, k * 8.6), 0xd3d9e2, PAINT), T(block(1.6, 5, 5, 0.9).translate(-56.8, D + 28, k * 8.6), 0x3a7291, GLASS));
    if (k) list.push(T(block(1.2, 6.6, 6.6, 1.2).translate(-52.8, D + 11, k * 9), 0xd3d9e2, PAINT), T(block(1.6, 5, 5, 0.9).translate(-52.8, D + 11, k * 9), 0x3a7291, GLASS));
  }
  list.push(T(block(1.4, 14, 9, 0.8).translate(-52.8, D + 8.4, 0), 0x2f7f86, PAINT));
  const oval = (t: number) => Array.from({ length: 28 }, (_, j) => v3(-111 - t * 4 + Math.sin((j / 28) * Math.PI * 2) * (9 - t * 1.4), D + 34 + t * 28, Math.cos((j / 28) * Math.PI * 2) * (7 - t)));
  root.add(ink(part(banded(loft([0, 0.3, 0.6, 0.85, 1].map(oval), { flip: true }), (p) => p.y, [D + 42, D + 53, D + 58], (p, _f, o) => o.set(p.y < D + 42 ? NAVY : p.y < D + 53 ? YELLOW : p.y < D + 58 ? NAVY : DARK)), 0xffffff, { ...PAINT, tex: 'panel' }), 0.8));
  list.push(T(new THREE.CylinderGeometry(6.8, 6.8, 0.4, 28).scale(1.1, 1, 0.88).translate(-115, D + 61.6, 0), 0x17181f));
  for (const z of [-2.4, 2.4]) list.push(T(lathe([[1.7, 0], [1.7, 5], [1.3, 5]], 14).translate(-115, D + 60, z), STEEL_DARK, METAL));
  for (const s of [-1, 1]) {
    // A white flower on the funnel: clean seas.
    for (let k = 0; k < 5; k++) list.push(T(ball(1, 10, 6, [1.7, 1.7, 0.6]).translate(-113 + Math.sin(k * 1.257) * 2.1, D + 47.5 + Math.cos(k * 1.257) * 2.1, s * 6.6), WHITE));
    list.push(T(ball(1.2, 10, 6).translate(-113, D + 47.5, s * 6.7), 0xf0742d));
  }
  root.add(truss([-76, D + 52, 0], [-76, D + 80, 0], 7, 2.6, 5, 0.6, WHITE, WHITE, PAINT));
  list.push(T(block(9, 1, 9, 0.3).translate(-76, D + 72, 0), 0xd3d9e2), T(block(3, 2, 22, 0.8).rotateY(0.5).translate(-72, D + 74.4, 0), RED, PAINT), T(rodGeo([-72, D + 71, 0], [-72, D + 74, 0], 0.7, 8), STEEL_DARK));
  for (const z of [-7, 7]) list.push(T(rodGeo([-76, D + 76, 0], [-76, D + 76, z], 0.4, 6), WHITE), T(rodGeo([-76, D + 74, z], [-76, D + 84, z], 0.24, 5), WHITE));
  list.push(T(ball(1.8, 14, 8).translate(-76, D + 86, 0), 0xff4a3a, LAMP), T(rodGeo([-76, D + 79, 0], [-76, D + 85, 0], 0.6, 7), WHITE), T(ball(4.2, 20, 12).translate(-92, D + 57, 14), WHITE, PAINT), T(lathe([[3, 0], [2.4, 3]], 14).translate(-92, D + 52, 14), 0xd3d9e2), T(ball(3.2, 18, 10).translate(-92, D + 56, -14), WHITE, PAINT), T(lathe([[2.4, 0], [1.8, 3]], 14).translate(-92, D + 52, -14), 0xd3d9e2));

  // The hold: a coaming with hazard stripes, padded walls, a lit cradle down in the dark.
  for (const s of [-1, 1]) {
    list.push(T(block(66, 5, 4, 0.7, 12).translate(-8, D + 1.6, s * 22), YELLOW, PAINT), T(block(5, 5, 48, 0.7, 12).translate(-8 + s * 30.5, D + 1.6, 0), YELLOW, PAINT));
    for (let k = -5; k <= 5; k++) list.push(T(plate([[-2.6, -2], [0.4, -2], [2.6, 2], [-0.4, 2]], 4.4, 0.05).translate(-8 + k * 5.8, D + 2, s * 22), DARK));
    for (let k = -3; k <= 3; k++) list.push(T(plate([[-2.6, -2], [0.4, -2], [2.6, 2], [-0.4, 2]], 5.4, 0.05).rotateY(Math.PI / 2).translate(-8 + s * 30.5, D + 2, k * 6), DARK));
    for (const x of [-34, 18]) list.push(T(ball(1.4, 12, 8).translate(x, D + 5.4, s * 22), 0xffa02a, LAMP));
  }
  list.push(T(new THREE.BoxGeometry(57, 0.6, 41).translate(-8, D + 0.5, 0), 0x1a1d27));
  for (const x of [-26, -8, 10]) list.push(T(lathe([[7, 0], [7, 1.4], [5.6, 1.6], [5.4, 0.6]], 26).translate(x, D + 0.8, 0), 0x7dff9a, { glow: 0.5 }), T(new THREE.CylinderGeometry(5.4, 5.4, 0.5, 24).translate(x, D + 0.9, 0), 0x24343a));
  // Water monitors and tanks of decontaminant along the sides; a folded crane between the hold and the bridge.
  for (const s of [-1, 1]) {
    for (const x of [-26, 8]) {
      list.push(T(lathe([[2.4, 0], [2.4, 1], [1.3, 1.6], [1.3, 5.4]], 14).translate(x, D, s * 28.6), RED, PAINT));
      list.push(T(rodGeo([x, D + 5.6, s * 27.6], [x, D + 8.6, s * 33.4], 1.2, 12, 0.7), RED, PAINT), T(ball(1.7, 12, 8).translate(x, D + 5.6, s * 28.4), RED, PAINT), T(hoop(1.8, 0.3, 14, 5).translate(x, D + 5, s * 25.6), DARK));
    }
    list.push(T(new THREE.CapsuleGeometry(2.8, 9, 6, 16).rotateZ(Math.PI / 2).translate(-9, D + 4, s * 29), 0x5fc46a, PAINT));
    for (const x of [-13, -5]) list.push(T(block(1.6, 3, 5, 0.3).translate(x, D + 1.4, s * 29), STEEL_DARK), T(hoop(2.9, 0.3, 16, 5).rotateZ(Math.PI / 2).translate(x, D + 4, s * 29), WHITE));
  }
  list.push(T(lathe([[4, 0], [4, 1.4], [2.8, 2.2], [2.5, 12], [3.4, 13], [3.4, 14.4]], 18).translate(-46, D, -20), YELLOW, PAINT));
  list.push(T(block(8, 6, 7, 0.9).translate(-46, D + 17, -20), YELLOW, PAINT), T(block(4, 4.4, 3.4, 0.5).translate(-43, D + 17.4, -15), 0x3a7291, GLASS));
  root.add(truss([-46, D + 19, -18], [-46, D + 24, 26], 4, 2, 9, 0.5, YELLOW, YELLOW, PAINT));
  list.push(T(rodGeo([-46, D + 24, 26], [-46, D + 14, 26], 0.2, 4), DARK), T(ball(1.6, 12, 8).translate(-46, D + 13, 26), RED, PAINT));
  // Forecastle: windlass, bollards, jackstaff with a flag. Aft: capstans, a RIB under its cover.
  list.push(T(new THREE.CylinderGeometry(2.6, 2.6, 12, 16).rotateX(Math.PI / 2).translate(134, D + 4, 0), STEEL_DARK, METAL), T(block(6, 3, 8, 0.5).translate(134, D + 2.4, 0), YELLOW, PAINT));
  for (const s of [-1, 1]) for (const [x, z] of [[138, 7], [-128, 22]]) list.push(T(lathe([[1.4, 0], [1.4, 3], [2.2, 3.6], [2.2, 4.4], [0, 4.6]], 12).translate(x, D + (x > 0 ? 1.4 : 0), s * z), DARK, METAL));
  list.push(T(rodGeo([156, D + 4, 0], [158, D + 24, 0], 0.5, 6), WHITE, METAL));
  root.add(part(join(list), 0xffffff));
  finish(root, { receive: true, shade: 0.55, cell: 3 });
  const tex = deconTexture();
  for (const side of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(64, 16), new ModelMaterial({ map: tex }));
    p.position.set(8, 17, side * 34.9);
    if (side < 0) p.rotation.y = Math.PI;
    p.userData.noOutline = true;
    p.receiveShadow = true;
    root.add(p);
  }
  return root;
}

/** The surfaced submarine (SUBMAR_2): bow at +x, deck at y = 12, conning tower at x = -62. */
export function buildSubmarine(): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const HULL = 0x4a5268;
  const DECK = 0x363c4e;
  // Teardrop hull, red below the waterline with a pale boot line.
  const prof: [number, number][] = [[1.4, -123], [3.6, -114], [7.4, -102], [11.6, -86], [14.6, -66], [16, -40], [16.2, 0], [16.2, 60], [15.6, 84], [13.6, 102], [10.4, 114], [6, 121.4], [2.4, 124], [0, 124.4]];
  const curve = new THREE.CatmullRomCurve3(prof.map(([r, x]) => v3(x, r, 0)));
  const hull = latheX(curve.getPoints(60).map((p) => [Math.max(0, p.y), p.x] as [number, number]), 44, 80).translate(0, -4, 0);
  root.add(ink(part(banded(hull, (p) => p.y, [-0.6, 0.8], (p, _f, o) => o.set(p.y < -0.6 ? 0xa8382f : p.y < 0.8 ? 0xe8e4d8 : HULL)), 0xffffff, { gloss: 0.42, tex: 'panel' }), 1));
  // Casing: the flat walking deck, its sides slotted with limber holes.
  const W = (x: number) => 7.6 * ease(-116, -84, x) * (1 - 0.8 * ease(86, 116, x));
  const ring = (x: number) => {
    const w = W(x);
    const y = 12 - 7 * ease(96, 117, x) - 8 * ease(-90, -114, x);
    return [v3(x, y - 5, -w - 2.6), v3(x, y - 0.8, -w - 0.6), v3(x, y, -w), v3(x, y, 0), v3(x, y, w), v3(x, y - 0.8, w + 0.6), v3(x, y - 5, w + 2.6)];
  };
  root.add(part(shade(loft(Array.from({ length: 45 }, (_, i) => ring(-114 + (i * 231) / 44)), { closed: false, flip: true }), (_p, n, o) => o.set(n.y > 0.8 ? DECK : HULL)), 0xffffff, SATIN));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 26; k++) {
      const x = -86 + k * 6.6;
      list.push(T(block(3.6, 1.1, 1, 0.4).translate(x, 8.6, s * (W(x) + 1.7)), 0x1b1e28));
    }
    // A white safety line each side of the deck, and hydroplanes at the bow.
    list.push(T(new THREE.BoxGeometry(176, 0.2, 0.7).translate(0, 12.1, s * 6.4), 0xe8e4d8));
    const plane = plate([[-7, 0], [5, 0], [3, 13], [-5, 13]], 1.6, 0.6).rotateX((s * Math.PI) / 2);
    list.push(T(plane.translate(92, -2, s * 11), HULL, METAL));
    // Torpedo doors, draught marks, a row of anodes.
    for (const [y, z] of [[-2, 6.4], [-6.6, 6.8]]) list.push(T(torus(1.8, 0.4, 16, 6).applyMatrix4(place(117, y, s * z, 0, Math.PI / 2 - s * 0.65)), 0x1b1e28));
    for (let k = 0; k < 5; k++) list.push(T(block(0.9, 0.7, 0.4, 0.05).translate(104, -3 + k * 1.9, s * 12.4), 0xe8e4d8));
  }

  // Conning tower: a fair-shaped sail with its cockpit, windows, planes and masts.
  const sail = (t: number, k = 1) => Array.from({ length: 36 }, (_, j) => {
    const a = (j / 36) * Math.PI * 2;
    const c = Math.cos(a);
    const x = c > 0 ? Math.pow(c, 0.75) * 15 : -Math.pow(-c, 0.9) * 18;
    return v3(-62 + (x - t * 1.4) * k, 11 + t * 33, Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.8) * (7.6 - t * 1.4) * k);
  });
  root.add(ink(part(loft([sail(0, 1.12), sail(0.06, 1.02), sail(0.12), sail(0.5), sail(0.95), sail(1, 0.95), sail(1.01, 0.8)], { caps: true }), HULL, { gloss: 0.42, tex: 'panel' }), 0.9));
  list.push(T(block(8, 1.2, 6.4, 0.5).translate(-54, 44.2, 0), 0x1b1e28));
  root.add(railing([[-49.6, 44, -3.6], [-49.6, 44, 3.6], [-58, 44, 4.4], [-58, 44, -4.4]], { h: 4, gap: 4, bars: 2, r: 0.26, color: 0xe8e4d8, closed: true }));
  for (let k = -1; k <= 1; k++) list.push(T(block(1.2, 2.6, 2.6, 0.5).applyMatrix4(place(-47.9 - Math.abs(k) * 1.1, 39, k * 3.2, 0, Math.PI - k * 0.5)), 0x5fb0cf, GLASS));
  for (const s of [-1, 1]) {
    list.push(T(plate([[-5, 0], [5, 0], [3.4, 12], [-3.4, 12]], 1.5, 0.6).rotateX((s * Math.PI) / 2).translate(-60, 30, s * 6), HULL, METAL));
    // Emblem: a white ring with a red star, and hull numbers as bars.
    list.push(T(new THREE.CylinderGeometry(4.4, 4.4, 0.7, 26).rotateX(Math.PI / 2).translate(-67, 25, s * 7.3), 0xe8e4d8, PAINT));
    list.push(T(plate(Array.from({ length: 10 }, (_, i) => [Math.sin((i / 10) * Math.PI * 2) * (i % 2 ? 1.5 : 3.7), Math.cos((i / 10) * Math.PI * 2) * (i % 2 ? 1.5 : 3.7)] as [number, number]), 1.1, 0.1).translate(-67, 25, s * 7.4), RED, PAINT));
    root.add(ladder(-76, 12, s * 6.6, 22, s < 0 ? Math.PI : 0, 3.2, 0x9aa3b4));
    list.push(T(ball(0.9, 10, 6).translate(-58, 41, s * 6.6), s > 0 ? 0x4dff7a : 0xff4a3a, LAMP));
  }
  const mast = (x: number, z: number, r: number, h: number) => list.push(T(lathe([[r * 1.5, 42], [r * 1.5, 45], [r, 45.6], [r, h]], 12).translate(x, 0, z), 0x9aa3b4, METAL));
  mast(-62, 1.6, 1.1, 60);
  list.push(T(block(4.4, 3.4, 2.6, 0.8).translate(-61.4, 61, 1.6), 0x9aa3b4, METAL), T(new THREE.CylinderGeometry(1, 1, 0.6, 14).rotateZ(Math.PI / 2).translate(-59.1, 61, 1.6), 0x5fd0ff, GLASS));
  mast(-67, -1.4, 0.9, 55);
  list.push(T(block(1.6, 2, 11, 0.6).rotateY(0.4).translate(-67, 56, -1.4), 0xe8e4d8, PAINT));
  mast(-72, 0.6, 0.7, 52);
  list.push(T(ball(1.7, 12, 8).translate(-72, 53, 0.6), 0xe8e4d8, PAINT), T(rodGeo([-74.6, 43, 0], [-76, 66, 0], 0.26, 5, 0.12), 0x9aa3b4));

  // Missile hatches on the fore deck, where the warheads sit, their lids swung open to one side.
  for (const x of [18, 38, 57]) {
    list.push(T(lathe([[7, 11.4], [7, 13.4], [6.4, 14], [5.6, 14], [5.4, 12.6]], 30).translate(x, 0, 0), 0xe0e4ea, METAL), T(new THREE.CylinderGeometry(5.5, 5.5, 0.4, 28).translate(x, 12.5, 0), 0x1b1e28));
    list.push(T(hoop(7.8, 0.4, 30, 5).translate(x, 12.2, 0), YELLOW));
    const lid = lathe([[0, -0.9], [6.4, -0.9], [6.6, 0], [5.4, 1.4], [0, 2]], 28);
    list.push(T(lid.applyMatrix4(place(x, 15.6, -11.2, -1.9)), HULL, METAL), T(block(3, 3.4, 2, 0.5).translate(x, 13, -8), 0x9aa3b4, METAL));
  }
  // Cleats, a hatch and a stern light on the after deck.
  for (const x of [-98, -34, 4, 74, 92]) for (const s of [-1, 1]) list.push(T(rodGeo([x - 1.8, 12.9, s * 5], [x + 1.8, 12.9, s * 5], 0.45, 7), 0x9aa3b4, METAL), T(new THREE.CylinderGeometry(0.4, 0.4, 1, 6).translate(x, 12.4, s * 5), 0x9aa3b4));
  for (const x of [-24, 74]) list.push(T(lathe([[3.4, 12], [3.4, 13], [2.8, 13.6], [0, 13.9]], 20).translate(x, 0, 0), 0x6d7690, METAL), T(hoop(1.4, 0.24, 14, 5).translate(x, 14.2, 0), 0xe8e4d8));
  // Tail: cruciform fins and a skewed screw in bronze.
  for (let k = 0; k < 4; k++) list.push(T(plate([[-120, 2], [-98, 2], [-104, 17], [-118, 17]], 1.8, 0.7).applyMatrix4(place(0, -4, 0, (k * Math.PI) / 2)), k === 0 ? RED : HULL, METAL));
  list.push(T(latheX([[0, -131], [1.4, -129], [2, -126], [2, -122]], 18).translate(0, -4, 0), 0xc8923a, CHROME));
  for (let k = 0; k < 7; k++) {
    const blade = tube([[0, 1, 0], [0.4, 5, 1], [0.2, 9, 3.4], [-0.6, 11.4, 6.6]], (t) => 2.5 * Math.sin(Math.PI * (0.2 + 0.74 * t)), 10, 8, { squash: 0.22 });
    list.push(T(blade.applyMatrix4(place(-126, -4, 0, (k / 7) * Math.PI * 2)), 0xc8923a, CHROME));
  }
  root.add(part(join(list), 0xffffff));
  return finish(root, { receive: true, shade: 0.55, cell: 2.4 });
}

/** Radiation trefoil facing +z on a yellow disc. */
function badge(r: number): Geos {
  const out: Geos = [T(new THREE.CylinderGeometry(r * 1.3, r * 1.3, 0.5, 22).rotateX(Math.PI / 2), YELLOW, PAINT), T(new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.9, 10).rotateX(Math.PI / 2), DARK)];
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    const s = new THREE.Shape();
    s.absarc(0, 0, r, a - Math.PI / 6, a + Math.PI / 6, false);
    s.absarc(0, 0, r * 0.36, a + Math.PI / 6, a - Math.PI / 6, true);
    out.push(T(plate(s, 0.8, 0.05, 6), DARK));
  }
  return out;
}

/** A nuclear warhead (member 191): an ogive with a red nose, a hazard collar and badges. Base at y = 0. */
export function buildWarhead(): THREE.Group {
  const root = new THREE.Group();
  const list: Geos = [];
  const body = lathe([[3.4, 0], [5, 0.6], [5.2, 2], [5.2, 5.6], [5, 7.6], [4.4, 10], [3.4, 12.4], [2, 14.8], [0.9, 16], [0, 16.4]], 28, 60);
  root.add(ink(part(banded(body, (p) => p.y, [1.4, 3.8, 12, 12.7], (p, _f, o) => o.set(p.y < 1.4 ? 0x3c5243 : p.y < 3.8 ? YELLOW : p.y < 12 ? 0x67906c : p.y < 12.7 ? WHITE : RED)), 0xffffff, { gloss: 0.4, tex: 'panel' }), 0.35));
  for (let k = 0; k < 12; k++) list.push(T(plate([[-1, -1.2], [0.2, -1.2], [1, 1.2], [-0.2, 1.2]], 0.3, 0.05).applyMatrix4(place(Math.sin(k * 0.5236) * 5.2, 2.6, Math.cos(k * 0.5236) * 5.2, 0, k * 0.5236)), DARK));
  for (let k = 0; k < 3; k++) put(badge(1.7), new THREE.Matrix4().makeRotationY(k * 2.094).multiply(place(0, 7.4, 5, -0.16)), list);
  for (let k = 0; k < 8; k++) list.push(T(ball(0.32, 7, 5).translate(Math.sin(k * 0.785 + 0.39) * 5.15, 4.6, Math.cos(k * 0.785 + 0.39) * 5.15), 0xcdd3dc, CHROME));
  list.push(T(lathe([[2.4, -1.6], [2.8, -1.2], [2.8, 0.2]], 16), STEEL_DARK, METAL));
  root.add(part(join(list), 0xffffff));
  return finish(root, { shade: 0.4, cell: 0.7 });
}

/** The black helicopter's claw (Claw_001): a hub with four hooked prongs on pistons; turning a prong round z opens it. */
export function buildClaw(): { root: THREE.Group; prongs: THREE.Group[] } {
  const root = new THREE.Group();
  const hub: Geos = [
    T(lathe([[2.6, -4], [4.8, -3.2], [5.2, -1.4], [5.2, 1.4], [4, 3], [2, 3.6], [1.6, 5.4], [0, 5.6]], 24), 0x39425a, { gloss: 0.4 }),
    T(hoop(5.2, 0.5, 26, 6), YELLOW, PAINT),
    T(torus(1.5, 0.45, 16, 7).translate(0, 6.8, 0), 0xcdd3dc, CHROME),
    T(ball(1.5, 14, 8).translate(0, -4.4, 0), 0xff4a3a, LAMP),
  ];
  for (let k = 0; k < 4; k++) hub.push(T(block(3, 2.4, 2.6, 0.4).applyMatrix4(new THREE.Matrix4().makeRotationY((k * Math.PI) / 2).multiply(place(4, -2.8, 0))), 0x596273, METAL));
  root.add(ink(part(join(hub), 0xffffff), 0.3));
  const prongs: THREE.Group[] = [];
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Group();
    p.rotation.y = (k * Math.PI) / 2;
    const arm = new THREE.Group();
    arm.position.set(3.5, -3, 0);
    const a: Geos = [
      T(tube([[0, 0, 0], [2.6, -2.2, 0], [3.4, -5.6, 0], [1.8, -8.8, 0], [-1.6, -10.4, 0]], (t) => 1.15 * (1 - 0.72 * t * t), 18, 9, { squash: 0.8 }), 0xaab3c2, CHROME),
      T(new THREE.CylinderGeometry(1.1, 1.1, 2.9, 14).rotateX(Math.PI / 2), 0x596273, METAL),
      T(rodGeo([2.2, 0.6, 0], [3.5, -4, 0], 0.4, 7), YELLOW, PAINT),
      T(ball(0.7, 10, 6).translate(3.5, -4.2, 0), 0x596273, METAL),
    ];
    arm.add(ink(part(join(a), 0xffffff), 0.3));
    p.add(arm);
    root.add(p);
    prongs.push(arm);
  }
  finish(root, { joints: prongs, shade: 0 });
  return { root, prongs };
}

/** A whale (WHALE_1): head at +x, back just out of the water when its centre is at y = 0. */
export function buildWhale(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const BLUE = new THREE.Color(0x3a6a86);
  const DEEP = new THREE.Color(0x274b66);
  const CREAM = new THREE.Color(0xf2ecdd);
  // Sections: x, top, bottom, half width.
  const S = [
    [67, -1, -4, 2.6], [64.5, 5, -9, 9], [58, 9.6, -13.6, 14.6], [46, 13.6, -17.4, 18.6], [30, 16.6, -19.4, 20.8], [10, 17.6, -19.4, 21], [-10, 16, -16.6, 18.4], [-28, 12, -11.8, 13.4], [-44, 7.6, -7.4, 8], [-58, 4.4, -4.2, 4.4], [-70, 2.4, -2.2, 2.6],
  ];
  const curves = [1, 2, 3].map((k) => new THREE.SplineCurve(S.map((s) => new THREE.Vector2(s[0], s[k]))));
  const along = 52;
  const around = 64;
  const rings = Array.from({ length: along + 1 }, (_, i) => {
    const [t, b, w] = curves.map((c) => c.getPoint(i / along));
    const mid = (t.y + b.y) / 2;
    const h = (t.y - b.y) / 2;
    return Array.from({ length: around }, (_, j) => {
      const a = (j / around) * Math.PI * 2;
      return v3(t.x, mid + Math.cos(a) * h, Math.sin(a) * w.y);
    });
  });
  const skin = loft(rings, { caps: true });
  // Cream belly up to a line that rises at the jaw, scored with throat grooves.
  const edge = (x: number) => -5.5 + ease(20, 60, x) * 6 - ease(0, -50, x) * -3 + Math.sin(x * 0.11) * 0.8;
  let painted = banded(skin, (p) => p.y - edge(p.x), [0], (_p, f, o) => o.copy(f < 0 ? CREAM : BLUE));
  painted = shade(painted, (p, n, o) => {
    if (p.y - edge(p.x) < 0.01) {
      const groove = Math.abs(Math.sin(Math.atan2(p.z, -p.y - 1) * 13));
      o.setScalar(1 - (groove < 0.35 ? 0.2 : 0) * ease(-14, 8, p.x));
    } else o.setRGB(1, 1, 1).lerp(new THREE.Color(DEEP.r / BLUE.r, DEEP.g / BLUE.g, DEEP.b / BLUE.b), ease(0.2, 1, n.y) * 0.75);
  });
  body.add(ink(part(painted, 0xffffff, { gloss: 0.6, tex: 'skin' }), 0.8));
  const b: Geos = [];
  const side = (x: number, y: number): number => {
    // Half width of the skin at (x, y).
    let i = 0;
    while (i < rings.length - 2 && rings[i + 1][0].x > x) i++;
    const top = rings[i][0].y;
    const bot = rings[i][around / 2].y;
    const w = rings[i][around / 4].z;
    const u = (y - (top + bot) / 2) / ((top - bot) / 2);
    return w * Math.sqrt(Math.max(0, 1 - u * u));
  };
  for (const s of [-1, 1]) {
    // Smile, and an eye with its lids.
    b.push(T(tube(Array.from({ length: 11 }, (_, i) => {
      const x = 65.6 - i * 2.9;
      const y = -2.4 - Math.sin((i / 10) * Math.PI) * 2.2 + (i / 10) ** 3 * 4;
      return [x, y, s * (side(x, y) + 0.1)] as V3;
    }), (t) => 0.62 * Math.sin(Math.PI * (0.08 + 0.86 * t)) + 0.1, 30, 7), 0x1d3447));
    const ez = side(42, 4.4);
    b.push(T(ball(3.2, 18, 12, [1.1, 1, 0.5]).translate(42, 4.4, s * (ez - 0.4)), 0x2d5873, { gloss: 0.6 }));
    b.push(T(ball(2.2, 18, 12, [1, 1, 0.55]).translate(42.2, 4.2, s * (ez + 0.4)), 0xfdfaf2, { gloss: 0.8 }), T(ball(1.5, 16, 10, [1, 1.1, 0.5]).translate(42.6, 4.2, s * (ez + 1.1)), 0x14202b, { gloss: 0.9 }), T(ball(0.5, 8, 6).translate(43.2, 5, s * (ez + 1.8)), 0xffffff, LAMP));
    b.push(T(tube([[38.6, 5, s * (ez + 0.2)], [40, 6.9, s * (ez + 0.5)], [42.6, 7.4, s * (ez + 0.4)], [45.2, 6, s * (ez + 0.1)]], 0.6, 12, 7), 0x274b66));
    // Flippers: long, curved, cream beneath, with knuckles on the leading edge.
    const f = tube([[27, -9, s * 17], [23, -13, s * 27], [15, -16, s * 36], [6, -17, s * 41]], (t) => 6.4 * Math.sin(Math.PI * (0.26 + 0.69 * t)), 22, 14, { squash: 0.26 });
    b.push(shade(f, (_p, n, o) => o.copy(n.y > -0.25 ? BLUE : CREAM)));
    for (let k = 0; k < 5; k++) b.push(T(ball(1, 8, 6).translate(27.4 - k * 2.4, -11.4 - k * 1.1, s * (24 + k * 3)), BLUE));
    // Barnacles on the chin and brow.
    for (const [x, y, r] of [[60, 1.5, 1], [57, 3, 0.8], [58.6, -0.2, 0.7], [52, -11, 1.1], [49.4, -12, 0.8], [30, 9, 0.8], [27.6, 8, 1]]) {
      const z = side(x, y);
      b.push(T(lathe([[r * 1.2, 0], [r * 0.7, r * 0.9], [r * 0.4, r * 0.7]], 9).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), v3(0.15, y * 0.03, s).normalize())).setPosition(x, y, s * (z - 0.15))), 0xe4dcc8));
    }
  }
  // Blowhole, dorsal fin and the ridge behind it.
  b.push(T(torus(1.5, 0.6, 16, 7).scale(1.5, 1, 1).rotateX(Math.PI / 2).translate(38, 15.6, 0), 0x274b66, { gloss: 0.6 }), T(ball(1.3, 12, 6, [1.4, 0.3, 0.9]).translate(38, 15.6, 0), 0x14202b));
  const fin = new THREE.Shape();
  fin.moveTo(-14, 13.6);
  fin.bezierCurveTo(-18, 17, -23, 21, -28.6, 21.4);
  fin.bezierCurveTo(-27, 17, -28, 13.6, -32, 9.4);
  fin.lineTo(-14, 9);
  b.push(T(plate(fin, 2.4, 1, 10), DEEP, { gloss: 0.6 }));
  for (let k = 0; k < 4; k++) b.push(T(ball(1.5 - k * 0.2, 10, 6, [1.4, 0.8, 0.8]).translate(-37 - k * 5.4, 9.8 - k * 1.7, 0), DEEP, { gloss: 0.6 }));
  // Flukes: two lobes with a notch, lifted at the tips.
  const lobe = new THREE.Shape();
  lobe.moveTo(-63, 0);
  lobe.bezierCurveTo(-66, 7, -72, 17, -86, 25);
  lobe.bezierCurveTo(-84, 17, -83, 9, -76, 0);
  for (const s of [-1, 1]) {
    const g = plate(lobe, 2.6, 1.1, 14).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      pos.setXYZ(i, pos.getX(i), pos.getY(i) * (1 - 0.5 * Math.min(1, Math.abs(z) / 25)) + Math.abs(z) * Math.abs(z) * 0.011, z);
    }
    g.computeVertexNormals();
    if (s < 0) {
      g.scale(1, 1, -1);
    }
    b.push(shade(s < 0 ? mirrored(g) : g, (_p, n, o) => o.copy(n.y > -0.3 ? DEEP : CREAM)));
  }
  body.add(ink(part(join(b), 0xffffff, { gloss: 0.5, tex: 'skin' }), 0.5));
  finish(root, { joints: [body], shade: 0.35, cell: 2.2 });
  return { root, body };
}

/** Puts right the winding of a geometry that was scaled by -1 along an axis. */
function mirrored(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const a = v3(0, 0, 0);
  const b = v3(0, 0, 0);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i + 1);
    b.fromBufferAttribute(p, i + 2);
    p.setXYZ(i + 1, b.x, b.y, b.z);
    p.setXYZ(i + 2, a.x, a.y, a.z);
  }
  g.computeVertexNormals();
  return g;
}

/** An iceberg (ICEBER_1): a flat, snowy top at y = `top`, cracked blue cliffs, a melted notch at the sea and floes round it. */
export function buildIceberg(seed: number, radius: number, top: number): THREE.Group {
  const root = new THREE.Group();
  const rand = rng(seed);
  const n = 26;
  const jag = Array.from({ length: n }, () => rand());
  const corner = Array.from({ length: n }, (_, j) => (j / n + (rand() - 0.5) * 0.022) * Math.PI * 2);
  // Cliffs, from the brink down: how far out, how ragged, and the height of each ledge.
  const levels: [number, number, number][] = [[0.93, 0.05, top], [1, 0.08, top - 2.6], [0.97, 0.13, top * 0.72], [1.05, 0.16, top * 0.42], [1.02, 0.16, top * 0.2], [0.93, 0.1, 2.4], [0.9, 0.1, -1.5], [1.1, 0.16, -9], [0.9, 0.2, -40], [0.45, 0.2, -72]];
  const rings = levels.map(([k, ragged, y], l) =>
    corner.map((a, j) => {
      const rough = (jag[j] - 0.5) * 2 * ragged + (rand() - 0.5) * ragged * 0.7;
      const r = radius * (k + rough);
      return v3(Math.sin(a) * r, y + (l > 1 && l < 6 ? (rand() - 0.5) * 5 : 0), Math.cos(a) * r);
    }),
  );
  const faceted = (g: THREE.BufferGeometry) => {
    const f = g.toNonIndexed();
    f.computeVertexNormals();
    return f;
  };
  const cliff = faceted(loft(rings.slice(1)));
  const hues = [0xe9f7fd, 0xbfe6f5, 0x8fd0ea, 0x4fb0d6].map((c) => new THREE.Color(c));
  const pos = cliff.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    // One colour a facet: paler on ledges, deeper towards the water, a few blue seams of old ice.
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const t = Math.min(2.99, Math.max(0, 3 * ease(top, -4, y) + (rand() - 0.5) * 0.9 + (rand() < 0.08 ? 1 : 0)));
    const k = Math.floor(t);
    c.copy(hues[k]).lerp(hues[k + 1], t - k);
    for (let v = 0; v < 3; v++) col.set([c.r, c.g, c.b], (i + v) * 3);
  }
  cliff.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const face = part(cliff, 0xffffff, { gloss: 0.55, tex: 'ice' });
  face.userData.sheer = true;
  root.add(ink(face, 0.9));
  // Snow: a smooth field that rounds over the brink, with wind-blown ripples and tongues down the cliff.
  const snow = [0, 0.25, 0.5, 0.72, 0.88, 0.97, 1.02, 1.01].map((k, l) =>
    corner.map((a, j) => {
      const r = v3(0, 0, 0).copy(rings[1][j]);
      const wave = Math.sin(r.x * k * 0.16 + seed) * 0.5 + Math.sin(r.z * k * 0.21 + a) * 0.4;
      const drop = [0, 0, 0, 0, 0.3, 1.4, 3.6, 5 + jag[(j * 7) % n] * 9][l];
      return v3(r.x * k, top + 0.9 + (l < 5 ? wave * (l ? 1 : 0) : 0) - drop, r.z * k);
    }),
  );
  root.add(
    part(
      shade(loft(snow), (p, m, o) => o.set(0xc3dcf4).lerp(new THREE.Color(0xe8f1f9), Math.min(1, 0.3 + ease(-0.2, 0.8, m.y) * 0.6 + ease(top - 10, top, p.y) * 0.2))),
      0xffffff,
      { ...SATIN, tex: 'snow' },
    ),
  );
  const list: Geos = [];
  const shard = (x: number, y: number, z: number, r: number, h: number, lean: number) => {
    const m = 6 + Math.floor(rand() * 2);
    const ring = (k: number, t: number) => Array.from({ length: m }, (_, j) => v3(Math.sin((j / m) * Math.PI * 2) * r * k * (0.8 + rand() * 0.4) + lean * t * h * 0.35, t * h, Math.cos((j / m) * Math.PI * 2) * r * k * (0.8 + rand() * 0.4)));
    const g = faceted(loft([ring(1, -0.3), ring(1, 0.1), ring(0.72, 0.55), ring(0.3, 1)], { caps: true, flip: true }));
    return shade(g.translate(x, y, z), (p, q, o) => o.set(0x9ed8ee).lerp(new THREE.Color(0xf6fcff), ease(y, y + h, p.y) * 0.5 + ease(0.1, 0.9, q.y) * 0.5));
  };
  // Broken crests standing on the rim, out of the way of anyone on top.
  for (const [a, h, r] of [[2.6, 13, 6.4], [2.95, 9, 5.4], [2.25, 7, 4.8], [5.5, 6, 4.6]]) {
    const q = a + seed * 0.7;
    list.push(shard(Math.sin(q) * radius * 0.84, top - 1, Math.cos(q) * radius * 0.84, r, h, rand() - 0.5));
  }
  // Growlers afloat round the foot.
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + seed;
    const d = radius * (1.22 + rand() * 0.42);
    const r = 3 + rand() * 6;
    list.push(shard(Math.sin(a) * d, -1, Math.cos(a) * d, r, 2.6 + rand() * 5, rand() - 0.5));
  }
  // Low drifts on the flat.
  const drifts: Geos = [];
  for (const [a, d, r] of [[0.4, 0.45, 5], [3.9, 0.55, 6.5], [1.7, 0.62, 4.4]]) drifts.push(shade(blob(r, 2, 0.08, a, [1.5, 0.32, 1]).translate(Math.sin(a + seed) * radius * d, top + 0.6, Math.cos(a + seed) * radius * d), (_p, m, o) => o.set(0xc3dcf4).lerp(new THREE.Color(0xe8f1f9), ease(-0.4, 0.5, m.y))));
  root.add(part(join(drifts), 0xffffff, { ...SATIN, tex: 'snow' }));
  root.add(ink(part(join(list), 0xffffff, { gloss: 0.4, tex: 'ice' }), 0.5));
  return finish(root, { receive: true, shade: 0.35, cell: Math.max(1.6, radius / 24) });
}
