import * as THREE from 'three';
import { ball, block, CHROME, ease, finish, ink, join, lathe, loft, METAL, PAINT, part, SATIN, shade, smooth, tinted, torus, tube, v3, V3 } from './kit';
import { FigureName, hold, isFigure, ISLANDERS, RIG_CREW, SAILORS, someone } from './figure';
import { Look } from './toon';
import type { LevelDef } from '../sim/level';

/**
 * Cartoon people, about 17 px tall like the original sprites: a big head with
 * shaped cheeks, eyes with lids and lashes, a modelled mouth, ears and hair in
 * tufts, jointed arms (shoulder and elbow) with fingers, jointed legs (hip and
 * knee) with trainers or boots. Feet at y = 0. Arms hang down at rest; rotate
 * the shoulders about z to raise them (left arm -, right arm +), about x to
 * swing them.
 */
export interface Person {
  root: THREE.Group;
  /** Shoulder pivots, left then right. */
  arms: THREE.Object3D[];
  elbows: THREE.Object3D[];
  /** Hip pivots, left then right. */
  legs: THREE.Object3D[];
  knees: THREE.Object3D[];
  head: THREE.Object3D;
  /** Height of the hands when both arms are straight up. */
  reach: number;
}

export type HairStyle = 'short' | 'curly' | 'long' | 'ponytail';
/** What is on the head: nothing, a winch-man's or soldier's helmet, a hard hat, a sailor's or a mechanic's cap. */
export type Headgear = 'flight' | 'combat' | 'hardhat' | 'sailor' | 'cap';

export interface PersonStyle {
  skin: number;
  /** Shirt or suit colour (torso and sleeves). */
  top: number;
  /** Shorts or trousers colour. */
  bottom: number;
  shoes: number;
  /** Hair colour, or null under a helmet. */
  hair: number | null;
  hairStyle?: HairStyle;
  headgear?: Headgear;
  /** Eye colour. */
  eyes?: number;
  /** Long sleeves and trousers (a flight suit). */
  suit?: boolean;
  /** Harness, reflective bands and gloves over the suit. */
  harness?: number;
  /** High-visibility waistcoat, or a sailor's collar. */
  over?: 'hivis' | 'collar';
  /** Light stripe across the shirt. */
  stripe?: number;
  beard?: boolean;
  moustache?: boolean;
  /** Dungarees of this colour over the shirt: long legs, a bib and braces. */
  dungarees?: number;
  /** Opens the mouth (shouting for help). */
  shout?: boolean;
}

const HIP = 6.4;
const HALF_LEG = 3;
/** Skin, eyes and buttons are plain; clothes say what they are made of. */
const T = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation, look: Look = {}) => tinted(g, color, { tex: 'none', ...look });
const CLOTH: Look = { tex: 'cloth' };
const SKIN: Look = { tex: 'none' };
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/** Limb from the joint at the origin straight down: rounded ends, radius per [r, depth]. */
function limb(profile: [number, number][], segs = 12): THREE.BufferGeometry {
  const [r0] = profile[0];
  const pts: [number, number][] = [[0, r0 * 0.95], [r0 * 0.72, r0 * 0.68], ...profile.map(([r, d]) => [r, -d] as [number, number])];
  const [r1, d1] = profile[profile.length - 1];
  pts.push([r1 * 0.72, -d1 - r1 * 0.66], [0, -d1 - r1 * 0.9]);
  return lathe(pts, segs, 80);
}

/** Open cloth sleeve or trouser leg with a turned hem. */
function sleeve(profile: [number, number][], segs = 14): THREE.BufferGeometry {
  const [r1, d1] = profile[profile.length - 1];
  const [r0] = profile[0];
  return lathe([[0, r0 * 0.95], [r0 * 0.72, r0 * 0.68], ...profile.map(([r, d]) => [r, -d] as [number, number]), [r1 + 0.1, -d1 - 0.05], [r1 + 0.1, -d1 - 0.4], [r1 - 0.12, -d1 - 0.42], [r1 - 0.25, -d1 + 0.3]], segs, 50);
}

/** Body cross-sections from the hips to the neck: [y, half width, half depth, forward shift]. */
function trunk(rows: number[][], segs = 20): THREE.BufferGeometry {
  return loft(
    rows.map(([y, w, d, z = 0]) =>
      Array.from({ length: segs }, (_, j) => {
        const a = (j / segs) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const q = 0.84;
        return v3(Math.sign(s) * Math.abs(s) ** q * w, y, Math.sign(c) * Math.abs(c) ** q * d + z);
      }),
    ),
    { caps: true, flip: true },
  );
}

/** Point on the head at azimuth `az` (0 = front, + = right hand side of the picture, +x) and height angle. */
function onHead(az: number, el: number, r = 2.6): THREE.Vector3 {
  return shapeHead(v3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(r));
}

/** Turns a ball into a head: narrower at the chin, fuller cheeks, flatter face. */
function shapeHead(p: THREE.Vector3): THREE.Vector3 {
  const t = Math.max(0, -p.y / 2.6);
  const chin = 1 - 0.24 * t ** 1.8;
  p.x *= chin * (1 + 0.05 * Math.exp(-(((p.y + 0.7) / 0.8) ** 2)));
  p.z *= p.z > 0 ? 1 - 0.1 * t : chin * 1.02;
  p.y *= 1.04;
  return p;
}

/**
 * Cap of hair or helmet: a shell over the head whose edge drops to an angle
 * from the crown that varies round the head (front, side, back, in degrees).
 */
