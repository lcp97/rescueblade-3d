import { DEFAULT_SKIN } from '../sim/skins';
import { acrossFin, HullCanvas, Livery, RESCUE } from './copter';
import { smooth } from './kit';
import { Body, Fill, P2, Rect, rounded } from './skin';

/**
 * The paint of the player's skins (sim/skins.ts says what they are called and
 * how rare they are). Each is a livery: colours for the parts, and for most of
 * them something painted on the skin, in side view or unrolled, in (x, way
 * round) from the roof (0) to the belly (1). In side view:
 *
 * - fuselage: nose at x = 31, tail at -48, belly at y = -12, roof at 14. The
 *   windows take y -1 to 11 from x = 22 back to -22. Free are the band under
 *   them (y -2 to -9), the nose between the windows and the chin window (x 20
 *   to 31, y 0 to -4) and the boom (x -24 to -44, y 5 to 12, registration at
 *   -32);
 * - cowling: x 16 to -35, y 11 to 20. Free between the air intake and the hoist
 *   is x 2.8 to -5.5;
 * - tail fin: x -47 to -77, y 1 to 37, round the duct of the tail rotor
 *   (middle -58, 16, radius 7.5).
 */

const WHITE = '#f7f8fa';
const INKY = '#17181d';

/** Small repeatable random numbers, so a skin looks the same every time. */
function dice(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** Middle of the free part of the cowling, between the air intake and the hoist. */
const TOP = -1.4;

/** Runs a painter over the fuselage, and over the smaller cowling and tail fin. */
function overall(c: HullCanvas, draw: (body: Body, rect: Rect, small: boolean) => void): void {
  draw(c.hull, c.hullRect, false);
  draw(c.cowl, c.cowlRect, true);
  draw(c.fin, c.finRect, true);
}

/** Paints on the tail fin, in side view. */
function onFin(c: HullCanvas, pts: P2[], f: Fill): void {
  c.sheet.side(c.fin, c.finRect, pts, f);
}

/** Bands across the tail fin: from, to, colour. */
function finBands(c: HullCanvas, ...bands: [number, number, string][]): void {
  for (const [from, to, color] of bands) onFin(c, acrossFin(from, to), { color });
}

/** Points on a circle. */
function circle(x: number, y: number, r: number, n = 28): P2[] {
  return Array.from({ length: n }, (_, i): P2 => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);
}

/** How near the tip of the nose a blob may lie: past it, it would close up into a star. */
function clear(b: Body, x: number, r: number): number {
  while (x > b.x1 - 9 && (x > b.x1 - r - 1.5 || b.girth(x) < r * 4.6)) x -= 0.5;
  return x;
}

/** A wobbly outline for spot(): lobes that differ from blob to blob. */
function wobble(rand: () => number, depth = 0.3): (a: number) => number {
  const p = rand() * 6.3;
  const q = rand() * 6.3;
  return (a) => 1 + depth * Math.sin(a * 2 + p) + depth * 0.6 * Math.sin(a * 3 + q) + depth * 0.35 * Math.sin(a * 5 + p * 2);
}

/** Scatters `n` blobs of a colour over the whole hull. */
function blobs(c: HullCanvas, n: number, r0: number, r1: number, f: (rand: () => number) => Fill, seed: number, depth = 0.3): void {
  const rand = dice(seed);
  overall(c, (b, r, cowl) => {
    for (let i = 0; i < (cowl ? Math.ceil(n * 0.45) : n); i++) {
      const x = b.x0 + rand() * (b.x1 - b.x0);
      const size = (r0 + rand() * (r1 - r0)) * Math.min(1, 0.35 + b.girth(x) / 34);
      c.sheet.spot(b, r, clear(b, x, size), rand(), size, f(rand), wobble(rand, depth), 40);
    }
  });
}

/** A slanted band down the side: from x at the top, leaning aft by `lean` at the bottom. */
function band(c: HullCanvas, x: number, width: number, lean: number, f: Fill): void {
  c.sheet.side(c.hull, c.hullRect, [[x, 14], [x - lean, -13], [x - lean - width, -13], [x - width, 14]], f);
}

/** A stripe that follows a line in side view, `half` px to either side. */
function ribbon(line: P2[], half: number): P2[] {
  return [...line.map(([x, y]): P2 => [x, y + half]), ...[...line].reverse().map(([x, y]): P2 => [x, y - half])];
}

/** Everything below a line in side view. */
function below(line: P2[]): P2[] {
  return [...line, [-56, -14], [32, -14]];
}

/** The line most of the real liveries follow: level along the cabin, then up along the boom. */
const CHEAT = smooth([[31, -3.6], [22, -4], [6, -4], [-8, -3.6], [-18, -1], [-26, 3.4], [-36, 6.6], [-46, 8.2], [-56, 9]], 40).map(([x, y]): P2 => [x, y]);
const raised = (line: P2[], up: number): P2[] => line.map(([x, y]) => [x, y + up]);

function bolt(points: P2[], width: number): P2[] {
  // A zigzag that is widest in the middle and sharp at both ends.
  const n = points.length - 1;
  const w = (i: number) => width * Math.sin((i / n) * Math.PI) * 0.8 + (i % n ? width * 0.25 : 0);
  return [...points.map(([x, y], i): P2 => [x, y + w(i)]), ...[...points].reverse().map(([x, y], i): P2 => [x, y - w(n - i)])];
}

/** A tongue of flame from (x, y) back to the tip, curling. */
function flame(x: number, y: number, len: number, h: number, lift: number): P2[] {
  const top = smooth([[x, y + h], [x - len * 0.35, y + h * 1.15 + lift * 0.2], [x - len * 0.7, y + h * 0.5 + lift * 0.8], [x - len, y + lift]], 14);
  const low = smooth([[x - len, y + lift], [x - len * 0.62, y + lift * 0.35 - h * 0.1], [x - len * 0.35, y - h * 0.55], [x, y - h]], 14);
  return [...top, ...low].map(([a, b]): P2 => [a, b]);
}

/** Steel blades with red tips, as on the real AW139s. */
const PALE_ROTOR = { blade: 0xdfe3e9, bladeTip: 0xd8262b, ring: 0xe04a40 };

const SKINS: Record<string, Partial<Livery>> = {
  rescue: {},

  // -- Real services ---------------------------------------------------------
  guardiacostiera: {
    body: 0xf4f6f8, trim: 0xc3cad4, belly: 0xf4f6f8, stripe: 0x1d3f8f, lettering: 0x1d3f8f, accent: 0xd8262b, sweep: false, nose: false,
    word: 'GUARDIA COSTIERA', wordAt: [3.4, -6.4, 2.35], reg: '11-20', ...PALE_ROTOR,
    paint(c) {
      // The broad red band with its two thin companions, leaning as on the patrol boats.
      band(c, -14.6, 7.4, 7, { color: '#d8262b' });
      band(c, -23.6, 1.3, 7, { color: WHITE });
      band(c, -24.6, 1.5, 7, { color: '#1d3f8f' });
      c.sheet.side(c.hull, c.hullRect, below(raised(CHEAT, -4.6)), { color: '#1d3f8f' });
      c.sheet.side(c.hull, c.hullRect, [[31, 1.6], [28.6, 1.6], [28.9, -10], [31, -10]], { color: '#23252c' });
      c.sheet.side(c.cowl, c.cowlRect, [[-9, 21], [-12, 9], [-18, 9], [-15, 21]], { color: '#d8262b' });
      finBands(c, [29.6, 35, '#d8262b'], [27.4, 28.6, '#1d3f8f'], [28.6, 29.6, WHITE]);
    },
  },
  vigilidelfuoco: {
    body: 0xcf1f22, trim: 0x8f1214, belly: 0xf4f6f8, stripe: 0xcf1f22, lettering: 0x23252c, accent: 0xcf1f22, sweep: false, nose: false,
    badge: false,
    word: 'VIGILI DEL FUOCO', wordAt: [3.4, -6, 2.4], wordColor: 0xb4161b, reg: 'VF 149', ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      // Red above, a white band from the nose up into the boom, red belly under a thin line.
      S.side(c.hull, c.hullRect, below([[31, 3.4], [25.4, 3], [22.6, -1.9], [2, -2], [-15, -1.8], [-24, 6.4], [-33, 12.4], [-56, 13]]), { color: WHITE });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, -4.7), 0.28), { color: '#cf1f22' });
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -5.7)), { color: '#cf1f22' });
      S.text(c.cowl, c.cowlRect, '115', TOP, 15.8, 3.3, { color: WHITE });
    },
  },
  carabinieri: {
    body: 0x14264f, trim: 0x0c1836, belly: 0xf4f6f8, stripe: 0xd8262b, lettering: 0xf4f6f8, accent: 0xd8262b, sweep: false, nose: false,
    badge: false,
    word: 'CARABINIERI', wordAt: [2.4, -7.6, 3], wordColor: 0xf4f6f8, reg: 'CC-41', dark: 0x23283a, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      // White roof and cowling, dark blue sides, and the red line between them and along the side.
      S.side(c.hull, c.hullRect, [[31, 14], [24, 14], [16, 11.4], [-14, 11.6], [-56, 11], [-56, 14]], { color: WHITE });
      S.side(c.cowl, c.cowlRect, [[16, 22], [-31, 22], [-31, 8], [16, 8]], { color: WHITE });
      S.side(c.cowl, c.cowlRect, [[16, 13], [2, 13.4], [-12, 13.4], [-31, 12], [-31, 8], [16, 8]], { color: '#14264f' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.6), 0.75), { color: '#d8262b' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, -0.6), 0.28), { color: WHITE });
    },
  },
  polizia: {
    body: 0x4aa3da, trim: 0x2c7fb8, belly: 0xf4f6f8, stripe: 0xf4f6f8, lettering: 0xf4f6f8, accent: 0xf4f6f8, sweep: false, nose: false,
    badge: false,
    word: 'POLIZIA', wordAt: [-6.6, -7, 3.2], wordColor: 0xf4f6f8, reg: 'PS-116', ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.2), 1.1), { color: WHITE });
      S.side(c.cowl, c.cowlRect, [[16, 13.4], [2, 14], [-12, 14], [-31, 12.6], [-31, 8], [16, 8]], { color: WHITE });
      // A tail in white with a slanted edge.
      S.side(c.hull, c.hullRect, [[-40, 14], [-45, 3], [-57, 3], [-57, 14]], { color: WHITE });
      S.side(c.hull, c.hullRect, [[-37.6, 14], [-42.6, 3], [-43.8, 3], [-38.8, 14]], { color: WHITE });
      S.side(c.hull, c.hullRect, [[31, 14], [27.4, 14], [27.4, 2.2], [31, 1]], { color: INKY });
    },
  },
  finanza: {
    body: 0x8d979f, trim: 0x626d76, belly: 0x6f7a83, stripe: 0xf2c21c, lettering: 0xf2c21c, accent: 0xf2c21c, sweep: false, nose: false,
    word: 'GUARDIA DI FINANZA', wordAt: [2.6, -6.9, 2.15], wordColor: 0xf2c21c, reg: 'GF-402', gloss: 0.18, blade: 0x34373f, bladeTip: 0xf2c21c,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -0.8)), { color: '#6f7a83' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.3), 0.8), { color: '#f2c21c' });
      band(c, -20.5, 2.6, 5, { color: '#f2c21c' });
      band(c, -24.4, 1, 5, { color: '#1f7a45' });
      S.side(c.cowl, c.cowlRect, [[-11, 22], [-14.4, 8], [-17, 8], [-13.6, 22]], { color: '#f2c21c' });
      finBands(c, [29.6, 33.4, '#f2c21c'], [27.8, 29, '#1f7a45']);
    },
  },
  forestale: {
    body: 0xf4f6f8, trim: 0x1c6b41, belly: 0x1c6b41, stripe: 0x1c6b41, lettering: 0xf4f6f8, accent: 0xf2c21c, sweep: false,
    badge: false,
    word: 'CORPO FORESTALE', wordAt: [3, -7.4, 2.3], wordColor: 0xf4f6f8, reg: 'CFS-23', ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, 0)), { color: '#1c6b41' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 1.1), 0.34), { color: '#1c6b41' });
      S.side(c.hull, c.hullRect, [[-25, 14], [-31, 2], [-57, 2], [-57, 14]], { color: '#1c6b41' });
      S.side(c.cowl, c.cowlRect, [[16, 13.2], [2, 13.6], [-12, 13.6], [-31, 12.1], [-31, 8], [16, 8]], { color: '#1c6b41' });
      // The corps' pine tree on the cowling.
      const tree: P2[] = [[4, 18.7], [2.3, 16.7], [3.2, 16.7], [1.5, 14.9], [3.6, 14.9], [3.6, 14], [4.4, 14], [4.4, 14.9], [6.5, 14.9], [4.8, 16.7], [5.7, 16.7]].map(([x, y]): P2 => [x - 4 + TOP, y]);
      S.side(c.cowl, c.cowlRect, tree, { color: '#1c6b41' });
      S.fill(c.finRect, { color: '#1c6b41', gloss: 0.3 });
      finBands(c, [29.6, 34.4, WHITE], [27.8, 28.8, '#f2c21c']);
    },
  },
  rega: {
    body: 0xd8202a, trim: 0x8f1214, belly: 0xf4f6f8, stripe: 0xf4f6f8, lettering: 0xf4f6f8, accent: 0xf4f6f8, sweep: false, nose: false,
    word: 'REGA', wordAt: [-6.6, -7, 4], wordColor: 0xf4f6f8, reg: 'HB-ZQR', tail: false, badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.5), 0.8), { color: WHITE });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, -1), 0.24), { color: WHITE });
      // The cross on the cowling, and one on the front door.
      cross(c, true, TOP, 15.8, 2.8, WHITE);
      cross(c, false, 13.4, -7, 2.3, WHITE);
      S.side(c.hull, c.hullRect, [[-41, 14], [-45, 3], [-57, 3], [-57, 14]], { color: WHITE });
      onFin(c, crossAt(-67.6, 31, 3.2), { color: WHITE });
    },
  },
  hmcoastguard: {
    body: 0xf4f6f8, trim: 0xd2202a, belly: 0xd2202a, stripe: 0x1a2f6b, lettering: 0xf4f6f8, accent: 0xffc83d, sweep: false, nose: false,
    word: 'HM COASTGUARD', wordAt: [2.6, -7, 2.7], wordColor: 0xf4f6f8, reg: 'G-MCGR', regAt: [-37.6, 10.2, 1.9], badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      // Red nose, belly and tail round a white cabin roof; blue and yellow slashes on the boom.
      S.side(c.hull, c.hullRect, below([[31, 14], [24.4, 14], [22, 2], [12, -2.2], [-12, -2.6], [-20, 0], [-28, 12], [-56, 14]]), { color: '#d2202a' });
      for (const [x, w, color] of [[-26.4, 1.7, '#1a2f6b'], [-28.8, 1.7, '#ffc83d'], [-31.2, 1.7, '#1a2f6b']] as const) band(c, x, w, -5, { color });
      S.fill(c.finRect, { color: '#d2202a', gloss: 0.3 });
      finBands(c, [32.4, 34.4, '#1a2f6b'], [29.6, 31.6, '#ffc83d'], [26.8, 28.8, '#1a2f6b']);
      S.side(c.cowl, c.cowlRect, [[-13, 22], [-18, 8], [-31, 8], [-31, 22]], { color: '#d2202a' });
    },
  },
  adac: {
    body: 0xffcc00, trim: 0x23252c, belly: 0xffcc00, stripe: 0x23252c, lettering: 0x23252c, accent: 0x23252c, sweep: false, nose: false,
    word: 'LUFTRETTUNG', wordAt: [1.6, -6.8, 2.9], wordColor: 0x23252c, reg: 'D-HYAC', tail: false, badge: false, blade: 0x34373f, bladeTip: 0xffcc00,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.7), 0.42), { color: '#23252c' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, -5.3), 0.9), { color: WHITE });
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -6.2)), { color: '#23252c' });
      S.text(c.cowl, c.cowlRect, 'ADAC', TOP, 15.8, 2.4, { color: '#23252c' });
      S.text(c.hull, c.hullRect, '112', -25.6, 7.4, 2.1, { color: '#d8262b' });
      S.text(c.fin, c.finRect, '112', -67.4, 31.4, 3.6, { color: '#d8262b' });
    },
  },
  nypd: {
    body: 0x1b4f9c, trim: 0x0f2f66, belly: 0xf4f6f8, stripe: 0xf4f6f8, lettering: 0xf4f6f8, accent: 0xf4f6f8, sweep: false, nose: false,
    word: 'POLICE', wordAt: [-6.6, -6.8, 3.6], wordColor: 0x1b4f9c, reg: 'N23FH', badge: false,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, 0.2)), { color: WHITE });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 1.2), 0.36), { color: WHITE });
      S.text(c.cowl, c.cowlRect, 'NYPD', TOP, 15.8, 2.3, { color: WHITE });
      const shield = (k: number): P2[] => [[2.4, 2], [0, 2.8], [-2.4, 2], [-2.1, -0.8], [0, -2.6], [2.1, -0.8]].map(([x, y]): P2 => [-25.7 + x * k, 5.2 + y * k]);
      S.side(c.hull, c.hullRect, shield(1), { color: '#ffc83d' });
      S.side(c.hull, c.hullRect, shield(0.68), { color: '#1b4f9c' });
    },
  },
  japan: {
    body: 0xf4f6f8, trim: 0x8fb0d8, belly: 0xf4f6f8, stripe: 0x1f55b5, lettering: 0x1f55b5, accent: 0x1f55b5, sweep: false, nose: false,
    word: 'JAPAN COAST GUARD', wordAt: [4, -6.8, 2.1], wordColor: 0x1f55b5, reg: 'JA691A', regAt: [-39.6, 10.3, 1.75], badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      // The S: three blue steps that climb the side, behind the cabin.
      const blue = '#1f55b5';
      S.side(c.hull, c.hullRect, [[-13, -13], [-16.4, -13], [-24.6, 4], [-21.2, 4]], { color: blue });
      S.side(c.hull, c.hullRect, [[-18, -13], [-20, -13], [-30, 9], [-34.6, 14], [-24, 14]], { color: blue });
      S.side(c.hull, c.hullRect, [[-30.6, 6.6], [-32.6, 6.6], [-38, 14], [-36, 14]], { color: '#58a4e0' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, -5), 0.5), { color: blue });
      S.side(c.cowl, c.cowlRect, [[-8, 22], [-15, 8], [-21, 8], [-14, 22]], { color: blue });
      S.side(c.hull, c.hullRect, [[31, 1.4], [28.4, 1.4], [28.8, -10], [31, -10]], { color: INKY });
      finBands(c, [30, 35, blue], [27.4, 29, '#58a4e0']);
    },
  },
  canada: {
    body: 0xffc20e, trim: 0xd2202a, belly: 0xffc20e, stripe: 0xd2202a, lettering: 0x17181d, accent: 0xd2202a, sweep: false,
    word: 'RESCUE', wordAt: [-6.6, -7, 3.3], wordColor: 0x17181d, reg: '149908', badge: false, blade: 0x34373f, bladeTip: 0xd2202a, ring: 0xe04a40,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.2), 1.15), { color: '#d2202a' });
      S.side(c.cowl, c.cowlRect, ribbon([[16, 12.8], [0, 13], [-31, 11.6]], 0.9), { color: '#d2202a' });
      // A maple leaf on the cowling.
      const half: P2[] = [[0, 2.9], [0.75, 1.7], [1.45, 2], [1.2, 0.6], [2, 1.2], [2.3, 0.65], [3.1, 0.7], [2.6, -0.2], [1.2, -1.3], [1.35, -1.8], [0.15, -1.6], [0.15, -2.9]];
      const leaf: P2[] = [...half, ...[...half].reverse().map(([x, y]): P2 => [-x, y])];
      S.side(c.cowl, c.cowlRect, leaf.map(([x, y]): P2 => [TOP + x * 0.92, 16 + y * 0.84]), { color: '#d2202a' });
      finBands(c, [27.4, 36.4, '#d2202a'], [28.6, 35.2, WHITE]);
      onFin(c, leaf.map(([x, y]): P2 => [-67.6 + x * 0.86, 30.2 + y * 0.78]), { color: '#d2202a' });
    },
  },
  lifesaver: {
    body: 0xdc1f26, trim: 0x9c1218, belly: 0xffd21c, stripe: 0xffd21c, lettering: 0xffd21c, accent: 0xffd21c, sweep: false, nose: false,
    word: 'LIFE SAVER', wordAt: [0.8, -7.6, 3.2], wordColor: 0xdc1f26, reg: 'VH-SLA', badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -0.6)), { color: '#ffd21c' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.6), 0.3), { color: '#ffd21c' });
      // The lifeguards' quartered flag on the boom and the cowling.
      for (const [x, y0, y1, red] of [[-36.6, 9.2, 14, false], [-40, 9.2, 14, true], [-36.6, 2, 9.2, true], [-40, 2, 9.2, false]] as const) S.side(c.hull, c.hullRect, [[x, y0], [x, y1], [x - 3.4, y1], [x - 3.4, y0]], { color: red ? '#b3151b' : '#ffd21c' });
      S.side(c.cowl, c.cowlRect, [[-6, 22], [-11, 8], [-16, 8], [-11, 22]], { color: '#ffd21c' });
    },
  },

  // -- Jokes -----------------------------------------------------------------
  taxi: {
    body: 0xf9c412, trim: 0x17181d, belly: 0xf9c412, stripe: 0x17181d, lettering: 0x17181d, accent: 0x17181d, sweep: false,
    word: 'TAXI', wordAt: [-6.6, -7.5, 3.8], wordColor: 0x17181d, reg: '555-3D', tail: false, badge: false, blade: 0x17181d, bladeTip: 0xf9c412,
    paint(c) {
      const S = c.sheet;
      // Two rows of checks along the side.
      for (let i = 0; i < CHEAT.length - 1; i++) {
        const [ax, ay] = CHEAT[i];
        const [bx, by] = CHEAT[i + 1];
        for (const j of [0, 1]) {
          const y = j * 1.7 - 1.5;
          S.side(c.hull, c.hullRect, [[ax, ay + y], [bx, by + y], [bx, by + y + 1.7], [ax, ay + y + 1.7]], { color: (i + j) % 2 ? WHITE : INKY });
        }
      }
      // The lamp on the roof: a lit sign.
      const sign = rounded([[2.8, 17.8], [-5.4, 17.8], [-5.4, 14], [2.8, 14]], 0.8);
      S.side(c.cowl, c.cowlRect, sign, { color: '#fff6cf', glow: 0.8 });
      S.side(c.cowl, c.cowlRect, sign, { color: INKY, line: 0.5 });
      S.text(c.cowl, c.cowlRect, 'ON DUTY', -1.3, 15.9, 1.55, { color: INKY });
      for (let i = 0; i < 18; i++) for (const j of [0, 1]) {
        const [x, y] = [-46 - i * 1.8, 34.2 - i * 0.495 + j * 1.8];
        onFin(c, [[x, y], [x - 1.8, y - 0.495], [x - 1.8, y + 1.305], [x, y + 1.8]], { color: (i + j) % 2 ? WHITE : INKY });
      }
    },
  },
  cow: {
    body: 0xf7f5ef, trim: 0x23211f, belly: 0xf7f5ef, stripe: 0x23211f, lettering: 0x23211f, accent: 0xf09aa8, sweep: false, nose: false, gloss: 0.1,
    word: '', reg: 'MOO', tail: false, badge: false, blade: 0x23211f, bladeTip: 0xf7f5ef, ring: 0xf0e8dc,
    paint(c) {
      const S = c.sheet;
      const rand = dice(29);
      for (const [x, w, size] of [[12, 0.62, 4.6], [1, 0.86, 3.6], [-9, 0.5, 6], [-24, 0.16, 5], [-30, 0.7, 3], [-41, 0.3, 4], [-52, 0.1, 4], [-2, 0, 5]]) S.spot(c.hull, c.hullRect, x, w, size, { color: '#23211f' }, wobble(rand));
      for (const [x, w, size] of [[8, 0.1, 4.4], [-7, 0.46, 4.6], [-20, 0, 5]]) S.spot(c.cowl, c.cowlRect, x, w, size, { color: '#23211f' }, wobble(rand));
      for (const [x, y, size] of [[-69, 32, 3.6], [-62, 25.6, 2.4], [-50, 21, 3], [-67.4, 9, 2.8]]) S.spot(c.fin, c.finRect, x, c.fin.way(x, y), size, { color: '#23211f' }, wobble(rand));
      // Pink muzzle with nostrils, a gentle eye, and an udder's worth of pink underneath.
      S.side(c.hull, c.hullRect, [[32, 14], [27.4, 1.6], [24.6, -4], [25.6, -12], [32, -12]], { color: '#f2a3b0' });
      S.spot(c.hull, c.hullRect, 29.4, 0.42, 0.62, { color: '#8a3a4a' });
      S.spot(c.hull, c.hullRect, -10, 1, 5, { color: '#f2a3b0' });
      eye(c, 21.8, -2.6, 1.4, WHITE);
    },
  },
  elisoccorso: {
    body: 0xf7bd12, trim: 0xc8201d, belly: 0xc8201d, stripe: 0xc8201d, lettering: 0xc8201d, accent: 0xc8201d, sweep: false, nose: false,
    word: 'ELISOCCORSO PIEMONTE', wordAt: [0.6, -6, 1.95], wordColor: 0xc8201d, reg: 'I-NOST', badge: false, ...PALE_ROTOR,
    paint: ambulance('#c8201d', '#c8201d'),
  },
  elisoccorsobianco: {
    body: 0xf4f6f8, trim: 0xc8201d, belly: 0xc8201d, stripe: 0x0f7a55, lettering: 0x0f7a55, accent: 0xc8201d, sweep: false, nose: false,
    word: 'ELISOCCORSO PIEMONTE', wordAt: [0.6, -6, 1.95], wordColor: 0xc8201d, reg: 'I-GREE', badge: false, ...PALE_ROTOR,
    paint: ambulance('#0f7a55', '#c8201d'),
  },
  dolphin: {
    body: 0xdf3f17, trim: 0xa82c0e, belly: 0xdf3f17, stripe: 0x1e3f94, lettering: 0x17181d, accent: 0xdf3f17, sweep: false, nose: false,
    word: 'U.S. COAST GUARD', wordAt: [3.6, -5.9, 2.35], wordColor: 0x17181d, reg: '6572', regAt: [-38, 10.2, 1.9], tail: false, badge: false,
    paint(c) {
      const S = c.sheet;
      // Black nose and window line, and the slash: broad white with the shield, narrow blue.
      S.side(c.hull, c.hullRect, [[31, 14], [23.2, 14], [22.6, 0], [24.6, -4.6], [31, -7]], { color: INKY, gloss: 0.2 });
      band(c, -24, 7.2, -5, { color: WHITE });
      band(c, -31.8, 2.2, -5, { color: '#1e3f94' });
      finBands(c, [29.6, 34.6, WHITE], [27, 28.8, '#1e3f94']);
      S.side(c.hull, c.hullRect, Array.from({ length: 24 }, (_, i): P2 => [-25.6 + Math.cos((i / 12) * Math.PI) * 2.1, 6.2 + Math.sin((i / 12) * Math.PI) * 2]), { color: '#1e3f94' });
      S.side(c.hull, c.hullRect, Array.from({ length: 24 }, (_, i): P2 => [-25.6 + Math.cos((i / 12) * Math.PI) * 1.4, 6.2 + Math.sin((i / 12) * Math.PI) * 1.3]), { color: WHITE });
    },
  },

  rafrescue: {
    body: 0xf6b800, trim: 0xb98900, belly: 0xf6b800, stripe: 0x17181d, lettering: 0x17181d, accent: 0xd2202a, sweep: false,
    word: 'RESCUE', wordAt: [-6.6, -5.4, 3.4], wordColor: 0x17181d, reg: 'XZ588', tail: false, badge: false, blade: 0x2a2d36, bladeTip: 0xf6b800, gloss: 0.18,
    paint(c) {
      const S = c.sheet;
      // Roundel on the boom, fin flash behind it, black anti-glare on the nose.
      for (const [r, color] of [[3.1, '#1a2f6b'], [2.1, WHITE], [1.05, '#d2202a']] as const) S.side(c.hull, c.hullRect, Array.from({ length: 28 }, (_, i): P2 => [-25.6 + Math.cos((i / 14) * Math.PI) * r, 5.4 + Math.sin((i / 14) * Math.PI) * r]), { color });
      for (const [x, color] of [[-63.6, '#d2202a'], [-66.4, WHITE], [-69.2, '#1a2f6b']] as const) onFin(c, [[x - 1.2, 34.6], [x, 29.4], [x - 2.8, 29.4], [x - 4, 34.6]], { color });
      S.round(c.hull, c.hullRect, [[30.6, 0], [30.6, 0.2], [27.6, 0.24], [27.6, 0]], { color: INKY });
      S.text(c.cowl, c.cowlRect, 'ROYAL', TOP, 17, 1.45, { color: INKY });
      S.text(c.cowl, c.cowlRect, 'AIR FORCE', TOP, 15, 1.35, { color: INKY });
    },
  },
  dragon67: {
    body: 0xd81f26, trim: 0xf9c412, belly: 0xf9c412, stripe: 0xf9c412, lettering: 0xf9c412, accent: 0xf9c412, sweep: false, nose: false,
    word: 'SECURITE CIVILE', wordAt: [2.6, -7.4, 2.45], wordColor: 0x1a2f6b, reg: 'F-ZBQK', badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(smooth([[31, 1], [22, -2.4], [6, -4.4], [-10, -3], [-22, 3.4], [-36, 8.6], [-56, 10.4]], 36).map(([x, y]): P2 => [x, y])), { color: '#f9c412' });
      S.side(c.cowl, c.cowlRect, [[16, 13], [0, 13.4], [-31, 12], [-31, 8], [16, 8]], { color: '#f9c412' });
      // Tricolour on the cowling, and the callsign.
      for (const [x, color] of [[-8.4, '#1f3f94'], [-10.2, WHITE], [-12, '#d81f26']] as const) S.side(c.cowl, c.cowlRect, [[x, 18.4], [x, 14.8], [x - 1.8, 14.8], [x - 1.8, 18.4]], { color });
      S.text(c.cowl, c.cowlRect, 'DRAGON', TOP, 17.3, 1.6, { color: '#f9c412' });
      S.text(c.cowl, c.cowlRect, '67', TOP, 15, 2.2, { color: '#f9c412' });
    },
  },
  helimer: {
    body: 0xf4f6f8, trim: 0xe8541c, belly: 0xe8541c, stripe: 0x1a2f6b, lettering: 0xf4f6f8, accent: 0xe8541c, sweep: false, nose: false,
    word: 'SALVAMENTO MARITIMO', wordAt: [3.4, -6.9, 1.95], wordColor: 0xf4f6f8, reg: 'EC-MCR', badge: false, ...PALE_ROTOR,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, 0.4)), { color: '#e8541c' });
      S.side(c.hull, c.hullRect, [[-22, 14], [-30, 2], [-57, 2], [-57, 14]], { color: '#e8541c' });
      S.side(c.hull, c.hullRect, [[-19.4, 14], [-27.4, 2], [-28.6, 2], [-20.6, 14]], { color: '#1a2f6b' });
      S.side(c.hull, c.hullRect, [[31, 14], [26.6, 14], [25, 0], [31, -3]], { color: '#e8541c' });
      S.text(c.cowl, c.cowlRect, 'HELIMER', TOP, 15.8, 1.6, { color: '#1a2f6b' });
    },
  },

  // -- Fancy -----------------------------------------------------------------
  sandstorm: {
    body: 0xd9bf8b, trim: 0x8b6a3f, belly: 0xc4a56c, stripe: 0x6d5130, lettering: 0x4d3a24, accent: 0x8b6a3f, sweep: false, nose: false, gloss: 0.06,
    word: '', reg: 'DS-07', tail: false, badge: false, blade: 0x4a4033, bladeTip: 0xd9bf8b, ring: 0xd9bf8b, dark: 0x4a4033,
    paint(c) {
      blobs(c, 34, 4, 8.5, () => ({ color: '#b08a55' }), 41);
      blobs(c, 26, 3, 6.5, () => ({ color: '#7b5a36' }), 97);
      blobs(c, 22, 1.8, 4, () => ({ color: '#ecdcb2' }), 13);
    },
  },
  tiger: {
    body: 0xf28a1c, trim: 0x17181d, belly: 0xfdf3df, stripe: 0x17181d, lettering: 0x17181d, accent: 0x17181d, sweep: false, nose: false,
    word: '', reg: 'GRRR', tail: false, badge: false, blade: 0x17181d, bladeTip: 0xf28a1c, ring: 0xf2a040,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(smooth([[31, -3.4], [20, -5.4], [2, -6.4], [-14, -4.6], [-24, 2.6], [-38, 6.4], [-56, 8]], 30).map(([x, y]): P2 => [x, y])), { color: '#fdf3df' });
      const rand = dice(23);
      overall(c, (b, r, cowl) => {
        // Claws of black from the back down, and shorter ones up from the belly.
        for (let x = b.x1 - (cowl ? 4 : 9); x > b.x0 + 2; x -= 3.6 + rand() * 2) {
          const down = cowl ? (b === c.fin ? 0.34 + rand() * 0.2 : 1) : 0.42 + rand() * 0.3;
          const lean = 1.5 + rand() * 3;
          const w = 0.8 + rand() * 0.8;
          const y = (t: number, side: number): P2 => [x - lean * t * t + side * w * (1 - t) * (1 + 0.5 * Math.sin(t * 9 + x)), t * down];
          const ts = [0, 0.2, 0.4, 0.6, 0.8, 1];
          S.round(b, r, [...ts.map((t) => y(t, 1)), ...[...ts].reverse().map((t) => y(t, -1))], { color: INKY });
          if (!cowl && rand() < 0.75) {
            const up = 0.2 + rand() * 0.16;
            const at = x - 2;
            S.round(b, r, [[at + 0.9, 1], [at - 0.2, 1 - up * 0.6], [at - 1.6, 1 - up], [at - 1.2, 1 - up * 0.5], [at - 1, 1]], { color: INKY });
          }
        }
      });
      // Nose and eyes.
      S.side(c.hull, c.hullRect, [[31, -0.6], [29.2, -0.8], [29.4, -4.4], [31, -5]], { color: '#e2607a' });
      eye(c, 21.8, -2.4, 1.4, '#ffe14a', -0.2);
    },
  },
  ladybird: {
    body: 0xd9201f, trim: 0x17181d, belly: 0x17181d, stripe: 0x17181d, lettering: 0xf7f8fa, accent: 0x17181d, sweep: false, nose: false, gloss: 0.5,
    word: '', reg: 'LUCKY', tail: false, badge: false, blade: 0x17181d, bladeTip: 0xd9201f, ring: 0xe04a40,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -2.6)), { color: INKY });
      // Black head.
      S.side(c.hull, c.hullRect, [[31, 14], [23.6, 14], [19, 3], [18.4, -4], [20.4, -12], [31, -12]], { color: INKY });
      eye(c, 21.6, -2.4, 1.4, WHITE);
      for (const [x, w, r] of [[-1, 0.03, 4.2], [-8, 0.27, 3], [-19, 0.08, 3.4], [2, 0.6, 2.9], [14, 0.6, 2.5], [-15.6, 0.57, 2.9], [-27, 0.34, 2.8], [-36, 0.16, 2.3], [-44, 0.42, 1.9], [-51, 0.12, 1.7]] as const) {
        S.spot(c.hull, c.hullRect, x, w, r, { color: INKY });
      }
      for (const [x, w, r] of [[5, 0.34, 2.5], [-6, 0.5, 2.6], [-6, 0.02, 2.6], [-17, 0.3, 2.3], [-24, 0.6, 1.6]] as const) S.spot(c.cowl, c.cowlRect, x, w, r, { color: INKY });
      for (const [x, y, r] of [[-68, 32, 2.6], [-50, 22, 2], [-69, 20, 1.8], [-66, 7, 1.8]] as const) onFin(c, circle(x, y, r), { color: INKY });
    },
  },
  rally: {
    body: 0xf4f6f8, trim: 0xd8262b, belly: 0xd8262b, stripe: 0x17181d, lettering: 0xf7f8fa, accent: 0xffc83d, sweep: false, gloss: 0.45,
    word: '', reg: 'TURBO', tail: false, badge: false, blade: 0x17181d, bladeTip: 0xffc83d,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, 0.4)), { color: '#d8262b' });
      S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 1), 0.6), { color: '#ffc83d' });
      S.side(c.hull, c.hullRect, [[-30, 14], [-34, 2], [-57, 2], [-57, 14]], { color: '#d8262b' });
      const check = (b: Body, r: Rect, from: number, to: number, w0: number, w1: number, size: number) => {
        for (let i = 0, x = from; x > to; x -= size, i++) {
          const dw = size / b.girth(x);
          for (let j = 0, w = w0; w < w1; w += dw, j++) {
            S.round(b, r, [[x, w], [x - size, w], [x - size, Math.min(w1, w + dw)], [x, Math.min(w1, w + dw)]], { color: (i + j) % 2 ? INKY : WHITE });
          }
        }
      };
      check(c.hull, c.hullRect, -15.6, -29.9, 0, 1, 2.05);
      check(c.cowl, c.cowlRect, 14, -29, 0, 0.36, 2.4);
      check(c.fin, c.finRect, -46, -77, 0.06, 0.27, 2.4);
      finBands(c, [21, 24, '#ffc83d'], [-10, 21.4, '#d8262b']);
      // Start number on a round plate, on the front door.
      const plate = Array.from({ length: 28 }, (_, i): P2 => [11.6 + Math.cos((i / 14) * Math.PI) * 4, -5.7 + Math.sin((i / 14) * Math.PI) * 3.7]);
      S.side(c.hull, c.hullRect, plate, { color: WHITE });
      S.side(c.hull, c.hullRect, plate, { color: INKY, line: 0.4 });
      S.text(c.hull, c.hullRect, '97', 11.6, -5.7, 4.6, { color: INKY });
    },
  },
  duck: {
    body: 0xffd51f, trim: 0xf2821c, belly: 0xffd51f, stripe: 0xf2821c, lettering: 0xf2821c, accent: 0xf2821c, sweep: false, nose: false, gloss: 0.6,
    word: '', reg: 'QUACK', tail: false, badge: false, blade: 0xf2b41c, bladeTip: 0xf2821c, ring: 0xffa040, dark: 0xf2821c, metal: 0xffe58a,
    paint(c) {
      const S = c.sheet;
      // An orange bill that smiles, a big eye, and a folded wing on the side.
      S.side(c.hull, c.hullRect, [[32, 1.4], [27, 1], [24.4, -2.6], [22.6, -5.2], [25, -7.4], [32, -9]], { color: '#f2821c' });
      S.side(c.hull, c.hullRect, smooth([[31, -4.4], [27, -5.2], [23.6, -5.8], [21.4, -4.6]], 12).map(([x, y]): P2 => [x, y]), { color: '#a84a08', line: 0.45 }, false);
      eye(c, 20.6, -2.6, 1.7, WHITE);
      const wing = smooth([[3, -3.4], [-8, -3], [-18, 2], [-27, 9.4], [-23, 1.6], [-25.4, 1], [-19.4, -2.8], [-20.6, -3.8], [-10, -7.6], [0, -7.4], [3, -3.4]], 60).map(([x, y]): P2 => [x, y]);
      S.side(c.hull, c.hullRect, wing, { color: '#ffe566' });
      S.side(c.hull, c.hullRect, wing, { color: '#d99a10', line: 0.5 });
      finBands(c, [32, 46, '#f2821c']);
      // It floats: the water line.
      S.side(c.hull, c.hullRect, below(CHEAT.map(([x], i): P2 => [x, -9.4 + (i % 2) * 0.7])), { color: '#5cc3e8' });
    },
  },
  pizza: {
    body: 0xf6c95a, trim: 0xb8651f, belly: 0xc98238, stripe: 0xc22a1c, lettering: 0xf7f8fa, accent: 0x3f8f3a, sweep: false, nose: false, gloss: 0.34,
    word: '', reg: 'MARGHERITA', tail: false, badge: false, blade: 0xb8651f, bladeTip: 0xf6c95a, ring: 0xf6c95a,
    paint(c) {
      const S = c.sheet;
      const rand = dice(12);
      // Tomato showing through the cheese, pepperoni, basil, and the crust below.
      blobs(c, 30, 1.6, 4.2, () => ({ color: '#dd5a26', alpha: 0.6 }), 8);
      blobs(c, 24, 1.4, 3.6, () => ({ color: '#fff0c0', alpha: 0.85 }), 55);
      overall(c, (b, r, cowl) => {
        for (let i = 0; i < (cowl ? 9 : 24); i++) {
          const x = b.x1 - 5 - ((i + rand() * 0.6) / (cowl ? 9 : 24)) * (b.x1 - b.x0 - 5);
          const w = 0.1 + rand() * (b === c.fin ? 0.8 : 0.6);
          const size = Math.min(2.9, b.girth(x) * 0.17);
          S.spot(b, r, x, w, size, { color: '#8f1a14' });
          S.spot(b, r, x, w, size * 0.86, { color: '#c22a1c' });
          for (let k = 0; k < 4; k++) S.spot(b, r, x + (rand() - 0.5) * size, w + ((rand() - 0.5) * size) / b.girth(x), 0.24, { color: '#e8695a' }, undefined, 8);
        }
        for (let i = 0; i < (cowl ? 5 : 14); i++) {
          const x = b.x0 + 3 + rand() * (b.x1 - b.x0 - 6);
          const turn = rand() * 6;
          S.spot(b, r, clear(b, x, 2), 0.08 + rand() * 0.6, 2, { color: '#3f8f3a' }, (a) => 0.35 + 0.65 * Math.abs(Math.cos(a + turn)) ** 1.6);
        }
      });
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -4.4)), { color: '#c98238' });
      S.side(c.hull, c.hullRect, raised(CHEAT, -4.4), { color: '#e8b060', line: 1.1 }, false);
      for (let i = 0; i < 26; i++) S.spot(c.hull, c.hullRect, -50 + rand() * 78, 0.8 + rand() * 0.2, 0.6 + rand() * 1.1, { color: '#8a4f1c', alpha: 0.5 }, wobble(rand));
    },
  },
  cardboard: {
    body: 0xc79a63, trim: 0x8f6a3c, belly: 0xb88a54, stripe: 0x4a3620, lettering: 0x4a3620, accent: 0xd9b483, sweep: false, nose: false, gloss: 0.01,
    word: 'FRAGILE', wordAt: [-6.6, -6.6, 3.2], wordColor: 0xb3201c, reg: 'HELICOPTR', regAt: [-36, 9.9, 1.9], tail: false, badge: false, blade: 0xb88a54, bladeTip: 0x8f6a3c, ring: 0xc79a63, dark: 0x8f6a3c, metal: 0xd9b483,
    paint(c) {
      const S = c.sheet;
      const rand = dice(44);
      overall(c, (b, r) => {
        // Corrugations, then packing tape over the joints.
        for (let x = b.x0; x < b.x1; x += 0.9) S.side(b, r, [[x, 38], [x, -13]], { color: '#a87c48', line: 0.16, alpha: 0.5 }, false);
        for (let i = 0; i < 8; i++) S.spot(b, r, b.x0 + rand() * (b.x1 - b.x0), rand(), 3 + rand() * 4, { color: '#a87c48', alpha: 0.25 }, wobble(rand));
      });
      const tape = '#e6cf9c';
      S.side(c.hull, c.hullRect, ribbon([[17, -3.2], [-14, -3], [-24, 3], [-56, 9.4]], 0.95), { color: tape, alpha: 0.85, gloss: 0.35 });
      band(c, -15.4, 2.6, 0.6, { color: tape, alpha: 0.85, gloss: 0.35 });
      band(c, -37, 2.4, -0.8, { color: tape, alpha: 0.85, gloss: 0.35 });
      S.side(c.cowl, c.cowlRect, [[-6, 22], [-6.8, 8], [-9.4, 8], [-8.6, 22]], { color: tape, alpha: 0.85, gloss: 0.35 });
      // Stamped: this side up.
      for (const x of [-24.6, -27.8]) S.side(c.hull, c.hullRect, [[x - 0.5, 1.6], [x - 0.5, 5], [x - 1.4, 5], [x, 7.2], [x + 1.4, 5], [x + 0.5, 5], [x + 0.5, 1.6]], { color: '#4a3620' });
      S.text(c.cowl, c.cowlRect, 'THIS', TOP, 17.3, 1.5, { color: '#4a3620' });
      S.text(c.cowl, c.cowlRect, 'SIDE UP', TOP, 15.2, 1.5, { color: '#4a3620' });
      onFin(c, acrossFin(29.6, 32), { color: tape, alpha: 0.85, gloss: 0.35 });
      // Eyes in felt pen.
      const ring = (r: number, dx = 0): P2[] => Array.from({ length: 16 }, (_, i): P2 => [21.4 + dx + Math.cos((i / 8) * Math.PI) * r, -2 + Math.sin((i / 8) * Math.PI) * r]);
      S.side(c.hull, c.hullRect, ring(1.35), { color: '#2a1f14', line: 0.45 });
      S.side(c.hull, c.hullRect, ring(0.5, 0.4), { color: '#2a1f14' });
      S.side(c.hull, c.hullRect, smooth([[29.4, -6.6], [26.4, -7.8], [22.4, -7], [20.8, -5.6]], 12).map(([x, y]): P2 => [x, y]), { color: '#2a1f14', line: 0.45 }, false);
    },
  },
  shark: {
    body: 0x51718c, trim: 0x31485c, belly: 0xe9eef2, stripe: 0x31485c, lettering: 0xe9eef2, accent: 0x31485c, nose: false, gloss: 0.4,
    word: '', reg: 'JAWS', tail: false, badge: false, blade: 0x2a3440, bladeTip: 0xe9eef2, ring: 0xe9eef2,
    paint(c) {
      const S = c.sheet;
      // The mouth: dark red, gums, and two rows of teeth.
      const top = smooth([[31.5, -3], [27, -3.2], [20, -4.8], [12, -5.4], [5, -4]], 24).map(([x, y]): P2 => [x, y]);
      const low = smooth([[31.5, -6.6], [27, -8.2], [20, -9.7], [12, -8.9], [5, -4]], 24).map(([x, y]): P2 => [x, y]);
      S.side(c.hull, c.hullRect, [...top, ...[...low].reverse()], { color: '#7c1420' });
      const row = (line: P2[], dir: number) => {
        for (let i = 0; i < line.length - 2; i += 2) {
          const [ax, ay] = line[i];
          const [bx, by] = line[i + 2];
          S.side(c.hull, c.hullRect, [[ax, ay], [bx, by], [(ax + bx) / 2, (ay + by) / 2 + dir * 1.9]], { color: '#ffffff' });
        }
      };
      row(top.slice(0, 22), -1);
      row(low.slice(0, 22), 1);
      S.side(c.hull, c.hullRect, [...top, ...[...low].reverse()], { color: '#c9303d', line: 0.5 });
      eye(c, 21.4, -2, 1.35, '#ffffff', -0.35);
      finBands(c, [33.4, 46, '#31485c']);
      // Gills behind the cabin.
      for (let k = 0; k < 4; k++) S.side(c.hull, c.hullRect, smooth([[-23.6 - k * 1.9, 7.4 + k * 0.5], [-24.6 - k * 1.9, 5 + k * 0.6], [-24 - k * 1.9, 2.4 + k * 0.9]], 8).map(([x, y]): P2 => [x, y]), { color: '#24384a', line: 0.7 }, false);
    },
  },
  hotrod: {
    body: 0x15161b, trim: 0x15161b, belly: 0x15161b, stripe: 0xf2541b, lettering: 0xffc83d, accent: 0xe23a14, sweep: false, nose: false, gloss: 0.6,
    word: '', reg: 'HOT ROD', tail: false, badge: false, blade: 0x15161b, bladeTip: 0xf2541b, ring: 0xff8a2a, dark: 0x15161b, metal: 0xdfe3e9,
    paint(c) {
      const S = c.sheet;
      const tongues: [number, number, number, number, number][] = [
        [32, 10, 24, 3.4, 2], [32, 5.4, 34, 3.2, 3], [32, 1.4, 48, 3, 5.6], [32, -2.6, 40, 3, 1.4], [32, -6.4, 52, 2.8, 2.6], [32, -10.2, 36, 2.8, 0.6], [6, -9.4, 26, 2, 3], [-6, 3, 30, 2.4, 5], [-20, 7.4, 22, 1.7, 1.6],
      ];
      for (const [color, grow] of [['#c8200e', 1.25], ['#f2641b', 0.95], ['#ffc23a', 0.6], ['#fff0a0', 0.3]] as const) {
        for (const [x, y, len, h, lift] of tongues) S.side(c.hull, c.hullRect, flame(x, y, len * (0.35 + 0.65 * grow), h * grow, lift), { color, glow: 0.18 });
        for (const [x, y, len, h, lift] of [[17, 12, 30, 2, 1], [17, 15, 24, 1.9, 2.4], [17, 18, 34, 1.7, 0.4]]) S.side(c.cowl, c.cowlRect, flame(x, y, len * (0.35 + 0.65 * grow), h * grow, lift), { color, glow: 0.18 });
        for (const [x, y, len, h, lift] of [[-46, 9, 26, 2, 0], [-46, 13, 20, 2, 0], [-46, 18, 27, 2.2, 2], [-46, 23, 26, 2.4, 6], [-54, 27.6, 20, 2.2, 5]]) onFin(c, flame(x, y, len * (0.35 + 0.65 * grow), h * grow, lift), { color, glow: 0.18 });
      }
    },
  },
  tricolore: {
    body: 0x123a86, trim: 0x0b2558, belly: 0x123a86, stripe: 0xf7f8fa, lettering: 0xffd23f, accent: 0xffd23f, sweep: false, nose: false, gloss: 0.45,
    word: 'RESCUE', wordAt: [-6.6, -7.7, 2.7], wordColor: 0xffd23f, reg: 'RB-3D', tail: false, badge: false, blade: 0x15295a, bladeTip: 0xf7f8fa, ring: 0xf0f0f0,
    paint(c) {
      const S = c.sheet;
      // Three ribbons that open like smoke towards the tail.
      const line = smooth([[31, -3], [20, -3.7], [4, -3.7], [-10, -2.6], [-22, 2], [-34, 6.4], [-46, 8.4], [-56, 9]], 40).map(([x, y]): P2 => [x, y]);
      const open = (x: number) => 0.3 + 0.7 * Math.min(1, (31 - x) / 40);
      const strip = (from: number, to: number): P2[] => [...line.map(([x, y]): P2 => [x, y + from * open(x)]), ...[...line].reverse().map(([x, y]): P2 => [x, y + to * open(x)])];
      S.side(c.hull, c.hullRect, strip(3.1, 1.05), { color: '#14894a' });
      S.side(c.hull, c.hullRect, strip(1.05, -1.05), { color: WHITE });
      S.side(c.hull, c.hullRect, strip(-1.05, -3.1), { color: '#d8262b' });
      for (const [y, color] of [[13.6, '#d8262b'], [15, WHITE], [16.4, '#14894a']] as const) S.side(c.cowl, c.cowlRect, [[14, y], [-29, y - 1.6], [-29, y - 0.2], [14, y + 1.4]], { color });
      finBands(c, [32.6, 35, '#14894a'], [30.2, 32.6, WHITE], [27.8, 30.2, '#d8262b']);
    },
  },
  dazzle: {
    body: 0xf4f6f8, trim: 0x17181d, belly: 0x17181d, stripe: 0x17181d, lettering: 0xd8262b, accent: 0x3b78b5, sweep: false, nose: false, gloss: 0.12,
    word: '', reg: '?', tail: false, badge: false, blade: 0xf4f6f8, bladeTip: 0x17181d, ring: 0x30333c, dark: 0x17181d,
    paint(c) {
      const S = c.sheet;
      // Fields of stripes that each run their own way.
      const field = (b: Body, r: Rect, x0: number, x1: number, slope: number, step: number, color: string, ys = [-13, -6, 0, 6, 13, 21]) => {
        const reach = Math.abs(slope) * (ys[ys.length - 1] + 5);
        for (let x = x0 + reach; x > x1 - reach; x -= step * 2) {
          const at = (y: number) => x + slope * (y - 2);
          const cut = (v: number) => Math.min(x0, Math.max(x1, v));
          S.side(b, r, ys.map((y): P2 => [cut(at(y)), y]).concat([...ys].reverse().map((y): P2 => [cut(at(y) - step), y])), { color });
        }
      };
      field(c.hull, c.hullRect, 31, 15, 0.5, 2.2, INKY);
      field(c.hull, c.hullRect, 15, -1, -0.9, 2.8, INKY);
      field(c.hull, c.hullRect, -1, -15, 0.25, 1.9, INKY);
      field(c.hull, c.hullRect, -15, -34, -1.2, 3, INKY);
      field(c.hull, c.hullRect, -34, -56, 0.8, 1.8, INKY);
      S.side(c.hull, c.hullRect, [[15, 14], [15, -13], [2, -13]], { color: '#3b78b5' });
      S.side(c.hull, c.hullRect, [[-15, -13], [-15, 14], [-29, 14]], { color: '#3b78b5' });
      field(c.cowl, c.cowlRect, 15, -4, 1, 2, INKY);
      field(c.cowl, c.cowlRect, -4, -30, -0.8, 2.6, INKY);
      const up = Array.from({ length: 10 }, (_, i) => i * 4.2);
      field(c.fin, c.finRect, -46, -61, -0.9, 2.6, INKY, up);
      field(c.fin, c.finRect, -61, -77, 0.7, 2.2, INKY, up);
    },
  },
  sarang: {
    body: 0xd6202c, trim: 0x8f1218, belly: 0xf4f6f8, stripe: 0xf4f6f8, lettering: 0xf4f6f8, accent: 0xf4f6f8, sweep: false, nose: false, gloss: 0.5,
    word: '', reg: 'SARANG', badge: false, blade: 0x2a2d36, bladeTip: 0xf4f6f8, ring: 0xf0f0f0,
    paint(c) {
      const S = c.sheet;
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -4)), { color: WHITE });
      // The peacock: head and neck on the front door, its train sweeping back to the tail.
      const flat = (pts: P2[]) => pts.map(([x, y]): P2 => [x, y]);
      const disc = (x: number, y: number, r: number): P2[] => Array.from({ length: 16 }, (_, i): P2 => [x + Math.cos((i / 8) * Math.PI) * r * 1.15, y + Math.sin((i / 8) * Math.PI) * r]);
      const gold = '#ffd23f';
      const train = smooth([[8, -4.4], [-2, -2.6], [-13, -1.4], [-23, 5], [-36, 9.4], [-50, 11.4], [-50, 9], [-37, 5.6], [-26, 0], [-16, -8], [-4, -9], [8, -6.8], [8, -4.4]], 70);
      S.side(c.hull, c.hullRect, flat(train), { color: '#138a74' });
      S.side(c.hull, c.hullRect, flat(train), { color: gold, line: 0.5 });
      for (const [x, y, r] of [[2, -5.6, 1], [-3.4, -4.4, 1.2], [-4.2, -7.2, 1.1], [-9.6, -3.4, 1.3], [-10.6, -6.6, 1.3], [-15.6, -1.6, 1.25], [-17, -4.8, 1.25], [-21.4, 2, 1.2], [-23, -0.6, 1], [-27.4, 4.8, 1.2], [-33, 7, 1.1], [-38.6, 8.4, 0.95], [-43.6, 9.6, 0.8]]) {
        for (const [k, color] of [[1, gold], [0.74, '#1f55b5'], [0.36, '#10203f']] as const) S.side(c.hull, c.hullRect, disc(x, y, r * k), { color });
      }
      S.side(c.hull, c.hullRect, flat(smooth([[5, -4], [11, -4.4], [16.4, -3.8], [19.4, -1.8], [21.6, -1], [23.2, -2], [22.4, -3.6], [20.2, -4.4], [17.4, -7], [12, -8.6], [6, -7.6], [5, -4]], 60)), { color: '#1f55b5' });
      S.side(c.hull, c.hullRect, [[22.8, -1.7], [25.4, -3.2], [22.4, -3.3]], { color: gold });
      S.side(c.hull, c.hullRect, disc(21.5, -2.1, 0.42), { color: WHITE });
      for (const [x, y] of [[19.2, 0.9], [20.6, 1.3], [22, 1.1]]) {
        S.side(c.hull, c.hullRect, [[20.8, -1.2], [x, y]], { color: gold, line: 0.22 }, false);
        S.side(c.hull, c.hullRect, disc(x, y, 0.36), { color: '#27b59a' });
      }
      for (let k = 0; k < 5; k++) S.side(c.cowl, c.cowlRect, [[13 - k * 1.2, 12], [-20 - k * 1.6, 12.2 + k * 1.2], [-20 - k * 1.6, 12.8 + k * 1.2]], { color: k % 2 ? '#ffd23f' : WHITE });
    },
  },
  stonks: {
    body: 0x0f1b2e, trim: 0x0f1b2e, belly: 0x0a1322, stripe: 0x38d97a, lettering: 0x38d97a, accent: 0xff8a1c, sweep: false, nose: false, gloss: 0.4,
    word: '', reg: '+420%', tail: false, badge: false, blade: 0x0f1b2e, bladeTip: 0x38d97a, ring: 0x58e990, dark: 0x0a1322,
    paint(c) {
      const S = c.sheet;
      overall(c, (b, r) => {
        for (let x = Math.ceil(b.x0 / 3) * 3; x < b.x1; x += 3) S.side(b, r, [[x, 38], [x, -13]], { color: '#24406a', line: 0.14, alpha: 0.8 }, false);
        for (let y = -11; y < 38; y += 3) S.side(b, r, [[b.x0, y], [b.x1, y]], { color: '#24406a', line: 0.14, alpha: 0.8 }, false);
      });
      // Candles, and the arrow that climbs from the nose to the tail... then up it goes.
      const rand = dice(3);
      for (let x = 28; x > -52; x -= 2.1) {
        const mid = -8 + (28 - x) * 0.04 + Math.max(0, (-16 - x) * 0.34) + rand() * 1.6;
        const h = 0.7 + rand() * 1.5;
        const color = rand() < 0.68 ? '#38d97a' : '#ff5a48';
        S.side(c.hull, c.hullRect, [[x, mid - h - 0.8], [x, mid + h + 0.8]], { color, line: 0.22, glow: 0.4 }, false);
        S.side(c.hull, c.hullRect, [[x - 0.6, mid - h], [x + 0.6, mid - h], [x + 0.6, mid + h], [x - 0.6, mid + h]], { color, glow: 0.4 });
      }
      const line: P2[] = [[29, -7.6], [22, -4.4], [18, -6.6], [8, -3], [3, -5.4], [-9, -1.6], [-15, -3.4], [-27, 6.2], [-31, 4.8], [-44, 10.2]];
      S.side(c.hull, c.hullRect, line, { color: '#7a3200', line: 1.9 }, false);
      S.side(c.hull, c.hullRect, line, { color: '#ff8a1c', line: 1.25, glow: 0.5 }, false);
      S.side(c.hull, c.hullRect, [[-42.4, 12], [-49.4, 11.2], [-44, 7.4]], { color: '#ff8a1c', glow: 0.5 });
      onFin(c, [[-61, 24], [-65.4, 28.8], [-66.8, 27], [-70.4, 33.4], [-68.6, 33.8], [-73.6, 36], [-74, 30.6], [-72.4, 31.8], [-67.4, 24.4], [-65.8, 26.4], [-62.6, 22.8]], { color: '#38d97a', glow: 0.5 });
      S.text(c.cowl, c.cowlRect, 'STONKS', TOP, 15.8, 1.75, { color: '#f7f8fa', glow: 0.3 });
    },
  },
  bluescreen: {
    body: 0x0a64c8, trim: 0x084d9c, belly: 0x0a64c8, stripe: 0xf7f8fa, lettering: 0xf7f8fa, accent: 0xf7f8fa, sweep: false, nose: false, gloss: 0.5, glow: 0.22,
    word: '', reg: '0x0000003D', tail: false, badge: false, blade: 0x0a4a94, bladeTip: 0xf7f8fa, ring: 0xf0f4ff, dark: 0x083a78,
    paint(c) {
      const S = c.sheet;
      const t = { color: '#ffffff', glow: 0.5, font: '700' };
      S.text(c.cowl, c.cowlRect, ':(', TOP, 15.9, 4.4, t);
      S.text(c.hull, c.hullRect, '3% complete', -28.6, 6.6, 1.2, t);
      S.text(c.hull, c.hullRect, 'Your helicopter ran into a problem', 1.6, -4.2, 1.62, t);
      S.text(c.hull, c.hullRect, 'and needs to restart. Do not look down.', 1.6, -6.3, 1.62, t);
      S.text(c.hull, c.hullRect, 'Stop code: ROTOR_NOT_FOUND', 3.4, -8.5, 1.3, t);
      // The little square code nobody ever scans.
      const rand = dice(88);
      onFin(c, [[-64, 34], [-71.4, 34], [-71.4, 26.6], [-64, 26.6]], { color: '#ffffff', glow: 0.5 });
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const corner = (i < 3 && j < 3) || (i > 5 && j < 3) || (i < 3 && j > 5);
        if (corner ? (i % 6 === 1 && j % 6 === 1) : rand() < 0.5) continue;
        const x = -64.55 - i * 0.7;
        const y = 33.45 - j * 0.7;
        onFin(c, [[x, y], [x - 0.7, y], [x - 0.7, y - 0.7], [x, y - 0.7]], { color: '#0a64c8', glow: 0.2 });
      }
    },
  },
  shiba: {
    body: 0xe0a04a, trim: 0xa8692a, belly: 0xfbf0dc, stripe: 0xa8692a, lettering: 0xff4fa0, accent: 0xd8262b, sweep: false, nose: false, gloss: 0.08,
    word: '', reg: 'WOW', tail: false, badge: false, blade: 0xa8692a, bladeTip: 0xfbf0dc, ring: 0xfbe0b0,
    paint(c) {
      const S = c.sheet;
      const rand = dice(64);
      overall(c, (b, r) => {
        for (let i = 0; i < 420; i++) {
          const x = b.x0 + rand() * (b.x1 - b.x0);
          const w = rand();
          S.round(b, r, [[x, w], [x - 1.1 - rand(), w + (rand() * 0.8) / b.girth(x)]], { color: rand() < 0.5 ? '#c98534' : '#f2bd70', line: 0.2, alpha: 0.7 }, false);
        }
      });
      S.side(c.hull, c.hullRect, below(smooth([[32, -0.6], [25, -1.8], [14, -5], [0, -9], [-12, -8], [-24, 1.6], [-40, 6.6], [-56, 8]], 34).map(([x, y]): P2 => [x, y])), { color: '#fbf0dc' });
      // Dark nose, sideways look, eyebrow, and the smile.
      S.side(c.hull, c.hullRect, [[32, 0.4], [29.4, 0], [29, -2], [32, -3.4]], { color: INKY, gloss: 0.6 });
      S.side(c.hull, c.hullRect, smooth([[30.4, -4.6], [28, -5.8], [25, -5.6], [23.4, -4.4]], 12).map(([x, y]): P2 => [x, y]), { color: '#4a2f18', line: 0.5 }, false);
      eye(c, 21.4, -2.7, 1.4, WHITE);
      S.side(c.hull, c.hullRect, [[23.4, -0.5], [20, -0.2], [20.4, 0.5], [23, 0.3]], { color: '#fbf0dc' });
      // What it is thinking.
      const say = (text: string, x: number, y: number, h: number, color: string) => S.text(c.hull, c.hullRect, text, x, y, h, { color, font: '700 italic' });
      say('much rotor', 8, -6.4, 2.1, '#1260c0');
      say('so rescue', -6.6, -3.4, 2.5, '#e0258a');
      say('very winch', -28.4, 6.3, 1.4, '#a8692a');
      S.text(c.cowl, c.cowlRect, 'wow', TOP, 15.8, 3, { color: '#e0258a', font: '700 italic' });
      finBands(c, [32.6, 46, '#fbf0dc']);
      S.text(c.fin, c.finRect, 'such fly', -67.6, 28.8, 2, { color: '#7a3fd0', font: '700 italic' });
    },
  },
  neon: {
    body: 0x12121f, trim: 0x12121f, belly: 0x0c0c16, stripe: 0x18e0ff, lettering: 0x18e0ff, accent: 0xff2fa8, sweep: false, nose: false, gloss: 0.7,
    word: '', reg: 'NE-0N', tail: false, badge: false, blade: 0x12121f, bladeTip: 0x18e0ff, ring: 0x18e0ff, dark: 0x0c0c16, metal: 0x5a5f7a, glass: 0x7a5cff, darkCrew: true,
    paint(c) {
      const S = c.sheet;
      // A line of light: a soft halo, the colour, and a hot core.
      const tube = (b: Body, r: Rect, pts: P2[], color: string, w = 0.6, closed = false) => {
        for (const [k, a, col] of [[4.2, 0.16, color], [2.4, 0.3, color], [1, 1, color], [0.35, 1, '#ffffff']] as const) S.side(b, r, pts, { color: col, glow: 1, alpha: a, line: w * k }, closed);
      };
      const cyan = '#18e0ff';
      const pink = '#ff2fa8';
      const violet = '#8a5cff';
      tube(c.hull, c.hullRect, [[30, -3.6], [22, -3.6], [18, -6], [-6, -6], [-11, -2.6], [-21, -1], [-30, 6], [-54, 9.4]], cyan, 0.8);
      tube(c.hull, c.hullRect, [[29, -6], [23, -6], [18.6, -8.6], [-9, -8.6], [-15, -4.8], [-22, -3], [-32, 4.8], [-54, 8]], pink, 0.6);
      tube(c.hull, c.hullRect, [[-17.4, 11.4], [-24, 9.6], [-30, 9.6], [-34, 10.6], [-54, 11]], pink, 0.5);
      tube(c.hull, c.hullRect, [[27.6, 0.6], [24.6, 0.6], [22.8, -1.6]], pink, 0.5);
      tube(c.fin, c.finRect, circle(-58, 16, 9.6, 40), cyan, 0.6, true);
      tube(c.fin, c.finRect, [[-75.4, 34.6], [-66, 34.6], [-59.6, 27.6]], pink, 0.5);
      for (let k = 0; k < 5; k++) tube(c.hull, c.hullRect, [[-23.4 - k * 2.6, 4 + k * 0.8], [-24.6 - k * 2.6, 7.2 + k * 0.4]], violet, 0.45);
      tube(c.cowl, c.cowlRect, [[12, 13], [4, 14], [-10, 14], [-14, 17], [-22, 15.6], [-28, 12.2]], cyan, 0.7);
      tube(c.cowl, c.cowlRect, [[9, 16], [3, 17.6], [-6, 17.8]], pink, 0.5);
    },
  },
  galaxy: {
    body: 0x140c33, trim: 0x3b1f73, belly: 0x0b0a24, stripe: 0x7a4de0, lettering: 0xe9e2ff, accent: 0x8f5cff, sweep: false, nose: false, gloss: 0.5,
    word: '', reg: 'NGC-3D', tail: false, badge: false, blade: 0x140c33, bladeTip: 0xb48cff, ring: 0xb48cff, dark: 0x17132e, metal: 0x8a84b8, glass: 0x9a7cff,
    paint(c) {
      const S = c.sheet;
      // Clouds of gas along a band, thick in the middle, then stars.
      const rand = dice(77);
      const gas = ['#4b2aa8', '#7b2fbf', '#c0398f', '#2a5fd0', '#e2607a', '#31a0d8'];
      overall(c, (b, r) => {
        for (let i = 0; i < 190; i++) {
          const x = b.x0 + rand() * (b.x1 - b.x0);
          const mid = 0.46 + 0.2 * Math.sin(x * 0.09);
          const w = mid + (rand() + rand() - 1) * 0.42;
          S.spot(b, r, clear(b, x, 3), w, 1.6 + rand() * 4.6, { color: gas[Math.floor(rand() * gas.length)], alpha: 0.13, glow: 0.4 }, wobble(rand, 0.35));
        }
        for (let i = 0; i < 70; i++) {
          const x = b.x0 + rand() * (b.x1 - b.x0);
          S.spot(b, r, x, 0.46 + 0.2 * Math.sin(x * 0.09) + (rand() - 0.5) * 0.12, 0.7 + rand() * 1.8, { color: '#ffd9ec', alpha: 0.12, glow: 0.7 }, wobble(rand, 0.35));
        }
        for (let i = 0; i < 620; i++) {
          const big = rand() ** 6;
          S.spot(b, r, b.x0 + rand() * (b.x1 - b.x0), rand(), 0.09 + 0.24 * big, { color: rand() < 0.2 ? '#ffe2b0' : rand() < 0.3 ? '#b8d4ff' : '#ffffff', glow: 1, alpha: 0.6 + 0.4 * rand() }, undefined, 8);
        }
        // A few that twinkle with four points.
        for (let i = 0; i < 12; i++) {
          const size = 0.9 + rand() * 1.1;
          S.spot(b, r, b.x0 + 3 + rand() * (b.x1 - b.x0 - 12), 0.1 + rand() * 0.8, size, { color: '#ffffff', glow: 1 }, (a) => 0.12 + 0.88 * Math.abs(Math.cos(a * 2)) ** 9, 48);
        }
      });
    },
  },
  dragon: {
    body: 0x0f7a4a, trim: 0x0a4a30, belly: 0xe8b53a, stripe: 0xe8b53a, lettering: 0xffe08a, accent: 0xe8b53a, sweep: false, nose: false, gloss: 0.55,
    word: '', reg: 'DRAKE', tail: false, badge: false, blade: 0x0a3a27, bladeTip: 0xe8b53a, ring: 0xf0c860, dark: 0x3a2c14, metal: 0xe8c670, glass: 0xffb347,
    paint(c) {
      const S = c.sheet;
      const rand = dice(5);
      // Rows of overlapping scales, laid from the tail forward so each covers the one behind.
      overall(c, (b, r) => {
        const step = 2.5;
        let row = 0;
        for (let x = b.x0; x < b.x1 + step; x += step * 0.62, row++) {
          const at = Math.min(b.x1 - 0.2, x);
          const dw = step / b.girth(at);
          for (let w = row % 2 ? -dw / 2 : 0; w < 1 + dw; w += dw) {
            const shade = ['#0f7a4a', '#12874f', '#0c6b42', '#17945a'][Math.floor(rand() * 4)];
            const scale: P2[] = Array.from({ length: 11 }, (_, i): P2 => {
              const a = Math.PI * (0.5 + i / 10);
              return [at + Math.cos(a) * step * 0.95, w + Math.sin(a) * dw * 0.56];
            });
            scale.push([at + step * 0.7, w - dw * 0.56], [at + step * 0.7, w + dw * 0.56]);
            S.round(b, r, scale, { color: shade });
            S.round(b, r, scale.slice(0, 11), { color: '#063a25', line: 0.26 }, false);
          }
        }
      });
      // Golden belly plates.
      S.side(c.hull, c.hullRect, below(raised(CHEAT, -2.2)), { color: '#e8b53a', gloss: 0.7 });
      S.side(c.hull, c.hullRect, raised(CHEAT, -2.2), { color: '#8a5a12', line: 0.4 }, false);
      for (let x = 27; x > -52; x -= 3.2) S.side(c.hull, c.hullRect, smooth([[x, -2.4 + Math.max(0, (-16 - x) * 0.36)], [x - 1.6, -8], [x - 1.2, -13]], 8).map(([a, y]): P2 => [a, y]), { color: '#a8741c', line: 0.34 }, false);
      // Nostril, eye under a brow, and horns along the cowling.
      S.side(c.hull, c.hullRect, rounded([[29.6, -1.4], [28.2, -0.8], [28.4, -2.2]], 0.3), { color: '#062a1b' });
      eye(c, 21.6, -2.4, 1.5, '#ffb020', -0.3, true);
      finBands(c, [33, 46, '#e8b53a']);
      for (let k = 0; k < 7; k++) S.side(c.cowl, c.cowlRect, [[11 - k * 5.4, 13.4], [7.2 - k * 5.4, 13.2], [6.2 - k * 5.4, 17.4 - k * 0.3]], { color: '#e8b53a', gloss: 0.7 });
    },
  },

  missing: {
    body: 0xff00dc, trim: 0x000000, belly: 0xff00dc, stripe: 0x000000, lettering: 0xffffff, accent: 0x000000, sweep: false, nose: false, gloss: 0, glow: 0.5,
    word: '', reg: 'NULL', tail: false, badge: false, blade: 0xff00dc, bladeTip: 0x000000, ring: 0xff00dc, dark: 0x000000, metal: 0xff00dc, glass: 0xff7af0, darkCrew: true,
    paint(c) {
      // The checks of every game that lost a file, true to size all over.
      overall(c, (b, r) => {
        const size = 3.4;
        for (let i = 0, x = b.x1; x > b.x0; x -= size, i++) {
          const to = Math.max(b.x0, x - size);
          const dw = size / b.girth((x + to) / 2);
          for (let j = 0, w = 0; w < 1; w += dw, j++) {
            if ((i + j) % 2) c.sheet.round(b, r, [[x, w], [to, w], [to, Math.min(1, w + dw)], [x, Math.min(1, w + dw)]], { color: '#000000', glow: 0.01 });
          }
        }
      });
    },
  },

  // -- Secret ----------------------------------------------------------------
  thunder: {
    body: 0x2b3242, trim: 0x171b26, belly: 0x1a1e2a, stripe: 0xffe14a, lettering: 0xffe14a, accent: 0xffd23f, sweep: false, nose: false, gloss: 0.4,
    word: '', reg: 'BOLT', tail: false, badge: false, blade: 0x1c202c, bladeTip: 0xffe14a, ring: 0xfff08a, dark: 0x171b26,
    paint(c) {
      const S = c.sheet;
      blobs(c, 60, 3, 7.5, (rand) => ({ color: ['#3d465a', '#4b556b', '#1f2532', '#59647c'][Math.floor(rand() * 4)], alpha: 0.4 }), 61);
      const main: P2[] = [[30, 0.6], [22, -4.4], [24, -5], [10, -8], [12, -5.4], [-4, -8.4], [-1, -5.6], [-18, -4.4], [-15, -1.4], [-32, 5], [-29, 7.4], [-55, 9.4]];
      const small: P2[] = [[-14.4, 12.4], [-20, 9.6], [-18.4, 9.2], [-27, 6], [-25.6, 8.4], [-38, 11.4]];
      const top: P2[] = [[13, 15.6], [4, 12.6], [6, 15.6], [-6, 13.4], [-4, 16.8], [-18, 14.4], [-16, 16], [-29, 12]];
      const tail: P2[] = [[-70.6, 37], [-65, 30.6], [-69.4, 30], [-60, 25], [-70.4, 22.6], [-67.6, 18], [-71.4, 14], [-67, 3]];
      for (const [k, color, alpha, glow] of [[2.6, '#7fb4ff', 0.25, 0.6], [1.7, '#ffe14a', 0.45, 0.8], [1, '#ffe14a', 1, 1], [0.4, '#ffffff', 1, 1]] as const) {
        S.side(c.hull, c.hullRect, bolt(main, 1.1 * k), { color, alpha, glow });
        S.side(c.hull, c.hullRect, bolt(small, 0.6 * k), { color, alpha, glow });
        S.side(c.cowl, c.cowlRect, bolt(top, 0.8 * k), { color, alpha, glow });
        onFin(c, bolt(tail, 0.7 * k), { color, alpha, glow });
      }
    },
  },
  seagull: {
    body: 0xf7f8fa, trim: 0x9fadba, belly: 0xf7f8fa, stripe: 0x9fadba, lettering: 0xf7f8fa, accent: 0xf28a1c, sweep: false, nose: false, gloss: 0.16,
    word: '', reg: 'KEOW', tail: false, badge: false, blade: 0xa9b6c2, bladeTip: 0x17181d, ring: 0x30333c, dark: 0xf28a1c, metal: 0xf2a94a,
    paint(c) {
      const S = c.sheet;
      // Grey back, white head and belly, black tail tips with white spots.
      S.side(c.hull, c.hullRect, [[14, 14], [8, 11.4], [-14, 11.2], [-22, 8.6], [-36, 8.4], [-57, 9.4], [-57, 15]], { color: '#9fadba' });
      S.fill(c.cowlRect, { color: '#9fadba' });
      S.side(c.cowl, c.cowlRect, [[16, 22], [9, 22], [5, 9], [16, 9]], { color: WHITE });
      S.side(c.hull, c.hullRect, [[-41, 14], [-38, 9], [-41, 3], [-57, 3], [-57, 14]], { color: INKY });
      for (const [x, w] of [[-39.4, 0.62], [-42.6, 0.6]]) S.spot(c.hull, c.hullRect, x, w, 0.8, { color: WHITE });
      finBands(c, [28, 46, INKY]);
      for (const [x, y] of [[-68.6, 33.4], [-64.6, 31]]) onFin(c, circle(x, y, 1.1), { color: WHITE });
      // Feathers.
      for (let k = 0; k < 9; k++) S.side(c.cowl, c.cowlRect, smooth([[2 - k * 3.4, 18], [0 - k * 3.4, 15], [-2.4 - k * 3.4, 12.6]], 8).map(([x, y]): P2 => [x, y]), { color: '#7f8e9c', line: 0.34 }, false);
      // Yellow beak with its red spot, and a stern eye.
      S.side(c.hull, c.hullRect, [[31, 1], [28.8, 0.4], [26.8, -3], [28, -6.4], [31, -9]], { color: '#f7b21c' });
      S.side(c.hull, c.hullRect, [[31, -4.3], [27, -3.6]], { color: '#8a5a12', line: 0.3 }, false);
      S.spot(c.hull, c.hullRect, 28.7, 0.72, 0.8, { color: '#d8262b' });
      eye(c, 21.4, -2.6, 1.4, '#f7e36a', -0.25);
    },
  },
  phantom: {
    body: 0xdff4f0, trim: 0x9fd0ca, belly: 0xbfe6e0, stripe: 0x7fbdb6, lettering: 0x4a7f7a, accent: 0xbff5ea, sweep: false, nose: false, gloss: 0.1, glow: 0.35,
    word: '', reg: 'BOO', tail: false, badge: false, blade: 0xcfeee8, bladeTip: 0x9ff5e2, ring: 0xbff5ea, dark: 0x7fa8a4, metal: 0xcfeee8, glass: 0x4affd8, darkCrew: true,
    paint(c) {
      const S = c.sheet;
      blobs(c, 46, 3, 8, (rand) => ({ color: rand() < 0.5 ? '#f6fffd' : '#a9dcd5', alpha: 0.35, glow: 0.4 }), 19);
      // A ragged hem all the way back, dark underneath.
      const hem: P2[] = [];
      for (let x = 31, k = 0; x > -57; x -= 2.6, k++) {
        const base = -6.6 + Math.max(0, (-14 - x) * 0.34);
        hem.push([x, base + (k % 2 ? 1.9 : -1.2) + Math.sin(k * 1.7)]);
      }
      S.side(c.hull, c.hullRect, below(hem), { color: '#2c4a50', glow: 0.02 });
      // Hollow eyes and an open mouth on the nose.
      S.side(c.hull, c.hullRect, Array.from({ length: 20 }, (_, i): P2 => [21.2 + Math.cos((i / 10) * Math.PI) * 1.3, -2.4 + Math.sin((i / 10) * Math.PI) * 1.8]), { color: '#10262b', glow: 0.02 });
      S.side(c.hull, c.hullRect, Array.from({ length: 20 }, (_, i): P2 => [28.4 + Math.cos((i / 10) * Math.PI) * 1.1, -3.9 + Math.sin((i / 10) * Math.PI) * 1.7]), { color: '#10262b', glow: 0.02 });
      // Little ghosts along the boom.
      for (const [x, y, k] of [[-26, 6, 0.95], [-38.6, 9, 0.7]] as const) {
        const g: P2[] = [...Array.from({ length: 9 }, (_, i): P2 => [x + Math.cos((i / 8) * Math.PI) * 2.3 * k, y + Math.sin((i / 8) * Math.PI) * 2.4 * k])];
        for (let i = 0; i <= 6; i++) g.push([x - 2.3 * k + (i / 6) * 4.6 * k, y - (i % 2 ? 1.6 : 2.7) * k]);
        S.side(c.hull, c.hullRect, g, { color: '#ffffff', glow: 0.7 });
        for (const s of [-0.8, 0.8]) S.side(c.hull, c.hullRect, Array.from({ length: 12 }, (_, i): P2 => [x + s * k + Math.cos((i / 6) * Math.PI) * 0.42 * k, y + 0.5 * k + Math.sin((i / 6) * Math.PI) * 0.62 * k]), { color: '#10262b', glow: 0.02 });
      }
    },
  },
  orca: {
    body: 0x15171d, trim: 0x15171d, belly: 0xf7f8fa, stripe: 0xf7f8fa, lettering: 0xf7f8fa, accent: 0xf7f8fa, sweep: false, nose: false, gloss: 0.65,
    word: '', reg: 'ORCA', tail: false, badge: false, blade: 0x15171d, bladeTip: 0xf7f8fa, ring: 0xe8eef2, dark: 0x15171d,
    paint(c) {
      const S = c.sheet;
      // White chin and belly that runs up in a flame on the flank.
      S.side(c.hull, c.hullRect, [...smooth([[32, -5], [24, -4.6], [12, -7], [0, -8.6], [-9, -7.6], [-15, -2.6], [-23, 5.4], [-30, 8.4]], 34).map(([x, y]): P2 => [x, y]), ...smooth([[-30, 8.4], [-26, 3], [-24, -1], [-30, 0]], 14).map(([x, y]): P2 => [x, y]), [-30, -14], [32, -14]], { color: WHITE });
      // The white eye patch, with the small eye before it.
      S.side(c.hull, c.hullRect, Array.from({ length: 26 }, (_, i): P2 => [16.4 + Math.cos((i / 13) * Math.PI) * 3.8, -2.7 + Math.sin((i / 13) * Math.PI) * 1.25 - Math.cos((i / 13) * Math.PI) * 0.4]), { color: WHITE });
      S.side(c.hull, c.hullRect, Array.from({ length: 14 }, (_, i): P2 => [21.8 + Math.cos((i / 7) * Math.PI) * 0.7, -3.6 + Math.sin((i / 7) * Math.PI) * 0.7]), { color: '#8fb4c8' });
      // Grey saddle behind the rotor.
      S.side(c.cowl, c.cowlRect, [[-14, 22], [-18, 12], [-31, 11], [-31, 22]], { color: '#8d99a6' });
      S.side(c.hull, c.hullRect, smooth([[31, -4.4], [26, -3.4], [22, -3.6]], 8).map(([x, y]): P2 => [x, y]), { color: '#4a4f5a', line: 0.4 }, false);
    },
  },
  blackout: {
    body: 0x1b1d24, trim: 0x101116, belly: 0x15171d, stripe: 0xe01f26, lettering: 0xe01f26, accent: 0xe01f26, sweep: false, nose: false, gloss: 0.2,
    word: '', reg: 'X-13', tail: false, badge: false, dark: 0x101116, metal: 0x474c58, glass: 0xd03038, blade: 0x15171d, bladeTip: 0xe01f26, ring: 0xe04040, darkCrew: true,
    paint(c) {
      const S = c.sheet;
      // Facets, like a machine that does not want to be seen on radar.
      const rand = dice(31);
      overall(c, (b, r) => {
        for (let i = 0; i < 26; i++) {
          const x = b.x0 + rand() * (b.x1 - b.x0);
          const w = rand();
          const k = 1 / b.girth(x);
          S.round(b, r, [[x, w], [x + 5 + rand() * 7, w + (rand() - 0.4) * 9 * k], [x + rand() * 6 - 3, w + (5 + rand() * 7) * k]], { color: ['#2a2d37', '#101116', '#22252e'][i % 3], alpha: 0.75 });
        }
      });
      for (const [k, alpha] of [[3.4, 0.2], [1, 1]] as const) {
        S.side(c.hull, c.hullRect, [[29.8, -3.4], [20, -4.6], [-10, -4.6], [-20, 0.6], [-30, 6.4], [-54, 9]], { color: '#ff2a30', glow: 1, alpha, line: 0.5 * k }, false);
        S.side(c.cowl, c.cowlRect, [[11, 13.2], [-10, 13.8], [-28, 11.8]], { color: '#ff2a30', glow: 1, alpha, line: 0.45 * k }, false);
      }
      for (const [k, alpha] of [[3.4, 0.2], [1, 1]] as const) onFin(c, circle(-58, 16, 9.6, 40), { color: '#ff2a30', glow: 1, alpha, line: 0.45 * k });
      // The number of missiles it wasted on you.
      for (let i = 0; i < 10; i++) S.side(c.hull, c.hullRect, [[17 - i * 1.7, -6.2], [16.4 - i * 1.7, -6.2], [15.8 - i * 1.7, -8.6], [16.4 - i * 1.7, -8.6]], { color: '#e01f26' });
    },
  },
  gold: {
    body: 0xf0b62e, trim: 0xb97a12, belly: 0xffd968, stripe: 0xb97a12, lettering: 0x6a4208, accent: 0xffe08a, sweep: true, nose: false, gloss: 0.95, glow: 0.08,
    word: 'RESCUE', wordColor: 0x7a4c0a, reg: '24K', badge: true, dark: 0xa86c10, metal: 0xffe08a, glass: 0x3a2c14, blade: 0xe0a628, bladeTip: 0xfff0b8, ring: 0xffe08a,
  },
};

