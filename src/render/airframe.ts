import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { unpack } from './figure';
import { uprightGrain } from './merge';
import { Flat, Outline, P2, Rect, Shell } from './skin';

/**
 * The helicopter as it comes from Blender (scripts/make-copter.py), before any
 * livery: the skin that gets painted, the glass, and the fittings, whose
 * points carry a role (dark metal, accent, screen...) instead of a colour.
 * Every helicopter in the game shares these shapes.
 */
export interface Airframe {
  /** What the liveries paint on, and where each lies in the sheet. */
  hull: Shell;
  cowl: Shell;
  fin: Flat;
  /** The skin: both halves in one, but a cabin door for each side (starboard, port). */
  skin: { hull: THREE.BufferGeometry; cowl: THREE.BufferGeometry; fin: THREE.BufferGeometry; doors: THREE.BufferGeometry[] };
  /** The same pushed out, for the drawn outline. */
  ink: { hull: THREE.BufferGeometry; cowl: THREE.BufferGeometry; fin: THREE.BufferGeometry; doors: THREE.BufferGeometry[] };
  glass: THREE.BufferGeometry;
  doorGlass: THREE.BufferGeometry[];
  /** Fittings by what they move with; `look` holds each point's role and contact shade. */
  body: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  tailRotor: THREE.BufferGeometry;
  skids: THREE.BufferGeometry;
  finParts: THREE.BufferGeometry;
  doorParts: THREE.BufferGeometry[];
  /** Seams and rivets, and contact shade, of the skin. */
  relief: THREE.Texture;
  shade: THREE.Texture;
  /** Side windows in side view, and the panes of the windscreen and the roof in (x, way round). */
  windows: P2[][];
  panes: P2[][];
}

/** Where the painted surfaces lie in a livery's sheet. */
export const HULL_RECT = new Rect(0, 0, 1, 0.5);
export const COWL_RECT = new Rect(0, 0.5, 0.5, 0.25);
export const FIN_RECT = new Rect(0.5, 0.5, 0.5, 0.5);

/** Middle of the shrouded tail rotor. */
export const FIN_AT = new THREE.Vector3(-58, 16, 0);
/** Thickness of the outline. */
const LINE = 0.42;

/** What make-copter.py sends along with the shapes. */
interface Extras {
  /** Points come in whole numbers, this many to a pixel. */
  scale: number;
  surfaces: { hull: Outline; cowl: Outline };
  fin: [number, number, number, number];
  relief: Record<'hull' | 'cowl' | 'fin', [number, number, number, number]>;
  windows: P2[][];
  panes: P2[][];
}

let loaded: Airframe | null = null;
let job: Promise<Airframe> | null = null;

/** The shapes, once loadAirframe() has fetched them. */
export function airframe(): Airframe {
  if (!loaded) throw new Error('The helicopter is not loaded yet');
  return loaded;
}

/** Fetches the helicopter, once. After a failure the next call tries again. */
export function loadAirframe(): Promise<Airframe> {
  if (!job) {
    job = fetchAirframe().then((a) => (loaded = a));
    job.catch(() => (job = null));
  }
  return job;
}