function shell(r: number, front: number, side: number, back: number, opts: { segs?: number; rows?: number; strands?: number; amp?: number; head?: boolean } = {}): THREE.BufferGeometry {
  const { segs = 30, rows = 9, strands = 0, amp = 0.1, head = true } = opts;
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= rows + 1; i++) {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < segs; j++) {
      const az = (j / segs) * Math.PI * 2;
      const c = Math.cos(az);
      const lim = c > 0 ? side + (front - side) * c ** 1.6 : side + (back - side) * (-c) ** 0.8;
      const last = i > rows;
      const v = Math.min(1, i / rows);
      const th = Math.max(0.01, (v * lim * Math.PI) / 180);
      const lift = last ? -0.42 : strands ? amp * Math.sin(az * strands) * v : 0;
      const p = v3(Math.sin(az) * Math.sin(th), Math.cos(th), Math.cos(az) * Math.sin(th)).multiplyScalar(r + lift);
      ring.push(head ? shapeHead(p) : p);
    }
    rings.push(ring);
  }
  return loft(rings, { flip: false });
}

/** Tapered tuft of hair through points. */
const tuft = (pts: V3[], r: number) => tube(pts, (t) => r * (0.55 + 0.9 * t) * (1 - t ** 2.4) + 0.04, 7, 7, { squash: 0.7 });

function hairOf(style: PersonStyle): THREE.BufferGeometry[] {
  const c = style.hair!;
  const out: THREE.BufferGeometry[] = [];
  const kind = style.hairStyle ?? 'short';
  if (style.headgear) {
    // Only what shows under the brim.
    out.push(shell(2.74, 58, 98, 124, { strands: 11, amp: 0.07 }));
  } else if (kind === 'curly') {
    out.push(shell(2.78, 56, 92, 120));
    let k = 0;
    for (let i = 0; i < 5; i++) {
      const el = 1.45 - i * 0.36;
      const n = [1, 6, 9, 10, 8][i];
      for (let j = 0; j < n; j++) {
        const az = (j / n) * Math.PI * 2 + i * 0.5;
        if (Math.cos(az) > 0.45 && el < 0.72) continue;
        if (Math.cos(az) > -0.1 && el < 0.2) continue;
        k++;
        const p = onHead(az, el, 2.85);
        out.push(ball(0.78 + 0.16 * Math.sin(k * 2.4), 8, 6).translate(p.x, p.y, p.z));
      }
    }
  } else {
    const long = kind !== 'short';
    out.push(shell(2.8, 52, long ? 100 : 92, long ? 128 : 118, { strands: 12, amp: 0.08 }));
    // Fringe swept to one side, from a parting.
    for (const [a0, a1, len, r] of [[0.5, -0.1, 0.62, 0.62], [0.34, -0.5, 0.6, 0.62], [0.55, 0.72, 0.62, 0.56], [0.1, -0.9, 0.52, 0.6], [0.7, 1.1, 0.4, 0.5]]) {
      const pts: V3[] = [0, 0.4, 0.75, 1].map((t) => {
        const p = onHead(a0 + (a1 - a0) * t, 1.15 - (1.15 - len) * t, 2.95 + 0.42 * Math.sin(t * Math.PI));
        return [p.x, p.y, p.z];
      });
      out.push(tuft(pts, r));
    }
    // Loose tufts at the crown and sideburns.
    for (const [x, y, z, dx, dy, dz] of [[0.3, 2.75, -0.6, 1, 0.75, -0.5], [-0.5, 2.7, -0.9, -0.7, 0.7, -0.8], [0, 2.5, -1.4, 0.2, 0.5, -1.3]]) out.push(tuft([[x, y, z], [x + dx * 0.6, y + dy * 0.8, z + dz * 0.6], [x + dx * 1.3, y + dy, z + dz * 1.2]], 0.5));
    if (!long) for (const s of [-1, 1]) out.push(tuft([[s * 2.55, 0.7, 0.75], [s * 2.62, 0, 0.8], [s * 2.5, -0.7, 0.85]], 0.42));
    if (kind === 'long') {
      // A curtain of locks to the shoulders.
      for (let j = 0; j < 11; j++) {
        const az = Math.PI + (j - 5) * 0.31;
        const p = onHead(az, 0.35, 2.75);
        const w = 1 + 0.08 * Math.sin(j * 2.1);
        out.push(tube([[p.x, p.y, p.z], [p.x * 1.12, -1.4, p.z * 1.06 - 0.1], [p.x * 1.1, -3.1 * w, p.z * 0.98 - 0.15], [p.x * 1.02, -4.3 * w, p.z * 0.8]], (t) => 0.72 * (1 - 0.75 * t ** 3), 8, 7));
      }
    } else if (kind === 'ponytail') {
      out.push(tube([[0, 1.2, -2.5], [0, 1.7, -3.7], [0.1, 0.2, -4.7], [0.35, -2.2, -4.4], [0.2, -3.6, -4.9]], (t) => 0.55 + 1.05 * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.8 * (1 - 0.35 * t), 14, 9));
      out.push(T(torus(0.62, 0.24, 12, 6).rotateX(0.35).translate(0, 1.45, -3.05), 0xffffff));
    }
  }
  const dark = mix(c, 0x1d1a2b, 0.28);
  const light = mix(c, 0xffe2b0, 0.16);
  return out.map((g) =>
    g.attributes.color
      ? T(g, 0xff6fa0)
      : shade(g, (p, n, o) => {
          o.set(c);
          // Streaks: darker towards the ends and between the strands, lighter on the crown.
          o.lerp(new THREE.Color(dark), 0.75 * ease(1.4, -3, p.y) + 0.12 * Math.sin(Math.atan2(p.x, p.z) * 17));
          o.lerp(new THREE.Color(light), 0.8 * ease(0.35, 0.95, n.y));
        }),
  );
}

