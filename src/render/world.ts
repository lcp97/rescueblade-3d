import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Island, rng } from '../sim/island';
import { buildBush, buildCloud, buildHQ, buildHelipad, buildPalm, buildRock, PadModel } from './models';
import { vertexToon } from './toon';

const SAND = new THREE.Color(0xf3dc95);
const WET_SAND = new THREE.Color(0xd9b86a);
const SEABED = new THREE.Color(0x3f8fa0);
const GRASS_LOW = new THREE.Color(0x7cc451);
const GRASS_HIGH = new THREE.Color(0x4c9a3c);
const ROCK = new THREE.Color(0xa09482);
const PEAK = new THREE.Color(0xc9bfae);

/** Grid spacing of the terrain mesh, in stage pixels. */
const TERRAIN_STEP = 18;

function terrainColor(h: number, slope: number, out: THREE.Color): THREE.Color {
  if (h < -40) return out.copy(SEABED);
  if (h < -2) return out.copy(WET_SAND).lerp(SEABED, Math.min(1, (-h - 2) / 38));
  if (h < 7) return out.copy(SAND);
  if (slope > 0.75) return out.copy(ROCK);
  if (h > 125) return out.copy(ROCK).lerp(PEAK, Math.min(1, (h - 125) / 25));
  return out.copy(GRASS_LOW).lerp(GRASS_HIGH, Math.min(1, (h - 7) / 110));
}

/** Flat-shaded terrain: each triangle gets one colour from its average height and slope. */
export function buildTerrain(island: Island): THREE.Mesh {
  const extent = island.radius * 1.35;
  const n = Math.ceil((extent * 2) / TERRAIN_STEP);
  const heights = new Float32Array((n + 1) * (n + 1));
  const xs = (i: number) => -extent + i * TERRAIN_STEP;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) heights[j * (n + 1) + i] = island.terrainHeight(xs(i), xs(j));
  }
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const d = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
    if (p.y < -60 && q.y < -60 && r.y < -60) return; // deep seabed is never seen through the sea
    nrm.subVectors(q, p).cross(d.subVectors(r, p)).normalize();
    terrainColor((p.y + q.y + r.y) / 3, 1 - Math.abs(nrm.y), c);
    for (const v of [p, q, r]) {
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h00 = heights[j * (n + 1) + i];
      const h10 = heights[j * (n + 1) + i + 1];
      const h01 = heights[(j + 1) * (n + 1) + i];
      const h11 = heights[(j + 1) * (n + 1) + i + 1];
      const p00 = new THREE.Vector3(xs(i), h00, xs(j));
      const p10 = new THREE.Vector3(xs(i + 1), h10, xs(j));
      const p01 = new THREE.Vector3(xs(i), h01, xs(j + 1));
      const p11 = new THREE.Vector3(xs(i + 1), h11, xs(j + 1));
      // Alternate the diagonal for a less regular low-poly look.
      if ((i + j) % 2 === 0) {
        tri(p00, p01, p11);
        tri(p00, p11, p10);
      } else {
        tri(p00, p01, p10);
        tri(p10, p01, p11);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, vertexToon());
  m.receiveShadow = true;
  return m;
}

/**
 * Animated low-poly sea. Waves are displaced in the vertex shader and the
 * material is flat shaded, so the facets come from screen-space derivatives
 * and nothing is recomputed on the CPU.
 */
export class Sea {
  readonly mesh: THREE.Mesh;
  private readonly time = { value: 0 };

  constructor(size: number, segments: number) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhongMaterial({ color: 0x2aa7c9, specular: 0x9fe8ff, shininess: 60, transparent: true, opacity: 0.8, flatShading: true });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y += sin(position.x * 0.012 + uTime * 1.3) * 2.2
            + cos(position.z * 0.015 + uTime * 1.1) * 1.8
            + sin((position.x + position.z) * 0.03 + uTime * 2.1) * 0.8;`,
        );
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
  }

  update(time: number): void {
    this.time.value = time;
  }
}

/** White surf following the coastline. */
export function buildFoam(island: Island): THREE.Mesh {
  const steps = 360;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * island.count;
    // Find where the terrain crosses sea level along this ray.
    let r = island.coastRadius(t) * 0.7;
    const [dx, dz] = island.polar(t, 1);
    while (r < island.radius * 1.4 && island.terrainHeight(dx * r, dz * r) > 0) r += 3;
    for (const off of [-4, 10]) {
      pos.push(dx * (r + off), 1.2, dz * (r + off));
    }
    if (k < steps) {
      const a = k * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}

export interface WorldView {
  group: THREE.Group;
  sea: Sea;
  pads: PadModel[];
  clouds: THREE.Group;
}

export function buildWorld(island: Island): WorldView {
  const group = new THREE.Group();
  group.add(buildTerrain(island));
  const sea = new Sea(island.playRadius * 5, 140);
  group.add(sea.mesh);
  group.add(buildFoam(island));

  const pads = island.helipads.map((p) => {
    const model = buildHelipad(p.radius, p.isBase);
    model.root.position.set(p.x, p.top, p.z);
    group.add(model.root);
    return model;
  });

  for (const o of island.obstacles) {
    const hq = buildHQ(o.halfWidth, o.halfDepth, o.top - o.base);
    hq.position.set(o.x, o.base - 4, o.z);
    hq.rotation.y = -o.angle;
    group.add(hq);
  }

  group.add(buildScenery(island));

  const clouds = new THREE.Group();
  const rand = rng(99);
  for (let i = 0; i < 26; i++) {
    const c = buildCloud(rand);
    const a = rand() * Math.PI * 2;
    const r = rand() * island.playRadius * 1.6;
    c.position.set(Math.cos(a) * r, 380 + rand() * 160, Math.sin(a) * r);
    c.rotation.y = rand() * Math.PI;
    clouds.add(c);
  }
  group.add(clouds);
  return { group, sea, pads, clouds };
}

/**
 * Palms, bushes and rocks merged into one mesh per material: a few draw calls
 * instead of thousands, which matters on phones.
 */
function buildScenery(island: Island): THREE.Group {
  const proto = { palm: buildPalm(), bush: buildBush(), rock: buildRock() };
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const holder = new THREE.Group();
  for (const s of island.scenery) {
    const obj = proto[s.kind];
    holder.position.set(s.x, s.y - 1, s.z);
    holder.rotation.set(0, s.angle, 0);
    holder.scale.setScalar(s.scale * (s.kind === 'palm' ? 1.1 : 1.2));
    holder.add(obj);
    holder.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.deleteAttribute('uv');
      g.applyMatrix4(o.matrixWorld);
      const list = byMaterial.get(o.material as THREE.Material) ?? [];
      list.push(g);
      byMaterial.set(o.material as THREE.Material, list);
    });
    holder.remove(obj);
  }
  const out = new THREE.Group();
  for (const [mat, geos] of byMaterial) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}
