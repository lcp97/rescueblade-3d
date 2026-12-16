import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakedToon } from './toon';

/**
 * Draw-call and culling helpers.
 *
 * The models are built from many small meshes, one per part and colour, which
 * is easy to write but slow to draw: every mesh is a draw call, twice with
 * shadows. The helpers here merge parts that never move against each other
 * into a few meshes. Plain toon colours are baked into vertex colours, so
 * parts of different colours still share one mesh and one material.
 */

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

/** True when the material is a plain toon colour that vertex colours can stand in for. */
function bakeable(mat: THREE.Material): mat is THREE.MeshToonMaterial {
  return (
    mat instanceof THREE.MeshToonMaterial &&
    !mat.map &&
    !mat.transparent &&
    !mat.userData.dynamic &&
    (mat.emissiveIntensity === 0 || mat.emissive.getHex() === 0)
  );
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
 * Copy of a mesh's geometry moved by `matrix`, with position, normal and
 * (when `keepColor`) colour only, not indexed.
 */
export function extractGeometry(mesh: THREE.Mesh, matrix: THREE.Matrix4, keepColor = false): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && !(keepColor && name === 'color')) g.deleteAttribute(name);
  }
  g.morphAttributes = {};
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) flipWinding(g);
  return g;
}

/** A mirrored transform turns triangles inside out: swap two corners of each. */
function flipWinding(g: THREE.BufferGeometry): void {
  for (const attr of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const a = attr.array;
    const n = attr.itemSize;
    for (let i = 0; i + 3 * n <= a.length; i += 3 * n) {
      for (let k = 0; k < n; k++) {
        const t = a[i + n + k];
        a[i + n + k] = a[i + 2 * n + k];
        a[i + 2 * n + k] = t;
      }
    }
  }
}

/** Writes a toon material's colour into the geometry's vertex colours (8 bits per channel). */
export function paint(g: THREE.BufferGeometry, mat: THREE.MeshToonMaterial): void {
  const n = g.attributes.position.count;
  const old = mat.vertexColors ? (g.attributes.color as THREE.BufferAttribute | undefined) : undefined;
  const out = new Uint8Array(n * 3);
  const { r, g: gr, b } = mat.color;
  const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let i = 0; i < n; i++) {
    out[i * 3] = q(r * (old ? old.getX(i) : 1));
    out[i * 3 + 1] = q(gr * (old ? old.getY(i) : 1));
    out[i * 3 + 2] = q(b * (old ? old.getZ(i) : 1));
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3, true));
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
    const geo = extractGeometry(mesh, matrix, mat.vertexColors);
    paint(geo, mat);
    return { geo, mat: bakedToon(mat.side), key: `toon${mat.side}|${flags}`, ...base };
  }
  const geo = extractGeometry(mesh, matrix, mat.vertexColors);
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
export function mergeInCells(parts: (Part & { x: number; z: number })[], cell: number, margin = 0): THREE.Group {
  const cells = new Map<string, Part[]>();
  for (const p of parts) {
    const id = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    const list = cells.get(id);
    if (list) list.push(p);
    else cells.set(id, [p]);
  }
  const out = new THREE.Group();
  for (const list of cells.values()) {
    for (const m of mergeParts(list)) {
      m.geometry.computeBoundingSphere();
      // Room for vertices moved in the shader (swaying leaves).
      if (m.geometry.boundingSphere) m.geometry.boundingSphere.radius += margin;
      out.add(m);
    }
  }
  return out;
}
