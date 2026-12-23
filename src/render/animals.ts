import * as THREE from 'three';
import { buildCreature, type Creature } from './creature';
import { buildAlien, buildBodzilla, buildCow, buildMarlin, buildSquidHead, buildWhale, Tentacle, type Alien } from './models';
import { buildSeagull } from './models/coast';
import { toon } from './toon';
import type { Look } from './traits';

/**
 * How the animals and monsters move. Each comes from its Blender model, or, as
 * long as that has not arrived, from the simpler one built in code; whoever
 * uses it need not know which.
 */

const wave = (t: number) => Math.sin(t);

/** Shut for a moment every few seconds: 0 open .. 1 shut. `seed` keeps two of a kind from blinking together. */
export function blink(time: number, seed = 0): number {
  const at = (time + seed * 1.37) % 4.3;
  return at < 0.18 ? Math.sin((at / 0.18) * Math.PI) : 0;
}

/** The caps of the eyes lie back over them and shut by turning forward. */
const LID = -1.9;
const shutLids = (c: Creature, k: number) => c.pair('lid').forEach((l) => (l.rotation.z = LID * k));

// ---------------------------------------------------------------------------
// The seagull

export interface Seagull {
  root: THREE.Object3D;
  /** Beats its wings: angles in radians, up is positive. The tips follow on their own. */
  flap(angle: number, tip?: number): void;
  /** Alive in the air: looks about and steers with its tail. `turn` is the way it circles, -1 or 1. */
  glide(time: number, turn: number): void;
  /** Caught or hit: beak open, legs dangling. */
  dangle(time: number): void;
  limp(): void;
  /** Sits with its wings folded, `open` 0 .. 1 of the way to spreading them, looking `side`ways. */
  perch(open: number, side: number, time: number): void;
}

let spare: ReturnType<typeof buildSeagull> | null = null;

export function newSeagull(look?: Look): Seagull {
  const c = buildCreature('gull', look);
  if (!c) return plainSeagull();
  const wings = c.pair('wing');
  const tips = c.pair('tip');
  const [head, jaw, tail, legs] = ['head', 'jaw', 'tail', 'legs'].map(c.bone);
  const high = wings[0].position.y;
  const flap = (angle: number, tip = 0) => {
    wings.forEach((w, i) => w.rotation.set(i ? -angle : angle, 0, 0));
    tips.forEach((w, i) => w.rotation.set(i ? -tip : tip, 0, 0));
  };
  return {
    root: c.root,
    flap,
    glide(time, turn) {
      head.rotation.set(0.25 * turn, 0.22 * wave(time * 0.9), 0.06 * wave(time * 1.7));
      tail.rotation.set(-0.2 * turn, 0.12 * wave(time * 1.1), 0);
      jaw.rotation.z = 0;
      legs.rotation.z = 0.05 * wave(time * 2.3);
    },
    dangle(time) {
      head.rotation.set(0.3 * wave(time * 19), 0.4 * wave(time * 13), 0.3);
      jaw.rotation.z = -0.35 - 0.25 * wave(time * 21);
      legs.rotation.z = 1.2 + 0.4 * wave(time * 17);
    },
    limp() {
      flap(-1.05, -0.5);
      head.rotation.set(0.2, 0.3, -0.9);
      jaw.rotation.z = -0.4;
      legs.rotation.z = 1.3;
    },
    perch(open, side, time) {
      // Each wing swung back along the body, its front edge turned down over the flank.
      const shut = 1 - open;
      wings.forEach((w, i) => {
        const s = i ? 1 : -1;
        w.rotation.set(-s * 0.5 * open, -s * 1.6 * shut, -0.6 * shut, 'YXZ');
        w.position.y = high - shut;
        w.scale.set(1 - 0.45 * shut, 1, 1 - 0.38 * shut);
        tips[i].rotation.set(0, 0, 0);
      });
      // On its feet, not on its belly.
      c.bone('body').position.y = 3.3;
      legs.rotation.z = 1.45;
      head.rotation.set(0, side, 0.05 * wave(time * 1.3), 'YXZ');
      tail.rotation.z = 0.1 * wave(time * 2.1) * Math.max(0, wave(time * 0.4));
      jaw.rotation.z = open > 0.1 ? -0.45 : 0;
    },
  };
}

