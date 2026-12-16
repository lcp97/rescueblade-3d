import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Soft toon ramp: four bands blended with linear filtering, so smooth models
 * keep a cartoon look without hard, faceted steps.
 */
let gradient: THREE.DataTexture | null = null;
function gradientMap(): THREE.DataTexture {
  if (!gradient) {
    const steps = [105, 150, 205, 245, 255];
    const data = new Uint8Array(steps.flatMap((v) => [v, v, v, 255]));
    gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
    gradient.minFilter = THREE.LinearFilter;
    gradient.magFilter = THREE.LinearFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const cache = new Map<string, THREE.MeshToonMaterial>();

/** Shared toon material for a colour. */
export function toon(color: THREE.ColorRepresentation, opts: { flat?: boolean; emissive?: number } = {}): THREE.MeshToonMaterial {
  const c = new THREE.Color(color);
  const key = `${c.getHexString()}|${opts.flat ?? true}|${opts.emissive ?? 0}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: c, gradientMap: gradientMap() });
    if (opts.emissive) {
      m.emissive = c.clone();
      m.emissiveIntensity = opts.emissive;
    }
    cache.set(key, m);
  }
  return m;
}

/** A fresh (not shared) toon material, for things whose colour changes at runtime. */
export function toonUnique(color: THREE.ColorRepresentation): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: gradientMap() });
  // Its colour changes while playing: never bake it into a merged mesh (see merge.ts).
  m.userData.dynamic = true;
  return m;
}

const baked = new Map<THREE.Side, THREE.MeshToonMaterial>();

/**
 * Shared toon material that takes its colour from the vertices. Meshes merged
 * by merge.ts use it, so any number of colours draw in one call.
 */
export function bakedToon(side: THREE.Side = THREE.FrontSide): THREE.MeshToonMaterial {
  let m = baked.get(side);
  if (!m) {
    m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), side });
    baked.set(side, m);
  }
  return m;
}

/** Toon material drawn on both faces, for thin leaves and sails. */
export function toonDouble(color: THREE.ColorRepresentation): THREE.MeshToonMaterial {
  const key = `double|${new THREE.Color(color).getHexString()}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: gradientMap(), side: THREE.DoubleSide });
    cache.set(key, m);
  }
  return m;
}

export function vertexToon(): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() });
}

const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x1d1a2b, side: THREE.BackSide });

/**
 * Cartoon outline by the inverted hull trick: a black copy of each mesh,
 * pushed out along its normals and drawn from the back.
 */
export function addOutline(root: THREE.Object3D, thickness = 1.2): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noOutline) meshes.push(o);
  });
  for (const mesh of meshes) {
    // Smooth normals on welded vertices, so the hull has no cracks at hard edges.
    const src = new THREE.BufferGeometry();
    src.setAttribute('position', mesh.geometry.attributes.position.clone());
    if (mesh.geometry.index) src.setIndex(mesh.geometry.index.clone());
    const geo = mergeVertices(src, 0.01);
    geo.computeVertexNormals();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    const scale = new THREE.Vector3();
    mesh.getWorldScale(scale);
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) + (nor.getX(i) * thickness) / scale.x,
        pos.getY(i) + (nor.getY(i) * thickness) / scale.y,
        pos.getZ(i) + (nor.getZ(i) * thickness) / scale.z,
      );
    }
    const hull = new THREE.Mesh(geo, outlineMaterial);
    hull.userData.noOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    mesh.add(hull);
  }
}

export function shadows(root: THREE.Object3D, cast = true, receive = false): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noOutline) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}
