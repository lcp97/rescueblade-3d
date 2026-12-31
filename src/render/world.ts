import * as THREE from 'three';
import { SWELL } from '../sim/constants';
import { Island, SCENERY_FOOTPRINT, SceneryItem, rng, valueNoise } from '../sim/island';

const SEA_SHALLOW = 0x48d3dc;
const SEA_DEEP = 0x1f93c0;
const SEA_SHALLOW_STORM = 0x5f9a96;
const SEA_DEEP_STORM = 0x2a6274;
import { GROUND, GroundMix, groundMaterial } from './ground';
import { newSeagull, type Seagull } from './animals';
import { stiffShape } from './creature';
import { HAZE, SEA_HAZE } from './sky';
import { toon } from './toon';
import { pickLook } from './traits';
import { layerIndex, TEX } from './surfaces';
import { CellPart, mergeInLods, toPart } from './merge';
import {
  buildBeachBits,
  buildBoat,
  buildBush,
  buildCloud,
  buildFlowers,
  buildGrass,
  buildCoolingTower,
  buildHQ,
  buildReactor,
  buildRodLab,
  buildRodPod,
  buildSnowCabin,
  buildTransformer,
  buildHelipad,
  buildLighthouse,
  buildOilRig,
  buildPalm,
  buildPier,
  buildRock,
  buildSailboat,
  buildTree,
  buildUmbrella,
  Detail,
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
/** Industrial island (level 6): scrub, concrete aprons and asphalt roads. */
const SCRUB_LOW = new THREE.Color(0x8c9a5c);
const SCRUB_HIGH = new THREE.Color(0x66733f);
const SCRUB_DRY = new THREE.Color(0xa8a06c);
const SCRUB_DEEP = new THREE.Color(0x56643a);
const ASPHALT = new THREE.Color(0x55565b);
const APRON = new THREE.Color(0xa7a59b);
/** Snow island (level 7). */
const SNOW_LOW = new THREE.Color(0xf2f6fb);
const SNOW_HIGH = new THREE.Color(0xe3ecf7);
const SNOW_BLUE = new THREE.Color(0xc9d8ec);
const ICE = new THREE.Color(0xb8d4e0);
/** Level 9 volcanic rock. */
const BASALT = new THREE.Color(0x3a3230);
const ASH = new THREE.Color(0x6e6560);
const LAVA_OLD = new THREE.Color(0x6b3a2a);
const BLACK_SAND = new THREE.Color(0x2e2a2a);
const EMBER = new THREE.Color(0xd2581c);
const PLANT_KINDS = new Set(['cooling', 'reactor', 'rodLab', 'rodPod', 'valve', 'transformer']);

/** Grid spacing of the terrain mesh, in stage pixels. */
const TERRAIN_STEP = 6;
/** Quads along the side of a terrain tile (see buildTerrain). */
const TERRAIN_TILE = 56;
/**
 * Coarser grids for tiles further off: every `step`-th line, from a distance
 * where it does not show. The same at every quality: scorch marks and paths are
 * painted on the grid, and would come and go in plain sight.
 */
const TERRAIN_LODS = [
  { step: 1, from: 0 },
  { step: 2, from: 750 },
  { step: 4, from: 1500 },
];
/** One more for the isles of an archipelago, seen from the next one. */
const TERRAIN_FAR = { step: 8, from: 2600 };
/** The colours of the crater are laid out for level 9: a smaller volcano has a smaller glow. */
const CRATER_ISLAND = 866;

/**
 * Triangles of a terrain tile with only every `step`-th grid line. Each cell is
 * a fan round its middle; along the edge of the tile the fan keeps every vertex
 * of the full grid, so tiles of different detail meet without cracks.
 */
export function terrainIndex(row: number, x0: number, z0: number, x1: number, z1: number, step: number): number[] {
  const index: number[] = [];
  const at = (i: number, j: number) => j * row + i;
  if (step === 1) {
    for (let j = z0; j < z1; j++) {
      for (let i = x0; i < x1; i++) index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
    }
    return index;
  }
  for (let j = z0; j < z1; j += step) {
    for (let i = x0; i < x1; i += step) {
      const ring: number[] = [];
      const side = (edge: boolean, di: number, dj: number, ci: number, cj: number) => {
        for (let k = 0; k < step; k += edge ? 1 : step) ring.push(at(ci + di * k, cj + dj * k));
      };
      side(i === x0, 0, 1, i, j);
      side(j + step === z1, 1, 0, i, j + step);
      side(i + step === x1, 0, -1, i + step, j + step);
      side(j === z0, -1, 0, i + step, j);
      const mid = at(i + step / 2, j + step / 2);
      ring.forEach((v, k) => index.push(mid, v, ring[(k + 1) % ring.length]));
    }
  }
  return index;
}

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
  // An isle where nobody can land has nobody to tread paths either.
  if (!base) return () => 0;
  const industrial = island.level.theme === 'industrial';
  const ends: [number, number][] = island.obstacles
    .filter((o) => o.kind === 'hq' || o.kind === 'lighthouse' || (industrial && PLANT_KINDS.has(o.kind)))
    .map((o) => [o.x, o.z]);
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
/** Terrain colour from height, slope, a few noise layers and the footpaths; `mix` gets the textures that go with it. */
const DEEP_SAND = new THREE.Color(0xcfc08e);
const DEEP_SAND_HIGH = new THREE.Color(0xf0dfae);
const SEA_GRASS = new THREE.Color(0x4f8f5a);
const DEEP_ROCK = new THREE.Color(0x7d7f86);

function terrainColor(h: number, slope: number, x: number, z: number, path: number, out: THREE.Color, ind = false, apron = 0, snow = false, volcanic = false, mix = new GroundMix(), deep = false, crater = 1): THREE.Color {
  const n1 = valueNoise(x, z, 90, 11);
  const n2 = valueNoise(x, z, 28, 12);
  const n3 = valueNoise(x, z, 9, 13);
  if (deep) {
    // The sea bed: pale sand, meadows of sea grass, stones on the steep sides.
    out.copy(DEEP_SAND).lerp(tmp.copy(DEEP_SAND_HIGH), smooth01(20, 90, h + n2 * 10));
    const grass = smooth01(0.12, 0.5, n1 * 0.8 + n2 * 0.45);
    const rock = smooth01(0.42, 0.8, slope + n2 * 0.1);
    out.lerp(tmp.copy(SEA_GRASS).multiplyScalar(1 + n3 * 0.12), grass * 0.85);
    out.lerp(tmp.copy(DEEP_ROCK).multiplyScalar(1 + n2 * 0.15), rock * 0.9);
    mix.only(GROUND.base).over(GROUND.gravel, smooth01(0.3, 0.7, -n2 - n1 * 0.3) * 0.8).over(GROUND.cover, grass).over(GROUND.rock, rock);
    return out.multiplyScalar(1 + n3 * 0.05);
  }
  if (volcanic) {
    mix.only(GROUND.base);
    if (h < -2) {
      out.copy(BLACK_SAND).lerp(SEABED, smooth01(-2, -40, h + n2 * 3));
      return out.multiplyScalar(1 + n3 * 0.04);
    }
    // Black sand at the shore, ash and dark basalt up the cone, old lava flows in rust, the crater glowing.
    out.copy(ASH).lerp(BASALT, smooth01(20, 120, h + n1 * 18));
    out.lerp(tmp.copy(LAVA_OLD), smooth01(0.35, 0.85, n1 * 0.8 - n2 * 0.5) * 0.55);
    out.multiplyScalar(1 + n3 * 0.07);
    out.lerp(tmp.copy(BASALT).multiplyScalar(0.8), smooth01(0.5, 0.9, slope + n2 * 0.08) * 0.6);
    out.lerp(tmp.copy(BLACK_SAND), 1 - smooth01(3, 9, h + n2 * 2));
    out.lerp(tmp.copy(ASH).multiplyScalar(0.85), path * smooth01(4, 8, h) * 0.8);
    mix
      .only(GROUND.cover)
      .over(GROUND.lava, smooth01(-0.25, 0.25, n1 * 0.8 - n2 * 0.5) * smooth01(14, 40, h))
      .over(GROUND.rock, smooth01(0.5, 0.9, slope + n2 * 0.08) * 0.9)
      .over(GROUND.base, 1 - smooth01(3, 9, h + n2 * 2))
      .over(GROUND.gravel, path * smooth01(4, 8, h));
    const r = Math.hypot(x, z) * crater;
    mix.over(GROUND.lava, smooth01(170, 120, r + n2 * 12) * smooth01(90, 110, h));
    out.lerp(tmp.copy(EMBER), smooth01(110, 60, r + n2 * 12) * smooth01(130, 100, h) * 0.85);
    return out;
  }
  if (snow) {
    mix.only(GROUND.base);
    if (h < -2) {
      out.copy(ICE).lerp(SEABED, smooth01(-2, -40, h + n2 * 3));
      return out.multiplyScalar(1 + n3 * 0.04);
    }
    // Drifts with blue shade in hollows, grey rock on steep faces, an icy shore.
    out.copy(SNOW_LOW).lerp(SNOW_HIGH, smooth01(0, 80, h + n1 * 14));
    out.lerp(tmp.copy(SNOW_BLUE), smooth01(0.2, 0.9, -n2 * 0.8 - n1 * 0.4) * 0.6);
    out.multiplyScalar(1 + n3 * 0.03);
    const rock = tmp.copy(ROCK).lerp(ROCK_DARK, smooth01(-0.3, 0.6, n3 + n2 * 0.5));
    out.lerp(rock, smooth01(0.55, 0.95, slope + n2 * 0.08) * 0.8);
    out.lerp(tmp.copy(ICE), 1 - smooth01(-2, 3, h + n3 * 0.4));
    out.lerp(tmp.copy(SNOW_BLUE).multiplyScalar(0.92), path * smooth01(4, 8, h) * 0.5);
    mix
      .only(GROUND.cover)
      .over(GROUND.rock, smooth01(0.55, 0.95, slope + n2 * 0.08))
      .over(GROUND.base, 1 - smooth01(-1, 4, h + n3 * 0.4))
      .over(GROUND.path, path * smooth01(4, 8, h));
    return out;
  }
  mix.only(GROUND.base);
  if (h < -2) {
    out.copy(WET_SAND).lerp(SEABED, smooth01(-2, -40, h + n2 * 3));
    return out.multiplyScalar(1 + n3 * 0.04);
  }
  // Meadows: lush and dry patches, darker in hollows, lighter on crests.
  out.copy(ind ? SCRUB_LOW : GRASS_LOW).lerp(ind ? SCRUB_HIGH : GRASS_HIGH, smooth01(7, 115, h + n1 * 14));
  out.lerp(tmp.copy(ind ? SCRUB_DRY : GRASS_DRY), smooth01(0.35, 0.8, n1 * 0.7 + n2 * 0.5) * 0.55);
  out.lerp(tmp.copy(ind ? SCRUB_DEEP : GRASS_DEEP), smooth01(0.3, 0.9, -n2 * 0.8 - n1 * 0.3) * 0.45);
  out.multiplyScalar(1 + n3 * 0.06);
  // Concrete round the plant buildings.
  if (apron > 0) out.lerp(tmp.copy(APRON).multiplyScalar(1 + n3 * 0.05 + n2 * 0.04), apron);
  // Paths of trodden earth (roads on the plant).
  out.lerp(tmp.copy(ind ? ASPHALT : DIRT).multiplyScalar(1 + n3 * 0.08), path * smooth01(4, 8, h) * 0.9);
  // Sand near the water line, with darker drifts and a wet band.
  const sand = tmp.copy(SAND).lerp(SAND_DARK, smooth01(-0.2, 0.6, n2) * 0.7);
  out.lerp(sand, 1 - smooth01(4, 10, h + n2 * 2));
  out.lerp(tmp.copy(WET_SAND), 1 - smooth01(-2, 1.8, h + n3 * 0.4));
  // Rock on steep slopes and near the summit, streaked.
  const rock = tmp.copy(ROCK).lerp(ROCK_DARK, smooth01(-0.3, 0.6, n3 + n2 * 0.5));
  out.lerp(rock, smooth01(0.5, 0.9, slope + n2 * 0.08) * smooth01(6, 12, h));
  out.lerp(tmp.copy(PEAK), smooth01(118, 145, h + n2 * 4));
  mix.only(GROUND.cover);
  if (apron > 0) mix.over(GROUND.paved, apron);
  mix
    .over(GROUND.path, path * smooth01(4, 8, h))
    .over(GROUND.base, 1 - smooth01(4, 10, h + n2 * 2))
    .over(GROUND.rock, Math.max(smooth01(0.5, 0.9, slope + n2 * 0.08) * smooth01(6, 12, h), smooth01(118, 145, h + n2 * 4)));
  return out;
}

/**
 * Smooth-shaded terrain sampled from the island's height function, coloured
 * per vertex, with painted textures blended over it (ground.ts) so close-ups
 * read as grass, sand and rock instead of flat paint.
 */
export function buildTerrain(island: Island, far = false): THREE.LOD[] {
  const extent = island.radius * 1.35;
  const details = far ? [...TERRAIN_LODS, TERRAIN_FAR] : TERRAIN_LODS;
  // A whole number of the coarsest cells (see terrainIndex).
  const coarse = details[details.length - 1].step;
  const n = Math.ceil((extent * 2) / TERRAIN_STEP / coarse) * coarse;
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
  const ground = new Uint8Array(pos.count * 4);
  const mix = new GroundMix();
  const c = new THREE.Color();
  const path = footpaths(island);
  const ind = island.level.theme === 'industrial';
  const plant = ind ? island.obstacles.filter((o) => PLANT_KINDS.has(o.kind)) : [];
  const apronAt = (x: number, z: number): number => {
    let a = 0;
    for (const o of plant) {
      const dx = x - o.x;
      const dz = z - o.z;
      const c = Math.cos(-o.angle);
      const s = Math.sin(-o.angle);
      const lx = Math.abs(dx * c - dz * s) - o.halfWidth;
      const lz = Math.abs(dx * s + dz * c) - o.halfDepth;
      const d = Math.max(lx, lz);
      a = Math.max(a, 1 - smooth01(16, 26, d));
    }
    return a;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = pos.getY(i);
    const slope = Math.sqrt(Math.max(0, 1 - nor.getY(i) ** 2)) / Math.max(0.2, nor.getY(i));
    terrainColor(h, slope, x, z, h > 3 ? path(x, z) : 0, c, ind, ind && h > 3 ? apronAt(x, z) : 0, island.level.theme === 'snow', island.level.theme === 'volcanic', mix, !!island.level.underwater, island.level.crater ? CRATER_ISLAND / island.radius : 1);
    colors.set([c.r, c.g, c.b], i * 3);
    for (let k = 0; k < 4; k++) ground[i * 4 + k] = Math.round(mix.w[k + 1] * 255);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('ground', new THREE.BufferAttribute(ground, 4, true));
  const mat = groundMaterial(island.level.theme ?? 'green');
  // Cut the grid into square tiles that share the vertex buffers, so the
  // tiles behind the camera are not drawn and the far ones are coarser.
  const out: THREE.LOD[] = [];
  const row = n + 1;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let tz = 0; tz < n; tz += TERRAIN_TILE) {
    for (let tx = 0; tx < n; tx += TERRAIN_TILE) {
      const x1 = Math.min(n, tx + TERRAIN_TILE);
      const z1 = Math.min(n, tz + TERRAIN_TILE);
      box.makeEmpty();
      for (let j = tz; j <= z1; j++) for (let i = tx; i <= x1; i++) box.expandByPoint(v.fromBufferAttribute(pos, j * row + i));
      const lod = new THREE.LOD();
      box.getCenter(lod.position);
      for (const { step, from } of details) {
        const tile = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'color', 'ground']) tile.setAttribute(name, geo.attributes[name]);
        const index = terrainIndex(row, tx, tz, x1, z1, step);
        tile.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
        tile.boundingBox = box.clone();
        tile.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const m = new THREE.Mesh(tile, mat);
        m.receiveShadow = true;
        m.position.copy(lod.position).negate();
        lod.addLevel(m, from, 0.06);
      }
      lod.userData.steady = true;
      out.push(lod);
    }
  }
  return out;
}

