import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { LevelDef } from '../sim/level';
import { unpack } from './figure';
import { ModelMaterial } from './toon';
import { type Look, pickLook, WARDROBE } from './traits';

/**
 * Animals and monsters modelled in Blender (scripts/make-creatures.py): a
 * skinned body, things it may wear as meshes on the same skeleton, one colour
 * texture per coat and one relief for all of them. They are files, fetched
 * before a level that needs them is built; animals.ts brings them to life.
 */
export type CreatureName = 'gull' | 'whale' | 'cow' | 'marlin' | 'reeffish' | 'starfish' | 'squid' | 'tentacle' | 'alien' | 'bodzilla';

/** How each is stored; `size` is a twentieth of its length and sets the width of its outline. */
const FILES: Record<CreatureName, { size: number; textures: 'relief' | 'flat' | 'none' }> = {
  gull: { size: 0.85, textures: 'relief' },
  whale: { size: 7, textures: 'relief' },
  cow: { size: 2, textures: 'relief' },
  marlin: { size: 2.8, textures: 'relief' },
  reeffish: { size: 0.5, textures: 'flat' },
  starfish: { size: 0.4, textures: 'none' },
  squid: { size: 6, textures: 'relief' },
  tentacle: { size: 6, textures: 'relief' },
  alien: { size: 1.45, textures: 'relief' },
  bodzilla: { size: 9, textures: 'relief' },
};
const LINE = 0.075;
const INK = new THREE.MeshBasicMaterial({ color: 0x2a1c26, side: THREE.BackSide });

interface Model {
  scene: THREE.Object3D;
  coats: Map<string, ModelMaterial>;
}

/** One animal in the scene. Its bones rest unturned, with the axes of the game: +x ahead, +y up. */
export interface Creature {
  root: THREE.Group;
  look: Look;
  bone(name: string): THREE.Object3D;
  /** Bones that come in twos, left (-z) then right. */
  pair(name: string): THREE.Object3D[];
  /** The body ('creature') and what it wears, by name. */
  mesh(name: string): THREE.SkinnedMesh | undefined;
}

const models = new Map<CreatureName, Model>();
const loading = new Map<CreatureName, Promise<void>>();

/** Fetches a creature once; a second call waits for the same files. */
export function loadCreature(name: CreatureName): Promise<void> {
  let job = loading.get(name);
  if (!job) {
    job = fetchCreature(name);
    // After a failure (no connection) the next call tries again.
    job.catch(() => loading.delete(name));
    loading.set(name, job);
  }
  return job;
}

/** Waits for creatures, but not for ever: whichever is missing is drawn as its simpler self. */
export async function loadCreatures(names: CreatureName[], patience: number): Promise<void> {
  if (names.every((n) => models.has(n))) return;
  let timer = 0;
  const late = new Promise<void>((done) => (timer = window.setTimeout(done, patience)));
  await Promise.race([Promise.allSettled(names.map(loadCreature)), late]);
  clearTimeout(timer);
}

/** The creatures to be met in a level. */
export function creaturesOf(level: LevelDef): CreatureName[] {
  const list: CreatureName[] = level.underwater ? [] : ['gull'];
  if (!level.underwater && level.theme !== 'snow' && level.theme !== 'volcanic') list.push('starfish');
  if (level.sea) list.push('whale');
  if (level.script === 'tornado') list.push('cow');
  if (level.script === 'aliens') list.push('alien');
  if (level.script === 'monsters') list.push('bodzilla', 'squid', 'tentacle');
  if (level.script === 'submarine') list.push('squid', 'tentacle', 'marlin', 'reeffish');
  return list;
}

async function fetchCreature(name: CreatureName): Promise<void> {
  const base = `${import.meta.env.BASE_URL}models/${name}`;
  const { textures } = FILES[name];
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new THREE.TextureLoader();
  const texture = async (file: string) => {
    const t = await loader.loadAsync(`${base}-${file}.webp`);
    t.flipY = false;
    t.anisotropy = 4;
    return t;
  };
  const names = textures === 'none' ? [] : WARDROBE[name].coats.map(([coat]) => coat);
  const [gltf, normalMap, ...maps] = await Promise.all([
    unpack(`${base}.glb.gz`).then((data) => new GLTFLoader().parseAsync(data, '')) as Promise<GLTF>,
    textures === 'relief' ? texture('normal') : null,
    ...names.map(texture),
  ]);
  const coats = new Map<string, ModelMaterial>();
  names.forEach((coat, i) => {
    maps[i].colorSpace = THREE.SRGBColorSpace;
    coats.set(coat, new ModelMaterial({ map: maps[i], normalMap }, { tex: 'none' }));
  });
  dress(gltf.scene, FILES[name].size, textures === 'none');
  models.set(name, { scene: gltf.scene, coats });
}

/** An attribute as plain numbers: in the file they are packed small, some with gaps between them. */
function floats(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, items = attribute.itemSize): THREE.BufferAttribute {
  const out = new Float32Array(attribute.count * items);
  for (let i = 0; i < attribute.count; i++) for (let k = 0; k < items; k++) out[i * items + k] = attribute.getComponent(i, k);
  return new THREE.BufferAttribute(out, items);
}

