import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FigureName, hold, ISLANDERS, RIG_CREW, SAILORS } from '../figure';
import { type Person, whoIs } from '../people';

const EVERYBODY: FigureName[] = ['mechanic', 'winchman', 'soldier', 'pilot', ...ISLANDERS, ...RIG_CREW, ...SAILORS];
const file = (name: string) => new URL(`../../../public/models/${name}`, import.meta.url);

/** The description at the start of a .glb file. */
function describeGlb(name: FigureName) {
  const raw = gunzipSync(readFileSync(file(`${name}.glb.gz`)));
  expect(raw.toString('latin1', 0, 4)).toBe('glTF');
  expect(raw.readUInt32LE(8)).toBe(raw.length);
  return JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)));
}

describe.each(EVERYBODY)('%s', (name) => {
  const doc = describeGlb(name);

  it('has the bones that the game moves, unturned but for the raised arms', () => {
    for (const bone of ['hips', 'chest', 'head', ...['arm', 'elbow', 'hand', 'leg', 'knee', 'foot'].flatMap((b) => [`${b}0`, `${b}1`])]) {
      const node = doc.nodes.find((n: { name: string }) => n.name === bone);
      expect(node, bone).toBeDefined();
      const [x, y, z] = node.rotation ?? [0, 0, 0, 1];
      expect(Math.hypot(x, y, bone.startsWith('arm') ? 0 : z), bone).toBeLessThan(1e-3);
    }
  });

  it('is one light skinned mesh with its two textures', () => {
    expect(doc.meshes).toHaveLength(1);
    const [p] = doc.meshes[0].primitives;
    expect(Object.keys(p.attributes).sort()).toEqual(['COLOR_0', 'JOINTS_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', 'WEIGHTS_0']);
    // The mechanic is looked at from close by; the others are small and many.
    expect(doc.accessors[p.indices].count / 3).toBeLessThan(name === 'mechanic' ? 13000 : 5500);
    for (const t of ['.webp', '-normal.webp']) expect(existsSync(file(name + t)), name + t).toBe(true);
  });
});

describe('whoIs', () => {
  it('sends everybody once before anyone comes back', () => {
    for (const [role, crowd] of [['islander', ISLANDERS], ['rig', RIG_CREW], ['sailor', SAILORS]] as const) {
      const first = crowd.map((_, i) => whoIs(role, i, 5));
      expect(new Set(first).size).toBe(crowd.length);
      expect(whoIs(role, crowd.length, 5)).toBe(first[0]);
    }
  });
});

describe('hold', () => {
  /** Only the joints: shoulder at (2, 13, 0), upper arm 3, forearm 2.5. */
  function skeleton() {
    const root = new THREE.Group();
    const at = (parent: THREE.Object3D, x: number, y: number) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, 0);
      parent.add(o);
      return o;
    };
    const arms = [at(root, -2, 13), at(root, 2, 13)];
    const elbows = arms.map((a) => at(a, 0, -3));
    const hands = elbows.map((e) => at(e, 0, -2.5));
    return { root, arms, elbows, hands } as unknown as Person & { hands: THREE.Object3D[] };
  }

  it('brings the fist to the point, wherever the person stands', () => {
    const p = skeleton();
    p.root.position.set(40, 7, -12);
    p.root.rotation.set(0.2, 1.1, -0.1);
    for (const at of [new THREE.Vector3(0, 17, 2), new THREE.Vector3(1, 10, 3), new THREE.Vector3(-3, 14, 3)]) {
      hold(p, 1, at, new THREE.Vector3(1, -0.5, 0));
      p.root.updateMatrixWorld(true);
      const fist = p.root.worldToLocal(p.hands[1].localToWorld(new THREE.Vector3(0, -0.75, 0)));
      expect(fist.distanceTo(at)).toBeLessThan(1e-3);
    }
  });

  it('stretches the arm towards what is out of reach', () => {
    const p = skeleton();
    hold(p, 0, new THREE.Vector3(-2, 40, 0), new THREE.Vector3(-1, 0, 0));
    p.root.updateMatrixWorld(true);
    const hand = p.hands[0].getWorldPosition(new THREE.Vector3());
    expect(hand.distanceTo(new THREE.Vector3(-2, 18.5, 0))).toBeLessThan(0.3);
  });
});
