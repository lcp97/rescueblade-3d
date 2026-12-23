import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../sim/level';
import { missionById } from '../../sim/missions';
import { type CreatureName, creaturesOf } from '../creature';
import { pickLook, SHOALS, WARDROBE } from '../traits';

const file = (name: string) => new URL(`../../../public/models/${name}`, import.meta.url);

/** The description at the start of a .glb file. */
function describeGlb(name: CreatureName) {
  const raw = gunzipSync(readFileSync(file(`${name}.glb.gz`)));
  expect(raw.toString('latin1', 0, 4)).toBe('glTF');
  expect(raw.readUInt32LE(8)).toBe(raw.length);
  return JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)));
}

const twice = (...names: string[]) => names.flatMap((n) => [`${n}0`, `${n}1`]);
/** Bones that animals.ts moves, and the most triangles each may have with all it can wear. */
const EXPECTED: Record<CreatureName, { bones: string[]; triangles: number }> = {
  gull: { bones: ['body', 'head', 'jaw', 'tail', 'legs', ...twice('wing', 'tip')], triangles: 4200 },
  whale: { bones: ['body', 'tail', 'tail1', 'flukes', ...twice('flip', 'eye', 'lid')], triangles: 9000 },
  cow: { bones: ['head', 'tail', 'tuft', ...[0, 1, 2, 3].flatMap((k) => [`leg${k}`, `knee${k}`])], triangles: 7000 },
  marlin: { bones: ['tail', 'tail1', 'fin', ...twice('pec')], triangles: 6000 },
  squid: { bones: ['mantle', ...twice('fin', 'eye', 'lid')], triangles: 8500 },
  tentacle: { bones: Array.from({ length: 24 }, (_, k) => `j${k}`), triangles: 2800 },
  alien: { bones: ['head', ...twice('arm', 'elbow', 'leg', 'knee', 'eye')], triangles: 5200 },
  bodzilla: { bones: ['head', 'jaw', 'tail', 'tail1', 'tail2', 'tail3', ...twice('arm', 'elbow', 'eye', 'lid')], triangles: 16500 },
  reeffish: { bones: [], triangles: 2400 },
  starfish: { bones: [], triangles: 2600 },
};

describe.each(Object.keys(EXPECTED) as CreatureName[])('%s', (name) => {
  const doc = describeGlb(name);

  it('has the bones that the game moves, all unturned', () => {
    for (const n of EXPECTED[name].bones) {
      const bone = doc.nodes.find((o: { name: string }) => o.name === n);
      expect(bone, n).toBeDefined();
      const [x, y, z] = bone.rotation ?? [0, 0, 0, 1];
      expect(Math.hypot(x, y, z), n).toBeLessThan(1e-3);
    }
  });

  it('is light, on one skeleton', () => {
    const triangles = doc.meshes.reduce((sum: number, m: { primitives: { indices: number }[] }) => sum + doc.accessors[m.primitives[0].indices].count / 3, 0);
    expect(triangles).toBeLessThan(EXPECTED[name].triangles);
    const joints = doc.skins.map((s: { joints: number[] }) => s.joints.join());
    expect(new Set(joints).size).toBe(1);
  });

  it('has a mesh for all it can wear and a texture for every coat', () => {
    const meshes = doc.nodes.filter((o: { mesh?: number }) => o.mesh !== undefined).map((o: { name: string }) => o.name);
    for (const [worn] of WARDROBE[name].wears.flat()) expect(meshes).toContain(worn);
    if (name === 'reeffish') expect(meshes).toEqual(expect.arrayContaining([...SHOALS, 'king']));
    else if (name !== 'starfish') expect(meshes).toContain('creature');
    if (name !== 'starfish') for (const [coat] of WARDROBE[name].coats) expect(existsSync(file(`${name}-${coat}.webp`)), coat).toBe(true);
  });
});

describe('looks', () => {
  /** The same numbers every time. */
  const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  it('are drawn from the wardrobe, the rare ones seldom but not never', () => {
    const random = dice(7);
    const coats = new Map<string, number>();
    let captains = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const look = pickLook('gull', random);
      coats.set(look.coat, (coats.get(look.coat) ?? 0) + 1);
      expect(look.wears.length).toBeLessThanOrEqual(1);
      if (look.wears[0] === 'captain') captains++;
      expect(look.scale).toBeGreaterThanOrEqual(WARDROBE.gull.scale[0]);
      expect(look.scale).toBeLessThanOrEqual(WARDROBE.gull.scale[1]);
    }
    expect(coats.get('adult')! / n).toBeCloseTo(0.58, 1);
    for (const rare of ['rose', 'gold']) {
      expect(coats.get(rare)! / n).toBeGreaterThan(0.01);
      expect(coats.get(rare)! / n).toBeLessThan(0.05);
    }
    expect(captains / n).toBeCloseTo(0.02, 1);
  });

  it('may combine things worn in different places', () => {
    expect(pickLook('cow', () => 0)).toEqual({ coat: 'holstein', wears: ['bell', 'daisies'], scale: 1 });
    expect(pickLook('cow', () => 0.999)).toEqual({ coat: 'strawberry', wears: [], scale: 1 });
  });
});

describe('creaturesOf', () => {
  it('names the animals of each level', () => {
    expect(creaturesOf(LEVELS[0])).toEqual(['gull', 'starfish']);
    expect(creaturesOf(missionById('rb8')!)).toEqual(['gull', 'whale']);
    expect(creaturesOf(missionById('b1')!)).toContain('cow');
    expect(creaturesOf(missionById('b2')!)).toContain('alien');
    expect(creaturesOf(missionById('b3')!)).toEqual(expect.arrayContaining(['bodzilla', 'squid', 'tentacle']));
    expect(creaturesOf(missionById('b4')!)).toEqual(['squid', 'tentacle', 'marlin', 'reeffish']);
  });
});