function headgear(style: PersonStyle, head: THREE.Group): void {
  const put = (g: THREE.BufferGeometry, color: number, look: Look = {}, line = 0) => {
    const m = part(g, color, look);
    if (line) ink(m, line);
    head.add(m);
  };
  if (style.headgear === 'flight' || style.headgear === 'combat') {
    const flight = style.headgear === 'flight';
    const base = flight ? 0xf7f3ea : 0x2f333f;
    const trim = flight ? 0xe8262b : 0x4a5160;
    put(shell(3.1, 60, 108, 122, { rows: 10 }), base, PAINT, 0.26);
    // Rubber edge along the rim.
    const rim = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((j) => {
      const az = (j / 16) * Math.PI * 2;
      const c = Math.cos(az);
      const lim = c > 0 ? 108 + (60 - 108) * c ** 1.6 : 108 + 14 * (-c) ** 0.8;
      return onHead(az, Math.PI / 2 - (lim * Math.PI) / 180, 3.08);
    });
    put(tube(rim, 0.2, 36, 6, { closed: true }), 0x2a2d38);
    // Visor pushed up over the brow, on its pivots.
    const rows = 5;
    const cols = 14;
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= rows; i++) {
      rings.push(
        Array.from({ length: cols + 1 }, (_, j) => {
          const az = -1.32 + (2.64 * j) / cols;
          const el = 0.5 + (0.66 * i) / rows;
          return onHead(az, el * (1 - 0.18 * Math.abs(az / 1.32) ** 2), 3.34);
        }),
      );
    }
    put(loft(rings, { closed: false, flip: true }), flight ? 0x24506e : 0x14161c, { gloss: 0.95 });
    for (const s of [-1, 1]) {
      const p = onHead(s * 1.45, 0.28, 3.15);
      put(new THREE.CylinderGeometry(0.55, 0.6, 0.5, 12).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z), trim, PAINT);
      // Ear cup and chin strap.
      put(ball(0.95, 12, 8, [0.5, 1.15, 1]).translate(s * 2.95, -0.5, -0.1), 0x2a2d38, SATIN);
      put(tube([[s * 2.6, -1.1, 0.5], [s * 1.9, -2.2, 1.1], [s * 0.7, -2.75, 1.45]], 0.16, 7, 5), 0x2a2d38);
    }
    if (flight) {
      // Red band over the crown and a boom microphone.
      const band = Array.from({ length: 9 }, (_, k) => onHead(0, Math.PI / 2 + 0.42 - 0.2 * (8 - k) * -1, 3.16));
      put(tube(band, 0.42, 14, 6, { squash: 0.3 }), trim, PAINT);
      put(tube([[2.9, -0.7, 0.5], [2.4, -1.6, 1.9], [1.1, -1.7, 2.65]], 0.12, 8, 5), 0x2a2d38);
      put(ball(0.32, 8, 6).translate(0.95, -1.68, 2.7), 0x2a2d38);
    }
  } else if (style.headgear === 'hardhat') {
    put(shell(3.05, 62, 76, 80, { rows: 8 }), 0xffd23f, PAINT, 0.26);
    // Brim all round, longer in front, and three ribs over the crown.
    const brim = Array.from({ length: 28 }, (_, j) => {
      const az = (j / 28) * Math.PI * 2;
      const f = Math.max(0, Math.cos(az)) ** 2;
      const r = 3.05 + 0.35 + 0.95 * f;
      return [v3(Math.sin(az) * 2.85, 1.02 - 0.05 * f, Math.cos(az) * 2.85), v3(Math.sin(az) * r, 0.72 - 0.1 * f, Math.cos(az) * r), v3(Math.sin(az) * 2.85, 0.6, Math.cos(az) * 2.85)];
    });
    put(loft([0, 1, 2].map((k) => brim.map((b) => b[k])), { flip: false }), 0xf2b92a, PAINT);
    for (const x of [-0.95, 0, 0.95]) put(tube([v3(x, 1.75, 2.45), v3(x, 2.85, 1.15), v3(x, 3.12, -0.1), v3(x, 2.8, -1.4), v3(x, 1.8, -2.5)], 0.26, 12, 6, { squash: 0.8 }), 0xffe27a, PAINT);
    put(ball(0.55, 10, 6, [1, 1, 0.4]).translate(0, 1.6, 2.72), 0x2f6fd0, PAINT);
  } else if (style.headgear === 'sailor') {
    // White round cap with a navy band and two ribbons behind.
    put(lathe([[2.55, 1], [2.62, 1.15], [2.62, 1.95], [2.7, 2.05]], 26), 0x1f3566, SATIN);
    put(lathe(smooth([[2.62, 1.95], [3.3, 2.5], [3.3, 2.95], [2.4, 3.3], [0, 3.35]], 14), 26, 70), 0xf7f3ea, SATIN, 0.26);
    put(ball(0.45, 10, 6, [1, 1, 0.4]).translate(0, 1.55, 2.6), 0xffd23f, PAINT);
    for (const s of [-1, 1]) put(tube([[s * 0.3, 1.4, -2.6], [s * 0.7, 0, -3], [s * 0.6, -1.8, -3.2]], 0.3, 6, 6, { squash: 0.25 }), 0x1f3566);
  } else if (style.headgear === 'cap') {
    // Baseball cap: crown with its button, a curved peak and a badge.
    put(shell(3, 58, 74, 84, { rows: 8 }), 0x24365e, SATIN, 0.26);
    put(ball(0.32, 8, 6).translate(0, 3.12, 0), 0xfbf6ea);
    const rim = (out: number, y: number) =>
      Array.from({ length: 13 }, (_, j) => {
        const a = (j / 12 - 0.5) * 2;
        return out ? v3(a * 2.15, 1.05 - a * a * 0.75 + y, 4.75 - a * a * 1.9) : v3(a * 2.3, 1.36 - a * a * 0.5 + y, 2.5 - a * a * 1.3);
      });
    put(loft([rim(0, 0.12), rim(1, 0.12), rim(1, -0.12), rim(0, -0.12), rim(0, 0.12)], { closed: false }), 0xf0642d, SATIN, 0.2);
    put(ball(0.62, 12, 6, [1.1, 0.8, 0.3]).translate(0, 1.95, 2.62), 0xfbf6ea);
  }
}

