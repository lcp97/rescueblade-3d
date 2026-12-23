import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Person } from './people';
import { ModelMaterial } from './toon';

/**
 * People modelled in Blender (scripts/make-people.py): one skinned mesh with a
 * skeleton, a colour and a relief texture. Unlike the people of people.ts they
 * are files, loaded before they are needed, and bend at the joints instead of
 * being put together from stiff parts.
 */
export type FigureName = 'mechanic';

/** The same handles as a Person, so the same animation moves both. */
export interface Figure extends Person {
  /** Wrists, left then right, and the upper body. */
  hands: THREE.Object3D[];
  chest: THREE.Object3D;
}

const LINE = 0.075;
const models = new Map<FigureName, THREE.Object3D>();
const loading = new Map<FigureName, Promise<void>>();

/** Fetches a figure once; a second call waits for the same files. */
export function loadFigure(name: FigureName): Promise<void> {
  let job = loading.get(name);
  if (!job) {
    job = fetchFigure(name);
    // After a failure (no connection) the next call tries again.
    job.catch(() => loading.delete(name));
    loading.set(name, job);
  }
  return job;
}

async function fetchFigure(name: FigureName): Promise<void> {
  const base = `${import.meta.env.BASE_URL}models/${name}`;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const textures = new THREE.TextureLoader();
  const [gltf, map, relief] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}.glb`) as Promise<GLTF>,
    textures.loadAsync(`${base}.webp`),
    textures.loadAsync(`${base}-normal.webp`),
  ]);
  for (const t of [map, relief]) {
    t.flipY = false;
    t.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  models.set(name, dress(gltf.scene, new ModelMaterial({ map, normalMap: relief }, { tex: 'none' })));
}

/** Gives the bare mesh the game's material and its outline. */
function dress(root: THREE.Object3D, material: ModelMaterial): THREE.Object3D {
  let skin: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) skin = o;
  });
  if (!skin) throw new Error('A figure without a skinned mesh');
  const mesh: THREE.SkinnedMesh = skin;
  const geo = mesh.geometry;
  // Gloss and outline of each part travel as a vertex colour.
  const look = geo.attributes.color;
  const surf = new Float32Array(geo.attributes.position.count * 4);
  for (let i = 0; i < look.count; i++) surf[i * 4] = look.getX(i);
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  mesh.material = material;
  mesh.castShadow = true;
  // Its bounds are those of the resting pose.
  mesh.frustumCulled = false;
  const hull = new THREE.SkinnedMesh(outline(geo), INK);
  hull.name = 'outline';
  hull.userData.noOutline = true;
  hull.frustumCulled = false;
  geo.deleteAttribute('color');
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.parent!.add(hull);
  return root;
}

const INK = new THREE.MeshBasicMaterial({ color: 0x2a1c26, side: THREE.BackSide });

/** The mesh pushed out along its normals, welded so that it has no cracks along the texture's seams. */
function outline(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = new THREE.BufferGeometry();
  for (const k of ['position', 'color', 'skinIndex', 'skinWeight']) src.setAttribute(k, geo.attributes[k].clone());
  src.setIndex(geo.index!.clone());
  const out = mergeVertices(src, 1e-3);
  out.computeVertexNormals();
  const pos = out.attributes.position;
  const nor = out.attributes.normal;
  const line = out.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const t = LINE * line.getY(i);
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * t, pos.getY(i) + nor.getY(i) * t, pos.getZ(i) + nor.getZ(i) * t);
  }
  // Parts without an outline need no hull.
  const idx = out.index!;
  const kept: number[] = [];
  for (let i = 0; i < idx.count; i += 3) if (line.getY(idx.getX(i)) > 0) kept.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  out.setIndex(kept);
  out.deleteAttribute('normal');
  out.deleteAttribute('color');
  return out;
}

/** A person of their own from a loaded figure, standing at ease; null while its files are not there. */
export function buildFigure(name: FigureName): Figure | null {
  const model = models.get(name);
  if (!model) return null;
  const root = new THREE.Group();
  const body = clone(model);
  root.add(body);
  const bone = (n: string) => {
    const b = body.getObjectByName(n);
    if (!b) throw new Error(`${name} has no bone ${n}`);
    return b;
  };
  const pair = (n: string) => [bone(`${n}0`), bone(`${n}1`)];
  // The arms are modelled half raised, to bend well both ways; at zero they hang down.
  pair('arm').forEach((a, i) => a.rotation.set(0, 0, i ? 0.1 : -0.1));
  return { root, arms: pair('arm'), elbows: pair('elbow'), hands: pair('hand'), legs: pair('leg'), knees: pair('knee'), head: bone('head'), chest: bone('chest') };
}
