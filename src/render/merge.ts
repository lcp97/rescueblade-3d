import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakedToon, ModelMaterial } from './toon';

/**
 * Draw-call and culling helpers.
 *
 * The models are built from many small meshes, one per part and colour, which
 * is easy to write but slow to draw: every mesh is a draw call, twice with
 * shadows. The helpers here merge parts that never move against each other
 * into a few meshes. Plain toon colours are baked into vertex colours,
 * and gloss, glow and the painted surface into two more attributes, so parts of
 * different colours and surfaces still share one mesh and one material.
 */

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

/** True when the material is a plain toon colour that vertex colours can stand in for. */
function bakeable(mat: THREE.Material): mat is ModelMaterial {
  return mat instanceof ModelMaterial && !mat.map && !mat.transparent && !mat.userData.dynamic;
}

/** Meshes that can be merged at all: one opaque, untextured, static material. */
function mergeable(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  if (!(o instanceof THREE.Mesh) || o.type !== 'Mesh') return false;
  const mat = o.material as THREE.Material | THREE.Material[];
  if (Array.isArray(mat)) return false;
  if (mat.transparent || mat.userData.dynamic || !mat.visible) return false;
  if ((mat as THREE.MeshBasicMaterial).map || mat.clippingPlanes?.length) return false;
  return o.renderOrder === 0 && !o.userData.noMerge;
}

/**
 * Copy of a mesh's geometry moved by `matrix`, always indexed (shared corners
 * are stored and shaded once), with position, normal and, when `keep` lists
 * them, other attributes.
 */
export function extractGeometry(mesh: THREE.Mesh, matrix: THREE.Matrix4, keep: string[] = []): THREE.BufferGeometry {
  const g = mesh.geometry.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && !keep.includes(name)) g.deleteAttribute(name);
  }
  g.morphAttributes = {};
  g.clearGroups();
  if (!g.index) {
    const n = g.attributes.position.count;
    g.setIndex(Array.from({ length: n }, (_, i) => i));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (keep.includes('tangent') && !g.attributes.tangent) g.setAttribute('tangent', uprightGrain(g.attributes.position.count));
  g.applyMatrix4(matrix);
  turnGrain(g, matrix);
  if (matrix.determinant() < 0) flipWinding(g);
  return g;
}

/**
 * The grain of a surface is a direction, turned by applyMatrix4 like any
 * tangent. When it stands upright its fourth number says how far the part has
 * been turned round it (in half turns), so the texture stays square to the walls.
 */
function turnGrain(g: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
  const t = g.attributes.tangent as THREE.BufferAttribute | undefined;
  if (!t) return;
  const e = matrix.elements;
  const yaw = Math.atan2(-e[2], e[0]) / Math.PI;
  if (Math.abs(yaw) < 1e-4) return;
  for (let i = 0; i < t.count; i++) {
    const w = t.getW(i) + yaw;
    t.setW(i, w > 1 ? w - 2 : w < -1 ? w + 2 : w);
  }
}

/** Direction of the grain where a part does not say: upright. */
export function uprightGrain(n: number): THREE.BufferAttribute {
  const a = new Int8Array(n * 4);
  for (let i = 1; i < a.length; i += 4) a[i] = 127;
  return new THREE.BufferAttribute(a, 4, true);
}

/** A mirrored transform turns triangles inside out: swap two corners of each. */
function flipWinding(g: THREE.BufferGeometry): void {
  const a = g.index!.array;
  for (let i = 0; i + 3 <= a.length; i += 3) {
    const t = a[i + 1];
    a[i + 1] = a[i + 2];
    a[i + 2] = t;
  }
}

/** Writes a toon material's colour (16 bits per channel, so dark shades do not band) and look into the vertices. */
export function paint(g: THREE.BufferGeometry, mat: ModelMaterial): void {
  const n = g.attributes.position.count;
  const old = mat.vertexColors ? (g.attributes.color as THREE.BufferAttribute | undefined) : undefined;
  const oldSurf = g.attributes.surf as THREE.BufferAttribute | undefined;
  const out = new Uint16Array(n * 3);
  const surf = new Uint8Array(n * 4);
  const { r, g: gr, b } = mat.color;
  const q = (v: number, max = 65535) => Math.round(Math.min(1, Math.max(0, v)) * max);
  for (let i = 0; i < n; i++) {
    out[i * 3] = q(r * (old ? old.getX(i) : 1));
    out[i * 3 + 1] = q(gr * (old ? old.getY(i) : 1));
    out[i * 3 + 2] = q(b * (old ? old.getZ(i) : 1));
    surf[i * 4] = q(mat.surf.x + (oldSurf ? oldSurf.getX(i) : 0), 255);
    surf[i * 4 + 1] = q(mat.surf.y + (oldSurf ? oldSurf.getY(i) : 0), 255);
    surf[i * 4 + 2] = q((oldSurf && oldSurf.getZ(i)) || mat.surf.z, 255);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3, true));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
}