async function fetchAirframe(): Promise<Airframe> {
  const base = `${import.meta.env.BASE_URL}models/copter`;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const textures = new THREE.TextureLoader();
  const [gltf, relief, shade] = await Promise.all([
    unpack(`${base}.glb.gz`).then((data) => new GLTFLoader().parseAsync(data, '')),
    textures.loadAsync(`${base}-relief.webp`),
    textures.loadAsync(`${base}-shade.webp`),
  ]);
  for (const t of [relief, shade]) {
    t.flipY = false;
    t.channel = 1;
    t.anisotropy = 8;
  }
  const x = gltf.scene.userData as Extras;
  const part = (name: string): THREE.BufferGeometry => {
    const m = gltf.scene.getObjectByName(name);
    if (!(m instanceof THREE.Mesh)) throw new Error(`The helicopter has no ${name}`);
    return plain(m.geometry as THREE.BufferGeometry, x.scale);
  };
  const both = (g: THREE.BufferGeometry) => join([g, port(g)]);
  const sided = (g: THREE.BufferGeometry) => [g, port(g)];
  const skin = (name: string, rect: Rect, on: 'hull' | 'cowl' | 'fin') => {
    const g = part(name);
    // From the nose for the round shapes, from the tail for the flat one.
    const halves = [1, -1].map((side) => onSheet(side > 0 ? g : port(g), rect, x.relief[on], side, on !== 'fin'));
    return halves;
  };
  const hull = skin('hull', HULL_RECT, 'hull');
  const doors = skin('door', HULL_RECT, 'hull');
  const cowl = skin('cowl', COWL_RECT, 'cowl');
  const fin = skin('fin', FIN_RECT, 'fin').map((g) => g.translate(-FIN_AT.x, -FIN_AT.y, 0));
  const lined = (g: THREE.BufferGeometry[]) => join(g.map(pushed));
  const glass = part('glass');
  const doorGlass = part('doorglass');
  for (const g of [glass, doorGlass]) g.deleteAttribute('uv');
  const inside = part('inside');
  return {
    hull: new Shell(x.surfaces.hull),
    cowl: new Shell(x.surfaces.cowl),
    fin: new Flat(...x.fin),
    skin: { hull: join(hull), cowl: join(cowl), fin: join(fin), doors },
    ink: { hull: lined(hull), cowl: lined(cowl), fin: lined(fin), doors: doors.map(pushed) },
    glass: both(glass),
    doorGlass: sided(doorGlass),
    body: fitted(join([part('body'), both(inside)])),
    hub: fitted(part('hub')),
    arm: fitted(part('arm')),
    tailRotor: fitted(part('tailrotor')),
    skids: fitted(part('skids')),
    finParts: fitted(part('finparts')),
    doorParts: sided(part('doorparts')).map(fitted),
    relief,
    shade,
    windows: x.windows,
    panes: x.panes,
  };
}

/** Points in pixels, and attributes that stand alone, as merging wants them. */
function plain(g: THREE.BufferGeometry, scale: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const size = a.itemSize;
    const n = a.count;
    if (name === '_look') {
      // Role and shade.
      const look = new Uint8Array(n * 2);
      for (let i = 0; i < n; i++) look.set([a.getX(i), a.getY(i)], i * 2);
      out.setAttribute('look', new THREE.BufferAttribute(look, 2));
      continue;
    }
    const k = name === 'position' ? 1 / scale : 1;
    const v = new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) v[i * size + j] = a.getComponent(i, j) * k;
    out.setAttribute(name, new THREE.BufferAttribute(v, size));
  }
  out.setIndex([...g.index!.array]);
  return out;
}

const join = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(list)!;

/** The other side of a half: mirrored, with its triangles turned round. */
function port(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.clone();
  for (const name of ['position', 'normal']) {
    const a = out.attributes[name];
    for (let i = 0; i < a.count; i++) a.setZ(i, -a.getZ(i));
  }
  const idx = out.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const t = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, t);
  }
  return out;
}

/** Turns places on a surface into texture coordinates: of the paint, and (uv1) of the relief both sides share. */
function onSheet(g: THREE.BufferGeometry, rect: Rect, relief: [number, number, number, number], side: number, fromNose: boolean): THREE.BufferGeometry {
  const out = g.clone();
  const at = out.attributes.uv;
  const uv1 = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    const u = at.getX(i);
    const w = at.getY(i);
    uv1.set([relief[0] + relief[2] * u, relief[1] + relief[3] * w], i * 2);
    // A hair inside its edge, where the sheet's neighbour would shine through.
    at.setXY(i, ...rect.at(fromNose ? 1 - Math.max(u, 0.0008) : u, w * side * 0.9985));
  }
  out.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  return out;
}

/** A copy pushed out along the normals, with only what its outline needs. */
function pushed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const pos = g.attributes.position.clone();
  const nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * LINE, pos.getY(i) + nor.getY(i) * LINE, pos.getZ(i) + nor.getZ(i) * LINE);
  out.setAttribute('position', pos);
  out.setAttribute('uv', g.attributes.uv);
  out.setIndex(g.index);
  return out;
}

/** Fittings get the grain that the painted surfaces ask for (see surfaces.ts). */
function fitted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setAttribute('tangent', uprightGrain(g.attributes.position.count));
  return g;
}