function plainSeagull(): Seagull {
  spare ??= buildSeagull();
  // The wings of a copy hang where they do in the original.
  const root = spare.root.clone();
  const all = (o: THREE.Object3D) => {
    const list: THREE.Object3D[] = [];
    o.traverse((n) => list.push(n));
    return list;
  };
  const parts = all(root);
  const from = all(spare.root);
  const wings = spare.wings.map((w) => parts[from.indexOf(w)]);
  const flap = (angle: number) => wings.forEach((w, i) => (w.rotation.x = i ? -angle : angle));
  return { root, flap, glide() {}, dangle() {}, limp: () => flap(1.1), perch: (open) => flap(1.2 - open) };
}

// ---------------------------------------------------------------------------
// The whale

export interface Whale {
  root: THREE.Object3D;
  /** Height of its blowhole. */
  spout: number;
  /** Rolls over when the rotor wash tickles it; radians. */
  roll(angle: number): void;
  live(time: number): void;
}

export function newWhale(look?: Look): Whale {
  const c = buildCreature('whale', look);
  if (!c) {
    const old = buildWhale();
    return { root: old.root, spout: 8, roll: (a) => (old.body.rotation.x = a), live() {} };
  }
  const [body, tail, tail1, flukes] = ['body', 'tail', 'tail1', 'flukes'].map(c.bone);
  const flippers = c.pair('flip');
  const eyes = c.pair('eye');
  let tilt = 0;
  // High enough for its eyes to look out over the water.
  body.position.y = 12;
  return {
    root: c.root,
    spout: 25,
    roll(angle) {
      tilt = angle;
      body.rotation.x = angle;
    },
    live(time) {
      // The beat runs down the tail; the flippers paddle, faster the further it is pushed over.
      const t = time * 0.9;
      body.rotation.z = 0.02 * wave(t + 0.6);
      tail.rotation.z = 0.05 * wave(t);
      tail1.rotation.z = 0.08 * wave(t - 0.7);
      flukes.rotation.z = 0.2 * wave(t - 1.5);
      const hurry = Math.min(1, Math.abs(tilt) * 2);
      flippers.forEach((f, i) => {
        const s = i ? 1 : -1;
        f.rotation.x = s * (0.12 * wave(time * 0.7 + i) + hurry * 0.45 * wave(time * 7 + i));
        f.rotation.y = -s * 0.1 * wave(time * 0.7 + 1);
      });
      eyes.forEach((e) => (e.rotation.y = 0.18 * wave(time * 0.37) * wave(time * 0.83)));
      shutLids(c, Math.max(blink(time * 0.7), hurry * 0.55));
    },
  };
}

// ---------------------------------------------------------------------------
// The cow

export interface Cow {
  root: THREE.Object3D;
  /** Gallops on air. */
  gallop(time: number): void;
}

export function newCow(look?: Look): Cow {
  const c = buildCreature('cow', look);
  if (!c) {
    const old = buildCow();
    return { root: old.root, gallop: (time) => old.legs.forEach((l, k) => (l.rotation.z = Math.sin(time * 9 + k * 1.9) * 0.8)) };
  }
  const legs = [0, 1, 2, 3].map((k) => c.bone(`leg${k}`));
  const knees = [0, 1, 2, 3].map((k) => c.bone(`knee${k}`));
  const [head, tail, tuft] = ['head', 'tail', 'tuft'].map(c.bone);
  return {
    root: c.root,
    gallop(time) {
      legs.forEach((l, k) => {
        const at = time * 9 + k * 1.9;
        l.rotation.z = Math.sin(at) * 0.75;
        // The fore legs bend back at the knee, the hind legs forward at the hock, on the way ahead.
        knees[k].rotation.z = (k < 2 ? -1 : 1) * 0.7 * Math.max(0, Math.cos(at));
      });
      // She looks round at all this without much interest.
      head.rotation.set(0.12 * wave(time * 1.1), 0.45 * wave(time * 0.8), 0.14 * wave(time * 9));
      tail.rotation.set(0.5 * wave(time * 5), 0, -0.9 + 0.3 * wave(time * 6.3));
      tuft.rotation.z = -0.5 + 0.5 * wave(time * 6.3 - 0.9);
    },
  };
}

// ---------------------------------------------------------------------------
// The marlin

export interface Marlin {
  root: THREE.Object3D;
  /** `phase` of the beat of its tail, in radians. */
  swim(phase: number): void;
}

