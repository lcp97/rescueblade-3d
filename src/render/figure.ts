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
export const ISLANDERS = ['ben', 'kofi', 'anna', 'gus', 'mei', 'angus', 'ida', 'omar', 'lena', 'ravi', 'rosa', 'kai', 'zoe'] as const;
export const RIG_CREW = ['rig1', 'rig2', 'rig3', 'rig4', 'rig5', 'rig6', 'rig7'] as const;
export const SAILORS = ['sailor1', 'captain', 'sailor3', 'sailor2', 'sailor5', 'sailor4'] as const;
export type FigureName = 'mechanic' | 'winchman' | 'soldier' | 'pilot' | (typeof ISLANDERS)[number] | (typeof RIG_CREW)[number] | (typeof SAILORS)[number];

/** The same handles as a Person, so the same animation moves both. */
export interface Figure extends Person {
  /** Wrists, left then right, and the upper body. */
  hands: THREE.Object3D[];
  chest: THREE.Object3D;
}

/** Thickness of the outline: of the mechanic, looked at from close by, and of the small people of the levels. */
const LINE = 0.075;
const SMALL_LINE = 0.1;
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

/** Fetches a gzipped file. Pages does not compress models by itself, and they are half the size this way. */
export async function unpack(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = await res.arrayBuffer();
  const head = new Uint8Array(data, 0, 2);
  // Some servers unpack .gz files on their own.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return data;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function fetchFigure(name: FigureName): Promise<void> {
  const base = `${import.meta.env.BASE_URL}models/${name}`;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const textures = new THREE.TextureLoader();
  const [gltf, map, relief] = await Promise.all([
    unpack(`${base}.glb.gz`).then((data) => new GLTFLoader().parseAsync(data, '')) as Promise<GLTF>,
    textures.loadAsync(`${base}.webp`),
    textures.loadAsync(`${base}-normal.webp`),
  ]);
  for (const t of [map, relief]) {
    t.flipY = false;
    t.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  models.set(name, dress(gltf.scene, new ModelMaterial({ map, normalMap: relief }, { tex: 'none' }), name === 'mechanic' ? LINE : SMALL_LINE));
}

/** Gives the bare mesh the game's material and its outline. */
function dress(root: THREE.Object3D, material: ModelMaterial, line: number): THREE.Object3D {
  let skin: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) skin = o;
  });
  if (!skin) throw new Error('A figure without a skinned mesh');
  const mesh: THREE.SkinnedMesh = skin;
  const geo = mesh.geometry;
  // The people of the levels come in whole thousandths (see shrink() in make-people.py).
  if (geo.attributes.position.array instanceof Int16Array) {
    const whole = geo.attributes.position;
    const pos = new Float32Array(whole.count * 3);
    for (let i = 0; i < whole.count; i++) pos.set([whole.getX(i) / 1000, whole.getY(i) / 1000, whole.getZ(i) / 1000], i * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  }
  // Gloss and outline of each part travel as a vertex colour.
  const look = geo.attributes.color;
  const surf = new Float32Array(geo.attributes.position.count * 4);
  for (let i = 0; i < look.count; i++) surf[i * 4] = look.getX(i);
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  mesh.material = material;
  mesh.castShadow = true;
  const hull = new THREE.SkinnedMesh(outline(geo, line), INK);
  hull.name = 'outline';
  hull.userData.noOutline = true;
  // Wide enough for every pose, so that nothing has to be measured while they move.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 14);
  hull.boundingSphere = mesh.boundingSphere.clone();
  geo.deleteAttribute('color');
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.parent!.add(hull);
  return root;
}

const INK = new THREE.MeshBasicMaterial({ color: 0x2a1c26, side: THREE.BackSide });

