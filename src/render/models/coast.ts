import * as THREE from 'three';
import { rng } from '../../sim/island';
import { ball, banded, block, CHROME, deckGeo, deckLine, ease, finish, GLASS, hoop, HullSpec, ink, join, lathe, LAMP, loft, METAL, PAINT, part, place, plate, railing, repeat, rodGeo, SATIN, shade, shipHull, surfaced, smooth, tinted, torus, tube, v3, V3 } from '../kit';
import { toonUnique } from '../toon';

/** Everything that lives along the shore: lighthouse, pier, boats, buoys, raft, umbrellas and gulls. */

const T = tinted;
const WHITE = 0xfbf6ea;
const RED = 0xd8302a;
const NAVY = 0x24365e;
const INK_DARK = 0x2a2d38;

/** Rope or cable hanging between two points. */
function sag(a: V3, b: V3, drop: number, r = 0.3): THREE.BufferGeometry {
  const m: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - drop, (a[2] + b[2]) / 2];
  return tube([a, m, b], r, 8, 5);
}

/** Red and white ring to throw to somebody in the water, facing +z. */
export function lifebuoy(r = 2.6): THREE.BufferGeometry {
  const g = torus(r, r * 0.3, 24, 8);
  return banded(g, () => 0, [], (p, _f, o) => {
    const a = ((Math.atan2(p.y, p.x) / Math.PI) * 2 + 4) % 1;
    o.set(a < 0.5 ? RED : WHITE);
  });
}

// ---------------------------------------------------------------------------

/** Beach umbrella with a scalloped canopy over a striped towel, a ball and a bucket. Origin on the sand. */
export function buildUmbrella(color: number): THREE.Group {
  const root = new THREE.Group();
  const panels = 8;
  const per = 5;
  const segs = panels * per;
  const top = 20.6;
  const ring = (t: number, dy = 0, dr = 0) =>
    Array.from({ length: segs + 1 }, (_, j) => {
      const a = (j / segs) * Math.PI * 2;
      // Cloth sags between the ribs and its hem is cut in scallops.
      const u = Math.abs(((j % per) / per) * 2 - 1);
      const r = (11 + dr) * t * (0.955 + 0.045 * u);
      return v3(Math.sin(a) * r, top - 4.4 * t ** 1.7 - (1 - u) * 0.3 * t + dy * (1.25 - 0.55 * u), Math.cos(a) * r);
    });
  const rows = [ring(0.02), ring(0.25), ring(0.5), ring(0.76), ring(1), ring(1, -1.5, 0.15)];
  const list: THREE.BufferGeometry[] = [];
  for (let k = 0; k < panels; k++) list.push(T(loft(rows.map((r) => r.slice(k * per, k * per + per + 1)), { closed: false }), k % 2 ? WHITE : color, { tex: 'canvas' }));
  root.add(part(join(list), 0xffffff, { side: THREE.DoubleSide } as object));
  const rest: THREE.BufferGeometry[] = [
    T(rodGeo([0, -1, 0], [0, 20.6, 0], 0.5, 8), 0xf0ede4, METAL),
    T(ball(0.9, 10, 8, [1, 1.3, 1]).translate(0, 21.4, 0), color, PAINT),
    T(lathe([[0.6, 15], [1.1, 15.2], [1.1, 16], [0.6, 16.2]], 10), 0xb9bec7, METAL),
  ];
  for (let k = 0; k < panels; k++) {
    const a = (k / panels) * Math.PI * 2;
    rest.push(T(rodGeo([Math.sin(a) * 0.8, 15.6, Math.cos(a) * 0.8], [Math.sin(a) * 6.6, 18, Math.cos(a) * 6.6], 0.14, 4), 0xdfe3ea));
  }
  // Heap of sand at the foot.
  rest.push(T(lathe(smooth([[0, 1.3], [1.6, 0.9], [3.4, 0]], 5), 12), 0xf0d68e, { tex: 'pebble' }));
  // Towel: a wavy sheet with stripes and a fringe.
  const sheet = loft(
    Array.from({ length: 13 }, (_, i) => Array.from({ length: 5 }, (_, j) => v3(-4 + 2 * j, 0.32 + 0.16 * Math.sin(i * 1.3 + j), -8 + (16 * i) / 12))),
    { closed: false },
  );
  const towel = banded(sheet, () => 0, [], (p, _f, o) => o.set([color, WHITE, color, 0xffffff][Math.floor(((p.z + 8) / 16) * 12) % 4]));
  rest.push(surfaced(towel, 'cloth').applyMatrix4(place(6.4, 0, 1.6, 0, 0.3)));
  rest.push(T(tube([[4.2, 0.9, -5], [5.6, 1.1, -5.3], [7, 0.9, -5.7]], (t) => 1.1 * Math.sin(Math.PI * (0.18 + 0.64 * t)), 8, 8), WHITE));
  // Beach ball in six gores, and a bucket with its spade.
  const gores = [color, 0xffffff, 0xffd23f, 0xffffff, 0x3fa0e8, 0xffffff];
  const beach = join(gores.map((c, k) => T(new THREE.SphereGeometry(2, 3, 12, (k * Math.PI) / 3, Math.PI / 3), c, { gloss: 0.2 })));
  rest.push(beach.applyMatrix4(place(-6.4, 1.9, 4.6, 0.5, 0.4, 0.7)));
  const bucket = color === 0xffd23f ? 0x3fa0e8 : 0xffd23f;
  rest.push(T(lathe([[0, 0], [1.05, 0], [1.5, 2.3], [1.65, 2.4], [1.65, 2.7], [1.35, 2.7], [1, 0.4]], 14).translate(-5.4, 0, -4.4), bucket, PAINT));
  rest.push(T(torus(1.5, 0.12, 12, 5, Math.PI).translate(-5.4, 2.6, -4.4), WHITE));
  rest.push(T(tube([[-7.6, 0.4, -5.6], [-8.8, 1.3, -6.6], [-10, 2.6, -7.4]], 0.24, 5, 5), RED));
  root.add(part(join(rest), 0xffffff));
  return finish(root, { shade: 0.45, cell: 0.9, floor: 0 });
}

