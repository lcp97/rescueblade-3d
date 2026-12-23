import * as THREE from 'three';
import { ball, block, CHROME, deckGeo, deckLine, finish, GLASS, hoop, HullSpec, ink, join, LAMP, lathe, loft, METAL, PAINT, part, place, railing, rodGeo, SATIN, shade, shipHull, tinted, torus, tube, V3 } from '../kit';
import { lifebuoy } from './coast';

/** Bermuda Triangle, day 3: the liner and the catamaran, both on fire. */

const T = tinted;
const WHITE = 0xf6f4ec;
const NAVY = 0x1f3a68;
const RED = 0xd8322b;
const TEAK = 0xc99a62;
const DARK = 0x2a2d38;
const WINDOW = 0x3c6f96;

/**
 * A cruise liner 300 px long, 54 wide, its deck at y = 38 and its bow at -x.
 * The funnel stands on x = 78 and the bridge on x = -76, as in the simulation
 * (see sim/missions/monsters.ts); between them the deck is open.
 */
export function buildLiner(): THREE.Group {
  const root = new THREE.Group();
  // Built with the bow at +x, turned round at the end.
  const ship = new THREE.Group();
  ship.rotation.y = Math.PI;
  root.add(ship);
  const DECK = 38;
  const spec: HullSpec = {
    stations: [
      { x: -150, beam: 19, deck: DECK + 1, keel: -10, flare: 0.72 },
      { x: -128, beam: 25, deck: DECK, keel: -20, flare: 0.86 },
      { x: -60, beam: 27, deck: DECK, keel: -24, flare: 0.95 },
      { x: 60, beam: 27, deck: DECK, keel: -24, flare: 0.92 },
      { x: 112, beam: 21, deck: DECK + 1.4, keel: -22, flare: 0.6 },
      { x: 138, beam: 9.6, deck: DECK + 4.4, keel: -18, flare: 0.36 },
      { x: 152, beam: 0.6, deck: DECK + 7, keel: -12, flare: 0.3 },
    ],
    along: 64,
    around: 14,
    bands: [{ color: 0xa8382f, to: 1.4 }, { color: WHITE, to: 3 }, { color: NAVY, to: (x) => 17 + 0.0006 * Math.max(0, x) ** 2 }, { color: 0xe8b23a, to: (x) => 18.6 + 0.0006 * Math.max(0, x) ** 2 }, { color: WHITE, to: 99 }],
    look: PAINT,
  };
  ship.add(ink(part(shipHull(spec), 0xffffff, { gloss: 0.26, tex: 'hull' }), 1.2));
  ship.add(part(deckGeo(deckLine(spec, 1, 0.1)), TEAK, { tex: 'wood' }));
  const edge = deckLine(spec, 0.8, 0);
  // Rails all round, open where a rope might come down.
  for (const side of [edge.port, edge.starboard]) ship.add(railing(side, { h: 6, gap: 9, bars: 3, r: 0.3, color: WHITE }));
  const b: THREE.BufferGeometry[] = [];
  const beamAt = (x: number) => {
    const p = edge.starboard;
    let i = 0;
    while (i < p.length - 2 && x > p[i + 1][0]) i++;
    const t = (x - p[i][0]) / (p[i + 1][0] - p[i][0]);
    return p[i][2] + (p[i + 1][2] - p[i][2]) * t;
  };
  for (const s of [-1, 1]) {
    // Two rows of portholes, and cabins with balconies above the stripe.
    for (let k = 0; k < 26; k++) {
      const x = -124 + k * 8.6;
      const z = beamAt(x);
      if (x < 92) b.push(T(new THREE.CylinderGeometry(1.5, 1.5, 0.8, 12).rotateX(Math.PI / 2).translate(x, 12, s * (z * 0.975 + 0.3)), k % 4 === 1 ? 0xffe7a0 : WINDOW, k % 4 === 1 ? LAMP : GLASS));
      if (x > -108 && x < 84) b.push(T(block(5.6, 5, 0.8, 0.3).translate(x, 24, s * (z + 0.35)), WINDOW, GLASS), T(block(6.6, 0.5, 1.6, 0.1).translate(x, 20.8, s * (z + 0.8)), WHITE), T(block(5.6, 5, 0.8, 0.3).translate(x, 31.6, s * (z + 0.6)), k % 5 === 2 ? 0xffe7a0 : WINDOW, k % 5 === 2 ? LAMP : GLASS), T(block(6.6, 0.5, 1.6, 0.1).translate(x, 28.4, s * (z + 1)), WHITE));
    }
    // Lifeboats on davits along the open deck, hung outboard.
    for (const x of [-46, -18, 10, 38]) {
      const z = 31.4;
      b.push(T(ball(1, 18, 10, [9.6, 3.6, 3.7]).translate(x, 33, s * z), 0xf0642d, PAINT), T(ball(1, 18, 8, [9.2, 2.6, 3.4]).translate(x, 35, s * z), WHITE, PAINT), T(block(17, 0.8, 7.8, 0.4).translate(x, 34.2, s * z), WHITE, PAINT));
      for (const d of [-6, 6]) b.push(T(tube([[x + d, 38, s * 25.6], [x + d, 43.6, s * 26.4], [x + d, 44, s * z], [x + d, 38, s * z]], 0.6, 14, 6), WHITE, METAL));
    }
    b.push(T(tube([[120, 26, s * beamAt(120)], [124, 20, s * (beamAt(124) * 0.9)], [124, 15, s * (beamAt(124) * 0.82)]], 1, 10, 8), DARK, METAL), T(torus(3, 0.8, 18, 8, Math.PI).rotateZ(Math.PI).translate(124, 17, s * (beamAt(124) * 0.86)), DARK, METAL));
    for (const x of [64, 20, -30]) b.push(lifebuoy(2).rotateY(s > 0 ? 0 : Math.PI).translate(x, 41, s * 25.6));
  }
  // The bridge: three stepped decks, a band of windows and wings on each side.
  const bx = 76;
  ship.add(ink(part(block(32, 11, 36, 1.2, Infinity, 2).translate(bx, DECK + 5, 0), WHITE, { gloss: 0.2, tex: 'paint' }), 0.8));
  ship.add(ink(part(block(28, 10, 33, 1.2, Infinity, 2).translate(bx - 1, DECK + 15, 0), WHITE, { gloss: 0.2, tex: 'paint' }), 0.8));
  ship.add(ink(part(block(20, 8, 40, 1, Infinity, 2).translate(bx + 1, DECK + 23.6, 0), WHITE, { gloss: 0.2, tex: 'paint' }), 0.8));
  for (let k = 0; k < 9; k++) b.push(T(block(0.8, 4, 3.6, 0.3).translate(bx + 11.2, DECK + 24, -17.2 + k * 4.3), WINDOW, GLASS));
  for (const [y, hz, hx] of [[5, 18, 13], [15, 16.5, 11]]) for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.push(T(block(4, 4.4, 0.8, 0.3).translate(bx - hx * 0.86 + (k * hx * 1.72) / 4, DECK + y + 0.6, s * (hz + 0.1)), k === 3 ? 0xffe7a0 : WINDOW, k === 3 ? LAMP : GLASS));
  b.push(T(block(24, 1.2, 43, 0.5).translate(bx + 1, DECK + 28.2, 0), NAVY, PAINT));
  b.push(T(rodGeo([bx - 3, DECK + 28, 0], [bx - 3, DECK + 46, 0], 0.8, 8, 0.4), WHITE, METAL), T(block(1.4, 1.4, 11, 0.4).rotateY(0.6).translate(bx - 3, DECK + 38, 0), WHITE, PAINT), T(ball(2.4, 14, 10).translate(bx - 8, DECK + 31, 8), WHITE, PAINT), T(ball(2, 14, 10).translate(bx - 8, DECK + 31, -8), WHITE, PAINT), T(ball(0.8, 8, 6).translate(bx - 3, DECK + 46.4, 0), RED, LAMP));
  // The funnel, raked, with the line's star, on its own deckhouse.
  const fx = -78;
  ship.add(ink(part(block(34, 9, 40, 1.2, Infinity, 2).translate(fx, DECK + 4.4, 0), WHITE, { gloss: 0.2, tex: 'paint' }), 0.8));
  const funnel = (r: number, y0: number, y1: number, c: number) => T(new THREE.CylinderGeometry(r, r, y1 - y0, 30, 1).scale(1.35, 1, 1).translate(fx - 1 - (y0 + y1) * 0.02, DECK + (y0 + y1) / 2, 0), c, PAINT);
  ship.add(ink(part(join([funnel(9.4, 9, 20, RED), funnel(9.6, 20, 22.6, WHITE), funnel(9.4, 22.6, 27, NAVY)]), 0xffffff), 0.8));
  b.push(T(new THREE.CylinderGeometry(8, 8, 1, 26).scale(1.35, 1, 1).translate(fx - 2, DECK + 26.8, 0), 0x17181f));
  for (const s of [-1, 1]) {
    b.push(T(star(3.4).rotateY(s > 0 ? 0 : Math.PI).translate(fx - 1.6, DECK + 15, s * 9.4), WHITE, PAINT));
    b.push(T(tube([[fx + 12, DECK + 9, s * 13], [fx + 12, DECK + 14, s * 13], [fx + 15, DECK + 15.6, s * 13]], 1.7, 12, 10), WHITE, METAL), T(new THREE.CylinderGeometry(2.7, 1.8, 2, 14).rotateZ(-Math.PI / 2).translate(fx + 16, DECK + 15.6, s * 13), RED, PAINT));
    for (let k = 0; k < 4; k++) b.push(T(block(4.4, 4.4, 0.8, 0.3).translate(fx - 12 + k * 8, DECK + 5, s * 20.1), k === 1 ? 0xffe7a0 : WINDOW, k === 1 ? LAMP : GLASS));
  }
  // The open deck: the pool let into it, loungers, and hatches.
  b.push(T(block(30, 0.9, 17, 0.4).translate(-1, DECK + 0.3, 0), 0xe9f2f4), T(block(26.6, 1, 13.6, 0.4).translate(-1, DECK + 0.45, 0), 0x35bfe0, GLASS));
  for (const s of [-1, 1]) b.push(T(tube([[14.6, DECK, s * 1.8], [14.6, DECK + 4, s * 1.8], [11.4, DECK + 4, s * 1.8], [11, DECK + 0.6, s * 1.8]], 0.3, 12, 6), 0xd6dae8, CHROME));
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const x = -50 + k * 5.4 + (s > 0 ? 0 : 56);
    const m = place(x, DECK + 0.4, s * 20, 0, s > 0 ? 0 : Math.PI);
    b.push(T(block(3, 0.8, 5, 0.2).translate(0, 1.6, 0.8), k % 2 ? 0x2f8fd8 : 0xffd23f, { tex: 'canvas' }).applyMatrix4(m), T(block(3, 0.8, 4, 0.2).rotateX(0.8).translate(0, 2.8, -2.8), k % 2 ? 0x2f8fd8 : 0xffd23f, { tex: 'canvas' }).applyMatrix4(m), T(block(2.6, 1.6, 0.5, 0.1).translate(0, 0.6, 2), TEAK).applyMatrix4(m));
  }
  // Fore deck: anchor winches and a helipad nobody can use; aft: a scorched bar.
  for (const s of [-1, 1]) b.push(T(new THREE.CylinderGeometry(2.6, 2.6, 5, 16).rotateX(Math.PI / 2).translate(134, DECK + 6, s * 3.4), DARK, METAL), T(block(7, 2, 2, 0.4).translate(134, DECK + 4.4, s * 3.4), 0x6d7690, METAL));
  b.push(T(hoop(9, 0.6, 32, 5).translate(108, DECK + 2, 0), WHITE), T(new THREE.CylinderGeometry(12.5, 12.5, 0.4, 36).translate(108, DECK + 1.6, 0), 0x4f7f6a));
  for (const [x, y, r] of [[122, DECK + 2.6, 8], [-122, DECK + 0.5, 12]]) b.push(T(new THREE.CylinderGeometry(r, r * 1.1, 0.3, 24).translate(x, y, 0), 0x2b2320));
  // Bunting from the mast to the bow.
  const line: V3[] = [[bx - 3, DECK + 45, 0], [110, DECK + 26, 0], [148, DECK + 11, 0]];
  b.push(T(tube(line, 0.16, 24, 4), 0x3a4660));
  const curve = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p)));
  for (let k = 1; k < 14; k++) {
    const p = curve.getPointAt(k / 14);
    b.push(T(new THREE.ConeGeometry(1.7, 3.6, 3).rotateX(Math.PI).scale(1, 1, 0.12).translate(p.x, p.y - 2, p.z), [RED, 0xffd23f, 0x2f8fd8, 0x4fb060][k % 4], { tex: 'canvas' }));
  }
  ship.add(part(join(b), 0xffffff));
  return finish(root, { receive: true, shade: 0.55, cell: 4 });
}

