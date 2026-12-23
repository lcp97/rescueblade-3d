import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The description at the start of a .glb file. */
function describeGlb(path: string) {
  const raw = readFileSync(new URL(path, import.meta.url));
  expect(raw.toString('latin1', 0, 4)).toBe('glTF');
  expect(raw.readUInt32LE(8)).toBe(raw.length);
  return JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)));
}

describe('mechanic.glb', () => {
  const doc = describeGlb('../../../public/models/mechanic.glb');

  it('has the bones that the workshop moves, unturned but for the raised arms', () => {
    for (const name of ['hips', 'chest', 'head', ...['arm', 'elbow', 'hand', 'leg', 'knee', 'foot'].flatMap((b) => [`${b}0`, `${b}1`])]) {
      const bone = doc.nodes.find((n: { name: string }) => n.name === name);
      expect(bone, name).toBeDefined();
      const [x, y, z] = bone.rotation ?? [0, 0, 0, 1];
      expect(Math.hypot(x, y, name.startsWith('arm') ? 0 : z), name).toBeLessThan(1e-3);
    }
  });

  it('is one light skinned mesh', () => {
    expect(doc.meshes).toHaveLength(1);
    const [p] = doc.meshes[0].primitives;
    expect(Object.keys(p.attributes).sort()).toEqual(['COLOR_0', 'JOINTS_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', 'WEIGHTS_0']);
    expect(doc.accessors[p.indices].count / 3).toBeLessThan(13000);
  });
});