function buildHead(style: PersonStyle): THREE.Group {
  const head = new THREE.Group();
  const { skin } = style;
  const blush = new THREE.Color(mix(skin, 0xff6a55, 0.42));
  const base = new THREE.Color(skin);
  const face = new THREE.SphereGeometry(2.6, 28, 20);
  const pos = face.attributes.position as THREE.BufferAttribute;
  const v = v3(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    shapeHead(v.fromBufferAttribute(pos, i));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  face.computeVertexNormals();
  shade(face, (p, _n, out) => {
    out.copy(base);
    const cheek = Math.exp(-(((Math.abs(p.x) - 1.65) / 0.62) ** 2 + ((p.y + 0.62) / 0.5) ** 2)) * (p.z > 0 ? 1 : 0);
    out.lerp(blush, 0.75 * cheek);
    if (style.beard && style.hair !== null) {
      const chin = ease(-0.45, -0.95, p.y - 0.28 * Math.abs(p.x)) * (p.z > -0.4 ? 1 : 0) * (p.y > -0.1 ? 0 : 1);
      out.lerp(new THREE.Color(style.hair), 0.85 * chin);
    }
  });
  head.add(ink(part(face, 0xffffff), 0.25));

  const bits: THREE.BufferGeometry[] = [];
  const brow = style.hair ?? 0x4a3020;
  const iris = style.eyes ?? 0x6a4526;
  const disc = (r: number, x: number, y: number, z: number, d: number, sy = 1) => ball(r, 12, 8, [1, sy, d]).rotateY(Math.sin(x) * 0.36).translate(x, y, z);
  for (const s of [-1, 1]) {
    const x = s * 0.98;
    bits.push(T(disc(0.74, x, 0.3, 2.12, 0.62, 1.2), 0xffffff, { gloss: 0.25 }));
    bits.push(T(disc(0.46, x - s * 0.04, 0.27, 2.41, 0.5, 1.12), iris));
    bits.push(T(disc(0.28, x - s * 0.05, 0.27, 2.55, 0.45, 1.1), 0x14121c));
    bits.push(T(ball(0.13, 6, 5).translate(x + 0.16, 0.5, 2.66), 0xffffff, { glow: 0.6 }));
    // Upper lid with lashes, and a raised brow.
    const lid = Array.from({ length: 6 }, (_, k) => {
      const a = Math.PI * (0.06 + 0.88 * (k / 5));
      return v3(x + Math.cos(a) * 0.8, 0.36 + Math.sin(a) * 0.84, 2.36 - 0.18 * Math.abs(Math.cos(a)) - (Math.cos(a) * s > 0 ? 0.16 : 0));
    });
    bits.push(T(tube(lid, 0.13, 9, 5), mix(brow, 0x14121c, 0.6)));
    const lift = style.shout ? 0.28 : 0;
    bits.push(T(tube([[s * 0.35, 1.38 + lift * 1.5, 2.46], [x, 1.66 + lift, 2.3], [s * 1.75, 1.3 + lift, 1.86]], (t) => 0.2 * (1 - 0.6 * t), 7, 6), mix(brow, 0x14121c, 0.2)));
    // Ear with its fold.
    bits.push(T(ball(0.68, 10, 8, [0.45, 1, 0.8]).rotateY(s * 0.4).translate(s * 2.62, 0.02, 0.05), skin));
    bits.push(T(ball(0.38, 8, 6, [0.4, 1, 0.75]).rotateY(s * 0.4).translate(s * 2.86, 0.02, 0.16), mix(skin, 0xb5533a, 0.35)));
  }
  bits.push(T(ball(0.42, 12, 8, [1.02, 0.86, 1.05]).translate(0, -0.42, 2.66), mix(skin, 0xff6a55, 0.18)));
  if (style.shout) {
    // Open mouth: lips, dark inside, upper teeth and tongue.
    const lips = Array.from({ length: 10 }, (_, k) => {
      const a = (k / 10) * Math.PI * 2;
      return v3(Math.cos(a) * 0.72, -1.38 + Math.sin(a) * (Math.sin(a) > 0 ? 0.36 : 0.62), 2.3 - 0.12 * Math.abs(Math.cos(a)) - (Math.sin(a) < 0 ? 0.2 : 0));
    });
    bits.push(T(ball(0.7, 12, 8, [1, 0.72, 0.42]).translate(0, -1.46, 2.06), 0x5a1420));
    bits.push(T(tube(lips, 0.1, 18, 5, { closed: true }), mix(skin, 0xa03030, 0.45)));
    bits.push(T(block(0.95, 0.24, 0.2, 0.08).translate(0, -1.14, 2.3), 0xffffff));
    bits.push(T(ball(0.42, 10, 6, [1, 0.5, 0.5]).translate(0, -1.82, 2.14), 0xe8686a));
  } else {
    bits.push(T(tube([[-0.8, -1.12, 2.24], [-0.4, -1.42, 2.38], [0, -1.5, 2.4], [0.4, -1.42, 2.38], [0.8, -1.12, 2.24]], 0.11, 10, 5), mix(skin, 0x7a2020, 0.75)));
  }
  if (style.moustache) for (const s of [-1, 1]) bits.push(T(tube([[0, -0.86, 2.62], [s * 0.6, -0.92, 2.6], [s * 1.2, -1.12, 2.3], [s * 1.62, -0.86, 1.98]], (t) => 0.38 * (1 - 0.75 * t) + 0.04, 9, 7), brow));
  head.add(part(join(bits), 0xffffff));
  if (style.hair !== null) head.add(ink(part(join(hairOf(style)), 0xffffff, { gloss: 0.1 }), 0.24));
  headgear(style, head);
  return head;
}

/** Hand under the wrist at the origin: palm, four fingers slightly curled, thumb forward. */
function hand(side: number, color: number): THREE.BufferGeometry {
  const list = [ball(0.72, 10, 8, [0.62, 0.95, 0.95]).translate(0, -0.55, 0)];
  for (let k = 0; k < 4; k++) {
    const z = (k - 1.5) * 0.36;
    const l = [0.85, 1, 0.95, 0.75][k];
    list.push(tube([[0, -0.9, z], [side * -0.06, -0.9 - l * 0.55, z * 1.08], [side * -0.28, -0.9 - l, z * 1.02]], 0.2, 4, 6));
  }
  list.push(tube([[0, -0.35, 0.5], [side * -0.12, -0.7, 0.92], [side * -0.2, -1.12, 1.02]], 0.22, 4, 6));
  return T(join(list), color);
}

function shoe(style: PersonStyle): THREE.BufferGeometry {
  const y = -HALF_LEG - 0.4;
  const outline = (k: number, w: number, d0: number, d1: number, h: number) =>
    Array.from({ length: 16 }, (_, j) => {
      const a = (j / 16) * Math.PI * 2;
      const c = Math.cos(a);
      return v3(Math.sin(a) * w * (c > 0 ? 1.06 : 0.9), h + k * Math.max(0, c), c > 0 ? c * d1 : c * d0);
    });
  const boot = !!style.suit;
  const c = style.shoes;
  const list = [
    // Sole, then the upper closing over the foot up to the ankle.
    T(loft([outline(0, 0.9, 1.05, 2.2, y), outline(0, 1.05, 1.18, 2.36, y + 0.08), outline(0, 1.05, 1.18, 2.36, y + 0.42), outline(0, 0.95, 1.1, 2.2, y + 0.46)], { caps: true, flip: true }), boot ? 0x15161c : 0xffffff),
    T(loft([outline(0, 0.98, 1.1, 2.24, y + 0.42), outline(-0.1, 0.98, 1.1, 2.1, y + 0.9), outline(-0.12, 0.88, 1.02, 1.3, y + 1.35), outline(0, 0.78, 0.95, 0.72, y + 1.75), outline(0, boot ? 1.12 : 0.86, boot ? 1.14 : 1, boot ? 1.1 : 0.8, y + (boot ? 2.1 : 1.95)), outline(0, 0.62, 0.8, 0.55, y + (boot ? 2.2 : 2))], { caps: true, flip: true }), c, SATIN),
  ];
  for (let k = 0; k < 3; k++) list.push(T(tube([[-0.42, y + 1.2 + k * 0.24, 1.42 - k * 0.3], [0, y + 1.34 + k * 0.24, 1.5 - k * 0.3], [0.42, y + 1.2 + k * 0.24, 1.42 - k * 0.3]], 0.085, 4, 4), boot ? 0x6b7180 : 0x9aa7c0));
  if (!boot) {
    list.push(T(lathe([[0.88, y + 1.9], [0.9, y + 2.35], [0.8, y + 2.5]], 12), 0xffffff));
    for (const s of [-1, 1]) list.push(T(tube([[s * 0.94, y + 0.55, -0.1], [s * 1, y + 0.95, 0.6], [s * 0.86, y + 1.2, 1]], 0.13, 5, 4, { squash: 0.5 }), style.top));
  }
  return join(list);
}

export function buildPerson(style: PersonStyle): Person {
  const root = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  const knees: THREE.Object3D[] = [];
  const suit = !!style.suit;
  const cloth = suit ? style.top : (style.dungarees ?? style.bottom);
  /** Trousers down to the boots. */
  const long = suit || style.dungarees !== undefined;
  const band = 0xe4e9ef;
  const line = 0.24;
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 1.22, HIP, 0);
    if (long) hip.add(ink(part(limb([[1.24, 0.2], [1.18, 1.4], [1.02, 2.6], [1, HALF_LEG]]), cloth, CLOTH), line));
    else {
      hip.add(ink(part(sleeve([[1.28, 0.2], [1.3, 1.3], [1.36, 2.3]]), cloth, CLOTH), line));
      hip.add(part(limb([[0.9, 0], [0.86, 1.8], [0.8, HALF_LEG]]), style.skin, SKIN));
    }
    const knee = new THREE.Group();
    knee.position.y = -HALF_LEG;
    const shin: [number, number][] = long ? [[1.02, 0], [1.02, 1], [0.94, 2], [0.86, 2.6]] : [[0.8, 0], [0.86, 0.9], [0.68, 2], [0.62, 2.7]];
    knee.add(ink(part(limb(shin), long ? cloth : style.skin, long ? CLOTH : SKIN), line));
    const extra = [shoe(style)];
    if (suit) {
      extra.push(T(ball(0.7, 10, 8, [1, 1.1, 0.5]).translate(0, 0, 0.82), mix(cloth, 0x1d1a2b, 0.45)));
      if (style.harness) extra.push(T(lathe([[1.02, -1.55], [1.06, -1.5], [1.04, -1.05], [1.0, -1]], 14), band, { gloss: 0.3 }));
    }
    knee.add(part(join(extra), 0xffffff));
    hip.add(knee);
    root.add(hip);
    legs.push(hip);
    knees.push(knee);
  }

  // Trunk: seat, waist, chest and shoulders in one shape, the shirt hanging over the shorts.
  root.add(ink(part(trunk([[HIP - 0.95, 1.3, 1.1], [HIP - 0.5, 2.3, 1.6], [HIP + 0.4, 2.42, 1.68], [HIP + 1.3, 2.25, 1.55]]), style.bottom === style.top || long ? cloth : style.bottom, CLOTH), line));
  const y = HIP;
  const shirt = trunk([[y + 0.7, 2.38, 1.66], [y + 0.9, 2.46, 1.74], [y + 1.9, 2.26, 1.62], [y + 3.2, 2.42, 1.7, 0.05], [y + 4.4, 2.62, 1.66, 0.04], [y + 5.2, 2.5, 1.45], [y + 5.8, 1.75, 1.1], [y + 6.15, 0.95, 0.85]], 22);
  if (style.stripe !== undefined) shade(shirt, (_p, _n, out) => out.set(style.top));
  root.add(ink(part(shirt, style.stripe !== undefined ? 0xffffff : style.top, CLOTH), line));
  const kit: THREE.BufferGeometry[] = [];
  kit.push(T(limb([[0.8, 0], [0.86, 1]]).translate(0, y + 6.7, 0), style.skin));
  const hoopAt = (h: number, w: number, d: number, r: number, squash = 0.45) => {
    const pts = Array.from({ length: 14 }, (_, j) => {
      const a = (j / 14) * Math.PI * 2;
      return v3(Math.sin(a) * w, h, Math.cos(a) * d);
    });
    return tube(pts, r, 24, 6, { closed: true, squash });
  };
  if (style.stripe !== undefined) for (const h of [2.9, 3.65]) kit.push(T(trunk([[y + h, 2.4 + (h - 2.9) * 0.16, 1.72, 0.05], [y + h + 0.42, 2.48 + (h - 2.9) * 0.16, 1.73, 0.05]], 22), style.stripe));
  if (!suit) {
    kit.push(T(hoopAt(y + 6, 1.18, 0.98, 0.24, 0.8), mix(style.top, 0xffffff, 0.4)));
    // Belt loop line, pockets on the shorts, a print on the shirt.
    kit.push(T(hoopAt(y + 0.72, 2.42, 1.7, 0.16, 0.6), mix(style.top, 0x1d1a2b, 0.35)));
  }
  if (style.dungarees !== undefined) {
    const c = style.dungarees;
    // Up over the waist, a bib with its pocket and a spanner in it, braces crossed behind.
    kit.push(T(trunk([[y + 0.2, 2.56, 1.82], [y + 1.2, 2.5, 1.8], [y + 1.9, 2.4, 1.72]], 22), c, CLOTH));
    kit.push(T(block(3.1, 3, 0.4, 0.2).rotateX(-0.03).translate(0, y + 3.2, 1.72), c, CLOTH));
    kit.push(T(block(1.7, 1.2, 0.3, 0.14).translate(0, y + 3.3, 1.98), mix(c, 0x14121c, 0.22), CLOTH));
    kit.push(T(block(0.4, 1.7, 0.2, 0.08).translate(0.35, y + 4.2, 2.02), 0xc3c9d2, METAL), T(torus(0.36, 0.15, 10, 5).translate(0.35, y + 5.15, 2.02), 0xc3c9d2, METAL));
    for (const s of [-1, 1]) {
      kit.push(T(tube([[s * 1.3, y + 4.4, 1.9], [s * 1.4, y + 5.4, 1.55], [s * 1.35, y + 5.95, 0.1], [s * 1, y + 4.9, -1.62], [s * -0.7, y + 1.8, -1.78]], 0.36, 18, 6, { squash: 0.4 }), c, CLOTH));
      kit.push(T(ball(0.3, 8, 6, [1, 1, 0.5]).translate(s * 1.3, y + 4.4, 2.05), 0xffd23f, CHROME));
    }
  }
  if (style.over === 'collar') {
    const flap = trunk([[y + 4.1, 2.35, 0.35, -1.55], [y + 5, 2.4, 0.4, -1.3], [y + 5.9, 1.5, 0.5, -0.8]], 14);
    kit.push(T(flap, 0xf7f3ea));
    for (const s of [-1, 1]) kit.push(T(tube([[s * 1.3, y + 5.85, 0.2], [s * 1.1, y + 5.2, 1.4], [0, y + 3.9, 1.82]], 0.34, 8, 6, { squash: 0.4 }), 0xf7f3ea));
    kit.push(T(tube([[0, y + 4, 1.8], [-0.35, y + 3.1, 2], [-0.4, y + 2.4, 1.9]], 0.3, 6, 6, { squash: 0.5 }), 0xd8262b));
    kit.push(T(ball(0.36, 8, 6).translate(0, y + 3.95, 1.9), 0xd8262b));
  }
  if (style.over === 'hivis') {
    // Open waistcoat with silver bands.
    const vest = trunk([[y + 1.1, 2.62, 1.86], [y + 2.6, 2.56, 1.86], [y + 4.4, 2.78, 1.84, 0.04], [y + 5.35, 2.5, 1.6], [y + 5.9, 1.6, 1.15]], 22);
    root.add(ink(part(vest, 0xc8f03c, { gloss: 0.05, tex: 'cloth' }), 0.2));
    for (const h of [1.9, 3.3]) kit.push(T(trunk([[y + h, 2.68, 1.94, 0.02], [y + h + 0.5, 2.7, 1.95, 0.02]], 22), band, { gloss: 0.35 }));
    kit.push(T(block(0.22, 4.4, 0.2, 0.08).translate(0, y + 3.3, 1.96), 0x5a6a20));
    for (const s of [-1, 1]) kit.push(T(tube([[s * 1.3, y + 3.8, 1.92], [s * 1.35, y + 5.2, 1.6], [s * 1.2, y + 5.95, 0]], 0.32, 8, 6, { squash: 0.35 }), band, { gloss: 0.35 }));
  }
  if (suit) {
    kit.push(T(hoopAt(y + 6, 1.15, 0.98, 0.34, 0.9), mix(style.top, 0x1d1a2b, 0.2), CLOTH));
    kit.push(T(block(0.2, 4.2, 0.2, 0.08).translate(0, y + 3.4, 1.74), 0x6b7180, METAL));
    kit.push(T(block(1.3, 1.1, 0.3, 0.12).translate(-1.25, y + 4.3, 1.62), mix(style.top, 0x1d1a2b, 0.25), CLOTH));
    kit.push(T(block(1, 0.55, 0.3, 0.1).translate(1.2, y + 4.7, 1.6), style.harness ? 0xf7f3ea : 0x4a5160));
    kit.push(T(hoopAt(y + 1.1, 2.4, 1.7, 0.42, 0.45), style.harness ?? 0x3a3f4c));
  }
  if (suit && !style.harness) {
    // Soldier: plate carrier, pouches and a pack.
    kit.push(T(block(3.6, 3, 1, 0.4).translate(0, y + 3.5, 1.5), 0x3a3f4c));
    for (const x of [-1.2, 0, 1.2]) kit.push(T(block(1, 1.4, 0.8, 0.25).translate(x, y + 2, 2), 0x4a5160));
    kit.push(T(block(3.8, 4.2, 1.8, 0.6).translate(0, y + 3.7, -2.2), 0x3a3f4c));
  }
  if (style.harness) {
    const h = style.harness;
    kit.push(T(trunk([[y + 2.2, 2.4, 1.74, 0.02], [y + 2.75, 2.46, 1.76, 0.03]], 22), band, { gloss: 0.35 }));
    for (const s of [-1, 1]) {
      // Shoulder straps front and back, leg loops, buckles.
      kit.push(T(tube([[s * 1.1, y + 1.1, 1.75], [s * 1.25, y + 3.4, 1.86], [s * 1.35, y + 5, 1.6], [s * 1.4, y + 5.75, 0.2], [s * 1.3, y + 5, -1.6], [s * 0.6, y + 3.2, -1.8], [s * 1, y + 1.1, -1.72]], 0.34, 20, 6, { squash: 0.4 }), h, SATIN));
      kit.push(T(block(0.8, 0.6, 0.3, 0.1).translate(s * 1.25, y + 3.9, 1.98), 0x9aa1ad, CHROME));
      const loop = Array.from({ length: 10 }, (_, j) => {
        const a = (j / 10) * Math.PI * 2;
        return v3(s * 1.22 + Math.sin(a) * 1.34, y - 0.6 - Math.sin(a) * s * 0.3, Math.cos(a) * 1.36);
      });
      kit.push(T(tube(loop, 0.28, 16, 6, { closed: true, squash: 0.45 }), h, SATIN));
    }
    // Chest ring with the hook the cable clips to, radio on the belt.
    kit.push(T(torus(0.55, 0.15, 16, 6).translate(0, y + 3.1, 2.05), 0xd5dae2, CHROME));
    kit.push(T(block(2.4, 0.5, 0.3, 0.1).translate(0, y + 3.7, 1.92), h, SATIN));
    kit.push(T(block(1.1, 1.6, 0.8, 0.2).translate(1.5, y + 1.2, 1.75), 0x23252c));
    kit.push(T(tube([[1.9, y + 1.9, 1.7], [1.95, y + 3.1, 1.7]], 0.1, 3, 5), 0x23252c));
  }
  root.add(part(join(kit), 0xffffff));

  const head = buildHead(style);
  head.position.set(0, y + 8.7, 0);
  root.add(head);

  // Arms.
  const arms: THREE.Object3D[] = [];
  const elbows: THREE.Object3D[] = [];
  const glove = style.harness || suit ? 0x2a2d38 : style.skin;
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 2.72, y + 5.0, 0);
    if (suit) shoulder.add(ink(part(limb([[1.0, 0.1], [0.92, 1.2], [0.8, 2.6]]), style.top, CLOTH), line));
    else {
      shoulder.add(ink(part(sleeve([[1.02, 0.1], [1, 0.9], [1.02, 1.5]]), style.top, CLOTH), line));
      shoulder.add(ink(part(limb([[0.7, 0], [0.72, 1.4], [0.62, 2.6]]), style.skin, SKIN), line));
    }
    const elbow = new THREE.Group();
    elbow.position.y = -2.6;
    elbow.add(ink(part(limb(suit ? [[0.8, 0], [0.78, 1], [0.68, 2.1]] : [[0.62, 0], [0.64, 0.7], [0.48, 2.1]]), suit ? style.top : style.skin, suit ? CLOTH : SKIN), line));
    const tip = [hand(s, glove).translate(0, -2.1, 0)];
    if (suit) tip.push(T(lathe([[0.86, -2.35], [0.9, -2.25], [0.84, -1.75], [0.7, -1.7]], 12), glove));
    if (style.harness) tip.push(T(lathe([[0.82, -1.3], [0.86, -1.25], [0.88, -0.85], [0.84, -0.8]], 12), band, { gloss: 0.35 }));
    else if (!suit && s < 0) tip.push(T(lathe([[0.56, -1.9], [0.62, -1.85], [0.62, -1.55], [0.56, -1.5]], 12), 0x2a2d38), T(ball(0.4, 8, 6, [0.5, 1, 1]).translate(s * 0.55, -1.7, 0), 0xe4e9ef, CHROME));
    elbow.add(ink(part(join(tip), 0xffffff), 0.18));
    shoulder.add(elbow);
    root.add(shoulder);
    arms.push(shoulder);
    elbows.push(elbow);
  }

  // One mesh per limb instead of a hundred-odd parts: people are small on screen.
  finish(root, { joints: [...arms, ...elbows, ...legs, ...knees, head], shade: 0.42, cell: 0.42 });
  return { root, arms, elbows, legs, knees, head, reach: 17 };
}