/** Wooden pier along +x from the origin, deck at y = 0. */
export function buildPier(length: number): THREE.Group {
  const root = new THREE.Group();
  const rand = rng(41);
  const half = 9;
  const woods = [0xb98a58, 0xa8794a, 0xc69a68, 0x9d7046, 0xb58a5e];
  const list: THREE.BufferGeometry[] = [];
  const grain = (g: THREE.BufferGeometry, c: number) =>
    surfaced(shade(g, (p, n, o) => o.set(c).multiplyScalar(1 - 0.12 * Math.max(0, Math.sin(p.z * 1.7 + c)) - (n.y < -0.5 ? 0.4 : 0))), 'wood');
  const n = Math.round(length / 3.4);
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n) * length;
    const w = half * 2 + 0.6 + rand() * 1.6;
    list.push(grain(block(length / n - 0.45, 1.2, w, 0.25, 6), woods[Math.floor(rand() * woods.length)]).applyMatrix4(place(x, 0.1 + (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.02, (rand() - 0.5) * 0.03)));
    for (const z of [-6.5, 6.5]) for (const dx of [-0.6, 0.6]) list.push(T(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 5).translate(x + dx, 0.76, z), 0x4a4d57));
  }
  // Beams under the deck.
  for (const z of [-6.5, 0, 6.5]) list.push(T(block(length, 1.6, 1.3, 0.2, 12).translate(length / 2, -1.4, z), 0x7a5634));
  // Piles: weathered above, green and wet at the waterline (5 px under the deck).
  const pile = (x: number, z: number, h: number) =>
    surfaced(shade(lathe([[1.75, -34], [1.7, -5], [1.6, -1], [1.55, h - 0.9], [1.7, h - 0.8], [1.7, h - 0.2], [1.2, h + 0.4], [0, h + 0.5]], 12).translate(x, 0, z), (p, _n, o) => {
      o.set(0x8a6440).lerp(new THREE.Color(0x4f6a3c), ease(-1.6, -3.4, p.y)).lerp(new THREE.Color(0x2c3a30), ease(-3.6, -6, p.y));
      if (p.y > h - 0.85) o.set(0xe9e2d0);
    }), 'bark');
  const xs: number[] = [];
  for (let x = 4; x < length; x += 24) xs.push(x);
  xs.forEach((x, i) => {
    for (const z of [-half + 1, half - 1]) {
      list.push(pile(x, z, 7.4));
      list.push(T(hoop(1.72, 0.3, 14, 5).translate(x, 5.4, z), 0xd8c08a));
      if (i) list.push(T(sag([xs[i - 1], 5.4, z], [x, 5.4, z], 1.8, 0.34), 0xd8c08a));
    }
    // Cross braces and a tyre fender here and there.
    list.push(T(rodGeo([x, -2.4, -half + 1], [x, -12, half - 1], 0.55, 6), 0x5d4128), T(rodGeo([x, -2.4, half - 1], [x, -12, -half + 1], 0.55, 6), 0x5d4128));
    if (i % 2) for (const s of [-1, 1]) list.push(T(torus(2.1, 0.85, 16, 8).translate(x + 9, -1.6, s * (half + 1.4)), 0x23252c), T(rodGeo([x + 9, 0.4, s * (half + 0.2)], [x + 9, -0.4, s * (half + 1.4)], 0.2, 5), 0xd8c08a));
  });
  // Mooring bollards, a coil of rope, crates, a lifebuoy on its post, and a lamp at the head.
  const bollard = lathe(smooth([[1.5, 0], [1, 0.8], [0.9, 1.8], [1.7, 2.5], [1.4, 3], [0, 3.1]], 12), 12);
  for (const [x, z] of [[length * 0.55 - 6, 7.4], [length * 0.55 + 14, 7.4], [length * 0.85 - 14, -7.4], [length * 0.85 + 8, -7.4]]) list.push(T(bollard.clone().translate(x, 0.6, z), INK_DARK, METAL));
  const cx = length * 0.55 + 6;
  for (let k = 0; k < 4; k++) list.push(T(hoop(2.3 - k * 0.25, 0.42, 18, 6).translate(cx, 1 + k * 0.55, 5.4), k % 2 ? 0xe0ca96 : 0xd0b67c));
  const px = length * 0.7;
  list.push(T(rodGeo([px, 0, -7.6], [px, 9, -7.6], 0.5, 8), WHITE), lifebuoy(2.1).translate(px, 7.4, -6.9));
  const ex = length - 5;
  list.push(T(lathe([[1.1, 0.6], [0.8, 1.6], [0.5, 2], [0.4, 14]], 10).translate(ex, 0, 0), 0x35503f, METAL));
  list.push(T(tube([[ex, 13.6, 0], [ex, 15.6, 0], [ex + 1.4, 16.4, 0], [ex + 2.6, 15.6, 0]], 0.34, 10, 6), 0x35503f, METAL));
  list.push(T(lathe([[0, 16], [0.6, 15.8], [2.1, 14.6], [2.1, 14.3], [0, 14.6]], 14).translate(ex + 2.6, 0, 0), 0x35503f, METAL), T(ball(1, 10, 8).translate(ex + 2.6, 14.2, 0), 0xfff0b0, LAMP));
  // Ladder down to the water.
  for (const dx of [-1.5, 1.5]) list.push(T(tube([[length - 22 + dx, 3.4, 8.4], [length - 22 + dx, 3.6, 10], [length - 22 + dx, 0, 10.4], [length - 22 + dx, -11, 10.4]], 0.3, 12, 6), 0xd5dae2, CHROME));
  for (let k = 0; k < 6; k++) list.push(T(rodGeo([length - 23.5, -1 - k * 1.8, 10.4], [length - 20.5, -1 - k * 1.8, 10.4], 0.26, 5), 0xd5dae2, CHROME));
  root.add(part(join(list), 0xffffff));
  const c1 = buildCrate(6.4);
  c1.position.set(length * 0.32, 3.9, -4.6);
  c1.rotation.y = 0.3;
  const c2 = buildCrate(5);
  c2.position.set(length * 0.32 + 7, 3.2, -5.2);
  c2.rotation.y = -0.2;
  root.add(c1, c2);
  return finish(root, { receive: true, shade: 0.55, cell: 1.6 });
}

/** Wooden crate with recessed planks, corner posts and a brace on every side. Centred on the origin. */
export function buildCrate(size = 10): THREE.Group {
  const g = new THREE.Group();
  const h = size / 2;
  const list: THREE.BufferGeometry[] = [T(new THREE.BoxGeometry(size * 0.86, size * 0.86, size * 0.86), 0x6b4626)];
  const tones = [0xc99a62, 0xbb8a52, 0xd2a670, 0xc09058];
  const side = (m: THREE.Matrix4) => {
    for (let k = 0; k < 4; k++) list.push(T(block(size * 0.9, size / 4 - 0.35, 0.5, 0.12).translate(0, -h + (size / 4) * (k + 0.5), h - 0.62), tones[k]).applyMatrix4(m));
    for (const s of [-1, 1]) {
      list.push(T(block(size * 0.13, size, 0.8, 0.16).translate(s * (h - size * 0.065), 0, h - 0.3), 0xa8763f).applyMatrix4(m));
      list.push(T(block(size * 0.76, size * 0.13, 0.7, 0.16).translate(0, s * (h - size * 0.065), h - 0.32), 0xa8763f).applyMatrix4(m));
    }
    list.push(T(block(size * 1.02, size * 0.12, 0.6, 0.14).rotateZ(0.77).translate(0, 0, h - 0.4), 0xb07e46).applyMatrix4(m));
  };
  for (let k = 0; k < 4; k++) side(place(0, 0, 0, 0, (k * Math.PI) / 2));
  side(place(0, 0, 0, -Math.PI / 2));
  g.add(part(join(list), 0xffffff));
  return g;
}

/** Oil drum: rolled hoops, a recessed lid with two bungs, and a scuffed stripe. Base at y = 0. */
export function buildBarrel(color: number): THREE.Group {
  const g = new THREE.Group();
  const r = 5.3;
  const bead = (y: number): [number, number][] => [[r, y - 0.5], [r + 0.38, y - 0.18], [r + 0.38, y + 0.18], [r, y + 0.5]];
  const body = lathe([[0, 0.2], [r - 0.5, 0.2], [r - 0.4, 0], [r + 0.2, 0], [r + 0.2, 0.5], [r, 0.7], ...bead(4), ...bead(8), [r, 11.4], [r + 0.2, 11.6], [r + 0.2, 12.1], [r - 0.4, 12.1], [r - 0.5, 11.6], [0, 11.6]], 24, 30);
  shade(body, (p, _n, o) => {
    o.set(color);
    if (p.y > 4.4 && p.y < 7.6) o.lerp(new THREE.Color(WHITE), 0.88);
    o.lerp(new THREE.Color(0x7a4a2a), 0.4 * ease(1.4, 0, p.y));
  });
  g.add(part(body, 0xffffff, PAINT));
  g.add(part(join([new THREE.CylinderGeometry(0.9, 0.9, 0.5, 10).translate(2.6, 11.8, 0), new THREE.CylinderGeometry(0.5, 0.5, 0.5, 8).translate(-3, 11.8, 0.6)]), 0x8a8f99, METAL));
  return g;
}