/** A piece waiting to be merged with others of the same `key`. */
export interface Part {
  geo: THREE.BufferGeometry;
  /** Material of the merged mesh. */
  mat: THREE.Material;
  /** Parts with the same key end up in one mesh. */
  key: string;
  cast: boolean;
  receive: boolean;
  outline: boolean;
}

/** Turns a mesh into a part: toon colours are baked, anything else keeps its material. */
export function toPart(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, matrix: THREE.Matrix4): Part {
  const mat = mesh.material;
  const flags = `${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}${mesh.userData.noOutline ? 1 : 0}`;
  const base = { cast: mesh.castShadow, receive: mesh.receiveShadow, outline: !!mesh.userData.noOutline };
  if (bakeable(mat)) {
    const geo = extractGeometry(mesh, matrix, mat.vertexColors ? ['color', 'surf', 'tangent'] : ['surf', 'tangent']);
    paint(geo, mat);
    return { geo, mat: bakedToon(mat.side, mat.leafy), key: `toon${mat.side}${mat.leafy ? 'leaf' : ''}|${flags}`, ...base };
  }
  // Textured or special materials keep what their shaders need.
  const geo = extractGeometry(mesh, matrix, mat.vertexColors ? ['color'] : []);
  return { geo, mat, key: `${mat.uuid}|${flags}`, ...base };
}

/** Merges parts by key into meshes. */
export function mergeParts(parts: Part[]): THREE.Mesh[] {
  const groups = new Map<string, Part[]>();
  for (const p of parts) {
    const list = groups.get(p.key);
    if (list) list.push(p);
    else groups.set(p.key, [p]);
  }
  const out: THREE.Mesh[] = [];
  for (const list of groups.values()) {
    const geo = list.length === 1 ? list[0].geo : mergeGeometries(list.map((p) => p.geo));
    if (!geo) continue;
    const m = new THREE.Mesh(geo, list[0].mat);
    m.castShadow = list[0].cast;
    m.receiveShadow = list[0].receive;
    // Keeps addOutline() and shadows() away from merged outline hulls.
    if (list[0].outline) m.userData.noOutline = true;
    m.userData.noMerge = true;
    out.push(m);
  }
  return out;
}

/**
 * Merges the meshes under `root` that never move against each other.
 *
 * `joints` are nodes that are animated (a wing, an elbow, a tilting buoy):
 * what hangs under a joint is merged in that joint's own space, so it still
 * moves with it. `skip` are nodes left exactly as they are, with everything
 * below them (lights whose colour changes, a rotating beam).
 *
 * Call it once, when the model is built and before it is first drawn.
 */
export function mergeRigid(root: THREE.Object3D, joints: Iterable<THREE.Object3D> = [], skip: Iterable<THREE.Object3D> = []): void {
  const jointSet = new Set(joints);
  const skipSet = new Set(skip);
  root.updateMatrixWorld(true);
  const found: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; owner: THREE.Object3D }[] = [];
  const walk = (o: THREE.Object3D, owner: THREE.Object3D): void => {
    if (skipSet.has(o) || !o.visible) return;
    if (jointSet.has(o)) owner = o;
    if (mergeable(o)) found.push({ mesh: o, owner });
    for (const child of o.children) walk(child, owner);
  };
  walk(root, root);

  const byOwner = new Map<THREE.Object3D, Part[]>();
  const inv = new THREE.Matrix4();
  const rel = new THREE.Matrix4();
  for (const { mesh, owner } of found) {
    rel.multiplyMatrices(inv.copy(owner.matrixWorld).invert(), mesh.matrixWorld);
    const list = byOwner.get(owner) ?? [];
    list.push(toPart(mesh, rel));
    byOwner.set(owner, list);
  }
  // Take the originals out, deepest first; one that still carries other nodes stays as an empty frame.
  for (let i = found.length - 1; i >= 0; i--) {
    const mesh = found[i].mesh;
    if (mesh.children.length === 0 && mesh !== root && !jointSet.has(mesh)) mesh.removeFromParent();
    else {
      mesh.material = HIDDEN;
      mesh.castShadow = false;
    }
  }
  for (const [owner, parts] of byOwner) for (const m of mergeParts(parts)) owner.add(m);
}

/**
 * Merges parts into one set of meshes per square cell of the map, so the
 * renderer can skip the cells outside the view (and outside the shadow map).
 * `x` and `z` say which cell a part belongs to.
 */