/** Who waits to be rescued: as many as the fullest level needs, so that nobody is there twice. */
const CROWDS = { islander: ISLANDERS, rig: RIG_CREW, sailor: SAILORS } as const;
export type Role = keyof typeof CROWDS;

/** Who hangs on the ladder of the yellow helicopter. */
const RIDER: FigureName = 'anna';

/**
 * Who each survivor of a level is. Rig crews wear overalls and level 8 has
 * sailors; everybody else is on holiday. Another islander begins in each level.
 * In the archipelago the rig's crew comes after the islanders, last in the list.
 */
export function whoWaits(level: LevelDef, survivors: readonly { carrier?: number }[]): { role: Role; look: FigureName }[] {
  const rider = survivors.some((s) => s.carrier !== undefined);
  const role: Role = level.sea ? 'sailor' : level.oilRigStageX !== undefined ? 'rig' : 'islander';
  const crowd = (CROWDS[role] as readonly FigureName[]).filter((n) => !rider || n !== RIDER);
  if (level.isles) return survivors.map((_, i) => (i < ISLANDERS.length ? { role: 'islander', look: ISLANDERS[i] } : { role: 'rig', look: RIG_CREW[(i - ISLANDERS.length) % RIG_CREW.length] }));
  let next = role === 'islander' ? level.number * 2 : 0;
  return survivors.map((s) => (s.carrier !== undefined ? { role: 'islander', look: RIDER } : { role, look: crowd[next++ % crowd.length] }));
}