/** Moored motor boat: planing hull with a painted sheer, open cockpit, wheelhouse, rails and an outboard. Bow along +x. */
export function buildBoat(color: number): THREE.Group {
  const root = new THREE.Group();
  const spec: HullSpec = {
    stations: [
      { x: -18, beam: 7, deck: 4.4, keel: -2, flare: 0.9 },
      { x: -8, beam: 8.2, deck: 4.4, keel: -2.6, flare: 0.86 },
      { x: 4, beam: 8, deck: 4.9, keel: -2.8, flare: 0.74 },
      { x: 13, beam: 5.2, deck: 5.8, keel: -2.2, flare: 0.5 },
      { x: 20, beam: 0.25, deck: 7, keel: 0.6, flare: 0.2 },
    ],
    around: 14,
    along: 34,
    bands: [
      { color: 0x8f2a24, to: 0.2 },
      { color: NAVY, to: 0.8 },
      { color: WHITE, to: (x) => 2.8 + 2.6 * ease(-2, 20, x) },
      { color, to: 99 },
    ],
  };
  root.add(ink(part(shipHull(spec), 0xffffff, PAINT), 0.45));
  const line = deckLine(spec, 0.5, -0.5);
  const deck = deckGeo(line, 8);
  shade(deck, (p, _n, o) => o.set(0xd9b27c).multiplyScalar(Math.abs(((p.z * 0.9 + 40) % 2) - 1) < 0.24 ? 0.78 : 1));
  root.add(part(deck, 0xffffff, { tex: 'wood' }));
  const edge = deckLine(spec, 0.2, 0.1);
  const bits: THREE.BufferGeometry[] = [];
  for (const s of [edge.port, edge.starboard]) bits.push(T(tube(s.map((p) => v3(...p)), 0.45, 34, 6), 0xf0ede4, PAINT));
  bits.push(T(rodGeo(edge.port[0], edge.starboard[0], 0.45, 6), 0xf0ede4, PAINT));
  // Wheelhouse: slanted posts, a peaked roof, glass all round.
  const house = (x0: number, x1: number, y: number, h: number, w: number, rake: number) => {
    const ring = (yy: number, k: number, grow: number) => [v3(x0 - grow + k * 0.4, yy, -w - grow), v3(x1 + grow - k * rake, yy, -w * 0.86 - grow), v3(x1 + grow - k * rake, yy, w * 0.86 + grow), v3(x0 - grow + k * 0.4, yy, w + grow)];
    return loft([ring(y, 0, 0), ring(y + h, 1, 0)], { caps: true });
  };
  root.add(ink(part(house(-8, 5, 4, 3.4, 4.9, 0.6).toNonIndexed(), WHITE, PAINT), 0.35));
  root.add(part(house(-7.7, 4.3, 7.4, 3.4, 4.7, 2.2).toNonIndexed(), 0x3f7f9c, GLASS));
  for (const [x, z, dx] of [[-7.6, 4.75, 0.3], [-7.6, -4.75, 0.3], [4.3, 4.15, -2.1], [4.3, -4.15, -2.1], [-1.6, 4.55, 0], [-1.6, -4.55, 0]]) bits.push(T(rodGeo([x, 7.2, z], [x + dx, 10.9, z * 0.99], 0.36, 6), WHITE));
  bits.push(T(rodGeo([4.4, 7.4, 0], [2.3, 10.8, 0], 0.3, 6), WHITE));
  root.add(ink(part(block(12.6, 0.9, 10.6, 0.4).translate(-2.6, 11.2, 0), color, PAINT), 0.3));
  bits.push(T(block(9.4, 0.5, 7.6, 0.2).translate(-2.8, 11.8, 0), WHITE));
  // Mast with radar, aerials, lamp, horn; handrails on the roof.
  bits.push(T(rodGeo([-4.6, 11.6, 0], [-5, 17.4, 0], 0.32, 7), WHITE), T(block(0.7, 0.6, 4.6, 0.25).translate(-4.2, 14.4, 0), 0xe4e7ec, PAINT), T(rodGeo([-4.8, 15.8, -1.8], [-4.8, 15.8, 1.8], 0.16, 5), WHITE), T(ball(0.5, 8, 6).translate(-5, 17.6, 0), 0xfff4c0, LAMP));
  bits.push(T(tube([[0.4, 12, 2.6], [0.6, 15, 2.8], [0.2, 19, 3]], 0.1, 5, 4), 0xe4e7ec));
  bits.push(T(lathe([[0.3, 0], [0.4, 1], [0.9, 1.6]], 10).rotateZ(-Math.PI / 2).translate(1.4, 12.6, -1.8), 0xd8c070, CHROME));
  bits.push(T(ball(0.55, 8, 6).translate(3.1, 11.4, 4.8), 0x4aff7a, LAMP), T(ball(0.55, 8, 6).translate(3.1, 11.4, -4.8), 0xff4a3a, LAMP));
  // Pulpit rail round the bow.
  const rail: V3[] = [...edge.port.filter((p) => p[0] > 4), ...edge.starboard.filter((p) => p[0] > 4).reverse()].map(([x, y, z]) => [x - 0.4, y, z * 0.93]);
  bits.push(T(tube(rail.map(([x, y, z]) => v3(x, y + 3.2, z)), 0.22, 40, 5), 0xd5dae2, CHROME));
  rail.forEach((p, i) => {
    if (i % 3 === 0) bits.push(T(rodGeo(p, [p[0], p[1] + 3.2, p[2]], 0.18, 5), 0xd5dae2, CHROME));
  });
  // Cockpit: benches, cooler, lifebuoy, rope, cleats.
  bits.push(T(block(2.2, 1.8, 9.4, 0.5).translate(-14.8, 4.6, 0), 0x3f5f8f), T(block(3.4, 2.2, 2.6, 0.4).translate(-10.8, 4.9, -3.8), 0xe8f0f4, PAINT), T(block(3.5, 0.5, 2.7, 0.2).translate(-10.8, 6.1, -3.8), 0x3fa0e8, PAINT));
  bits.push(lifebuoy(1.6).translate(-3.4, 8.9, 5.1));
  for (let k = 0; k < 3; k++) bits.push(T(hoop(1.5 - k * 0.25, 0.3, 14, 5).translate(10.8, 5.2 + k * 0.4, 0), 0xd8c08a));
  bits.push(T(block(1.4, 0.7, 2.4, 0.25).translate(15.4, 6.2, 0), 0xb9bec7, CHROME));
  // Outboard: cowl, leg, propeller.
  bits.push(T(block(3.6, 3.6, 3.4, 1, Infinity, 3).translate(-20.4, 7, 0), INK_DARK, PAINT), T(block(3.66, 0.6, 3.46, 0.2).translate(-20.4, 6.4, 0), color, PAINT), T(block(1.4, 6.4, 1.2, 0.4).translate(-20.6, 2.6, 0), 0x3a3f4c, METAL), T(block(3, 0.5, 1.6, 0.2).translate(-20.8, -0.6, 0), 0x3a3f4c), T(rodGeo([-19.6, -1.8, 0], [-22, -1.8, 0], 0.7, 8, 0.4), 0x3a3f4c, METAL));
  // Fenders on their lines.
  for (const x of [-11, 1]) bits.push(T(new THREE.CapsuleGeometry(1.05, 2.4, 5, 10).translate(x, 1.9, 9.1), 0x2f6fd0, PAINT), T(rodGeo([x, 4.2, 9.1], [x, 5, 8.1], 0.13, 4), 0xf0ede4));
  root.add(part(join(bits), 0xffffff));
  return finish(root, { shade: 0.55, cell: 0.9 });
}