/** The AW139s of the Piedmont air ambulance: red belly, cheat line, red rotor fairing. */
function ambulance(line: string, red: string): (c: HullCanvas) => void {
  return (c) => {
    const S = c.sheet;
    S.side(c.hull, c.hullRect, ribbon(raised(CHEAT, 0.1), 0.62), { color: line });
    S.side(c.hull, c.hullRect, below(raised(CHEAT, -4.4)), { color: red });
    S.side(c.cowl, c.cowlRect, rounded([[12, 22], [9, 13], [-12, 13], [-18, 22]], 2), { color: red });
    S.text(c.cowl, c.cowlRect, '118', TOP, 16, 3.1, { color: WHITE });
    // The star of life on the front door.
    const star = (r: number): P2[] => Array.from({ length: 24 }, (_, i): P2 => {
      const a = (i / 24) * Math.PI * 2 + Math.PI / 2;
      const q = Math.abs(((i + 2) % 4) - 2) <= 1 ? r : r * 0.55;
      return [18.4 + Math.cos(a) * q, -6 + Math.sin(a) * q];
    });
    S.side(c.hull, c.hullRect, star(2), { color: '#1e5fb4' });
  };
}

/** A Swiss-style cross centred at (x, y), `r` to each tip. */
function crossAt(x: number, y: number, r: number): P2[] {
  const a = r * 0.34;
  return [[a, r], [a, a], [r, a], [r, -a], [a, -a], [a, -r], [-a, -r], [-a, -a], [-r, -a], [-r, a], [-a, a], [-a, r]].map(([dx, dy]): P2 => [x + dx, y + dy]);
}