export function mergeInCells(parts: CellPart[], cell: number, margin = 0): THREE.Group {
  const out = new THREE.Group();
  for (const list of splitInCells(parts, cell).values()) for (const m of mergeCell(list, margin)) out.add(m);
  return out;
}

/** A part and the place on the map that says which cell it belongs to. */
export type CellPart = Part & { x: number; z: number };

/** Parts by cell of the map; the keys are "column,row". */
function splitInCells(parts: CellPart[], cell: number): Map<string, Part[]> {
  const cells = new Map<string, Part[]>();
  for (const p of parts) {
    const id = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    const list = cells.get(id);
    if (list) list.push(p);
    else cells.set(id, [p]);
  }
  return cells;
}

function mergeCell(list: Part[], margin: number): THREE.Mesh[] {
  const out = mergeParts(list);
  for (const m of out) {
    m.geometry.computeBoundingSphere();
    // Room for vertices moved in the shader (swaying leaves).
    if (m.geometry.boundingSphere) m.geometry.boundingSphere.radius += margin;
  }
  return out;
}

const CASTER = new Map<THREE.Side, THREE.Material>();
/** Never seen; the shadow pass takes from it which sides to draw. */
function casterMaterial(side: THREE.Side): THREE.Material {
  let m = CASTER.get(side);
  if (!m) CASTER.set(side, (m = new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false })));
  return m;
}

/**
 * A mesh that only throws a shadow. The renderer asks every mesh whether it is
 * in view: this one is never in a camera's, whose sides spread out, only in
 * the sun's, whose sides run parallel.
 */
class ShadowMesh extends THREE.Mesh {
  override intersectsFrustum(frustum: THREE.Frustum): boolean {
    const [right, left] = frustum.planes;
    return right.normal.dot(left.normal) < -0.9999 && super.intersectsFrustum(frustum);
  }
}

/**
 * Meshes that only throw a shadow: the simple shapes of a cell stand in for
 * the detailed ones, whose shadow looks the same at a fraction of the work.
 */
function casters(parts: Part[]): THREE.Mesh[] {
  const bySide = new Map<THREE.Side, THREE.BufferGeometry[]>();
  for (const p of parts) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', p.geo.attributes.position);
    g.setIndex(p.geo.index);
    const list = bySide.get(p.mat.side) ?? [];
    list.push(g);
    bySide.set(p.mat.side, list);
  }
  return [...bySide].flatMap(([side, list]) => {
    const geo = mergeGeometries(list);
    if (!geo) return [];
    geo.computeBoundingSphere();
    const m = new ShadowMesh(geo, casterMaterial(side));
    m.castShadow = true;
    m.userData.noOutline = m.userData.noMerge = true;
    return [m];
  });
}

/** Whether a simple shape can throw the shadow of a part: a plain toon colour, without holes in it. */
const casts = (p: Part): boolean => p.cast && p.mat instanceof ModelMaterial && !p.mat.alphaTest && !p.mat.map;

/**
 * As mergeInCells, with two levels of detail: each cell shows its `near`
 * meshes to a camera within `distance` px of the cell's middle, and the
 * simpler `far` ones beyond (nothing at all when there are none). The
 * distance can be changed later (LOD.levels). At any distance the far ones
 * throw the shadows.
 */
export function mergeInLods(near: CellPart[], far: CellPart[], cell: number, distance: number, margin = 0): THREE.LOD[] {
  const a = splitInCells(near, cell);
  const b = splitInCells(far, cell);
  // So simple that bigger pieces of them pay: fewer to draw, for each shadow map.
  const shade = splitInCells(far.filter(casts), cell * 2);
  const shaded = far.some(casts);
  return [...a].map(([id, list]) => {
    const [i, j] = id.split(',').map(Number);
    const lod = new THREE.LOD();
    lod.position.set((i + 0.5) * cell, 0, (j + 0.5) * cell);
    const simple = b.get(id) ?? [];
    const big = `${Math.floor(i / 2)},${Math.floor(j / 2)}`;
    const mine = shade.get(big);
    if (mine) {
      // The first cell of the four carries the shadows of them all.
      shade.delete(big);
      const g = new THREE.Group();
      g.position.copy(lod.position).negate();
      g.add(...casters(mine));
      lod.add(g);
    }
    [list, simple].forEach((parts, level) => {
      const g = new THREE.Group();
      // The vertices stay in map coordinates: the sway shader needs them.
      g.position.copy(lod.position).negate();
      for (const m of mergeCell(parts, margin)) {
        if (shaded && m.material instanceof ModelMaterial) m.castShadow = false;
        g.add(m);
      }
      lod.addLevel(g, level * distance, 0.06);
    });
    return lod;
  });
}
