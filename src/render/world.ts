import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Island, SceneryItem, rng } from '../sim/island';
import {
  buildBoat,
  buildBush,
  buildCloud,
  buildFlowers,
  buildGrass,
  buildHQ,
  buildHelipad,
  buildLighthouse,
  buildPalm,
  buildPier,
  buildRock,
  buildSailboat,
  buildSeagull,
  buildTree,
  buildUmbrella,
  PadModel,
} from './models';

const SAND = new THREE.Color(0xf3dc95);
const WET_SAND = new THREE.Color(0xd9b86a);
const SEABED = new THREE.Color(0x3f8fa0);
const GRASS_LOW = new THREE.Color(0x86cc58);
const GRASS_HIGH = new THREE.Color(0x4c9a3c);
const ROCK = new THREE.Color(0xa59a88);
const PEAK = new THREE.Color(0xd2c9b8);

/** Grid spacing of the terrain mesh, in stage pixels. */
const TERRAIN_STEP = 10;

function smooth01(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

const tmp = new THREE.Color();
/** Terrain colour from height and slope, with soft transitions between bands. */
function terrainColor(h: number, slope: number, noise: number, out: THREE.Color): THREE.Color {
  if (h < -2) return out.copy(WET_SAND).lerp(SEABED, smooth01(-2, -40, h));
  out.copy(GRASS_LOW).lerp(GRASS_HIGH, smooth01(7, 115, h + noise * 12));
  // Grass gives way to sand near the water line.
  out.lerp(tmp.copy(SAND), 1 - smooth01(4, 10, h + noise * 1.5));
  out.lerp(tmp.copy(WET_SAND), 1 - smooth01(-2, 1.5, h));
  // Rock on steep slopes and near the summit.
  out.lerp(tmp.copy(ROCK), smooth01(0.55, 0.95, slope) * smooth01(6, 12, h));
  out.lerp(tmp.copy(PEAK), smooth01(118, 145, h));
  // Small brightness variation so large slopes do not look flat.
  return out.multiplyScalar(1 + noise * 0.05);
}

/** Smooth-shaded terrain mesh sampled from the island's height function. */
export function buildTerrain(island: Island): THREE.Mesh {
  const extent = island.radius * 1.35;
  const n = Math.ceil((extent * 2) / TERRAIN_STEP);
  const geo = new THREE.PlaneGeometry(n * TERRAIN_STEP, n * TERRAIN_STEP, n, n).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, island.terrainHeight(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const noise = Math.sin(x * 0.031 + z * 0.017) * Math.cos(z * 0.027 - x * 0.012);
    const slope = Math.sqrt(Math.max(0, 1 - nor.getY(i) ** 2)) / Math.max(0.2, nor.getY(i));
    terrainColor(pos.getY(i), slope, noise, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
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

export interface Floater {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
}

export interface Gull {
  root: THREE.Object3D;
  wings: THREE.Object3D[];
  cx: number;
  cz: number;
  radius: number;
  y: number;
  speed: number;
  phase: number;
  /** 'fly' circles; 'hit' falls dead after a rotor strike; 'gone' is hidden until the level restarts. */
  state: 'fly' | 'hit' | 'gone';
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  timer: number;
}

export interface Sailboat {
  obj: THREE.Object3D;
  radius: number;
  speed: number;
  phase: number;
}

export interface WorldView {
  group: THREE.Group;
  sea: Sea;
  pads: PadModel[];
  clouds: THREE.Group;
  beams: THREE.Object3D[];
  floaters: Floater[];
  gulls: Gull[];
  sailboats: Sailboat[];
}

export function buildWorld(island: Island): WorldView {
  const group = new THREE.Group();
  group.add(buildTerrain(island));
  const sea = new Sea(island.playRadius * 5, 140);
  group.add(sea.mesh);
  group.add(buildFoam(island));
  const rand = rng(99);

  const pads = island.helipads.map((p) => {
    const model = buildHelipad(p.radius, p.isBase);
    model.root.position.set(p.x, p.top, p.z);
    group.add(model.root);
    return model;
  });

  const beams: THREE.Object3D[] = [];
  for (const o of island.obstacles) {
    if (o.kind === 'hq') {
      const hq = buildHQ(o.halfWidth, o.halfDepth, o.top - o.base);
      hq.position.set(o.x, o.base - 4, o.z);
      hq.rotation.y = -o.angle;
      group.add(hq);
    } else {
      const lh = buildLighthouse(o.top - o.base);
      lh.root.position.set(o.x, o.base - 3, o.z);
      group.add(lh.root);
      beams.push(lh.beam);
    }
  }

  group.add(buildScenery(island));

  // Pier with two moored boats.
  const floaters: Floater[] = [];
  if (island.pier) {
    const p = island.pier;
    const pier = buildPier(p.length);
    pier.position.set(p.x, 5, p.z);
    pier.rotation.y = -p.angle;
    group.add(pier);
    const along = (d: number, side: number): [number, number] => [
      p.x + Math.cos(p.angle) * d - Math.sin(p.angle) * side,
      p.z + Math.sin(p.angle) * d + Math.cos(p.angle) * side,
    ];
    [
      [p.length * 0.55, 24, 0x2f6fd0],
      [p.length * 0.85, -24, 0xd8462b],
    ].forEach(([d, side, color], i) => {
      const boat = buildBoat(color);
      const [x, z] = along(d, side);
      boat.position.set(x, 0, z);
      boat.rotation.y = -p.angle + (i ? 0.1 : -0.08);
      group.add(boat);
      floaters.push({ obj: boat, baseY: 0, phase: i * 1.7 });
    });
  }

  // Sailing boats circling far offshore.
  const sailboats: Sailboat[] = [];
  for (let i = 0; i < 3; i++) {
    const s = buildSailboat();
    group.add(s);
    sailboats.push({ obj: s, radius: island.radius * (1.55 + i * 0.25), speed: 0.012 + rand() * 0.01, phase: rand() * Math.PI * 2 });
  }

  // Seagulls circling over the coast.
  const gulls: Gull[] = [];
  for (let i = 0; i < 9; i++) {
    const g = buildSeagull();
    const a = rand() * Math.PI * 2;
    const r = island.radius * (0.7 + rand() * 0.6);
    g.root.scale.setScalar(1.4);
    group.add(g.root);
    gulls.push({
      root: g.root,
      wings: g.wings,
      cx: Math.cos(a) * r,
      cz: Math.sin(a) * r,
      radius: 60 + rand() * 90,
      y: 150 + rand() * 120,
      speed: (0.35 + rand() * 0.25) * (rand() < 0.5 ? 1 : -1),
      phase: rand() * Math.PI * 2,
      state: 'fly',
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      timer: 0,
    });
  }

  const clouds = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const c = buildCloud(rand);
    const a = rand() * Math.PI * 2;
    const r = rand() * island.playRadius * 1.6;
    c.position.set(Math.cos(a) * r, 380 + rand() * 160, Math.sin(a) * r);
    c.rotation.y = rand() * Math.PI;
    clouds.add(c);
  }
  group.add(clouds);
  return { group, sea, pads, clouds, beams, floaters, gulls, sailboats };
}

/**
 * Vegetation, rocks and beach props merged into one mesh per material: a few
 * draw calls instead of thousands, which matters on phones.
 */
function buildScenery(island: Island): THREE.Group {
  const variants = (make: (seed: number) => THREE.Object3D) => [0, 1, 2, 3].map((v) => make(v + 1));
  const protos: Record<SceneryItem['kind'], THREE.Object3D[]> = {
    palm: variants(buildPalm),
    tree: variants(buildTree),
    bush: variants(buildBush),
    rock: variants((s) => buildRock(s)),
    shoreRock: variants((s) => buildRock(s + 10, 0x8c8478)),
    grass: variants(buildGrass),
    flower: [1, 2, 3, 4].map((s) => buildFlowers(s)),
    umbrella: [0xe8262b, 0x2f6fd0, 0xffd23f, 0x3fb88a].map((c) => buildUmbrella(c)),
  };
  const scale: Record<SceneryItem['kind'], number> = {
    palm: 1.15,
    tree: 1.2,
    bush: 1.2,
    rock: 1.2,
    shoreRock: 1.6,
    grass: 1.2,
    flower: 1.2,
    umbrella: 1.1,
  };
  const shadowless = new Set<SceneryItem['kind']>(['grass', 'flower']);
  const byMaterial = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean }>();
  const holder = new THREE.Group();
  for (const s of island.scenery) {
    const list = protos[s.kind];
    const obj = list[s.variant % list.length];
    holder.position.set(s.x, s.y - (s.kind === 'shoreRock' ? 0 : 1), s.z);
    holder.rotation.set(0, s.angle, 0);
    holder.scale.setScalar(s.scale * scale[s.kind]);
    holder.add(obj);
    holder.updateMatrixWorld(true);
    const cast = !shadowless.has(s.kind);
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.noOutline) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.applyMatrix4(o.matrixWorld);
      const mat = o.material as THREE.Material;
      const key = `${mat.uuid}|${cast}`;
      const entry = byMaterial.get(key) ?? { mat, geos: [], cast };
      entry.geos.push(g);
      byMaterial.set(key, entry);
    });
    holder.remove(obj);
  }
  const out = new THREE.Group();
  for (const { mat, geos, cast } of byMaterial.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}