/** Sail with a belly, in coloured bands from foot to head: [upper edge 0..1, colour]. */
function sail(foot: [V3, V3], head: V3, belly: number, roach: number, bands: [number, number][]): THREE.BufferGeometry {
  // Rows at the band edges, with more in between where they are far apart.
  const rows = [0];
  for (const [v] of bands) {
    const from = rows[rows.length - 1];
    const n = Math.max(1, Math.round((v - from) / 0.07));
    for (let k = 1; k <= n; k++) rows.push(from + ((v - from) * k) / n);
  }
  const cols = 10;
  const A = v3(...foot[0]);
  const B = v3(...foot[1]);
  const H = v3(...head);
  const rings = rows.map((v) =>
    Array.from({ length: cols + 1 }, (_, j) => {
      const u = j / cols;
      const w = 1 - v * 0.985;
      const p = A.clone().lerp(H, v).addScaledVector(B.clone().sub(A), u * (w + roach * Math.sin(v * Math.PI)));
      p.z += belly * Math.sin(Math.PI * u ** 0.75) * Math.sin(Math.PI * (0.12 + 0.8 * v) ** 0.8) * (0.4 + 0.6 * w);
      return p;
    }),
  );
  const y0 = A.y;
  const cloth = banded(loft(rings, { closed: false }), () => 0, [], (p, _f, o) => {
    const v = (p.y - y0) / (H.y - y0);
    o.set((bands.find(([to]) => v < to) ?? bands[bands.length - 1])[1]);
  });
  return surfaced(cloth, 'canvas');
}

/** Sailing yacht under full sail: striped main and jib with a belly, coachroof, cockpit with a wheel, rigging. Bow along +x. */
export function buildSailboat(): THREE.Group {
  const root = new THREE.Group();
  const sheer = (x: number) => 4 + 1.8 * ease(2, 23, x) + 0.4 * ease(-8, -20, x);
  const spec: HullSpec = {
    stations: [
      { x: -20, beam: 5.4, deck: 4.4, keel: 0, flare: 0.82 },
      { x: -10, beam: 7.4, deck: 3.9, keel: -3.4, flare: 0.84 },
      { x: 2, beam: 7.4, deck: 4, keel: -4, flare: 0.8 },
      { x: 13, beam: 4.4, deck: 4.7, keel: -3, flare: 0.6 },
      { x: 23, beam: 0.15, deck: 5.8, keel: 2.2, flare: 0.3 },
    ],
    around: 14,
    along: 36,
    bands: [
      { color: 0x9c2f28, to: 0.1 },
      { color: NAVY, to: 0.6 },
      { color: WHITE, to: (x) => sheer(x) - 1.25 },
      { color: 0x2f6fd0, to: (x) => sheer(x) - 0.55 },
      { color: WHITE, to: 99 },
    ],
  };
  root.add(ink(part(shipHull(spec), 0xffffff, PAINT), 0.45));
  const deck = deckGeo(deckLine(spec, 0.35, -0.2), 8);
  shade(deck, (p, _n, o) => o.set(0xdcb884).multiplyScalar(Math.abs(((p.z * 1.1 + 40) % 2) - 1) < 0.24 ? 0.78 : 1));
  root.add(part(deck, 0xffffff, { tex: 'wood' }));
  const edge = deckLine(spec, 0.1, 0.1);
  const bits: THREE.BufferGeometry[] = [];
  for (const s of [edge.port, edge.starboard]) bits.push(T(tube(s.map((p) => v3(...p)), 0.36, 34, 5), 0xa8703c));
  // Coachroof with portlights and hatch, cockpit well with benches and wheel.
  const roof = (y: number, k: number) => Array.from({ length: 14 }, (_, j) => {
    const a = (j / 14) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return v3(-0.5 + Math.sign(c) * Math.abs(c) ** 0.6 * (c > 0 ? 9 : 7) * k, y, Math.sign(s) * Math.abs(s) ** 0.6 * 4.4 * k);
  });
  root.add(ink(part(loft([roof(3.6, 1), roof(6.2, 0.94), roof(6.9, 0.84), roof(7, 0.5)], { caps: true, flip: false }), WHITE, PAINT), 0.3));
  for (const s of [-1, 1]) for (const x of [-4.6, -1.4, 1.8, 4.8]) bits.push(T(new THREE.CylinderGeometry(0.8, 0.8, 0.35, 12).rotateX(Math.PI / 2).scale(1.35, 0.85, 1).translate(x, 5.2, s * (x > 4 ? 3.75 : 4.2)), 0x27465e, GLASS));
  bits.push(T(block(3, 0.4, 3, 0.15).translate(4, 7.2, 0), 0x35566e, GLASS));
  bits.push(T(block(9, 0.5, 6, 0.2).translate(-12.6, 4.1, 0), 0x5d6672), T(block(8.6, 1.3, 1.6, 0.4).translate(-12.6, 4.9, 3), 0x2f6fd0), T(block(8.6, 1.3, 1.6, 0.4).translate(-12.6, 4.9, -3), 0x2f6fd0));
  bits.push(T(rodGeo([-14.4, 4, 0], [-14.4, 6.6, 0], 0.45, 7), WHITE), T(torus(1.7, 0.18, 18, 5).rotateY(Math.PI / 2).translate(-13.8, 6.9, 0), 0xd5dae2, CHROME));
  for (let k = 0; k < 3; k++) bits.push(T(rodGeo([-13.8, 6.9 + Math.sin(k * 1.05) * 1.7, Math.cos(k * 1.05) * 1.7], [-13.8, 6.9 - Math.sin(k * 1.05) * 1.7, -Math.cos(k * 1.05) * 1.7], 0.12, 4), 0xd5dae2, CHROME));
  // Mast, spreaders, boom.
  const alu = 0xdfe3ea;
  bits.push(T(rodGeo([1, 4, 0], [1, 57, 0], 0.62, 8, 0.42), alu, METAL), T(rodGeo([1, 9.4, 0], [-20, 9.9, 3.1], 0.5, 7), alu, METAL));
  for (const y of [28, 43]) bits.push(T(rodGeo([1, y, -4.2], [1, y, 4.2], 0.22, 5), alu, METAL));
  const wire = (a: V3, b: V3) => bits.push(T(rodGeo(a, b, 0.12, 4), 0x8a8f99));
  wire([1, 56.5, 0], [22.6, 5.8, 0]);
  wire([1, 56.5, 0], [-19.8, 4.5, 0]);
  for (const s of [-1, 1]) {
    wire([1, 56.5, 0], [1, 43, s * 4.2]);
    wire([1, 43, s * 4.2], [1, 28, s * 4.2]);
    wire([1, 28, s * 4.2], [0.5, 4.2, s * 7]);
    // Lifelines.
    const side = (s < 0 ? edge.port : edge.starboard).filter((_, i) => i % 4 === 0);
    side.forEach((p, i) => {
      bits.push(T(rodGeo(p, [p[0], p[1] + 3, p[2]], 0.15, 4), 0xd5dae2, CHROME));
      if (i) for (const h of [1.6, 3]) bits.push(T(rodGeo([side[i - 1][0], side[i - 1][1] + h, side[i - 1][2]], [p[0], p[1] + h, p[2]], 0.09, 4), 0xd5dae2));
    });
  }
  bits.push(T(rodGeo([-20, 4.4, 0], [-22, 11, 0], 0.18, 5), alu));
  root.add(part(join(bits), 0xffffff));
  // Panels in two shades of cloth, with the class stripes.
  const cloth = 0xfffaf0;
  const shadeOf = 0xf3ead8;
  const main = sail([[0.4, 10.2, 0], [-19, 10.6, 3]], [0.6, 56, 0], 3.2, 0.1, [[0.14, cloth], [0.27, 0xe8402f], [0.3, cloth], [0.36, NAVY], [0.5, cloth], [0.66, shadeOf], [0.82, cloth], [1.01, shadeOf]]);
  const jib = sail([[21.4, 7, 0], [2.6, 8, 5]], [2.4, 51, 0], 3.6, 0, [[0.07, 0x2f6fd0], [0.26, cloth], [0.46, shadeOf], [0.68, cloth], [1.01, shadeOf]]);
  const flag = loft(Array.from({ length: 7 }, (_, i) => [0, 1].map((k) => v3(-22 - i * 0.9, 10.6 - k * 3 - i * 0.12, Math.sin(i * 1.1) * 0.5))), { closed: false });
  const penn = loft(Array.from({ length: 6 }, (_, i) => [0, 1].map((k) => v3(0.6 - i * 0.9, 58.4 - k * (1.8 - i * 0.34) - i * 0.17, Math.sin(i * 1.2) * 0.4))), { closed: false });
  root.add(part(join([main, jib, T(flag, 0xe8402f), T(penn, 0xffd23f)]), 0xffffff, { side: THREE.DoubleSide } as object));
  return finish(root, { shade: 0.42, cell: 1.2 });
}