/** The mesh pushed out along its normals, welded so that it has no cracks along the texture's seams. */
function outline(geo: THREE.BufferGeometry, width: number): THREE.BufferGeometry {
  const src = new THREE.BufferGeometry();
  for (const k of ['position', 'color', 'skinIndex', 'skinWeight']) src.setAttribute(k, geo.attributes[k].clone());
  src.setIndex(geo.index!.clone());
  const out = mergeVertices(src, 1e-3);
  out.computeVertexNormals();
  const pos = out.attributes.position;
  const nor = out.attributes.normal;
  const line = out.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const t = width * line.getY(i);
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

/** Whether this is a figure, or somebody put together in code who stands in for one. */
export const isFigure = (p: Person): p is Figure => 'hands' in p;

/** Whether a figure is loaded. */
export const hasFigure = (name: FigureName): boolean => models.has(name);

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
  // Straight up from the shoulders, the fingers closed round something.
  root.updateMatrixWorld(true);
  const long = bone('elbow0').position.length() + bone('hand0').position.length();
  const reach = bone('arm0').getWorldPosition(new THREE.Vector3()).y + long + 0.8;
  return { root, reach, arms: pair('arm'), elbows: pair('elbow'), hands: pair('hand'), legs: pair('leg'), knees: pair('knee'), head: bone('head'), chest: bone('chest') };
}

/** Frees the geometry under `root`, but not that of figures: everybody with the same looks shares it. */
export function release(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
    else (o as THREE.Mesh).geometry?.dispose();
  });
}

/** Fetches several figures; resolves when all of them are there, or after `wait` ms in any case. */
export async function loadFigures(names: Iterable<FigureName>, wait = 5000): Promise<void> {
  const all = Promise.allSettled([...new Set(names)].map(loadFigure));
  await Promise.race([all, new Promise((r) => setTimeout(r, wait))]);
}

/**
 * A figure by name. While its files are on the way, `stand` stands in, a person
 * put together in code; the same object then turns into the figure. `pose` is
 * applied to whoever is there.
 */
export function someone(name: FigureName, stand: () => Person, pose: (p: Person) => void = () => {}): Person {
  const figure = buildFigure(name);
  if (figure) {
    pose(figure);
    return figure;
  }
  const person = stand();
  pose(person);
  const old = [...person.root.children];
  loadFigure(name).then(
    () => {
      const { root, ...rest } = buildFigure(name)!;
      for (const o of old) {
        person.root.remove(o);
        release(o);
      }
      person.root.add(...root.children);
      pose(Object.assign(person, rest));
    },
    () => {},
  );
  return person;
}

const tints = new Map<string, ModelMaterial>();

/** Dims the colours of a figure: the crew of the black helicopters. */
export function tintFigure(figure: Person, name: FigureName, color: number): void {
  figure.root.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh) || o.userData.noOutline) return;
    const key = `${name} ${color}`;
    let m = tints.get(key);
    if (!m) {
      m = (o.material as ModelMaterial).clone();
      m.color.set(color);
      tints.set(key, m);
    }
    o.material = m;
  });
}

const v = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
const basis = new THREE.Matrix4();

/** Puts the hand of a figure at a point (in its own coordinates), the elbow pointing towards `pole`. */
export function hold(p: Person, i: number, at: THREE.Vector3, pole: THREE.Vector3): void {
  if (!isFigure(p)) return;
  const { hands } = p;
  const [arm, elbow] = [p.arms[i], p.elbows[i]];
  p.root.updateMatrixWorld(true);
  const [to, up, x, y, z] = v;
  to.copy(at).sub(p.root.worldToLocal(arm.getWorldPosition(x)));
  const a = elbow.position.length();
  // To the middle of the fist.
  const b = hands[i].position.length() + 0.75;
  const d = Math.min(to.length(), (a + b) * 0.999);
  to.normalize();
  const lean = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  up.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  // The upper arm hangs along its own -y; the elbow bends towards +z.
  y.copy(to).multiplyScalar(-Math.cos(lean)).addScaledVector(up, -Math.sin(lean));
  z.copy(to).addScaledVector(y, -to.dot(y)).normalize();
  x.crossVectors(y, z);
  arm.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
  elbow.rotation.set(-(Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1))), 0, 0);
}