function star(r: number): THREE.BufferGeometry {
  const s = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin((i / 10) * 6.283) * (i % 2 ? r * 0.42 : r), Math.cos((i / 10) * 6.283) * (i % 2 ? r * 0.42 : r))));
  return new THREE.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: false }).translate(0, 0, -0.5);
}

/** A sailing catamaran without its mast, 100 px long and 48 wide, deck at y = 20, bows at +x. */
export function buildCatamaran(): THREE.Group {
  const root = new THREE.Group();
  const DECK = 20;
  for (const s of [-1, 1]) {
    const spec: HullSpec = {
      stations: [{ x: -50, beam: 5.6, deck: 13, keel: -4, flare: 0.8 }, { x: -36, beam: 7, deck: DECK - 1, keel: -9, flare: 0.8 }, { x: 14, beam: 7, deck: DECK - 0.4, keel: -10, flare: 0.72 }, { x: 40, beam: 4.4, deck: DECK, keel: -8, flare: 0.5 }, { x: 51, beam: 0.4, deck: DECK + 0.6, keel: -4, flare: 0.4 }],
      along: 36,
      bands: [{ color: 0x1f6f86, to: 0.8 }, { color: WHITE, to: 12 }, { color: 0x18a0a8, to: 14.4 }, { color: WHITE, to: 99 }],
    };
    const hull = new THREE.Group();
    hull.position.z = s * 17;
    hull.add(ink(part(shipHull(spec), 0xffffff, { gloss: 0.3, tex: 'paint' }), 0.7), part(deckGeo(deckLine(spec, 0.4, 0.1)), 0xe9e4d6, SATIN));
    root.add(hull);
  }
  const b: THREE.BufferGeometry[] = [];
  // The bridge deck between the hulls, with nets forward.
  root.add(ink(part(block(68, 6, 36, 1.6, Infinity, 2).translate(-12, DECK - 3.2, 0), WHITE, PAINT), 0.6));
  for (let k = 0; k < 12; k++) b.push(T(rodGeo([22, DECK - 0.6, -13 + k * 2.4], [42, DECK - 0.6, -13 + k * 2.4], 0.16, 4), 0xe2e6ee));
  for (let k = 0; k < 9; k++) b.push(T(rodGeo([23 + k * 2.4, DECK - 0.6, -14], [23 + k * 2.4, DECK - 0.6, 14], 0.16, 4), 0xe2e6ee));
  b.push(T(rodGeo([42.6, DECK, -17], [42.6, DECK, 17], 0.9, 10), 0xc9ced8, METAL));
  // A low cabin with a band of glass; the stern is burnt.
  root.add(ink(part(block(30, 9, 28, 3.4, Infinity, 4).translate(-9, DECK + 3.4, 0), WHITE, PAINT), 0.6));
  b.push(T(block(30.8, 3.4, 22, 1.6, Infinity, 2).translate(-9, DECK + 4.4, 0), WINDOW, GLASS), T(block(23, 3.4, 28.8, 1.6, Infinity, 2).translate(-9, DECK + 4.4, 0), WINDOW, GLASS));
  for (const [x, z] of [[2, 14.2], [-20, 14.2]]) for (const s of [-1, 1]) b.push(T(block(1.6, 3.8, 0.8, 0.2).translate(x, DECK + 4.4, s * z), WHITE));
  b.push(T(new THREE.CylinderGeometry(3.6, 4, 4, 18).translate(-2, DECK + 9, 0), 0xd6dae8, METAL), T(rodGeo([-2, DECK + 10, 0], [-3.4, DECK + 20, 1.4], 2.2, 14, 2), 0xd6dae8, METAL), T(new THREE.ConeGeometry(2.2, 3.4, 9).rotateZ(0.3).translate(-3.8, DECK + 21, 1.8), 0xaab0ba, METAL));
  b.push(T(new THREE.CylinderGeometry(13, 14, 0.3, 26).translate(-31, DECK + 0.1, 0), 0x2b2320), T(block(3, 5, 16, 0.8).translate(-42, DECK + 1.6, 0), 0x3a3030));
  for (const s of [-1, 1]) {
    root.add(railing([[-46, DECK - 1, s * 23], [-20, DECK - 1, s * 23.4], [14, DECK - 0.6, s * 23.2], [38, DECK, s * 20]], { h: 6, gap: 8, bars: 2, r: 0.26, color: 0xd6dae8, look: METAL }));
    b.push(lifebuoy(2).rotateY(s > 0 ? 0 : Math.PI).translate(-30, DECK + 2, s * 23.4));
    b.push(T(block(9, 2, 3.4, 0.6).translate(14, DECK + 0.8, s * 11), 0x18a0a8, { tex: 'cloth' }));
  }
  root.add(part(join(b), 0xffffff));
  return finish(root, { receive: true, shade: 0.5, cell: 2 });
}