const HAIRS = [0x5a3a22, 0x1d1a2b, 0xe0b04a];
const SKINS = [0xf2c29a, 0xc98b5e, 0xf6d2b0];
const SHIRTS = { islander: [0xffd23f, 0x3fb88a, 0xe8262b], rig: [0xf28c28, 0xf28c28, 0xf0b429], sailor: [0x1f3f8f, 0x27408a, 0x1f3f8f] };

/** Someone put together in code, until the figure is loaded: shouting for help. */
function standIn(i: number, role: Role): Person {
  const k = i % 3;
  const style: PersonStyle = { skin: SKINS[k], top: SHIRTS[role][k], bottom: 0x2f4fa8, shoes: 0xf7f3ea, hair: HAIRS[k], shout: true };
  style.hairStyle = (['short', 'curly', 'ponytail'] as const)[k];
  style.eyes = [0x4a8a4a, 0x4a2f1a, 0x3f8fd0][k];
  if (role === 'rig') Object.assign(style, { headgear: 'hardhat', over: 'hivis', bottom: 0x35507a, shoes: 0x6b4a2a });
  else if (role === 'sailor') Object.assign(style, { headgear: 'sailor', over: 'collar', bottom: 0xf7f3ea, shoes: 0x2a2d38 });
  else if (k < 2) style.stripe = 0xfbf6ea;
  return buildPerson(style);
}