/** Lighthouse with red and white bands, a glass lantern and a keeper's cottage; origin at the base. */
export function buildLighthouse(height: number): { root: THREE.Group; beam: THREE.Group } {
  const root = new THREE.Group();
  const gallery = height - 24;
  const rAt = (y: number) => 9.6 + 5.2 * (1 - y / gallery) ** 1.7;
  // Tower: rows at the band edges, doubled, so the paint changes in a clean line.
  const bands = 7;
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < bands; i++) {
    const y0 = (gallery * i) / bands;
    const y1 = (gallery * (i + 1)) / bands;
    list.push(T(lathe(Array.from({ length: 5 }, (_, k) => [rAt(y0 + ((y1 - y0) * k) / 4), y0 + ((y1 - y0) * k) / 4] as [number, number]), 36), i % 2 ? WHITE : RED, { ...SATIN, tex: 'paintedBrick' }));
  }
  root.add(ink(part(lathe(Array.from({ length: 12 }, (_, k) => [rAt((gallery * k) / 11) - 0.1, (gallery * k) / 11] as [number, number]), 28), WHITE), 1));
  // Stone plinth in two courses.
  const stones: THREE.BufferGeometry[] = [];
  const rand = rng(9);
  for (let c = 0; c < 3; c++) {
    const n = 22;
    for (let j = 0; j < n; j++) {
      const a = ((j + (c % 2) / 2) / n) * Math.PI * 2;
      const r = 16.6 - c * 0.7;
      stones.push(T(block(((2 * Math.PI * r) / n) * 0.95, 2.6, 2.4, 0.5).applyMatrix4(place(Math.sin(a) * r, 1.2 + c * 2.7, Math.cos(a) * r, 0, a)), [0xb9ad98, 0xa79b88, 0xc8bda8, 0x9c917f][Math.floor(rand() * 4)], { tex: 'bareRock' }));
    }
  }
  stones.push(T(lathe([[15.4, 0], [15.4, 8], [14.6, 8.6]], 30), 0x8f8575));
  list.push(...stones);
  // Gallery: corbels, slab, railing.
  const iron = 0x2f333f;
  list.push(T(lathe(smooth([[rAt(gallery), gallery - 6], [10.4, gallery - 3.4], [13.2, gallery - 0.6], [13.4, gallery]], 10), 36), WHITE, SATIN));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    list.push(T(block(0.9, 4, 2.6, 0.3).applyMatrix4(place(Math.sin(a) * 11.4, gallery - 2.4, Math.cos(a) * 11.4, 0.35, a)), RED));
  }
  list.push(T(lathe([[0, gallery], [13.9, gallery], [14.2, gallery + 0.3], [14.2, gallery + 1.3], [13.9, gallery + 1.6], [0, gallery + 1.6]], 36), iron, METAL));
  const circle = (r: number, y: number, n: number): V3[] => Array.from({ length: n }, (_, k) => [Math.sin((k / n) * Math.PI * 2) * r, y, Math.cos((k / n) * Math.PI * 2) * r]);
  root.add(railing(circle(13.3, gallery + 1.6, 20), { h: 4.6, gap: 5, bars: 3, r: 0.24, color: WHITE, closed: true }));
  // Lantern room: low wall, diamond glazing round a glowing lens, domed roof.
  const L0 = gallery + 1.6;
  list.push(T(lathe([[7.6, L0], [7.6, L0 + 2.6], [7.9, L0 + 2.8], [7.9, L0 + 3.2], [7.2, L0 + 3.4]], 24), RED, PAINT));
  const lens: [number, number][] = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    lens.push([1.6 + 2.2 * Math.sin(Math.PI * (0.12 + 0.76 * t)) + (k % 2 ? 0.35 : 0), L0 + 3.6 + t * 7.2]);
  }
  list.push(T(lathe([[0, lens[0][1]], ...lens, [0, lens[8][1]]], 20, 20), 0xffe98a, LAMP));
  for (let k = 0; k < 10; k++) {
    const a0 = (k / 10) * Math.PI * 2;
    const p = (a: number, y: number): V3 => [Math.sin(a) * 7.1, y, Math.cos(a) * 7.1];
    const a1 = a0 + Math.PI / 5;
    list.push(T(rodGeo(p(a0, L0 + 3.2), p(a0, L0 + 11.4), 0.34, 6), iron, METAL));
    list.push(T(rodGeo(p(a0, L0 + 3.2), p(a1, L0 + 11.4), 0.2, 4), iron, METAL), T(rodGeo(p(a1, L0 + 3.2), p(a0, L0 + 11.4), 0.2, 4), iron, METAL));
  }
  list.push(T(lathe([[7.4, L0 + 11.2], [8.8, L0 + 11.2], [9.2, L0 + 11.6], [8.8, L0 + 12.2], ...smooth([[8, L0 + 12.4], [6.6, L0 + 15], [3.6, L0 + 17.4], [1.5, L0 + 18.4]], 8), [1.3, L0 + 19.6], [0, L0 + 19.6]], 30, 40), RED, PAINT));
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const q = ([r, y]: [number, number]) => v3(Math.sin(a) * r, y, Math.cos(a) * r);
    list.push(T(tube([q([8.1, L0 + 12.5]), q([6.7, L0 + 15.1]), q([3.7, L0 + 17.5]), q([1.5, L0 + 18.5])], 0.2, 8, 4), 0xa8241e));
  }
  list.push(T(ball(1.5, 14, 10).translate(0, L0 + 20.4, 0), 0xe8b93a, CHROME), T(rodGeo([0, L0 + 21, 0], [0, L0 + 26, 0], 0.2, 5), iron), T(plate([[-3, 0], [2, 0], [2, 0.8], [3.4, 0], [2, -0.8], [2, -0.2], [-2, -0.2], [-3, -0.9]], 0.24, 0.05).translate(0, L0 + 24.6, 0), 0xe8b93a, CHROME));
  root.add(part(join(list), 0xffffff));
  const pane = new THREE.Mesh(lathe([[7, L0 + 3.3], [7, L0 + 11.3]], 20), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.22, depthWrite: false }));
  pane.userData.noOutline = true;
  root.add(pane);

  // Door with an arch and steps, windows with hoods climbing the tower.
  const fit: THREE.BufferGeometry[] = [];
  const arch = (w: number, h: number): THREE.Shape => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(-w / 2, h - w / 2);
    s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true);
    s.lineTo(w / 2, 0);
    s.closePath();
    return s;
  };
  const rz = rAt(4) + 1.6;
  fit.push(T(plate(arch(9, 14), 3, 0.4).translate(0, 0, rz), 0xe9e2d0), T(plate(arch(6.4, 12), 3.2, 0.2).translate(0, 0, rz + 0.3), 0x2f6b5c, SATIN), T(ball(0.5, 8, 6).translate(2, 5.6, rz + 2), 0xe8b93a, CHROME));
  for (const x of [-1.6, 1.6]) fit.push(T(block(2.4, 7.4, 0.5, 0.2).translate(x, 5, rz + 1.9), 0x3c8070, SATIN));
  for (let k = 0; k < 3; k++) fit.push(T(block(12 + k * 2.4, 1.2, 3, 0.3).translate(0, 1.9 - k * 1.1, rz + 3 + k * 1.8), 0xc8bda8));
  for (let k = 0; k < 5; k++) {
    const y = 24 + (k * (gallery - 40)) / 4;
    const a = k * 1.9 + 0.5;
    const r = rAt(y);
    const m = place(Math.sin(a) * r, y, Math.cos(a) * r, 0, a);
    fit.push(T(plate(arch(4.6, 7), 1.6, 0.3), k % 2 ? 0xe9e2d0 : WHITE).applyMatrix4(m));
    fit.push(T(plate(arch(3.2, 5.8), 1.9, 0.1).translate(0, 0.6, 0), 0x2b4f66, GLASS).applyMatrix4(m));
    fit.push(T(block(0.3, 5, 0.3, 0.05).translate(0, 3.2, 1.05), WHITE).applyMatrix4(m), T(block(5.4, 0.8, 1.6, 0.2).translate(0, -0.2, 0.6), 0xe9e2d0).applyMatrix4(m));
  }
  // Keeper's cottage: gable roof with tile courses, chimney, shutters, flower boxes.
  const cx = 26;
  const cz = -5;
  const house: THREE.BufferGeometry[] = [];
  house.push(T(block(17, 11, 14, 0.5, 4).translate(0, 5.5, 0), WHITE, { tex: 'plaster' }), T(block(17.8, 2.4, 14.8, 0.4).translate(0, 0.8, 0), 0xb9ad98, { tex: 'bareRock' }));
  house.push(T(plate([[-7, 0], [7, 0], [0, 7.6]], 17, 0.1).rotateY(Math.PI / 2).translate(0, 11, 0), WHITE, { tex: 'plaster' }));
  for (const s of [-1, 1]) {
    for (let c = 0; c < 6; c++) {
      const t = c / 6;
      const y = 10.6 + 8.2 * t;
      const z = s * (8.4 - 8.2 * t);
      for (let j = 0; j < 10; j++) house.push(T(block(1.92, 0.6, 2.4, 0.22).applyMatrix4(place(-9 + 2 * j + (c % 2) * 0.5, y, z, s * 0.8, 0, 0)), [0xd8462b, 0xc93d25, 0xe2553a][(j * 7 + c * 5) % 3], { tex: 'metal' }));
    }
  }
  house.push(T(rodGeo([-9.6, 19, 0], [10.4, 19, 0], 0.8, 8), 0xb83420));
  house.push(T(block(3, 7, 3, 0.3).translate(-5, 19.6, 2.6), 0xb06a4a, { tex: 'brick' }), T(block(3.6, 1, 3.6, 0.3).translate(-5, 23, 2.6), 0xe9e2d0), T(lathe([[0.7, 0], [0.8, 1.6]], 8).translate(-5, 23.4, 2.6), 0x8a4a32));
  house.push(T(block(0.8, 8.4, 4.6, 0.2).translate(8.6, 5.4, 0), 0x2f6b5c, SATIN), T(block(0.7, 9.4, 5.8, 0.2).translate(8.5, 5.6, 0), 0xe9e2d0), T(ball(0.4, 6, 5).translate(9.2, 5.2, 1.4), 0xe8b93a, CHROME), T(block(3, 0.8, 6.4, 0.2).translate(10, 0.6, 0), 0xc8bda8));
  for (const s of [-1, 1]) for (const x of [-4, 3.4]) {
    const z = s * 7.1;
    house.push(T(block(4.2, 4.8, 0.7, 0.2).translate(x, 6.8, z), 0xe9e2d0), T(block(3.2, 3.8, 0.9, 0.1).translate(x, 6.8, z), 0x35607c, GLASS), T(block(0.3, 3.8, 1.1, 0.05).translate(x, 6.8, z), WHITE), T(block(3.2, 0.3, 1.1, 0.05).translate(x, 6.8, z), WHITE));
    for (const k of [-1, 1]) house.push(T(block(1.5, 4.8, 0.5, 0.15).translate(x + k * 3, 6.8, z + s * 0.2), 0x2f6b5c));
    house.push(T(block(4.8, 1.1, 1.4, 0.2).translate(x, 3.9, z + s * 0.8), 0x8a5a32));
    for (let k = 0; k < 5; k++) house.push(T(ball(0.62, 6, 5).translate(x - 2 + k, 4.8 + (k % 2) * 0.3, z + s * 0.9), k % 2 ? 0xff5f8a : 0x4f9b3a));
  }
  const H = join(house).applyMatrix4(place(cx, 0, cz, 0, 0));
  // A path of stepping stones between the two doors.
  for (let k = 0; k < 7; k++) fit.push(T(lathe([[1.9, 0], [1.9, 2.9], [1.6, 3.3], [0, 3.35]], 8).applyMatrix4(place(6 + k * 4.4, 0, rz + 9 - k * 2.3 + Math.sin(k * 2), 0, k, 0, [1, 1, 0.8])), 0xc8bda8, { tex: 'bareRock' }));
  root.add(part(join([...fit, H]), 0xffffff));
  finish(root, { shade: 0.6, cell: 1.7, floor: 2 });

  // Rotating light beams (two opposite cones), not shadow casters.
  const beam = new THREE.Group();
  beam.position.y = L0 + 7;
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  for (const dir of [1, -1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(18, 180, 20, 1, true).translate(0, -90, 0), beamMat);
    cone.rotation.z = (dir * Math.PI) / 2;
    beam.add(cone);
  }
  root.add(beam);
  return { root, beam };
}