export function newMarlin(look?: Look): Marlin {
  const c = buildCreature('marlin', look);
  if (!c) {
    const old = buildMarlin();
    return {
      root: old.root,
      swim(phase) {
        old.tail.rotation.y = Math.sin(phase) * 0.24;
        old.fin.rotation.y = Math.sin(phase - 0.9) * 0.45;
      },
    };
  }
  const [tail, tail1, fin] = ['tail', 'tail1', 'fin'].map(c.bone);
  const pecs = c.pair('pec');
  return {
    root: c.root,
    swim(phase) {
      tail.rotation.y = Math.sin(phase) * 0.16;
      tail1.rotation.y = Math.sin(phase - 0.6) * 0.24;
      fin.rotation.y = Math.sin(phase - 1.3) * 0.4;
      pecs.forEach((p, i) => (p.rotation.x = (i ? 1 : -1) * 0.18 * Math.sin(phase * 0.31)));
    },
  };
}

// ---------------------------------------------------------------------------
// The squid

export interface SquidHead {
  root: THREE.Object3D;
  /** Breathes and looks up or down, `up` -1 .. 1; `fright` 0 .. 1 widens its eyes. */
  live(time: number, up: number, fright: number): void;
}

export function newSquidHead(look: Look): SquidHead {
  const c = buildCreature('squid', look);
  if (!c) {
    const old = buildSquidHead();
    return {
      root: old.root,
      live(time, up) {
        const breath = Math.sin(time * 1.6) * 0.035;
        old.mantle.scale.set(1 + breath, 1 - breath * 0.6, 1 - breath * 0.6);
        for (const p of old.pupils) p.position.y = 1.2 + (up > 0 ? 3 : 2) * up;
      },
    };
  }
  const mantle = c.bone('mantle');
  const fins = c.pair('fin');
  const eyes = c.pair('eye');
  return {
    root: c.root,
    live(time, up, fright) {
      const breath = Math.sin(time * 1.6) * 0.035;
      mantle.scale.set(1 + breath, 1 - breath * 0.6, 1 - breath * 0.6);
      mantle.rotation.z = 0.04 * Math.sin(time * 0.8);
      fins.forEach((f, i) => (f.rotation.x = (i ? 1 : -1) * (0.28 * Math.sin(time * 2.1) + 0.1 * Math.sin(time * 5.3))));
      eyes.forEach((e, i) => {
        e.rotation.set(0, (i ? 1 : -1) * 0.1 * Math.sin(time * 0.6), 0.32 * up);
        e.scale.setScalar(1 + 0.06 * fright);
      });
      shutLids(c, Math.max(blink(time) * (1 - fright), 0.12 * (1 - fright)));
    },
  };
}

const LENGTH = 130;
const JOINTS = 24;

/** One of its arms: laid along any curve, its suckers on the inner side. */
export interface Arm {
  meshes: THREE.Object3D[];
  /** `points` are few and about evenly spaced; `side` is where the inner side looks at the foot. */
  lay(points: THREE.Vector3[], side: THREE.Vector3): void;
}

