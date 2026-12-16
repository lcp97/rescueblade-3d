import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeRigid } from './merge';
import { addOutline, shadows, toon } from './toon';

/**
 * Cartoon people, about 17 px tall like the original sprites: big head with
 * eyes, brows, nose, ears and a smile, jointed arms (shoulder and elbow) with
 * hands, jointed legs (hip and knee) with shoes. Feet at y = 0. Arms hang
 * down at rest; rotate the shoulders about z to raise them (left arm +, right
 * arm -), about x to swing them.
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
}

export interface PersonStyle {
  skin: number;
  /** Shirt or suit colour (torso and sleeves). */
  top: number;
  /** Shorts or trousers colour. */
  bottom: number;
  shoes: number;
  /** Hair colour, or null under a helmet. */
  hair: number | null;
  helmet?: boolean;
  /** Long sleeves and trousers (a flight suit). */
  suit?: boolean;
  /** Opens the mouth (shouting for help). */
  shout?: boolean;
}

function m(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toon(color));
  mesh.position.set(x, y, z);
  return mesh;
}

function limb(len: number, r0: number, r1: number, color: number): THREE.Mesh {
  // Tapered capsule from the pivot downwards.
  const g = new THREE.CylinderGeometry(r1, r0, len, 12, 1);
  g.translate(0, -len / 2, 0);
  const mesh = m(g, color);
  mesh.add(m(new THREE.SphereGeometry(r0, 12, 8), color));
  const end = m(new THREE.SphereGeometry(r1, 12, 8), color, 0, -len, 0);
  mesh.add(end);
  return mesh;
}