/** Paint that has been under water for years: rust in patches, weed on top. */
function weathered(g: THREE.BufferGeometry, base: THREE.Color, rust: THREE.Color, weed: THREE.Color, n: number): THREE.BufferGeometry {
  return shade(g, (p, nor, o) => {
    const v = Math.sin(p.x * 0.31 + n) * Math.sin(p.z * 0.23 + n * 2) + 0.6 * Math.sin(p.x * 0.7 + p.z * 0.5 + p.y);
    o.copy(base).lerp(rust, Math.max(0, Math.min(0.85, 0.3 + v * 0.7)));
    if (nor.y > 0.3) o.lerp(weed, Math.max(0, Math.min(0.55, 0.15 + 0.5 * Math.sin(p.x * 0.17 + p.z * 0.29 + n * 3))));
  });
}

const loftOf = (rings: THREE.Vector3[][], flip = false) => loft(rings, { caps: true, flip });

/** A Grumman Avenger of Flight 19, long at the bottom of the sea. Wings along z, nose at +x, belly in the sand at y = 0. */
export function buildAvenger(n: number): THREE.Group {
  const root = new THREE.Group();
  const plane = new THREE.Group();
  root.add(plane);
  const BLUE = new THREE.Color(0x4f6f86);
  const RUST = new THREE.Color(0x8a5a3c);
  const WEED = new THREE.Color(0x5f8a5a);
  const old = (g: THREE.BufferGeometry, base = BLUE) => weathered(g, base, RUST, WEED, n);
  const N = 30;
  const oval = (x: number, y: number, h: number, w: number) => Array.from({ length: N }, (_, j) => new THREE.Vector3(x, y + Math.sin((j / N) * 6.283) * h, Math.cos((j / N) * 6.283) * w));
  const body = loftOf([oval(-46, 13, 1.6, 1), oval(-44, 12.6, 3, 1.8), oval(-30, 11.4, 5.6, 3.8), oval(-12, 10.4, 8, 6), oval(6, 10, 9.4, 7.6), oval(20, 10, 9.4, 8.4), oval(30, 10, 9, 8.8)]);
  plane.add(ink(part(old(body), 0xffffff, { tex: 'rust' }), 0.7));
  // Engine: an open cowling with the radial inside, one blade bent under.
  plane.add(ink(part(old(lathe([[9, 0], [9.6, 1], [9.6, 9], [8.6, 10.6], [7.4, 10.6], [7.4, 4], [0, 4]], 30).rotateZ(-Math.PI / 2).translate(30, 10, 0)), 0xffffff, { tex: 'rust' }), 0.6));
  const b: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) b.push(T(new THREE.CylinderGeometry(1.4, 1.6, 5, 10).applyMatrix4(place(37, 10 + Math.cos(k * 0.698) * 4.4, Math.sin(k * 0.698) * 4.4, k * 0.698)), 0x5a4a40, METAL));
  b.push(T(new THREE.SphereGeometry(2.4, 14, 10).scale(1.5, 1, 1).translate(41, 10, 0), 0x9a8a5a, METAL));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.5 + n;
    const low = Math.cos(a) < -0.3;
    b.push(T(tube([[41.4, 10 + Math.cos(a) * 2, Math.sin(a) * 2], [41.8, 10 + Math.cos(a) * 9, Math.sin(a) * 9], [low ? 36 : 42.6, 10 + Math.cos(a) * (low ? 10.4 : 17), Math.sin(a) * (low ? 13 : 17)]], (t) => 1.9 * Math.sin(Math.PI * (0.16 + 0.76 * t)), 12, 8, { squash: 0.25 }), 0x3d3a3a, METAL));
  }
  // Wings with their stars; the tip of one lies beside the plane.
  const wing = (from: number, to: number) => {
    const s = Math.sign(to);
    const cut = (z: number) => {
      const t = Math.abs(z) / 52;
      const c = 15 - 7 * t;
      const y = 7 + Math.max(0, Math.abs(z) - 16) * 0.12;
      return Array.from({ length: 18 }, (_, j) => {
        const a = (j / 18) * Math.PI * 2;
        return new THREE.Vector3(10 + Math.cos(a) * c, y + Math.sin(a) * 1.7 * (1 - t * 0.5), z);
      });
    };
    const zs = Array.from({ length: 9 }, (_, i) => from + ((to - from) * i) / 8);
    return loftOf((s > 0 ? zs : [...zs].reverse()).map(cut), true);
  };
  const broken = n % 2 ? 1 : -1;
  plane.add(ink(part(old(wing(0, broken * 34)), 0xffffff, { tex: 'rust' }), 0.6), ink(part(old(wing(0, -broken * 52)), 0xffffff, { tex: 'rust' }), 0.6));
  const tip = ink(part(old(wing(broken * 36, broken * 52)), 0xffffff, { tex: 'rust' }), 0.6);
  tip.position.set(-9, -5.4, broken * 8);
  tip.rotation.set(broken * -0.1, 0.5, 0.1);
  plane.add(tip);
  const mark = (x: number, y: number, z: number, m: THREE.Matrix4) => {
    b.push(T(new THREE.CylinderGeometry(5, 5, 0.5, 28).applyMatrix4(m).translate(x, y, z), 0x2e4664), T(star(4.8).translate(0, 0, -0.4).rotateX(-Math.PI / 2).applyMatrix4(m).translate(x, y, z), 0xd9dccf));
  };
  mark(9, 10.6 + 0.6, -broken * 32, place(0, 0, 0, broken * 0.12));
  for (const s of [-1, 1]) mark(-19, 11.6, s * 5.2, place(0, 0, 0, (s * Math.PI) / 2, 0, 0, 0.7));
  // Greenhouse canopy, its glass long gone in places, and the ball turret behind.
  for (let k = 0; k < 7; k++) b.push(T(torus(5.6, 0.45, 18, 6, Math.PI).rotateY(Math.PI / 2).translate(14 - k * 4.4, 17 - k * 0.2, 0), 0x55646c, METAL));
  for (const a of [0.5, 1.57, 2.64]) b.push(T(rodGeo([14, 17 + Math.sin(a) * 5.6, Math.cos(a) * 5.6], [-12.4, 15.8 + Math.sin(a) * 5.6, Math.cos(a) * 5.6], 0.4, 6), 0x55646c, METAL));
  for (const k of [0, 2, 3]) b.push(T(new THREE.CylinderGeometry(5.3, 5.3, 4, 14, 1, true, 0.3, 2.5).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2 + 1.6).translate(11.8 - k * 4.4, 17, 0), 0x86b8bc, GLASS));
  b.push(T(ball(5, 18, 12).translate(-17, 16.4, 0), 0x86b8bc, GLASS), T(rodGeo([-19, 18, 0], [-28, 22, 0], 0.7, 8), DARK, METAL), T(torus(5, 0.45, 20, 6).rotateY(0.6).translate(-17, 16.4, 0), 0x55646c, METAL));
  // Tail.
  const fin = new THREE.Shape([[-48, 13], [-34, 14], [-39, 30], [-46, 31]].map(([x, y]) => new THREE.Vector2(x, y)));
  const tail = new THREE.ExtrudeGeometry(fin, { depth: 1.4, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.5, bevelSegments: 1 }).translate(0, 0, -0.7);
  plane.add(ink(part(old(join([tail, block(12, 1.4, 34, 0.6).translate(-41, 15, 0)])), 0xffffff, { tex: 'rust' }), 0.5));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) if ((n + k) % 4) b.push(T(block(1, 4.6 - (k % 2) * 1.6, 0.4, 0.1).translate(-44.6 + k * 2.2, 21, s * 1.4), 0xd9dccf));
  plane.add(part(join(b), 0xffffff));
  // It lies a little on one wing, its nose in the sand.
  plane.rotation.set(broken * 0.07, 0, -0.05);
  plane.position.y = -2.6;
  // Coral and weed have moved in.
  root.add(part(join(Array.from({ length: 13 }, (_, i) => {
    const x = -36 + ((i * 37 + n * 11) % 70);
    const z = (i % 2 ? 1 : -1) * (9 + ((i * 13) % 30));
    const c = [0xff7a8a, 0xffa64a, 0xc77ae0, 0x8fd06a][(i + n) % 4];
    return join(Array.from({ length: 5 }, (_, k) => T(tube([[x + k - 2, -1, z], [x + (k - 2) * 1.8, 3 + (k % 3), z + (k % 2) * 2 - 1], [x + (k - 2) * 2.4, 6 + ((k * 5 + i) % 5), z + ((k * 3) % 4) - 2]], (t) => 0.9 * (1 - 0.5 * t), 8, 6), c, { tex: 'skin' })));
  })), 0xffffff));
  return finish(root, { receive: true, shade: 0.6, cell: 3 });
}