/** Red bell buoy, about 64 px tall like the original sprite. Waterline at y = 0. */
export function buildBuoy(): { root: THREE.Group; tilt: THREE.Group; lamp: THREE.Mesh } {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const float = lathe([[0, -8], ...smooth([[8, -8], [12.6, -6], [14.6, -2]], 6), [14.8, -1], [14.8, 0.3], [15.6, 0.7], [15.6, 2.9], [14.8, 3.3], ...smooth([[14.8, 4], [13.8, 6.4], [11, 7.8]], 6), [8.4, 8.2], [8.2, 9], [0, 9]], 40, 30);
  const painted = banded(float, (p) => p.y, [], (_p, y, o) => o.set(y < -1.4 ? 0x4a5a3a : y < 0.5 ? 0x8f2a24 : y < 3.2 ? WHITE : RED));
  tilt.add(ink(part(painted, 0xffffff, PAINT), 0.8));
  const bits: THREE.BufferGeometry[] = [];
  const leg = (k: number, t: number): V3 => {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    const r = 8.6 - 4.4 * t;
    return [Math.cos(a) * r, 8.6 + 31.6 * t, Math.sin(a) * r];
  };
  for (let k = 0; k < 4; k++) {
    bits.push(T(rodGeo(leg(k, 0), leg(k, 1), 1, 8, 0.85), RED, PAINT), T(ball(1.5, 8, 6, [1, 0.6, 1]).translate(...leg(k, 0)), 0x9c2520));
    for (const [t0, t1] of [[0.02, 0.4], [0.72, 0.98]]) bits.push(T(rodGeo(leg(k, t0), leg(k + 1, t1), 0.42, 5), 0xb52822), T(rodGeo(leg(k + 1, t0), leg(k, t1), 0.42, 5), 0xb52822));
    for (const t of [0.42, 0.7]) bits.push(T(rodGeo(leg(k, t), leg(k + 1, t), 0.6, 6), RED));
    // Tie-down eyes on the float.
    const a = (k * Math.PI) / 2;
    bits.push(T(torus(1.3, 0.32, 12, 6).rotateY(-a).translate(Math.cos(a) * 12, 8, Math.sin(a) * 12), 0x8a8f99, METAL));
  }
  // Bolts on the white belt.
  bits.push(T(repeat(ball(0.42, 6, 5), Array.from({ length: 20 }, (_, k) => place(Math.sin((k / 20) * Math.PI * 2) * 15.6, 1.8, Math.cos((k / 20) * Math.PI * 2) * 15.6))), 0xb9bec7, METAL));
  // Bell on its yoke, with four clappers hung outside.
  bits.push(T(lathe(smooth([[6.6, 22.4], [6, 23.4], [4.9, 26.4], [4.4, 29.4], [3, 31.4], [0, 32]], 18), 26), 0xeab63a, { gloss: 0.6 }), T(lathe([[6.6, 22.4], [6.9, 22.1], [6.9, 22.8], [6.3, 23.4]], 26), 0xc9942a, { gloss: 0.6 }), T(lathe([[6.2, 22.5], [0, 26]], 20), 0x6b4a1a), T(rodGeo([0, 31.8, 0], [0, 34, 0], 0.8, 8), 0x5d6672), T(ball(1.2, 8, 6).translate(0, 21.6, 0), 0x5d6672, METAL));
  bits.push(T(rodGeo(leg(0, 0.8), leg(2, 0.8), 0.7, 6), RED));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    bits.push(T(rodGeo([Math.cos(a) * 5.6, 32, Math.sin(a) * 5.6], [Math.cos(a) * 7.4, 24.6, Math.sin(a) * 7.4], 0.22, 5), 0x5d6672), T(ball(0.85, 8, 6).translate(Math.cos(a) * 7.4, 24.2, Math.sin(a) * 7.4), 0x5d6672, METAL));
  }
  // Number plate and solar panels.
  for (const a of [0, Math.PI]) {
    const m = place(Math.sin(a) * 6.6, 14.6, Math.cos(a) * 6.6, -0.1, a);
    bits.push(T(block(8.4, 6, 0.6, 0.3), WHITE).applyMatrix4(m));
    // A big 1.
    bits.push(T(plate([[-0.4, -2], [0.8, -2], [0.8, 2.1], [-0.2, 2.1], [-1.4, 1.1], [-0.9, 0.5], [-0.4, 0.9]], 0.4, 0.05).translate(0, 0, 0.35), NAVY).applyMatrix4(m));
  }
  bits.push(T(lathe([[0, 40], [5.8, 40], [6, 40.3], [6, 41], [5.8, 41.3], [0, 41.3]], 24), RED, PAINT));
  // Cage round the lamp, top hat.
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    bits.push(T(tube([[Math.cos(a) * 4, 41, Math.sin(a) * 4], [Math.cos(a) * 4.7, 44.4, Math.sin(a) * 4.7], [Math.cos(a) * 3.6, 47.8, Math.sin(a) * 3.6]], 0.26, 6, 5), INK_DARK, METAL));
  }
  bits.push(T(lathe([[0, 47.6], [4.2, 47.6], [4.4, 48], [3, 49.4], [0, 50.4]], 20), RED, PAINT), T(rodGeo([0, 50, 0], [0, 56, 0], 0.3, 6), INK_DARK));
  for (const r of [0, Math.PI / 2]) bits.push(T(plate([[0, -2.6], [2.6, 0], [0, 2.6], [-2.6, 0]], 0.3, 0.05).rotateY(r).translate(0, 54.4, 0), 0xffd23f, SATIN));
  tilt.add(part(join(bits), 0xffffff));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), toonUnique(0xfff2a8));
  lamp.position.y = 44.4;
  tilt.add(lamp);
  finish(root, { joints: [tilt], skip: [lamp], shade: 0.55, cell: 1.1 });
  return { root, tilt, lamp };
}