function cross(c: HullCanvas, cowl: boolean, x: number, y: number, r: number, color: string): void {
  c.sheet.side(cowl ? c.cowl : c.hull, cowl ? c.cowlRect : c.hullRect, crossAt(x, y, r), { color });
}

/** An eye on either side of the nose; `lid` drops the brow (negative looks angry), `slit` gives a reptile's pupil. */
function eye(c: HullCanvas, x: number, y: number, r: number, color: string, lid = 0, slit = false): void {
  const S = c.sheet;
  const oval = (rx: number, ry: number, dx = 0): P2[] => Array.from({ length: 22 }, (_, i): P2 => [x + dx + Math.cos((i / 11) * Math.PI) * rx, y + Math.sin((i / 11) * Math.PI) * ry]);
  S.side(c.hull, c.hullRect, oval(r * 1.22, r * 1.22), { color: INKY });
  S.side(c.hull, c.hullRect, oval(r, r), { color });
  S.side(c.hull, c.hullRect, slit ? oval(r * 0.26, r * 0.86) : oval(r * 0.5, r * 0.5, 0.2), { color: INKY });
  S.side(c.hull, c.hullRect, oval(r * 0.16, r * 0.16, 0.45), { color: '#ffffff' });
  if (lid) S.side(c.hull, c.hullRect, [[x + r * 1.5, y + r * (0.75 + lid * 1.6)], [x - r * 1.5, y + r * (0.75 - lid * 1.2)], [x - r * 1.4, y + r * 1.7], [x + r * 1.5, y + r * 1.5]], { color: INKY });
}

/** The livery of a skin. The name keeps its painted sheet apart from the other aircraft's. */
export function liveryOf(skin: string): Livery {
  const id = SKINS[skin] ? skin : DEFAULT_SKIN;
  if (id === DEFAULT_SKIN) return RESCUE;
  return { ...RESCUE, ...SKINS[id], name: `skin-${id}` };
}

/** Whether a skin has its paint (the tests check that every one does). */
export function hasLivery(skin: string): boolean {
  return skin in SKINS;
}