/** A survivor waiting for rescue (Survivor.ls). Feet at y = 0. */
export function buildSurvivor(name: FigureName, role: Role): Person {
  return someone(name, () => standIn((CROWDS[role] as readonly FigureName[]).indexOf(name), role));
}

/** How far the cable passes before the winch man's middle, and a rope before whoever hangs on it. */
export const CABLE = 2.5;

/**
 * The winch man (CableGuy.ls): orange flight suit with reflective bands and a
 * yellow harness, white helmet, both hands on the cable. Origin at his centre,
 * 5 px above his feet as in the sim; the cable begins 12 px above that.
 */
export function buildWinchMan(): { root: THREE.Group; legs: THREE.Object3D[] } {
  const root = new THREE.Group();
  const p = someone(
    'winchman',
    () => buildPerson({ skin: 0xf2c29a, top: 0xf0642d, bottom: 0xf0642d, shoes: 0x2a2d38, hair: null, headgear: 'flight', suit: true, harness: 0xffd23f, eyes: 0x3f7fb0 }),
    (q) => {
      q.arms[0].rotation.z = -(Math.PI - 0.35);
      q.arms[1].rotation.z = Math.PI - 0.35;
      for (const e of q.elbows) e.rotation.x = -0.4;
      if (!isFigure(q)) return;
      // One hand above the other on the cable, which runs before the face down to the ring on the chest.
      hold(q, 0, v3(0, 16.5, CABLE), v3(-1, -0.5, 0));
      hold(q, 1, v3(0, 17.4, CABLE), v3(1, -0.5, 0));
      q.root.add(part(tube([[0, 17, CABLE], [0, 14, CABLE], [0, 11.6, 1.9]], 0.22, 8, 6), 0x2b2d33));
      q.root.position.z = -CABLE;
    },
  );
  p.root.position.y = -5;
  root.add(p.root);
  // The same object goes on when the figure takes over.
  return { root, get legs() { return p.legs; } };
}

/** Level 8: a soldier in black, helmet and pack. */
export function buildSoldier(): Person {
  return someone('soldier', () => buildPerson({ skin: 0xc98b5e, top: 0x2b2e3a, bottom: 0x2b2e3a, shoes: 0x15161c, hair: null, headgear: 'combat', suit: true }));
}