/** Seabed heights baked into a texture, read by the sea shader: y from -SEABED_LOW to +SEABED_HIGH. */
const SEABED_LOW = 60;
const SEABED_HIGH = 12;
const SEABED_SIZE = 512;
/** The map of an archipelago is five times as wide. */
const SEABED_WIDE = 2048;

/**
 * Bakes the terrain round the coast into a small texture (one byte per texel),
 * with the rocks and pier piles standing in the water stamped in, so the sea
 * knows how deep it is everywhere: waves calm down in the shallows, the water
 * turns turquoise over the sand and surf forms where it meets the shore.
 */
function bakeSeabed(island: Island, half: number, n = SEABED_SIZE): THREE.DataTexture {
  const data = new Uint8Array(n * n);
  const heights = new Float32Array(n * n);
  const cell = (2 * half) / n;
  heights.fill(-SEABED_LOW);
  for (const { x, z, land } of island.isles) {
    // Only where there is land about: the open sea between the isles is just deep.
    const r = island.isles.length > 1 ? land.radius * 1.4 : half;
    const span = (c: number) => [Math.max(0, Math.floor((c - r + half) / cell)), Math.min(n - 1, Math.ceil((c + r + half) / cell))];
    const [i0, i1] = span(x);
    const [j0, j1] = span(z);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        heights[j * n + i] = land.terrainHeight(-half + (i + 0.5) * cell - x, -half + (j + 0.5) * cell - z);
      }
    }
  }
  // Raise the seabed into a mound under a rock or pile: the sea foams round it.
  const stamp = (x: number, z: number, r: number, top: number) => {
    const i0 = Math.max(0, Math.floor((x - r * 1.6 + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((x + r * 1.6 + half) / cell));
    const j0 = Math.max(0, Math.floor((z - r * 1.6 + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((z + r * 1.6 + half) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(-half + (i + 0.5) * cell - x, -half + (j + 0.5) * cell - z) / r;
        const h = top - Math.max(0, d - 0.6) * 9;
        if (h > heights[j * n + i]) heights[j * n + i] = h;
      }
    }
  };
  for (const s of island.scenery) {
    if (s.kind === 'shoreRock') stamp(s.x, s.z, SCENERY_FOOTPRINT.shoreRock * s.scale * 0.55, 1.5);
  }
  for (const { x: ox, z: oz, land } of island.isles) {
    const p = land.pier;
    if (!p) continue;
    const c = Math.cos(p.angle);
    const s = Math.sin(p.angle);
    for (let x = 4; x < p.length; x += 24) {
      for (const z of [-8, 8]) stamp(ox + p.x + x * c - z * s, oz + p.z + x * s + z * c, 2.2, 0.6);
    }
  }
  for (let k = 0; k < n * n; k++) {
    const u = (heights[k] + SEABED_LOW) / (SEABED_LOW + SEABED_HIGH);
    data[k] = Math.round(Math.min(1, Math.max(0, u)) * 255);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Grid lines for the sea: every `fine` units across the coast (|v| < half),
 * then further and further apart up to `edge`; past `outer` it is all haze and
 * they thin out for good. Both axes share them, so the mesh has no cracks
 * where the spacing changes.
 */
function seaLines(half: number, fine: number, outer: number, edge: number): number[] {
  const lines: number[] = [];
  const steps = Math.ceil((2 * half) / fine);
  for (let k = 0; k <= steps; k++) lines.push(-half + (k * 2 * half) / steps);
  let v = half;
  let step = fine;
  while (v < edge) {
    step = v < outer ? Math.min(step * 1.25, 90) : step * 1.5;
    v = Math.min(edge, v + step);
    lines.push(v);
    lines.unshift(-v);
  }
  return lines;
}

/**
 * Grid lines for a sea that goes along with the camera: fine near it, coarser
 * further off. Each band has twice the spacing of the one before and keeps to
 * its multiples, and the sea moves by SEA_SNAP at a time, so the vertices stay
 * on the same spots of the map and the waves do not swim.
 */
const SEA_SNAP = 176;
function followLines(edge: number): number[] {
  const half: number[] = [];
  let v = 0;
  for (const [step, to] of [[11, 616], [22, 1144], [44, 2024], [88, 3168], [176, WIDE_REACH]]) {
    while (v < to) half.push((v += step));
  }
  half.push(edge);
  return [...half.map((h) => -h).reverse(), 0, ...half];
}

/**
 * The haze is complete at this distance at most (see the fog in sky.ts). The wind
 * at the end of the map stops the copter some 160 px out, the camera behind it.
 */
const SEA_REACH = 4200;
/** Over an archipelago the air is clearer, so that the next isle comes in sight (see 'clear' in sky.ts). */
const WIDE_REACH = 5632;
const CAMERA_ROOM = 600;
/** Grid cells along the side of a tile of the sea. */
const SEA_TILE = 40;

/**
 * Animated low-poly sea. Waves are displaced in the vertex shader and the
 * material is flat shaded, so the facets come from screen-space derivatives
 * and nothing is recomputed on the CPU. Round an island it reads the baked
 * seabed: the waves die down in the shallows, the water lightens to
 * turquoise over the sand, laps up and down the beach and draws its own surf.
 */
export class Sea {
  readonly root = new THREE.Group();
  private readonly mat: THREE.MeshPhongMaterial;
  private readonly time = { value: 0 };
  /** SeaSwell.ls: height in px (0 = calm), and the sim tick it is drawn at. */
  private readonly swell = { value: 0 };
  private readonly tick = { value: 0 };
  private readonly shallow = { value: new THREE.Color(SEA_SHALLOW) };
  private readonly deep = { value: new THREE.Color(SEA_DEEP) };

  /** In an archipelago the sea goes along with the camera; this is where it is. */
  private readonly at = { value: new THREE.Vector2(0, 0) };
  private readonly moving: THREE.Group | null;

  constructor(island: Island) {
    const openSea = !!island.level.sea;
    const wide = island.isles.length > 1;
    this.moving = wide ? new THREE.Group() : null;
    if (this.moving) this.root.add(this.moving);
    // The baked area: the whole terrain, plus a margin of open water.
    const half = openSea ? 1 : Math.max(...island.isles.map((i) => Math.max(Math.abs(i.x), Math.abs(i.z)) + i.land.radius * 1.4));
    const outer = island.playRadius * 2.5;
    // Wherever the camera can get to, the haze hides the sea before its edge.
    const edge = island.playRadius + CAMERA_ROOM + SEA_REACH;
    const xs = wide ? followLines(WIDE_REACH + CAMERA_ROOM) : openSea ? seaLines(outer / 70, outer / 70, outer, edge) : seaLines(half, 11, outer, edge);
    const n = xs.length;
    const pos = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 3;
        pos[k] = xs[i];
        pos[k + 2] = xs[j];
      }
    }
    // Leave out the cells well inside the island: nobody sees water under a hill.
    const dry = (x: number, z: number) => !openSea && !wide && island.terrainHeight(x, z) > 6;
    // Cut into tiles that share the vertices, so what is out of view is not worked out.
    const across = Math.ceil((n - 1) / SEA_TILE);
    const tiles: number[][] = Array.from({ length: across * across }, () => []);
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x0 = xs[i];
        const x1 = xs[i + 1];
        const z0 = xs[j];
        const z1 = xs[j + 1];
        if (x1 - x0 < 20 && z1 - z0 < 20 && dry(x0, z0) && dry(x1, z0) && dry(x0, z1) && dry(x1, z1) && dry((x0 + x1) / 2, (z0 + z1) / 2)) continue;
        const a = j * n + i;
        tiles[Math.floor(j / SEA_TILE) * across + Math.floor(i / SEA_TILE)].push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
    const position = new THREE.BufferAttribute(pos, 3);
    const up = new Float32Array(n * n * 3);
    for (let k = 1; k < up.length; k += 3) up[k] = 1;
    const normal = new THREE.BufferAttribute(up, 3);

    const seabed = openSea ? null : bakeSeabed(island, half, wide ? SEABED_WIDE : SEABED_SIZE);
    const mat = (this.mat = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x2e5562, shininess: 60, transparent: true, opacity: 1, flatShading: true }));
    if (seabed) mat.addEventListener('dispose', () => seabed.dispose());
    mat.blending = THREE.CustomBlending;
    mat.blendSrc = THREE.SrcAlphaFactor;
    mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.setMarked(false);
    const swellDir = `vec2(${Math.cos(SWELL.dir).toFixed(6)}, ${Math.sin(SWELL.dir).toFixed(6)})`;
    // The size of the baked area is written into the shader.
    mat.customProgramCacheKey = () => `sea ${half.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.uniforms.uAt = this.at;
      shader.uniforms.uSwell = this.swell;
      shader.uniforms.uTick = this.tick;
      shader.uniforms.uShallow = this.shallow;
      shader.uniforms.uDeep = this.deep;
      shader.uniforms.uSeabed = { value: seabed };
      shader.uniforms.uTex = TEX.uTex;
      shader.uniforms.uTexMode = TEX.uTexMode;
      Object.assign(shader.uniforms, HAZE);
      const common = `
        uniform float uTime;
        uniform sampler2D uSeabed;
        varying vec2 vSeaXZ;
        varying float vSeaY;
        float seabedAt(vec2 xz) {
          ${seabed ? `vec2 uv = (xz + ${half.toFixed(2)}) / ${(2 * half).toFixed(2)};
          if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return -${SEABED_LOW.toFixed(1)};
          return texture2D(uSeabed, uv).r * ${(SEABED_LOW + SEABED_HIGH).toFixed(1)} - ${SEABED_LOW.toFixed(1)};` : `return -${SEABED_LOW.toFixed(1)};`}
        }`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uSwell;\nuniform float uTick;\nuniform vec2 uAt;\nvarying vec3 vSeaAt;\n${common}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec2 seaXZ = position.xz + uAt;
          float seaDepth = -seabedAt(seaXZ);
          // Full waves out at sea, calm water in the shallows.
          float calm = smoothstep(0.5, 22.0, seaDepth);
          transformed.y += (sin(seaXZ.x * 0.012 + uTime * 1.3) * 2.2
            + cos(seaXZ.y * 0.015 + uTime * 1.1) * 1.8
            + sin((seaXZ.x + seaXZ.y) * 0.03 + uTime * 2.1) * 0.8) * calm
            + uSwell * smoothstep(${SWELL.calmDepth[0].toFixed(1)}, ${SWELL.calmDepth[1].toFixed(1)}, seaDepth) * sin(dot(seaXZ, ${swellDir}) * ${SWELL.k.toFixed(8)} - uTick * ${SWELL.w.toFixed(8)});
          // The water laps slowly up and down the beach.
          transformed.y += (1.0 - smoothstep(0.0, 14.0, seaDepth)) * 0.55 * sin(uTime * 0.75 + dot(seaXZ, vec2(0.004, 0.003)) * 6.2831);
          vSeaXZ = seaXZ;
          vSeaY = transformed.y;
          vSeaAt = vec3(seaXZ.x, transformed.y, seaXZ.y);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec3 uShallow;\nuniform vec3 uDeep;\nuniform sampler2DArray uTex;\nuniform vec2 uTexMode;\n${common}\n${SEA_HAZE}
        varying vec3 vSeaAt;
        vec2 seaSlope = vec2(0.0);
        /** The painted water: x lace of foam, yz slope of the ripples, w light dancing on the bottom. */
        vec4 water(vec2 uv) { return texture(uTex, vec3(uv, ${layerIndex('water')}.0)); }
        float seaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float seaNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), f.x), mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Water depth under this point, then colour and clarity from it.
          float d = vSeaY - seabedAt(vSeaXZ);
          float n1 = seaNoise(vSeaXZ * 0.06 + vec2(uTime * 0.05, 0.0));
          float n2 = seaNoise(vSeaXZ * 0.21 - vec2(0.0, uTime * 0.12));
          float deepness = smoothstep(0.0, 28.0, d);
          diffuseColor.rgb = mix(uShallow, uDeep, deepness);
          diffuseColor.a = mix(0.5, 0.86, smoothstep(0.0, 18.0, d));
          // Ripples: two sheets of them drifting across each other (one, and still light, on low quality).
          vec4 w1 = water(vSeaXZ / 96.0 + uTime * vec2(0.011, 0.017));
          vec4 w2 = uTexMode.y > 0.5 ? w1 : water(vec2(vSeaXZ.y, -vSeaXZ.x) / 41.0 + uTime * vec2(-0.023, 0.014));
          seaSlope = (w1.yz + w2.yz - 1.004) * mix(0.35, 0.8, deepness);
          diffuseColor.rgb *= 1.0 + dot(seaSlope, vec2(0.18, 0.42));
          // Sunlight gathered by the ripples plays over the sand.
          float shine = uTexMode.y > 0.5 ? w1.w * 0.5 : min(w1.w + 0.15, water(vSeaXZ / 63.0 + seaSlope * 0.08 - uTime * vec2(0.013, 0.009)).w * 1.3);
          diffuseColor.rgb += uShallow * shine * 0.75 * smoothstep(0.4, 3.0, d) * (1.0 - smoothstep(6.0, 24.0, d));
          // Surf: a broken white edge where the water meets the shore, and
          // lines of foam rolling in over the shallows.
          float edge = 1.0 - smoothstep(0.0, 0.7 + n1 * 1.6, d);
          float roll = fract(d * 0.11 - uTime * 0.16 + n1 * 0.35);
          float lines = smoothstep(0.82, 0.97, roll) * (1.0 - smoothstep(1.0, 9.0 + n2 * 4.0, d)) * smoothstep(0.32, 0.62, n2);
          // Foam is a lace that tears as it thins; out at sea a few flecks of it drift by.
          float lace = max(water(vSeaXZ / 52.0 + seaSlope * 0.05).x, w1.x * 0.7);
          float cover = max(edge, lines * 0.85);
          float foam = clamp(smoothstep(0.62, 1.0, edge) + cover * (0.3 + lace * 1.1), 0.0, 1.0);
          foam = max(foam, lace * lace * deepness * 0.3 * smoothstep(0.62, 0.9, seaNoise(vSeaXZ * 0.013 + uTime * 0.02)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), foam * 0.92);
          diffuseColor.a = mix(diffuseColor.a, 0.95, foam);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          normal = normalize(normal + (viewMatrix * vec4(seaSlope.x, 0.0, seaSlope.y, 0.0)).xyz * uTexMode.x * 0.9);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `// With the distance it turns into the sea painted on the sky (sky.ts), and ends there unseen.
          vec3 seaRay = vSeaAt - cameraPosition;
          float seaFar = length(seaRay);
          seaRay /= seaFar;
          vec3 moonlight = vec3(0.0);
          if (uGlint.r > 0.0) {
            // A path of moonlight, broken up by the ripples.
            vec3 up = inverseTransformDirection(normal, viewMatrix);
            float glint = max(0.0, dot(reflect(seaRay, normalize(up * vec3(0.6, 1.0, 0.6))), uGlowDir));
            moonlight = uGlint * (pow(glint, 420.0) * 1.6 + pow(glint, 24.0) * 0.12);
          }
          float seaHaze = smoothstep(fogNear * 0.55, fogFar, seaFar);
          outgoingLight *= mix(1.0, seaLanes(vSeaAt.xz, seaFar), smoothstep(8.0, 40.0, d));
          // The moonlight carries on through the haze, up to where the sea ends.
          outgoingLight = mix(outgoingLight, farSea(seaRay), seaHaze) + moonlight * (1.0 - seaHaze * seaHaze);
          diffuseColor.a = mix(diffuseColor.a, 1.0, seaHaze);
          #include <opaque_fragment>`,
        )
        .replace('#include <fog_fragment>', '');
    };
    tiles.forEach((idx, k) => {
      if (idx.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', position);
      geo.setAttribute('normal', normal);
      geo.setIndex(new THREE.BufferAttribute(n * n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
      const i0 = (k % across) * SEA_TILE;
      const j0 = Math.floor(k / across) * SEA_TILE;
      // Room for the waves and the swell.
      const box = new THREE.Box3(new THREE.Vector3(xs[i0], -45, xs[j0]), new THREE.Vector3(xs[Math.min(n - 1, i0 + SEA_TILE)], 45, xs[Math.min(n - 1, j0 + SEA_TILE)]));
      geo.boundingBox = box;
      geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      (this.moving ?? this.root).add(mesh);
    });
    if (!openSea) {
      // The seabed goes on past the end of the terrain, or the sky would show through the water there.
      const end = wide ? xs[n - 1] : edge;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * end, 2 * end).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: SEABED }));
      floor.position.y = -SEABED_LOW;
      (this.moving ?? this.root).add(floor);
    }
  }

  /** Keeps the sea of an archipelago round the camera. */
  follow(x: number, z: number): void {
    if (!this.moving) return;
    this.at.value.set(Math.round(x / SEA_SNAP) * SEA_SNAP, Math.round(z / SEA_SNAP) * SEA_SNAP);
    this.moving.position.set(this.at.value.x, 0, this.at.value.y);
  }

  /** Storm colours: a darker, greyer sea. */
  setStorm(on: boolean): void {
    this.shallow.value.set(on ? SEA_SHALLOW_STORM : SEA_SHALLOW);
    this.deep.value.set(on ? SEA_DEEP_STORM : SEA_DEEP);
    this.mat.specular.set(on ? 0x34474d : 0x2e5562);
  }

  /**
   * `on`: water leaves no alpha behind, the sign for post.ts to keep contact
   * shade off it. Not for drawing straight to the page, where it would be a hole.
   */
  setMarked(on: boolean): void {
    this.mat.blendSrcAlpha = on ? THREE.ZeroFactor : THREE.OneFactor;
    this.mat.blendDstAlpha = on ? THREE.ZeroFactor : THREE.OneMinusSrcAlphaFactor;
  }

  /** `tick` may be fractional (interpolated between sim steps). Matches Island.swellAt out at sea. */
  update(time: number, tick = 0, swell = 0): void {
    this.time.value = time;
    this.tick.value = tick;
    this.swell.value = swell;
  }
}