export function newArm(look: Look): Arm {
  const c = buildCreature('tentacle', { coat: look.coat, wears: [], scale: 1 });
  if (!c) {
    const skin = toon(0xffffff, { gloss: 0.3, tex: 'skin', painted: true });
    const old = new Tentacle(skin, toon(0xffe6da, { gloss: 0.2 }));
    return { meshes: [old.mesh, old.suckers], lay: (points, side) => old.lay(points, (t) => 8.4 * (1 - t) ** 0.8 + 1.3, side) };
  }
  const joints = Array.from({ length: JOINTS }, (_, k) => c.bone(`j${k}`));
  for (const j of joints) j.matrixAutoUpdate = false;
  // It moves far from where it was modelled.
  c.root.traverse((o) => (o.frustumCulled = false));
  const curve = new THREE.CatmullRomCurve3([], false, 'catmullrom', 0.5);
  const [at, along, inner, across] = Array.from({ length: 4 }, () => new THREE.Vector3());
  return {
    meshes: [c.root],
    lay(points, side) {
      curve.points = points;
      inner.copy(side);
      joints.forEach((j, k) => {
        const u = k / (JOINTS - 1);
        curve.getPoint(u, at);
        // How fast the curve runs here tells how much this piece is stretched.
        const e = 0.01;
        const a = Math.max(0, u - e);
        const b = Math.min(1, u + e);
        curve.getPoint(b, along).sub(curve.getPoint(a, across)).divideScalar((b - a) * LENGTH);
        const pull = along.length() || 1;
        along.divideScalar(pull);
        // Carry the inner side along the curve without twisting.
        inner.addScaledVector(along, -inner.dot(along)).normalize();
        across.crossVectors(along, inner);
        j.matrix.makeBasis(along.multiplyScalar(pull), inner, across).setPosition(at);
        j.matrixWorldNeedsUpdate = true;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// The alien

/** The same handles as the one built in code, and elbows, knees and a blink where it has them. */
export interface Visitor extends Alien {
  bend(elbow: number, knee: number): void;
  live(time: number): void;
}

export function newAlien(look?: Look): Visitor {
  const c = buildCreature('alien', look);
  if (!c) return { ...buildAlien(), bend() {}, live() {} };
  const elbows = c.pair('elbow');
  const knees = c.pair('knee');
  const eyes = c.pair('eye');
  return {
    root: c.root,
    arms: c.pair('arm') as THREE.Group[],
    legs: c.pair('leg') as THREE.Group[],
    head: c.bone('head') as THREE.Group,
    bend(elbow, knee) {
      elbows.forEach((e) => (e.rotation.z = elbow));
      knees.forEach((e) => (e.rotation.z = -knee));
    },
    live(time) {
      const k = 1 - 0.94 * blink(time);
      eyes.forEach((e) => e.scale.set(1, k, 1));
    },
  };
}

// ---------------------------------------------------------------------------
// Bodzilla

export interface Bodzilla {
  root: THREE.Object3D;
  head: THREE.Object3D;
  jaw: THREE.Object3D;
  arms: THREE.Object3D[];
  /** Light of the plates down its back, 0 dark. */
  glow(strength: number): void;
  /** Sways its tail, bends its arms by `grab` and looks at a point `side` and `up` radians off its nose. */
  live(time: number, grab: number, side: number, up: number): void;
  shut(eyes: number): void;
}

/** Hide, belly and the glow of the plates of each of the four, with the coat of the painted model. */
const BEASTS = [
  { coat: 'green', hide: 0x4f9a52, belly: 0xe9dc9a, glow: 0x5fe0ff },
  { coat: 'violet', hide: 0x7a5fb0, belly: 0xf0c9a8, glow: 0xff7ad0 },
  { coat: 'orange', hide: 0xf08a3a, belly: 0xffe6b0, glow: 0xffe04a },
  { coat: 'teal', hide: 0x2f9aa8, belly: 0xe6eebc, glow: 0x8dff7a },
];

const clamp = (v: number, k: number) => Math.max(-k, Math.min(k, v));

export function newBodzilla(index: number, look: Look): Bodzilla {
  const beast = BEASTS[index % BEASTS.length];
  const c = buildCreature('bodzilla', { ...look, coat: beast.coat });
  if (!c) {
    const old = buildBodzilla(beast.hide, beast.belly, beast.glow);
    return {
      root: old.root,
      head: old.head,
      jaw: old.jaw,
      arms: old.arms,
      glow: (k) => (old.plates.emissiveIntensity = k),
      live: (time) => old.tail.rotation.set(0, Math.sin(time * 0.8) * 0.35, Math.sin(time * 1.1) * 0.07),
      shut: (k) => old.lids.forEach((l) => (l.visible = k > 0.5)),
    };
  }
  const plates = c.mesh('plates')!;
  // Lit one beast at a time.
  const material = (plates.material as THREE.MeshToonMaterial).clone();
  material.userData.own = true;
  material.emissive.setHex(beast.glow);
  material.emissiveIntensity = 0;
  plates.material = material;
  const tail = ['tail', 'tail1', 'tail2', 'tail3'].map(c.bone);
  const elbows = c.pair('elbow');
  const eyes = c.pair('eye');
  return {
    root: c.root,
    head: c.bone('head'),
    jaw: c.bone('jaw'),
    arms: c.pair('arm'),
    glow: (k) => (material.emissiveIntensity = k),
    live(time, grab, side, up) {
      tail.forEach((b, k) => b.rotation.set(0, Math.sin(time * 0.8 - k * 0.7) * (0.16 + 0.07 * k), Math.sin(time * 1.1 - k * 0.5) * 0.05));
      elbows.forEach((e, n) => (e.rotation.z = 0.25 * grab + 0.08 * Math.sin(time * 1.7 + n * 2)));
      eyes.forEach((e) => e.rotation.set(0, clamp(-side, 0.45), clamp(up, 0.3)));
    },
    shut: (k) => shutLids(c, k),
  };
}