/** Gives the bare meshes their gloss and their outlines. `painted` ones carry their colours in the vertices instead. */
function dress(scene: THREE.Object3D, size: number, painted: boolean): void {
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
  });
  if (!meshes.length) throw new Error('A creature without a skinned mesh');
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const look = geo.attributes.color;
    mesh.castShadow = true;
    if (painted) continue;
    // Gloss, outline and glow of each part travel as a vertex colour.
    const surf = new Float32Array(look.count * 4);
    for (let i = 0; i < look.count; i++) surf.set([look.getX(i), look.getZ(i)], i * 4);
    geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
    // Its bounds are those of the resting pose: leave room for the others.
    geo.computeBoundingSphere();
    mesh.boundingSphere = geo.boundingSphere!.clone();
    mesh.boundingSphere.radius *= 1.35;
    const line = outline(geo, LINE * size);
    if (line) {
      const hull = new THREE.SkinnedMesh(line, INK);
      hull.name = `${mesh.name} outline`;
      hull.userData.noOutline = true;
      hull.boundingSphere = mesh.boundingSphere;
      hull.bind(mesh.skeleton, mesh.bindMatrix);
      mesh.parent!.add(hull);
    }
    geo.deleteAttribute('color');
  }
}

/** The mesh pushed out along its normals, welded so that it has no cracks along the texture's seams. */
function outline(geo: THREE.BufferGeometry, width: number): THREE.BufferGeometry | null {
  const line = geo.attributes.color;
  const index = geo.index!;
  const kept: number[] = [];
  // Parts without an outline need no hull.
  for (let i = 0; i < index.count; i += 3) if (line.getY(index.getX(i)) > 0) kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  if (!kept.length) return null;
  const src = new THREE.BufferGeometry();
  src.setAttribute('position', floats(geo.attributes.position));
  src.setAttribute('width', new THREE.BufferAttribute(Float32Array.from({ length: line.count }, (_, i) => line.getY(i)), 1));
  src.setAttribute('skinWeight', floats(geo.attributes.skinWeight));
  src.setAttribute('skinIndex', geo.attributes.skinIndex.clone());
  src.setIndex(kept);
  const out = mergeVertices(src, 1e-3 * width);
  out.computeVertexNormals();
  const { position, normal, width: wide } = out.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = width * wide.getX(i);
    position.setXYZ(i, position.getX(i) + normal.getX(i) * t, position.getY(i) + normal.getY(i) * t, position.getZ(i) + normal.getZ(i) * t);
  }
  out.deleteAttribute('normal');
  out.deleteAttribute('width');
  return out;
}

/** An animal of its own, with a look drawn by lot unless one is given; null while its files are not there. */
export function buildCreature(name: CreatureName, look: Look = pickLook(name)): Creature | null {
  const model = models.get(name);
  if (!model) return null;
  const root = new THREE.Group();
  const body = clone(model.scene);
  const meshes = new Map<string, THREE.SkinnedMesh>();
  const bones = new Map<string, THREE.Object3D>();
  const skins: THREE.SkinnedMesh[] = [];
  body.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) skins.push(o);
    else if (o instanceof THREE.Bone) bones.set(o.name, o);
  });
  // One skeleton moves them all.
  const { skeleton } = skins[0];
  for (const mesh of skins) {
    mesh.skeleton = skeleton;
    const part = mesh.name.replace(' outline', '');
    if (part !== 'creature' && part !== 'plates' && !look.wears.includes(part)) mesh.removeFromParent();
    else if (mesh.name === part) {
      mesh.material = model.coats.get(look.coat) ?? mesh.material;
      meshes.set(part, mesh);
    }
  }
  body.scale.setScalar(look.scale);
  root.add(body);
  const bone = (n: string) => {
    const b = bones.get(n);
    if (!b) throw new Error(`${name} has no bone ${n}`);
    return b;
  };
  return { root, look, bone, pair: (n) => [bone(`${n}0`), bone(`${n}1`)], mesh: (n) => meshes.get(n) };
}

/** One mesh of a creature as a stiff shape, for merging or drawing by the dozen; null while its files are not there. */
export function stiffShape(name: CreatureName, part: string): { geometry: THREE.BufferGeometry; material: ModelMaterial | null } | null {
  const model = models.get(name);
  const mesh = model?.scene.getObjectByName(part) as THREE.SkinnedMesh | undefined;
  if (!model || !mesh) return null;
  const { position, normal, uv, surf, color } = mesh.geometry.attributes;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', floats(position));
  geometry.setAttribute('normal', floats(normal));
  const material = [...model.coats.values()][0] ?? null;
  if (material) {
    geometry.setAttribute('uv', floats(uv));
    geometry.setAttribute('surf', surf.clone());
  } else geometry.setAttribute('color', floats(color, 3));
  geometry.setIndex(mesh.geometry.index!.clone());
  return { geometry, material };
}