/** Orange inflatable life raft (LifeRaft.ls), tube radius `r` (10 for one person). Deck at y = 3. */
export function buildRaft(r = 10): THREE.Group {
  const root = new THREE.Group();
  const ORANGE = 0xf2682c;
  const n = Math.round(6 + r * 0.2) * 6;
  // Two tubes, pinched where the panels are welded.
  const ring = (R: number, y: number, t: number, color: (seg: number) => number) => {
    const pts = Array.from({ length: n }, (_, j) => v3(Math.cos((j / n) * Math.PI * 2) * R, y, Math.sin((j / n) * Math.PI * 2) * R));
    const g = tube(pts, (q) => t * (0.93 + 0.07 * Math.sqrt(Math.abs(Math.sin(q * (n / 6) * Math.PI)))), n, 10, { closed: true });
    return banded(g, () => 0, [], (p, _f, o) => o.set(color(Math.floor(((Math.atan2(p.z, p.x) / (Math.PI * 2) + 1) % 1) * (n / 6)))));
  };
  root.add(ink(part(ring(r, 0.6, 2.7, () => ORANGE), 0xffffff, PAINT), 0.4));
  root.add(ink(part(ring(r - 0.1, 3.9, 1.9, (k) => (k % 2 ? 0xffb02e : ORANGE)), 0xffffff, PAINT), 0.4));
  const bits: THREE.BufferGeometry[] = [];
  bits.push(shade(lathe([[0, 2.9], [r * 0.33, 2.75], [r * 0.66, 2.95], [r, 2.8]].reverse() as [number, number][], 30), (p, _n, o) => o.set(0x3f4656).multiplyScalar(0.9 + 0.12 * Math.sin(p.length() * 3))));
  const loops = Math.round(8 * (r / 10));
  const R = r + 2.55;
  for (let k = 0; k < loops; k++) {
    const a = (k / loops) * Math.PI * 2;
    const b = ((k + 1) / loops) * Math.PI * 2;
    const mid = (a + b) / 2;
    bits.push(T(tube([[Math.cos(a) * R, 1.9, Math.sin(a) * R], [Math.cos(mid) * (R + 0.35), 0, Math.sin(mid) * (R + 0.35)], [Math.cos(b) * R, 1.9, Math.sin(b) * R]], 0.24, 9, 5), WHITE));
    bits.push(T(block(0.7, 1.8, 2, 0.25).applyMatrix4(place(Math.cos(a) * R, 1.8, Math.sin(a) * R, 0, -a)), INK_DARK));
    // Reflective patches on the upper tube.
    bits.push(T(block(0.4, 1.5, 2.6, 0.15).applyMatrix4(place(Math.cos(mid) * (r + 1.6), 4.3, Math.sin(mid) * (r + 1.6), 0, -mid)), 0xe4e9ef, { gloss: 0.5 }));
  }
  // Two paddles, a dry bag and a gas bottle.
  const paddle = (m: THREE.Matrix4) => bits.push(T(rodGeo([-6, 0, 0], [4.4, 0, 0], 0.36, 7), 0xd8c08a).applyMatrix4(m), T(block(4.2, 0.5, 2.4, 0.22).translate(6, 0, 0), 0xffd23f, PAINT).applyMatrix4(m));
  paddle(place(0, 3.5, r * 0.55, 0.1, 0.25, 0.05));
  bits.push(T(new THREE.CapsuleGeometry(1.2, 2.4, 5, 10).rotateZ(Math.PI / 2).translate(-r * 0.35, 4, -r * 0.55), 0x3fa0e8, SATIN), T(rodGeo([r * 0.1, 3.7, -r * 0.62], [r * 0.4, 3.7, -r * 0.5], 0.8, 10), 0x8a8f99, METAL));
  root.add(part(join(bits), 0xffffff));
  return finish(root, { shade: 0.5, cell: 0.8 });
}