export function buildPerson(style: PersonStyle): Person {
  const root = new THREE.Group();
  const legLen = 3;
  const hipY = 6.4;
  const legs: THREE.Object3D[] = [];
  const knees: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 1.25, hipY, 0);
    hip.add(limb(legLen, 1.15, 1.0, style.suit ? style.top : style.bottom));
    const knee = new THREE.Group();
    knee.position.y = -legLen;
    knee.add(limb(legLen, 1.0, 0.85, style.suit ? style.top : style.skin));
    // Shoe.
    knee.add(m(new RoundedBoxGeometry(2, 1.3, 3.2, 2, 0.5), style.shoes, 0, -legLen - 0.1, 0.55));
    hip.add(knee);
    root.add(hip);
    legs.push(hip);
    knees.push(knee);
  }
  // Hips / shorts.
  root.add(m(new RoundedBoxGeometry(4.6, 2.4, 3, 2, 0.9), style.bottom, 0, hipY + 0.5, 0));
  // Torso: slightly tapered, rounded.
  const torso = m(new THREE.CapsuleGeometry(2.2, 2.6, 6, 14), style.top, 0, hipY + 3.3, 0);
  torso.scale.set(1.05, 1, 0.78);
  root.add(torso);
  if (!style.suit) {
    // Collar and a couple of buttons.
    root.add(m(new THREE.TorusGeometry(1.15, 0.35, 6, 14, Math.PI).rotateX(Math.PI / 2 - 0.4), 0xffffff, 0, hipY + 5.5, 0.4));
    for (const y of [hipY + 4.2, hipY + 2.8]) root.add(m(new THREE.SphereGeometry(0.22, 6, 4), 0xffffff, 0, y, 1.72));
  }
  // Neck.
  root.add(m(new THREE.CylinderGeometry(0.75, 0.85, 1, 10), style.skin, 0, hipY + 6.2, 0));

  // Head.
  const head = new THREE.Group();
  head.position.set(0, hipY + 8.6, 0);
  head.add(m(new THREE.SphereGeometry(2.6, 22, 16), style.skin));
  for (const s of [-1, 1]) {
    const eye = m(new THREE.SphereGeometry(0.62, 12, 8), 0xffffff, s * 0.95, 0.35, 2.2);
    eye.scale.set(0.9, 1.15, 0.6);
    head.add(eye);
    head.add(m(new THREE.SphereGeometry(0.34, 10, 6), 0x1d1a2b, s * 0.95, 0.3, 2.55));
    head.add(m(new THREE.SphereGeometry(0.1, 6, 4), 0xffffff, s * 0.95 + 0.12, 0.45, 2.75));
    const brow = m(new THREE.CapsuleGeometry(0.16, 0.8, 3, 6).rotateZ(Math.PI / 2 + s * 0.15), style.hair ?? 0x5a3a22, s * 0.95, 1.25, 2.3);
    head.add(brow);
    head.add(m(new THREE.SphereGeometry(0.55, 10, 8), style.skin, s * 2.55, 0, 0));
  }
  head.add(m(new THREE.SphereGeometry(0.45, 10, 8), style.skin, 0, -0.35, 2.6));
  if (style.shout) {
    const mouth = m(new THREE.SphereGeometry(0.6, 12, 8), 0x7a2020, 0, -1.25, 2.25);
    mouth.scale.set(1, 0.8, 0.5);
    head.add(mouth);
  } else {
    head.add(m(new THREE.TorusGeometry(0.75, 0.13, 6, 12, Math.PI).rotateZ(Math.PI), 0x7a2020, 0, -1.0, 2.35));
  }
  if (style.helmet) {
    const shell = m(new THREE.SphereGeometry(2.95, 22, 12, 0, Math.PI * 2, 0, Math.PI / 1.9), 0xf7f3ea, 0, 0.25, -0.1);
    head.add(shell);
    head.add(m(new THREE.TorusGeometry(2.85, 0.25, 6, 28).rotateX(Math.PI / 2), 0xe8262b, 0, 0.35, -0.1));
    // Visor pushed up, chin strap.
    const visor = m(new THREE.SphereGeometry(3.05, 18, 8, -0.9, 1.8, 0.35, 0.5), 0x2b4f66);
    visor.rotation.y = Math.PI / 2;
    head.add(visor);
    for (const s of [-1, 1]) head.add(m(new THREE.CylinderGeometry(0.15, 0.15, 3, 5), 0x2a2d38, s * 2.4, -1.3, 0.3));
  } else if (style.hair !== null) {
    const hair = m(new THREE.SphereGeometry(2.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), style.hair, 0, 0.3, -0.25);
    hair.scale.set(1, 1, 1.02);
    head.add(hair);
    head.add(m(new THREE.SphereGeometry(1, 10, 8), style.hair, 0.8, 2.2, 1.6));
    head.add(m(new THREE.SphereGeometry(0.9, 10, 8), style.hair, -0.9, 2.1, 1.7));
  }
  root.add(head);

  // Arms.
  const arms: THREE.Object3D[] = [];
  const elbows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 2.75, hipY + 5.1, 0);
    shoulder.add(limb(2.6, 0.85, 0.75, style.top));
    const elbow = new THREE.Group();
    elbow.position.y = -2.6;
    elbow.add(limb(2.3, 0.72, 0.62, style.suit ? style.top : style.skin));
    // Hand with a thumb.
    const hand = m(new THREE.SphereGeometry(0.85, 12, 8), style.suit ? 0x2a2d38 : style.skin, 0, -2.9, 0);
    hand.scale.set(0.9, 1.1, 0.8);
    elbow.add(hand);
    elbow.add(m(new THREE.SphereGeometry(0.35, 8, 6), style.suit ? 0x2a2d38 : style.skin, -s * 0.6, -2.5, 0.5));
    shoulder.add(elbow);
    root.add(shoulder);
    arms.push(shoulder);
    elbows.push(elbow);
  }

  if (style.suit) {
    // Reflective bands, harness and a name patch.
    for (const y of [hipY + 2.2]) {
      const band = m(new THREE.TorusGeometry(2.25, 0.28, 6, 24).rotateX(Math.PI / 2), 0xd8dde4, 0, y, 0);
      band.scale.z = 0.8;
      root.add(band);
    }
    for (const s of [-1, 1]) {
      const strap = m(new THREE.BoxGeometry(0.55, 6, 0.4), 0xffd23f, s * 1, hipY + 3.2, 1.75);
      strap.rotation.z = s * 0.12;
      root.add(strap);
      const back = m(new THREE.BoxGeometry(0.55, 6, 0.4), 0xffd23f, s * 1, hipY + 3.2, -1.75);
      root.add(back);
    }
    root.add(m(new RoundedBoxGeometry(3.6, 1, 0.6, 1, 0.25), 0xffd23f, 0, hipY + 1.2, 1.8));
    root.add(m(new THREE.TorusGeometry(0.6, 0.18, 6, 12), 0xb9bec7, 0, hipY + 6, 1.6));
    root.add(m(new RoundedBoxGeometry(1.4, 0.9, 0.3, 1, 0.15), 0x2a4f8f, -1.1, hipY + 4.6, 1.8));
  }

  addOutline(root, 0.28);
  shadows(root, true, false);
  // One mesh per limb instead of fifty-odd parts: people are small on screen.
  mergeRigid(root, [...arms, ...elbows, ...legs, ...knees, head]);
  return { root, arms, elbows, legs, knees, head };
}
