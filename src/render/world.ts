import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Island, SceneryItem, rng, valueNoise } from '../sim/island';
import {
  buildBeachBits,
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
const SAND_DARK = new THREE.Color(0xe6c97e);
const WET_SAND = new THREE.Color(0xc9a862);
const SEABED = new THREE.Color(0x3f8fa0);
const GRASS_LOW = new THREE.Color(0x8fd35c);
const GRASS_HIGH = new THREE.Color(0x4a9840);
const GRASS_DRY = new THREE.Color(0xb9cf62);
const GRASS_DEEP = new THREE.Color(0x3f8a3a);
const DIRT = new THREE.Color(0xc49a62);
const ROCK = new THREE.Color(0xa29684);
const ROCK_DARK = new THREE.Color(0x857a6c);
const PEAK = new THREE.Color(0xd2c9b8);

/** Grid spacing of the terrain mesh, in stage pixels. */
const TERRAIN_STEP = 6;

function smooth01(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Distance from (x, z) to the segment a-b. */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/**
 * Dirt footpaths from the base pad to Rescue Control, the lighthouse and the
 * pier, gently wiggling. Returns a function giving 0..1 path cover at (x, z).
 */
function footpaths(island: Island): (x: number, z: number) => number {
  const base = island.helipads.find((p) => p.isBase) ?? island.helipads[0];
  const ends: [number, number][] = island.obstacles.map((o) => [o.x, o.z]);
  if (island.pier) ends.push([island.pier.x, island.pier.z]);
  const segs: number[][] = [];
  for (const [ex, ez] of ends) {
    // A few control points with a sideways wiggle.
    const n = 6;
    let px = base.x;
    let pz = base.z;
    const len = Math.hypot(ex - base.x, ez - base.z) || 1;
    const sx = -(ez - base.z) / len;
    const sz = (ex - base.x) / len;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const w = k === n ? 0 : Math.sin(t * Math.PI * 2 + ex * 0.01) * Math.min(25, len * 0.08);
      const qx = base.x + (ex - base.x) * t + sx * w;
      const qz = base.z + (ez - base.z) * t + sz * w;
      segs.push([px, pz, qx, qz]);
      px = qx;
      pz = qz;
    }
  }
  return (x, z) => {
    let d = Infinity;
    for (const s of segs) d = Math.min(d, segDist(x, z, s[0], s[1], s[2], s[3]));
    const edge = 5 + valueNoise(x, z, 14, 31) * 1.5;
    return 1 - smooth01(edge - 2, edge + 3, d);
  };
}

const tmp = new THREE.Color();
/** Terrain colour from height, slope, a few noise layers and the footpaths. */
function terrainColor(h: number, slope: number, x: number, z: number, path: number, out: THREE.Color): THREE.Color {
  const n1 = valueNoise(x, z, 90, 11);
  const n2 = valueNoise(x, z, 28, 12);
  const n3 = valueNoise(x, z, 9, 13);
  if (h < -2) {
    out.copy(WET_SAND).lerp(SEABED, smooth01(-2, -40, h + n2 * 3));
    return out.multiplyScalar(1 + n3 * 0.04);
  }
  // Meadows: lush and dry patches, darker in hollows, lighter on crests.
  out.copy(GRASS_LOW).lerp(GRASS_HIGH, smooth01(7, 115, h + n1 * 14));
  out.lerp(tmp.copy(GRASS_DRY), smooth01(0.35, 0.8, n1 * 0.7 + n2 * 0.5) * 0.55);
  out.lerp(tmp.copy(GRASS_DEEP), smooth01(0.3, 0.9, -n2 * 0.8 - n1 * 0.3) * 0.45);
  out.multiplyScalar(1 + n3 * 0.06);
  // Paths of trodden earth.
  out.lerp(tmp.copy(DIRT).multiplyScalar(1 + n3 * 0.08), path * smooth01(4, 8, h) * 0.9);
  // Sand near the water line, with darker drifts and a wet band.
  const sand = tmp.copy(SAND).lerp(SAND_DARK, smooth01(-0.2, 0.6, n2) * 0.7);
  out.lerp(sand, 1 - smooth01(4, 10, h + n2 * 2));
  out.lerp(tmp.copy(WET_SAND), 1 - smooth01(-2, 1.8, h + n3 * 0.4));
  // Rock on steep slopes and near the summit, streaked.
  const rock = tmp.copy(ROCK).lerp(ROCK_DARK, smooth01(-0.3, 0.6, n3 + n2 * 0.5));
  out.lerp(rock, smooth01(0.5, 0.9, slope + n2 * 0.08) * smooth01(6, 12, h));
  out.lerp(tmp.copy(PEAK), smooth01(118, 145, h + n2 * 4));
  return out;
}

/**
 * Smooth-shaded terrain sampled from the island's height function, coloured
 * per vertex, with a fine grain added in the fragment shader so close-ups
 * read as grass, sand and rock instead of flat paint.
 */
export function buildTerrain(island: Island): THREE.Mesh {
  const extent = island.radius * 1.35;
  const n = Math.ceil((extent * 2) / TERRAIN_STEP);
  const geo = new THREE.PlaneGeometry(n * TERRAIN_STEP, n * TERRAIN_STEP, n, n).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = island.terrainHeight(x, z);
    // Small bumps on land so slopes are not perfectly smooth.
    pos.setY(i, h > 6 ? h + valueNoise(x, z, 16, 21) * 1.2 : h);
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const path = footpaths(island);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = pos.getY(i);
    const slope = Math.sqrt(Math.max(0, 1 - nor.getY(i) ** 2)) / Math.max(0.2, nor.getY(i));
    terrainColor(h, slope, x, z, h > 3 ? path(x, z) : 0, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorld;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vWorld.xz;
          // Fine grain plus small clumps; sand gets ripples along the shore.
          float g = vnoise(p * 0.55) * 0.55 + vnoise(p * 1.7) * 0.3 + vnoise(p * 0.12) * 0.6;
          float sandy = smoothstep(0.08, 0.2, diffuseColor.r - diffuseColor.g + 0.12) * (1.0 - smoothstep(6.0, 10.0, vWorld.y));
          float ripple = sin(dot(p, vec2(0.21, 0.13)) + vnoise(p * 0.08) * 6.0) * 0.5 + 0.5;
          diffuseColor.rgb *= 0.9 + g * 0.14 + sandy * (ripple - 0.5) * 0.06;
        }`,
      );
  };
  const m = new THREE.Mesh(geo, mat);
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
  speed: number;
  phase: number;
  /** View state: 'fly' follows the sim; 'hit' falls dead after a rotor strike; 'gone' is hidden. */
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

/**
 * Uniforms shared by the swaying vegetation and umbrellas: uWash is the rotor
 * downwash (copter x, z, strength 0..1, time), uWind the breeze (x, z sway in px).
 */
export const SWAY = {
  uWash: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWind: { value: new THREE.Vector3(0, 0, 0) },
};

/** How easily each kind bends, per unit of `bend` (height above its foot). */
const FLEX: Partial<Record<SceneryItem['kind'], number>> = {
  palm: 1,
  tree: 0.45,
  bush: 0.6,
  umbrella: 0.55,
  grass: 3,
  flower: 2.4,
};

/** Adds rotor wash and wind sway to a scenery material (vertices carry a `bend` attribute). */
function swaying(mat: THREE.Material): THREE.Material {
  const m = mat.clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWash = SWAY.uWash;
    shader.uniforms.uWind = SWAY.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bend;\nuniform vec4 uWash;\nuniform vec3 uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec2 dd = transformed.xz - uWash.xy;
          float dist = length(dd);
          float wash = uWash.z * smoothstep(130.0, 15.0, dist);
          vec2 away = dd / max(dist, 1.0);
          float flutter = 0.65 + 0.35 * sin(uWash.w * 22.0 + transformed.x * 0.4 + transformed.z * 0.3);
          vec2 push = away * wash * flutter * 7.0;
          push += uWind.xy * (0.6 + 0.4 * sin(uWash.w * 1.7 + transformed.x * 0.05 + transformed.z * 0.04));
          transformed.xz += push * bend;
          transformed.y -= length(push) * bend * 0.25;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'sway';
  return m;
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
  group.add(buildBeachDecor(island));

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

  // Seagulls circling over the coast (their flight is in the sim: Island.gulls).
  const gulls: Gull[] = island.gulls.map((f) => {
    const g = buildSeagull();
    g.root.scale.setScalar(1.4);
    group.add(g.root);
    return { root: g.root, wings: g.wings, speed: f.speed, phase: f.phase, state: 'fly', vel: new THREE.Vector3(), spin: new THREE.Vector3(), timer: 0 };
  });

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
  const byMaterial = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; sway: boolean }>();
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
    const flex = FLEX[s.kind] ?? 0;
    const height = 30 * s.scale * scale[s.kind];
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.noOutline) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.applyMatrix4(o.matrixWorld);
      // Bend grows with height above the foot, so trunks stay planted.
      const pos = g.attributes.position;
      const bend = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const h = Math.max(0, pos.getY(i) - s.y) / height;
        bend[i] = flex * Math.min(2, Math.pow(h, 1.5));
      }
      g.setAttribute('bend', new THREE.BufferAttribute(bend, 1));
      const mat = o.material as THREE.Material;
      const key = `${mat.uuid}|${cast}|${flex > 0}`;
      const entry = byMaterial.get(key) ?? { mat, geos: [], cast, sway: flex > 0 };
      entry.geos.push(g);
      byMaterial.set(key, entry);
    });
    holder.remove(obj);
  }
  const out = new THREE.Group();
  for (const { mat, geos, cast, sway } of byMaterial.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos), sway ? swaying(mat) : mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

/** Shells, starfish, driftwood and pebbles scattered on the beaches, merged per material. */
function buildBeachDecor(island: Island): THREE.Group {
  const rand = rng(555);
  const kinds = ['shell', 'star', 'wood', 'pebbles'] as const;
  const protos = kinds.map((k) => [1, 2, 3].map((seed) => buildBeachBits(k, seed)));
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const holder = new THREE.Group();
  const pier = island.pier;
  let placed = 0;
  for (let k = 0; k < 3000 && placed < 260; k++) {
    const t = rand() * island.count;
    const [dx, dz] = island.polar(t, 1);
    const r = island.coastRadius(t) * (0.82 + rand() * 0.3);
    const x = dx * r;
    const z = dz * r;
    const y = island.terrainHeight(x, z);
    if (y < 0.6 || y > 6) continue;
    if (island.helipads.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + 10)) continue;
    if (island.scenery.some((s) => s.kind !== 'grass' && s.kind !== 'flower' && Math.hypot(x - s.x, z - s.z) < 14)) continue;
    if (pier && Math.hypot(x - pier.x, z - pier.z) < 30) continue;
    const roll = rand();
    const kind = roll < 0.4 ? 0 : roll < 0.65 ? 1 : roll < 0.8 ? 2 : 3;
    const obj = protos[kind][Math.floor(rand() * 3)];
    holder.position.set(x, y - 0.3, z);
    holder.rotation.set(0, rand() * Math.PI * 2, 0);
    holder.scale.setScalar(0.9 + rand() * 0.4);
    holder.add(obj);
    holder.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.noOutline) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.applyMatrix4(o.matrixWorld);
      const list = byMat.get(o.material as THREE.Material) ?? [];
      list.push(g);
      byMat.set(o.material as THREE.Material, list);
    });
    holder.remove(obj);
    placed++;
  }
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}