/** Seagull: full breast, hooked beak, grey back; wings with separate flight feathers and black tips. Faces +x. */
export function buildSeagull(): { root: THREE.Group; wings: THREE.Object3D[] } {
  const root = new THREE.Group();
  const GREY = 0xa7b0be;
  // Body and head in one skin: [x, y, half width, half height].
  const rows = [[-7.6, 1.1, 0.25, 0.15], [-6.2, 0.9, 0.95, 0.55], [-3.8, 0.3, 1.75, 1.35], [-1, -0.05, 2.15, 1.95], [1.6, 0.05, 2.1, 2], [3.4, 0.7, 1.55, 1.6], [4.6, 1.45, 1.35, 1.4], [5.9, 1.75, 1.35, 1.35], [6.9, 1.7, 0.95, 0.95], [7.4, 1.6, 0.4, 0.45]];
  const body = loft(rows.map(([x, y, w, h]) => Array.from({ length: 14 }, (_, j) => v3(x, y + Math.cos((j / 14) * Math.PI * 2) * h, Math.sin((j / 14) * Math.PI * 2) * w))), { caps: true, flip: true });
  shade(body, (p, n, o) => {
    o.set(WHITE);
    if (p.x < 2.4) o.lerp(new THREE.Color(GREY), ease(0.25, 0.7, n.y) * ease(2.4, 0.4, p.x) * ease(-7, -5.4, p.x));
  });
  root.add(ink(part(body, 0xffffff), 0.22));
  const bits: THREE.BufferGeometry[] = [];
  bits.push(T(tube([[6.9, 1.6, 0], [8.3, 1.55, 0], [9.3, 1.3, 0], [9.6, 0.85, 0]], (t) => 0.62 * (1 - 0.72 * t), 8, 8), 0xf5b32c, PAINT));
  bits.push(T(tube([[6.9, 1.05, 0], [8.2, 0.98, 0], [9, 0.95, 0]], (t) => 0.42 * (1 - 0.6 * t), 5, 6), 0xe89a20, PAINT), T(ball(0.26, 6, 5).translate(8.7, 0.72, 0), 0xe8302a));
  for (const s of [-1, 1]) {
    bits.push(T(ball(0.42, 10, 8, [1, 1, 0.5]).translate(6.35, 2.1, s * 1.12), 0xf5c23a), T(ball(0.27, 8, 6, [1, 1, 0.6]).translate(6.42, 2.1, s * 1.26), 0x15131c, { gloss: 0.5 }));
    // Feet tucked under the tail.
    bits.push(T(tube([[-1.6, -1.6, s * 0.7], [-3.6, -1.5, s * 0.8], [-5.2, -0.9, s * 0.8]], 0.22, 6, 5), 0xf09a3a), T(plate([[0, -0.2], [-1.8, -0.8], [-1.8, 0.8], [0, 0.2]], 0.18, 0.04).rotateX(Math.PI / 2).translate(-5, -0.9, s * 0.8), 0xf09a3a));
  }
  // Tail: a fan of feathers.
  for (let k = -3; k <= 3; k++) bits.push(T(plate([[0, -0.5], [-3.6, -0.75], [-4.1, 0], [-3.6, 0.75], [0, 0.5]], 0.16, 0.03).applyMatrix4(place(-6.2, 1.05 - Math.abs(k) * 0.06, 0, Math.PI / 2, 0, k * 0.15)), WHITE));
  root.add(part(join(bits), 0xffffff));

  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.4, side * 1.4);
    // Arm: a cambered section, swept back past the wrist.
    const spans = 9;
    const lead = (t: number) => 2.2 + 2.6 * Math.sin(Math.min(1, t * 1.7) * Math.PI * 0.55) - 5.4 * Math.max(0, t - 0.5) ** 1.5 * 2;
    const chord = (t: number) => 5.4 * (1 - 0.55 * t ** 1.4);
    const y = (t: number) => 1.5 * Math.sin(t * Math.PI * 0.75);
    const skin = loft(
      Array.from({ length: spans + 1 }, (_, i) => {
        const t = i / spans;
        return Array.from({ length: 8 }, (_, j) => {
          const a = (j / 8) * Math.PI * 2;
          const u = 0.5 + 0.5 * Math.cos(a);
          return v3(lead(t) - chord(t) * (1 - u) * 0.8, y(t) + Math.sin(a) * (0.5 - 0.35 * t) * (0.5 + 0.6 * u) + 0.4 * Math.sin(u * Math.PI), side * t * 13.6);
        });
      }),
      { caps: true, flip: side > 0 },
    );
    shade(skin, (p, n, o) => o.set(n.y > -0.1 ? GREY : 0xe9edf2).lerp(new THREE.Color(0x2a2d38), ease(12.4, 13.6, Math.abs(p.z))));
    const list = [skin];
    // Flight feathers along the trailing edge, spread into fingers at the tip.
    const n = 15;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const tip = ease(0.62, 1, t);
      const len = 3.1 + 3.6 * tip;
      const f = plate([[0, -0.62], [-len * 0.75, -0.72 + 0.15 * tip], [-len, 0], [-len * 0.75, 0.6 - 0.1 * tip], [0, 0.62]], 0.14, 0.03);
      const splay = side * (0.08 + 1.22 * tip ** 1.1);
      f.applyMatrix4(place(lead(t) - chord(t) * 0.72, y(t) + 0.06, side * t * 13.4, Math.PI / 2, 0, -splay));
      list.push(shade(f, (p, _n, o) => {
        o.set(tip > 0.35 ? 0x2a2d38 : GREY);
        const out = Math.abs(p.z) / 13.4;
        if (tip <= 0.35 && p.x < lead(t) - chord(t) * 0.72 - len * 0.7) o.set(WHITE);
        else if (tip > 0.75 && out > 1.2) o.set(WHITE);
      }));
    }
    pivot.add(part(join(list), 0xffffff));
    root.add(pivot);
    wings.push(pivot);
  }
  finish(root, { joints: wings, shade: 0.35, cell: 0.6 });
  return { root, wings };
}