export interface Floater {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
}

export interface Gull {
  bird: Seagull;
  root: THREE.Object3D;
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
  /** What it sails round. */
  x: number;
  z: number;
}

/** What stands on an isle, hidden once the haze has swallowed it. */
export interface IsleView {
  x: number;
  z: number;
  radius: number;
  parts: THREE.Object3D[];
}

/**
 * Uniforms shared by the swaying vegetation and umbrellas: uWash is the rotor
 * downwash (copter x, z, strength 0..1, time), uWind the breeze (x, z sway in px).
 */
export const SWAY = {
  uWash: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWind: { value: new THREE.Vector3(0, 0, 0) },
  /** Camera and what it looks at: foliage in between is dithered away. */
  uCam: { value: new THREE.Vector3(0, 0, 0) },
  uTarget: { value: new THREE.Vector3(0, 0, 0) },
  /** Where grass starts to fade and where it is gone, in px from the camera. */
  uTiny: { value: new THREE.Vector2(1e6, 2e6) },
};

/** Sets how far detail reaches, for a graphics quality. */
export function setReach(world: WorldView, q: keyof typeof LOD_REACH): void {
  const k = LOD_REACH[q];
  for (const lod of world.lods) lod.levels.forEach((l, i) => (l.distance = lod.userData.from[i] * (lod.userData.steady ? 1 : k)));
  // A cell goes by the distance of its middle: its near edge must have faded by then.
  const gone = TINY_DISTANCE * k - SCENERY_CELL * 0.75;
  SWAY.uTiny.value.set(gone - TINY_FADE * k, gone);
}

/** How easily each kind bends, per unit of `bend` (height above its foot). */
const FLEX: Partial<Record<SceneryItem['kind'], number>> = {
  palm: 1,
  tree: 0.45,
  bush: 0.6,
  umbrella: 0.55,
  grass: 3,
  flower: 2.4,
};

/**
 * Adds rotor wash and wind sway to a scenery material (vertices carry a `bend`
 * attribute). `tiny` plants also fade out with the distance.
 */
function swaying(mat: THREE.Material, tiny = false): THREE.Material {
  const m = mat.clone();
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uWash = SWAY.uWash;
    shader.uniforms.uWind = SWAY.uWind;
    shader.uniforms.uCam = SWAY.uCam;
    shader.uniforms.uTarget = SWAY.uTarget;
    shader.uniforms.uTiny = SWAY.uTiny;
    // Foliage between the camera and the copter, or right in front of the
    // lens, fades out with a dither, so leaves never hide the copter.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCam;\nuniform vec3 uTarget;\nuniform vec2 uTiny;\nvarying vec3 vSwayWorld;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 seg = uTarget - uCam;
          float len2 = max(dot(seg, seg), 1.0);
          float t = clamp(dot(vSwayWorld - uCam, seg) / len2, 0.0, 1.0);
          float d = length(vSwayWorld - (uCam + seg * t));
          float lens = 1.0 - smoothstep(14.0, 34.0, length(vSwayWorld - uCam));
          float tube = (1.0 - smoothstep(16.0, 30.0, d)) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.85, 0.97, t));
          float fade = max(lens, tube * 0.85);
          ${tiny ? 'fade = max(fade, smoothstep(uTiny.x, uTiny.y, length(vSwayWorld - uCam)));' : ''}
          float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (fade > 0.0 && noise < fade) discard;
        }`,
      );
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bend;\nuniform vec4 uWash;\nuniform vec3 uWind;\nvarying vec3 vSwayWorld;')
      .replace('#include <project_vertex>', 'vSwayWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>')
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
  m.customProgramCacheKey = () => `${key}|sway${tiny}`;
  return m;
}

export interface WorldView {
  group: THREE.Group;
  sea: Sea;
  pads: PadModel[];
  clouds: THREE.Group;
  beams: THREE.Object3D[];
  /** Where the gas flares of oil rigs burn. */
  flares: THREE.Object3D[];
  floaters: Floater[];
  gulls: Gull[];
  sailboats: Sailboat[];
  /** Small scenery (grass, flowers, shells) that low quality leaves out. */
  detail: THREE.Object3D[];
  /** Everything that is simpler, or gone, far from the camera: ground, plants, clouds, small scenery. */
  lods: THREE.LOD[];
  isles: IsleView[];
}

/** Leaves out the isles that are too far off to be seen. */
export function showIsles(world: WorldView, eye: THREE.Vector3): void {
  if (world.isles.length < 2) return;
  for (const i of world.isles) {
    const near = Math.hypot(eye.x - i.x, eye.z - i.z) - i.radius < WIDE_REACH;
    for (const p of i.parts) p.visible = near;
  }
}

/**
 * Models that come back in level after level, built once. A level that ends
 * frees their copies on the graphics card; what is kept here goes up again.
 */
const kept = new Map<string, unknown>();
function keep<T>(key: string, make: () => T): T {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key) as T;
}

/** A power plant building or machine, its front facing the sea. */
function buildPlantPart(island: Island, o: Island['obstacles'][number], twins: Map<string, THREE.Object3D>): THREE.Object3D {
  const h = o.top - o.base;
  // The towers and transformers of a plant are all alike: build one, copy the rest.
  const twin = (make: () => THREE.Object3D): THREE.Object3D => {
    const key = `${o.kind} ${o.halfWidth} ${o.halfDepth} ${Math.round(h)}`;
    if (!twins.has(key)) twins.set(key, make());
    return twins.get(key)!.clone();
  };
  const place = (obj: THREE.Object3D, sink = 3): THREE.Object3D => {
    obj.position.set(o.x, o.base - sink, o.z);
    obj.rotation.y = -o.angle + Math.PI;
    return obj;
  };
  switch (o.kind) {
    case 'cooling':
      return place(twin(() => buildCoolingTower(o.halfWidth, Math.round(h) + 3)));
    case 'reactor':
      return place(twin(() => buildReactor(o.halfWidth, o.halfDepth, Math.round(h) + 3)));
    case 'rodLab': {
      const g = place(new THREE.Group());
      g.updateMatrixWorld(true);
      const stacks: [number, number, number][] = island.obstacles
        .filter((s) => s.kind === 'stack' && Math.hypot(s.x - o.x, s.z - o.z) < o.halfWidth + o.halfDepth)
        .map((s) => {
          const v = g.worldToLocal(new THREE.Vector3(s.x, o.base, s.z));
          return [v.x, v.z, s.top - s.base];
        });
      g.add(buildRodLab(o.halfWidth, o.halfDepth, h + 3, stacks));
      return g;
    }
    case 'transformer':
      return place(twin(() => buildTransformer(o.halfWidth, o.halfDepth, Math.round(h) + 2)), 2);
    case 'rodPod':
      return place(buildRodPod(o.halfWidth, o.halfDepth, h + 2), 2);
    default:
      // Steam valves are animated: the plant layer draws them.
      return new THREE.Group();
  }
}

export function buildWorld(island: Island): WorldView {
  const group = new THREE.Group();
  // Level 8 is open sea: no island.
  const openSea = !!island.level.sea;
  // Under water the surface is overhead (see missions/undersea.ts).
  const deep = !!island.level.underwater;
  const sea = new Sea(island);
  if (!deep) group.add(sea.root);
  const rand = rng(99);

  const lods: THREE.LOD[] = [];
  const detail: THREE.LOD[] = [];
  const beams: THREE.Object3D[] = [];
  const flares: THREE.Object3D[] = [];
  const floaters: Floater[] = [];
  const twins = new Map<string, THREE.Object3D>();
  const several = island.isles.length > 1;

  /** The building or machine that stands for an obstacle, where it has one. */
  const build = (host: THREE.Group, land: Island, o: Island['obstacles'][number], i: number): void => {
    // The first isle shares its models with the other levels; the next ones need their own.
    const own = i ? ` of isle ${i}` : '';
    if (o.kind === 'hq') {
      const hq = keep(`hq ${o.halfWidth} ${o.halfDepth} ${o.top - o.base}${own}`, () => buildHQ(o.halfWidth, o.halfDepth, o.top - o.base));
      hq.position.set(o.x, o.base - 4, o.z);
      hq.rotation.y = -o.angle;
      host.add(hq);
    } else if (o.kind === 'oilrig') {
      const rig = buildOilRig(o.top);
      rig.root.position.set(o.x, 0, o.z);
      rig.root.rotation.y = -o.angle;
      host.add(rig.root);
      flares.push(rig.flare);
    } else if (o.kind === 'cabin') {
      const cabin = buildSnowCabin(o.halfWidth, o.halfDepth, o.top - o.base);
      cabin.position.set(o.x, o.base - 3, o.z);
      cabin.rotation.y = -o.angle + Math.PI;
      host.add(cabin);
    } else if (PLANT_KINDS.has(o.kind)) {
      host.add(buildPlantPart(land, o, twins));
    } else if (o.kind === 'lighthouse') {
      const lh = keep(`lighthouse ${o.top - o.base}${own}`, () => buildLighthouse(o.top - o.base));
      lh.root.position.set(o.x, o.base - 3, o.z);
      host.add(lh.root);
      beams.push(lh.beam);
    }
  };

  const isles: IsleView[] = island.isles.map(({ x, z, land }, i) => {
    // What stands still is laid out round the middle of its isle.
    const host = new THREE.Group();
    host.position.set(x, 0, z);
    // The plants stay in map coordinates: the wind in their shader needs them.
    const plants = new THREE.Group();
    group.add(host, plants);

    const ground = openSea ? [] : buildTerrain(land, several);
    if (ground.length) host.add(...ground);
    for (const o of land.obstacles) build(host, land, o, i);

    const scenery = buildScenery(land, x, z);
    if (scenery.lods.length) plants.add(...scenery.lods);
    if (scenery.detail.length) plants.add(...scenery.detail);
    const beach = deep ? [] : buildBeachDecor(land);
    if (beach.length) host.add(...beach);
    lods.push(...ground, ...scenery.lods);
    detail.push(...scenery.detail, ...beach);

    // Pier with two moored boats.
    const p = land.pier;
    if (p) {
      const pier = buildPier(p.length);
      pier.position.set(p.x, 5, p.z);
      pier.rotation.y = -p.angle;
      host.add(pier);
      const along = (d: number, side: number): [number, number] => [
        p.x + Math.cos(p.angle) * d - Math.sin(p.angle) * side,
        p.z + Math.sin(p.angle) * d + Math.cos(p.angle) * side,
      ];
      [
        [p.length * 0.55, 24, 0x2f6fd0],
        [p.length * 0.85, -24, 0xd8462b],
      ].forEach(([d, side, color], k) => {
        const boat = keep(`boat ${color}${i ? ` of isle ${i}` : ''}`, () => buildBoat(color));
        const [bx, bz] = along(d, side);
        boat.position.set(bx, 0, bz);
        boat.rotation.y = -p.angle + (k ? 0.1 : -0.08);
        host.add(boat);
        floaters.push({ obj: boat, baseY: 0, phase: k * 1.7 + i });
      });
    }
    return { x, z, radius: land.radius * 1.4, parts: [host, plants] };
  });
  // Out at sea, between the isles.
  if (several) for (const o of island.obstacles) if (o.kind === 'oilrig') build(group, island, o, 0);

  const pads = island.helipads.map((p) => {
    const model = buildHelipad(p.radius, p.isBase);
    model.root.position.set(p.x, p.top, p.z);
    group.add(model.root);
    return model;
  });

  // Sailing boats circling far offshore.
  const sailboats: Sailboat[] = [];
  for (let i = 0; i < (deep ? 0 : 3); i++) {
    const s = keep(`sailboat ${i}`, buildSailboat);
    group.add(s);
    // Each round an isle of its own, where there are several.
    const { x, z, land } = island.isles[(i * 3) % island.isles.length];
    sailboats.push({ obj: s, x, z, radius: land.radius * (1.55 + (several ? 0 : i * 0.25)), speed: 0.012 + rand() * 0.01, phase: rand() * Math.PI * 2 });
  }

  // Seagulls circling over the coast (their flight is in the sim: Island.gulls).
  const gulls: Gull[] = island.gulls.map((f) => {
    const bird = newSeagull();
    bird.root.scale.setScalar(1.4);
    group.add(bird.root);
    return { bird, root: bird.root, speed: f.speed, phase: f.phase, state: 'fly', vel: new THREE.Vector3(), spin: new THREE.Vector3(), timer: 0 };
  });

  const clouds = new THREE.Group();
  const puffs = { near: [] as CellPart[], far: [] as CellPart[] };
  const shapes = Array.from({ length: 9 }, () => buildCloud(rand));
  // A map of many isles is wider than its sky is deep in haze: more clouds, but not as many for its size.
  for (let i = 0; i < (several ? 70 : 26); i++) {
    const shape = shapes[i % shapes.length];
    const c = new THREE.Group().add(shape.near.clone(), shape.far.clone());
    c.scale.setScalar(0.8 + rand() * 0.45);
    const a = rand() * Math.PI * 2;
    const r = several ? Math.sqrt(rand()) * island.playRadius * 1.15 : rand() * island.playRadius * 1.6;
    c.position.set(Math.cos(a) * r, 380 + rand() * 160, Math.sin(a) * r);
    c.rotation.y = rand() * Math.PI;
    c.updateMatrixWorld(true);
    for (const d of ['near', 'far'] as const) {
      const mesh = c.children[d === 'near' ? 0 : 1].children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      puffs[d].push({ ...toPart(mesh, mesh.matrixWorld), x: c.position.x, z: c.position.z });
    }
  }
  // Every cloud drifts together, in a few big pieces.
  clouds.add(...mergeInLods(puffs.near, puffs.far, CLOUD_CELL, CLOUD_NEAR));
  clouds.visible = !deep;
  group.add(clouds);
  lods.push(...(clouds.children as THREE.LOD[]), ...detail);
  for (const lod of lods) lod.userData.from = lod.levels.map((l) => l.distance);
  return { group, sea, pads, clouds, beams, flares, floaters, gulls, sailboats, detail, lods, isles };
}

/** Size of the square cells the scenery is merged in, in stage pixels. */
const SCENERY_CELL = 300;

/** How far from the camera plants and rocks keep their full detail, at high quality. */
const LOD_DISTANCE = 850;
/** Grass and flowers fade out over the last stretch before this, shells and pebbles just go: a pixel or two by then. */
const TINY_DISTANCE = 1900;
const TINY_FADE = 450;
const BEACH_DISTANCE = 1500;
/** Clouds are merged in cells this wide, and rounder up to this distance. */
const CLOUD_CELL = 900;
const CLOUD_NEAR = 1100;
/** Share of all those distances by graphics quality (not of the terrain's). */
export const LOD_REACH = { low: 0.35, medium: 0.65, high: 1 };

const swayCache = { plants: new Map<THREE.Material, THREE.Material>(), tiny: new Map<THREE.Material, THREE.Material>() };
function swayOf(mat: THREE.Material, tiny: boolean): THREE.Material {
  const cache = swayCache[tiny ? 'tiny' : 'plants'];
  let m = cache.get(mat);
  if (!m) {
    m = swaying(mat, tiny);
    cache.set(mat, m);
  }
  return m;
}

/**
 * Vegetation, rocks and beach props. Colours are baked into the vertices and
 * everything is merged per map cell: a handful of draw calls instead of
 * thousands, and the cells out of view (or out of the shadow map) are skipped.
 * Plants and rocks come in two levels of detail per cell. The small detail
 * (grass, flowers) is apart, so low quality can leave it out.
 */
function buildScenery(island: Island, ox = 0, oz = 0): { lods: THREE.LOD[]; detail: THREE.LOD[] } {
  const variants = (key: string, make: (seed: number) => THREE.Object3D) => keep(key, () => [0, 1, 2, 3].map((v) => make(v + 1)));
  const volcanic = island.level.theme === 'volcanic';
  const moss = !volcanic && island.level.theme !== 'snow' && !island.level.underwater;
  const umbrellas = keep('umbrellas', () => [0xe8262b, 0x2f6fd0, 0xffd23f, 0x3fb88a].map((c) => buildUmbrella(c)));
  /** Kinds with two levels of detail, and those that look the same at any distance. */
  const both = (detail: Detail): Partial<Record<SceneryItem['kind'], THREE.Object3D[]>> => ({
    palm: variants(`palm ${detail}`, (s) => buildPalm(s, detail)),
    tree: variants(`tree ${detail}`, (s) => buildTree(s, detail)),
    bush: variants(`bush ${detail}`, (s) => buildBush(s, detail)),
    rock: variants(`rock ${detail} ${volcanic} ${moss}`, (s) => buildRock(s, volcanic ? 0x4d4340 : undefined, moss, detail)),
    shoreRock: variants(`shoreRock ${detail} ${volcanic}`, (s) => buildRock(s + 10, volcanic ? 0x3d3533 : 0x8c8478, false, detail)),
    umbrella: umbrellas,
  });
  const near = both('near');
  const far = both('far');
  const tiny: Partial<Record<SceneryItem['kind'], THREE.Object3D[]>> = {
    grass: variants('grass', buildGrass),
    flower: variants('flower', buildFlowers),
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
  const holder = new THREE.Group();
  const plant = (s: SceneryItem, list: THREE.Object3D[], into: CellPart[]): void => {
    const obj = list[s.variant % list.length];
    holder.position.set(ox + s.x, s.y - (s.kind === 'shoreRock' ? 0 : 1), oz + s.z);
    holder.rotation.set(0, s.angle, 0);
    holder.scale.setScalar(s.scale * scale[s.kind]);
    holder.add(obj);
    holder.updateMatrixWorld(true);
    const flex = FLEX[s.kind] ?? 0;
    const height = 30 * s.scale * scale[s.kind];
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.noOutline) return;
      // Grass and flowers are too small to be worth a shadow.
      o.castShadow = !tiny[s.kind];
      o.receiveShadow = true;
      const part = toPart(o, o.matrixWorld);
      if (flex > 0) {
        // Bend grows with height above the foot, so trunks stay planted.
        const pos = part.geo.attributes.position;
        const bend = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          const h = Math.max(0, pos.getY(i) - s.y) / height;
          bend[i] = flex * Math.min(2, Math.pow(h, 1.5));
        }
        part.geo.setAttribute('bend', new THREE.BufferAttribute(bend, 1));
        part.mat = swayOf(part.mat, !!tiny[s.kind]);
        part.key += '|sway';
      }
      into.push({ ...part, x: ox + s.x, z: oz + s.z });
    });
    holder.remove(obj);
  };
  const parts = { near: [] as CellPart[], far: [] as CellPart[], tiny: [] as CellPart[] };
  for (const s of island.scenery) {
    if (tiny[s.kind]) plant(s, tiny[s.kind]!, parts.tiny);
    else {
      plant(s, near[s.kind]!, parts.near);
      plant(s, far[s.kind]!, parts.far);
    }
  }
  // Leaves swing up to a few tens of pixels in the rotor wash: leave room in the culling spheres.
  return { lods: mergeInLods(parts.near, parts.far, SCENERY_CELL, LOD_DISTANCE, 50), detail: mergeInLods(parts.tiny, [], SCENERY_CELL, TINY_DISTANCE, 50) };
}

/** Skins of starfish, each with the colour of its dots. The last ones are seldom seen. */
const STARFISH: [skin: number, dots: number][] = [[0xff7048, 0xfff0c0], [0xf59a34, 0xfff2cf], [0xe5506e, 0xffe0d6], [0xc2543a, 0xf6cf9a], [0x9a62c8, 0xf4dcff], [0x2fa6b8, 0xe6fff0], [0xffc61a, 0xffffff]];
const RARE_STARFISH = 0.12;

/** A starfish of a random kind and colour, painted from its model; null while that is not there. */
function buildStarfish(): THREE.Mesh | null {
  const shape = pickLook('starfish').wears[0] ?? 'plump';
  const color = Math.random() < RARE_STARFISH ? 4 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 4);
  // Its files may arrive between two levels: do not keep what is not there.
  if (!stiffShape('starfish', shape)) return null;
  return keep(`starfish ${shape} ${color}`, () => {
    const { geometry } = stiffShape('starfish', shape)!;
    const [skin, dots] = STARFISH[color].map((c) => new THREE.Color(c));
    const ink = new THREE.Color(0x2a1c26);
    const c = new THREE.Color();
    const mix = geometry.attributes.color;
    // The model says how to mix them: red is the shade, green the pale dots, blue the ink.
    for (let i = 0; i < mix.count; i++) {
      c.copy(skin).multiplyScalar(mix.getX(i)).lerp(dots, mix.getY(i)).lerp(ink, mix.getZ(i));
      mix.setXYZ(i, c.r, c.g, c.b);
    }
    return new THREE.Mesh(geometry, toon(0xffffff, { painted: true, tex: 'skin' }));
  });
}

/** Shells, starfish, driftwood and pebbles scattered on the beaches, merged per map cell. */
function buildBeachDecor(island: Island): THREE.LOD[] {
  const rand = rng(555);
  const kinds = ['shell', 'star', 'wood', 'pebbles'] as const;
  const protos = keep('beach', () => kinds.map((k) => [1, 2, 3].map((seed) => buildBeachBits(k, seed))));
  const parts: CellPart[] = [];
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
    // An icy shore has no shells or starfish, only driftwood and pebbles.
    const kind = island.level.theme === 'snow' || island.level.theme === 'volcanic' ? (roll < 0.3 ? 2 : 3) : roll < 0.4 ? 0 : roll < 0.65 ? 1 : roll < 0.8 ? 2 : 3;
    const seed = Math.floor(rand() * 3);
    const obj = (kind === 1 && buildStarfish()) || protos[kind][seed];
    holder.position.set(x, y - 0.3, z);
    holder.rotation.set(0, rand() * Math.PI * 2, 0);
    holder.scale.setScalar(0.9 + rand() * 0.4);
    holder.add(obj);
    holder.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.noOutline) return;
      o.castShadow = false;
      o.receiveShadow = true;
      parts.push({ ...toPart(o, o.matrixWorld), x, z });
    });
    holder.remove(obj);
    placed++;
  }
  return mergeInLods(parts, [], SCENERY_CELL, BEACH_DISTANCE);
}
