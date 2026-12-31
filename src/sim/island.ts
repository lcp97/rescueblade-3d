import { FUEL_ROD, ICEBERG, VOLCANO, STEAM_VALVE, SWELL, TILE_WIDTH, TRAFFIC, TRANSFORMER, WRECK } from './constants';
import { LevelDef, TileType, Scenery, baseTileIndex, stripPosition } from './level';

/**
 * Turns an original 1D level strip into a 3D island.
 *
 * The strip of N tiles is wrapped around the island as its coastline, read in
 * order: tile t sits at angle 2*pi*t/N. Each tile pushes the coast out (ground,
 * helipad) or pulls it in to make a bay (sea), and raises the land behind it
 * by its original height. The interior rises to a central hill.
 *
 * Everything here is pure and deterministic: the simulation queries it for
 * collisions and the renderer samples the very same functions to build meshes.
 */

export interface Helipad {
  tile: number;
  isBase: boolean;
  x: number;
  z: number;
  /** Height of the pad's surface. */
  top: number;
  radius: number;
  /** Level 8: the helideck of the ship, out at sea (no ground under it). */
  ship?: boolean;
}

export interface Obstacle {
  /** 'rigPart': a taller block on the rig (derrick, quarters), solid but drawn with the rig. */
  kind: 'hq' | 'lighthouse' | 'oilrig' | 'rigPart' | 'wreck' | 'cooling' | 'reactor' | 'rodLab' | 'stack' | 'transformer' | 'valve' | 'rodPod' | 'cabin' | 'mastFoot' | 'ship' | 'shipPart' | 'sub' | 'subTower' | 'berg' | 'liner' | 'catamaran';
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  /** Rotation around the vertical axis, radians. */
  angle: number;
  base: number;
  top: number;
}

export interface SceneryItem {
  kind: 'palm' | 'tree' | 'rock' | 'bush' | 'grass' | 'flower' | 'umbrella' | 'shoreRock';
  /** Picks one of a few model variants. */
  variant: number;
  x: number;
  z: number;
  y: number;
  scale: number;
  angle: number;
}

/**
 * Footprint radius of each scenery kind at scale 1 (render scale included),
 * used to keep models from intersecting each other.
 */
export const SCENERY_FOOTPRINT: Record<SceneryItem['kind'], number> = {
  palm: 16,
  tree: 20,
  bush: 14,
  rock: 13,
  shoreRock: 18,
  umbrella: 15,
  grass: 2,
  flower: 3,
};

/** Something the winch man can hook (Pickups.ls kinds). */
export interface PickupSpot {
  kind: 'treasure' | 'fuel' | 'tools' | 'coconuts';
  x: number;
  z: number;
  /** Ground height, or 0 for one floating in the sea. */
  y: number;
  floating: boolean;
}

/** Someone waiting to be winched up (Survivor.ls). */
export interface SurvivorSpot {
  x: number;
  z: number;
  /** Where his feet are: ground height, or the deck of his life raft. */
  y: number;
  raft: boolean;
  /** Index into Island.rafts of the raft he stands on. */
  raftIndex?: number;
  /** Index into Island.traffic of the aircraft he hangs from (YellowCopter.ls rider). */
  carrier?: number;
  /** Where he clings to the ship wreck, in its frame: along, across, height above the waterline. */
  wreckSeat?: [number, number, number];
  /** Level 6: waiting on a roof, so he will not run to a landed copter. */
  roof?: boolean;
  /** Level 7 (SnowSurvivor.ls): buried under a lump of snow, then stuck until pulled free. */
  buried?: boolean;
  /** Bermuda Triangle: up in the air (a tornado, a beam, the arm of a squid). */
  air?: boolean;
  /** Day 2: which place in which beam. */
  seat?: number;
}

/** CommTower.ls: a radio mast standing at (x, z), leaning towards `lean` (radians, world). */
export interface TowerSpot {
  x: number;
  z: number;
  base: number;
  lean: number;
}

/** Level 8: a hull lying along the ring of the open sea, `angle` along its length (bow at +along). */
export interface HullSpot {
  x: number;
  z: number;
  angle: number;
  /** Deck height above the sea. */
  deck: number;
}

/** WarHead.ls: a warhead screwed onto the submarine's deck. */
export interface WarheadSpot {
  x: number;
  y: number;
  z: number;
}

/** IceBerg.ls: a floating berg; its soldiers (BergEnemy.ls) stand on its flat top. */
export interface BergSpot {
  x: number;
  z: number;
  /** Direction along the ring, for the soldiers' starting offsets. */
  angle: number;
  top: number;
  radius: number;
}

export interface BergEnemySpot {
  berg: number;
  /** Starting offset along the berg (xSlide = targetOffset.locH). */
  along: number;
  /** Member 201: the one with the missile launcher. */
  gunner: boolean;
}

/** A wrecked ship listing in the swell (ShipWreck.ls). */
export interface WreckSpot {
  x: number;
  z: number;
  /** Direction of its keel, radians. */
  angle: number;
}

/** An inflatable life raft out at sea (LifeRaft.ls). */
export interface RaftSpot {
  x: number;
  z: number;
  /** Tube radius: bigger rafts for more people. */
  radius: number;
}

/**
 * An aircraft crossing the level (YellowCopter.ls). The original flies along
 * the strip at 2 px per tick; here it laps the island on a wide circle.
 */
export interface TrafficRoute {
  /** Radius of its circle around the island centre. */
  radius: number;
  /** Cruising altitude. */
  y: number;
  /** Angle at tick 0, radians. */
  phase: number;
  /** +1 anticlockwise, -1 clockwise. */
  dir: number;
  rider: boolean;
}

/** A burning palm tree (Flames.ls on scenery 7). */
export interface FireSpot {
  x: number;
  z: number;
  /** Ground height at the foot of the palm, or the roof it burns on. */
  y: number;
  /** Level 6: flames on a roof or bare ground, with no palm tree. */
  bare?: boolean;
}

/** FuelRod.ls: a rod standing in its pod; y is its foot. */
export interface RodSpot {
  x: number;
  z: number;
  y: number;
}

/** Transformer.ls or SteamValve.ls: where it stands and the top of its box. */
export interface HazardSpot {
  x: number;
  z: number;
  base: number;
  top: number;
  angle: number;
}

/** A seagull's circle (SeaGull.ls flies along the strip; here they circle). */
export interface GullFlight {
  cx: number;
  cz: number;
  radius: number;
  y: number;
  /** Radians per second, sign is the direction. */
  speed: number;
  phase: number;
}

/** Footprint radius of a pickup, for spacing against scenery. */
export const PICKUP_FOOTPRINT = 12;

export interface BuoySpot {
  x: number;
  z: number;
}

export interface SurfaceInfo {
  type: TileType;
  /** Height of whatever the copter would touch: land, pad, roof or water (0). */
  height: number;
  /** Index into `helipads` when over a pad. */
  pad: number;
}

/** Island scale: 1 means the coastline is as long as the original strip. */
const COAST_SCALE = 1.25;
const PAD_RADIUS = 52;
const PAD_RAISE = 8;
const PAD_FLAT_MARGIN = 70;
const SHALLOW_DEPTH = 16;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Small deterministic hash noise in [0, 1). */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
export function valueNoise(x: number, z: number, cell: number, seed: number): number {
  const fx = x / cell;
  const fz = z / cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = smoothstep(0, 1, fx - ix);
  const tz = smoothstep(0, 1, fz - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz) * 2 - 1;
}

/** Deterministic pseudo random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileReach(type: number): number {
  switch (type) {
    case TileType.Sea:
      return 0.6;
    case TileType.Shallows:
    case TileType.Shore:
      return 0.86;
    default:
      return 1;
  }
}

function tileLandHeight(type: number, height: number): number {
  switch (type) {
    case TileType.Sea:
      return 2;
    case TileType.Shallows:
    case TileType.Shore:
      return 4;
    default:
      return Math.max(height, 0) + 10;
  }
}

/** A piece of land and where its middle lies on the map. */
export interface Isle {
  name: string;
  x: number;
  z: number;
  /** In coordinates of its own, round its middle. */
  land: Island;
}

export class Island {
  readonly count: number;
  /** Radius of a coast made only of ground tiles. */
  readonly radius: number;
  /** Past this distance from the centre a soft wind pushes the copter back. */
  readonly playRadius: number;
  readonly helipads: Helipad[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly buoys: BuoySpot[] = [];
  readonly scenery: SceneryItem[] = [];
  /** Test props for the winch near the base (not part of the level 1 mission). */
  readonly pickups: PickupSpot[] = [];
  /** Bonus survivors around the island (level 1 has none in the original). */
  readonly survivors: SurvivorSpot[] = [];
  readonly gulls: GullFlight[] = [];
  readonly rafts: RaftSpot[] = [];
  readonly fires: FireSpot[] = [];
  readonly rods: RodSpot[] = [];
  readonly transformers: HazardSpot[] = [];
  readonly valves: HazardSpot[] = [];
  readonly towers: TowerSpot[] = [];
  /** Level 7 SnowBall.ls start. */
  snowball: { x: number; z: number } | null = null;
  wreck: WreckSpot | null = null;
  /** Level 8: the ship (base), the submarine, warheads, icebergs, soldiers, whale and black helicopter. */
  ship: HullSpot | null = null;
  sub: HullSpot | null = null;
  readonly warheads: WarheadSpot[] = [];
  readonly bergs: BergSpot[] = [];
  readonly bergEnemies: BergEnemySpot[] = [];
  whale: { x: number; z: number; angle: number } | null = null;
  blackCopter: { x: number; z: number } | null = null;
  /** Current tick, set by the game each step: the swell moves with it. */
  tick = 0;
  /** SeaSwell.ls swellHeight. */
  readonly swell: number;
  readonly traffic: TrafficRoute[] = [];
  /** Wooden pier next to the base: start on the shore, direction out to sea. */
  pier: { x: number; z: number; angle: number; length: number } | null = null;
  readonly baseTile: number;
  /** Start position and heading (radians, see Copter) of the copter. */
  readonly start: { x: number; z: number; y: number; heading: number };

  /** Takes trees, rocks and the like away from round a point. For missions that put something there. */
  clear(x: number, z: number, r: number): void {
    for (let i = this.scenery.length - 1; i >= 0; i--) {
      const s = this.scenery[i];
      const small = s.kind === 'grass' || s.kind === 'flower';
      if (Math.hypot(s.x - x, s.z - z) < (small ? r * 0.5 : r + SCENERY_FOOTPRINT[s.kind] * s.scale)) this.scenery.splice(i, 1);
    }
  }

  /** The land there is: one island, or the isles of an archipelago. */
  get isles(): readonly Isle[] {
    return [{ name: this.level.name, x: 0, z: 0, land: this }];
  }

  private readonly reach: number[];
  private readonly landHeight: number[];
  /** Shifts the noise and the dice, so that isles of a kind do not look alike. */
  private readonly seed: number;

  constructor(readonly level: LevelDef) {
    const { types, heights, scenery } = level.map;
    this.count = types.length;
    this.radius = (this.count * TILE_WIDTH * COAST_SCALE) / (2 * Math.PI);
    this.playRadius = level.isles ? (level.reach ?? this.radius * 2.1) : this.radius * 2.1;
    this.reach = types.map(tileReach);
    this.landHeight = types.map((t, i) => tileLandHeight(t, heights[i]));
    this.baseTile = baseTileIndex(level.map);
    this.swell = level.swell ?? 0;
    this.seed = level.seed ?? 0;
    this.start = { x: 0, z: 0, y: 0, heading: 0 };
    // An archipelago puts itself together from its isles (archipelago.ts).
    if (level.isles) return;

    // Helipads, on the coast at the middle of their tile.
    types.forEach((type, i) => {
      if (type !== TileType.Helipad) return;
      const t = i + 0.5;
      const r = this.coastRadius(t) * 0.78;
      const [x, z] = this.polar(t, r);
      const top = this.rawHeight(x, z) + PAD_RAISE;
      this.helipads.push({ tile: i, isBase: i === this.baseTile, x, z, top, radius: PAD_RADIUS });
    });

    // Rescue Control HQ: scenery 1 and 2 are its two halves on adjacent tiles.
    const hqTiles = scenery.flatMap((s, i) => (s === Scenery.HqLeft ? [i] : []));
    for (const i of hqTiles) {
      const t = i + 1;
      const r = this.coastRadius(t) * 0.62;
      const [x, z] = this.polar(t, r);
      const base = this.terrainHeight(x, z);
      this.obstacles.push({
        kind: 'hq',
        x,
        z,
        halfWidth: 58,
        halfDepth: 42,
        angle: this.tangentAngle(t),
        base,
        top: base + 120,
      });
    }

    // Lighthouse on the highest stretch of coast (not in the original map).
    if ((!level.theme || level.theme === 'tropical') && level.lighthouse !== false) {
      let best = -1;
      for (let i = 0; i < this.count; i++) {
        const near = this.helipads.some((p) => Math.abs(((p.tile - i + this.count + this.count / 2) % this.count) - this.count / 2) < 3);
        if (types[i] === TileType.Ground && !near && (best < 0 || heights[i] > heights[best])) best = i;
      }
      if (best >= 0) {
        const t = best + 0.5;
        const [x, z] = this.polar(t, this.coastRadius(t) * 0.84);
        const base = this.terrainHeight(x, z);
        this.obstacles.push({ kind: 'lighthouse', x, z, halfWidth: 14, halfDepth: 14, angle: 0, base, top: base + 130 });
      }
    }

    // Pier: first ground tile after the base whose coast is open sea.
    for (let k = 2; k < 8 && !level.underwater; k++) {
      const i = (this.baseTile + k) % this.count;
      if (types[i] !== TileType.Ground) continue;
      const t = i + 0.5;
      const [dx, dz] = this.polar(t, 1);
      let r = this.coastRadius(t) * 0.8;
      while (r < this.radius * 1.4 && this.terrainHeight(dx * r, dz * r) > 1) r += 2;
      this.pier = { x: dx * (r - 30), z: dz * (r - 30), angle: Math.atan2(dz, dx), length: 170 };
      break;
    }

    // Bell buoys: original strip position, pushed out to sea.
    for (const stageX of level.buoyStageX) {
      const t = stripPosition(level, stageX);
      let r = this.coastRadius(t);
      while (r < this.playRadius && this.terrainHeight(...this.polar(t, r)) > -40) r += 10;
      const [x, z] = this.polar(t, r + 40);
      this.buoys.push({ x, z });
    }

    this.placeShip();
    const base = this.helipads.find((p) => p.isBase) ?? this.helipads[0];
    if (base) Object.assign(this.start, { x: base.x, z: base.z, y: base.top, heading: this.tangentAngle(base.tile + 0.5) });

    this.placeOilRig();
    this.placeWreck();
    this.placePlant();
    this.placeSnow();
    this.placeSea();
    if (level.volcano) {
      const v = this.seaRing(level.volcano.blackCopter, 0);
      this.blackCopter = { x: v.x, z: v.z };
    }
    this.placeScenery();
    this.placeRafts();
    this.placeTraffic();
    this.placeBonusChest();

    const grand = rng(99 + this.seed);
    for (let i = 0; i < (level.underwater ? 0 : (level.gulls ?? 9)); i++) {
      const a = grand() * Math.PI * 2;
      const r = this.radius * (0.7 + grand() * 0.6);
      this.gulls.push({
        cx: Math.cos(a) * r,
        cz: Math.sin(a) * r,
        radius: 60 + grand() * 90,
        y: 150 + grand() * 120,
        speed: (0.35 + grand() * 0.25) * (grand() < 0.5 ? 1 : -1),
        phase: grand() * Math.PI * 2,
      });
    }
  }

  /** Where gull i is at time t (seconds): it circles and bobs. */
  gullAt(i: number, t: number): [number, number, number] {
    const g = this.gulls[i];
    const a = g.phase + t * g.speed;
    return [g.cx + Math.cos(a) * g.radius, g.y + Math.sin(t * 0.7 + g.phase) * 12, g.cz + Math.sin(a) * g.radius];
  }

  /** World position of strip position t (tiles) at distance r from the centre. */
  polar(t: number, r: number): [number, number] {
    const a = (t / this.count) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  /** Heading (radians) pointing along the coast towards increasing t. */
  tangentAngle(t: number): number {
    const a = (t / this.count) * Math.PI * 2;
    return a + Math.PI / 2;
  }

  /** Strip position in tiles of a world point. */
  stripAt(x: number, z: number): number {
    let a = Math.atan2(z, x);
    if (a < 0) a += Math.PI * 2;
    return (a / (Math.PI * 2)) * this.count;
  }

  private sampleTiles(values: number[], t: number): number {
    const n = this.count;
    const s = t - 0.5;
    const i0 = Math.floor(s);
    const f = smoothstep(0, 1, s - i0);
    const a = values[((i0 % n) + n) % n];
    const b = values[(((i0 + 1) % n) + n) % n];
    return lerp(a, b, f);
  }

  /** Distance from the centre to the shoreline at strip position t. */
  coastRadius(t: number): number {
    const a = (t / this.count) * Math.PI * 2;
    const wiggle = 1 + 0.035 * Math.sin(a * 5 + 1.3) + 0.02 * Math.sin(a * 11 + 0.4);
    return this.radius * this.sampleTiles(this.reach, t) * wiggle;
  }

  /** Terrain before helipads are flattened in. */
  rawHeight(x: number, z: number): number {
    // Level 8: open sea to the horizon.
    if (this.level.sea) return -150 + valueNoise(x, z, 90, 7 + this.seed) * 8;
    const r = Math.hypot(x, z);
    const t = this.stripAt(x, z);
    if (this.level.underwater) return this.seaBed(x, z, r, t);
    const rc = this.coastRadius(t);
    const u = r / rc;
    if (u > 1) {
      const depth = Math.min(150, (r - rc) * 0.32 + 0.5);
      return -depth + valueNoise(x, z, 90, 7 + this.seed) * Math.min(8, depth * 0.3);
    }
    const coast = this.sampleTiles(this.landHeight, t) * smoothstep(1, 0.86, u);
    if (this.level.volcano || this.level.crater) {
      // A cone rising to a crater rim at a sixth of the radius, a bowl inside it.
      const rimU = VOLCANO.rimU;
      const cone = 35 + VOLCANO.rim * Math.pow((1 - u) / (1 - rimU), 1.5) + valueNoise(x, z, 120, 3 + this.seed) * 14 + valueNoise(x, z, 40, 5 + this.seed) * 6;
      const peak = u > rimU ? cone : VOLCANO.rim + 35 - (VOLCANO.rim + 35 - VOLCANO.floor) * smoothstep(rimU, rimU * 0.45, u);
      const w = smoothstep(0.85, 0.5, u);
      return lerp(coast, Math.max(coast, peak), w);
    }
    const hill =
      (45 + 95 * Math.pow(1 - u, 1.6) + valueNoise(x, z, 160, 3 + this.seed) * 22 + valueNoise(x, z, 60, 5 + this.seed) * 8) * (this.level.hills ?? 1);
    const w = smoothstep(0.8, 0.35, u);
    const bumps = valueNoise(x, z, 45, 11 + this.seed) * 3 * smoothstep(0.98, 0.85, u);
    return lerp(coast, hill, w) + bumps;
  }

  /** Bermuda day 4: the sea bed, solid ground everywhere, with the strip's heights on a ridge round the middle. */
  private seaBed(x: number, z: number, r: number, t: number): number {
    const u = r / this.radius;
    const ridge = this.sampleTiles(this.landHeight, t) * smoothstep(0.45, 0.8, u) * smoothstep(1.7, 1.05, u);
    const reef = 46 * smoothstep(0.42, 0.1, u);
    const dunes = valueNoise(x, z, 210, 3) * 12 + valueNoise(x, z, 70, 5) * 5 + valueNoise(x, z, 30, 11) * 1.5;
    return Math.max(5, 22 + ridge + reef + dunes);
  }

  /** Terrain height (no buildings), with helipads flattened in. */
  terrainHeight(x: number, z: number): number {
    let h = this.rawHeight(x, z);
    for (const p of this.helipads) {
      if (p.ship) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      const flat = p.top - PAD_RAISE;
      if (d < p.radius + 6) return flat;
      if (d < p.radius + PAD_FLAT_MARGIN) {
        h = lerp(flat, h, smoothstep(p.radius + 6, p.radius + PAD_FLAT_MARGIN, d));
      }
    }
    return h;
  }

  private obstacleTop(x: number, z: number, reach = Infinity): number {
    let top = -Infinity;
    for (const o of this.obstacles) {
      if (o.top > reach) continue;
      const dx = x - o.x;
      const dz = z - o.z;
      const c = Math.cos(-o.angle);
      const s = Math.sin(-o.angle);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= o.halfWidth && Math.abs(lz) <= o.halfDepth) top = Math.max(top, o.top);
    }
    return top;
  }

  /**
   * What the copter touches at (x, z), in the original tile-type vocabulary.
   * Roofs, decks and pads higher than `reach` are left out: from below they
   * are walls, not landing spots.
   */
  surfaceAt(x: number, z: number, reach = Infinity): SurfaceInfo {
    for (let i = 0; i < this.helipads.length; i++) {
      const p = this.helipads[i];
      if (p.top <= reach && Math.hypot(x - p.x, z - p.z) <= p.radius) {
        return { type: TileType.Helipad, height: p.top, pad: i };
      }
    }
    const roof = this.obstacleTop(x, z, reach);
    if (roof > -Infinity) return { type: TileType.Ground, height: roof, pad: -1 };
    const h = this.terrainHeight(x, z);
    if (h > 0.5) return { type: TileType.Ground, height: h, pad: -1 };
    const sea = this.swellAt(x, z);
    if (h > -SHALLOW_DEPTH) return { type: TileType.Shallows, height: sea, pad: -1 };
    return { type: TileType.Sea, height: sea, pad: -1 };
  }

  /** Strip position t pushed out to sea: first water deeper than `depth`, plus `extra`. */
  private outAtSea(t: number, depth: number, extra: number): [number, number] {
    const [dx, dz] = this.polar(t, 1);
    let r = this.coastRadius(t);
    while (r < this.playRadius && this.terrainHeight(dx * r, dz * r) > -depth) r += 10;
    r = Math.min(r + extra, this.playRadius * 0.9);
    return [dx * r, dz * r];
  }

  /**
   * OilRig.ls scrolls at a quarter of the speed, far behind the sea. Here the
   * rig stands far out at sea behind the life rafts its crew escaped on
   * (remake: the original has no position for it on the strip).
   */
  private placeOilRig(): void {
    const L = this.level;
    if (L.oilRigStageX === undefined) return;
    let t = stripPosition(L, L.oilRigStageX);
    if (L.rafts?.length) {
      // Mean angle of the rafts.
      let sx = 0;
      let sz = 0;
      for (const r of L.rafts) {
        const [x, z] = this.polar(stripPosition(L, r.stageX), 1);
        sx += x;
        sz += z;
      }
      let a = Math.atan2(sz, sx);
      if (a < 0) a += Math.PI * 2;
      t = (a / (Math.PI * 2)) * this.count;
    }
    const [dx, dz] = this.polar(t, 1);
    const r = Math.min(this.playRadius * 0.8, this.coastRadius(t) + 900);
    const x = dx * r;
    const z = dz * r;
    const angle = Math.atan2(dz, dx);
    const deck = 118;
    this.obstacles.push({ kind: 'oilrig', x, z, halfWidth: 62, halfDepth: 62, angle, base: -60, top: deck });
    // Derrick and living quarters (with the helideck on top), in the rig's frame (see buildOilRig).
    const part = (lx: number, lz: number, hw: number, hd: number, top: number) => {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      this.obstacles.push({ kind: 'rigPart', x: x + lx * c - lz * s, z: z + lx * s + lz * c, halfWidth: hw, halfDepth: hd, angle, base: deck, top });
    };
    part(-28, -28, 13, 13, deck + 100);
    part(30, 26, 29, 31, deck + 27);
  }

  /** ShipWreck.ls: out at sea, its keel along the coast, survivors on its deck. */
  private placeWreck(): void {
    const def = this.level.wreck;
    if (!def) return;
    const t = stripPosition(this.level, def.stageX);
    const [x, z] = this.outAtSea(t, 40, 140);
    const angle = this.tangentAngle(t);
    this.wreck = { x, z, angle };
    this.obstacles.push({ kind: 'wreck', x, z, halfWidth: WRECK.halfLength, halfDepth: WRECK.halfBeam, angle, base: -40, top: WRECK.deck });
    def.people.forEach(([ox, oy], k) => {
      const seat: [number, number, number] = [ox * 1.2, ((k % 3) - 1) * 12, WRECK.deck + Math.max(0, -oy) * 0.8];
      const [wx, wz] = this.wreckPoint(seat[0], seat[1]);
      this.survivors.push({ x: wx, z: wz, y: seat[2], raft: false, wreckSeat: seat });
    });
  }

  /** World (x, z) of a point in the wreck's frame. */
  wreckPoint(along: number, across: number): [number, number] {
    const w = this.wreck!;
    const c = Math.cos(w.angle);
    const s = Math.sin(w.angle);
    return [w.x + along * c - across * s, w.z + along * s + across * c];
  }

  /**
   * SeaSwell.ls: height of the sea surface at (x, z), now or at another tick.
   * Remake: the swell dies down over the last stretch of shallows, so it does
   * not flood the beach (the sea shader does the same).
   */
  swellAt(x: number, z: number, tick = this.tick): number {
    if (this.swell === 0) return 0;
    const along = x * Math.cos(SWELL.dir) + z * Math.sin(SWELL.dir);
    const calm = smoothstep(SWELL.calmDepth[0], SWELL.calmDepth[1], -this.terrainHeight(x, z));
    return this.swell * calm * Math.sin(along * SWELL.k - tick * SWELL.w);
  }

  /** LifeRaft.ls with the survivors that ride it (targetSprite), pushed out to sea. */
  /** Level 8: where things float, on a ring around the empty middle. */
  seaRing(stageX: number, out = 0): { x: number; z: number; angle: number; t: number } {
    const t = stripPosition(this.level, stageX);
    const [x, z] = this.polar(t, this.radius * 0.72 + out);
    return { x, z, angle: this.tangentAngle(t), t };
  }

  /** ShipGreenPace.ls: the ship is the base. Bridge aft, the hold amidships, the helideck at the bow. */
  private placeShip(): void {
    const sea = this.level.sea;
    if (!sea) return;
    const r = this.seaRing(sea.ship);
    const deck = 34;
    const ship = { x: r.x, z: r.z, angle: r.angle, deck };
    this.ship = ship;
    this.obstacles.push({ kind: 'ship', x: r.x, z: r.z, halfWidth: 132, halfDepth: 34, angle: r.angle, base: -30, top: deck });
    const [bx, bz] = this.offset(ship, -86, 0);
    this.obstacles.push({ kind: 'shipPart', x: bx, z: bz, halfWidth: 34, halfDepth: 26, angle: r.angle, base: deck, top: deck + 62 });
    const [px, pz] = this.offset(ship, 80, 0);
    this.helipads.push({ tile: this.baseTile, isBase: true, x: px, z: pz, top: deck + 2, radius: 46, ship: true });
  }

  /** Level 9: the lava pool in the crater, radius and surface height. */
  lavaPool(): { radius: number; y: number } {
    return { radius: this.radius * VOLCANO.rimU * 0.55, y: VOLCANO.lava };
  }

  /** Where the ship's hold is: warheads dropped here are safe. */
  holdPoint(): [number, number, number] {
    const ship = this.ship!;
    const [x, z] = this.offset(ship, -8, 0);
    return [x, ship.deck, z];
  }

  /** Level 8: the submarine, its sailors and warheads, the icebergs, the whale and the black helicopter. */
  private placeSea(): void {
    const sea = this.level.sea;
    if (!sea) return;
    const r = this.seaRing(sea.sub);
    const deck = 12;
    const sub = { x: r.x, z: r.z, angle: r.angle, deck };
    this.sub = sub;
    this.obstacles.push({ kind: 'sub', x: r.x, z: r.z, halfWidth: 120, halfDepth: 15, angle: r.angle, base: -30, top: deck });
    // The sprite's conning tower stands 60 px aft of its middle.
    const [tx, tz] = this.offset(sub, -62, 0);
    this.obstacles.push({ kind: 'subTower', x: tx, z: tz, halfWidth: 16, halfDepth: 8, angle: r.angle, base: deck, top: deck + 34 });
    for (const [along] of sea.subSailors) {
      const [x, z] = this.offset(sub, along, 0);
      this.survivors.push({ x, z, y: deck, raft: false, roof: true });
    }
    for (const stageX of sea.warheads) {
      const [x, z] = this.offset(sub, stageX - sea.sub, 0);
      this.warheads.push({ x, y: deck, z });
    }
    sea.bergs.forEach((b, i) => {
      const br = this.seaRing(b.stageX, i % 2 ? 90 : -60);
      this.bergs.push({ x: br.x, z: br.z, angle: br.angle, top: ICEBERG.top, radius: ICEBERG.radius });
      this.obstacles.push({ kind: 'berg', x: br.x, z: br.z, halfWidth: ICEBERG.radius * 0.8, halfDepth: ICEBERG.radius * 0.8, angle: br.angle, base: -60, top: ICEBERG.top - 6 });
      b.enemies.forEach((along, k) => this.bergEnemies.push({ berg: i, along, gunner: k === 0 }));
    });
    const w = this.seaRing(sea.whale, 120);
    this.whale = { x: w.x, z: w.z, angle: w.angle };
    const c = this.seaRing(sea.blackCopter, 40);
    this.blackCopter = { x: c.x, z: c.z };
  }

  private placeRafts(): void {
    for (const def of this.level.rafts ?? []) {
      const t = stripPosition(this.level, def.stageX);
      const [x, z] = this.outAtSea(t, 30, 70);
      const radius = def.people <= 1 ? 10 : def.people === 2 ? 13 : 15;
      const raftIndex = this.rafts.length;
      this.rafts.push({ x, z, radius });
      for (let k = 0; k < def.people; k++) {
        const a = (k / def.people) * Math.PI * 2 + raftIndex;
        const d = def.people === 1 ? 0 : radius * 0.5;
        this.survivors.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, y: 3, raft: true, raftIndex });
      }
    }
  }

  /** YellowCopter.ls: a wide lap round the island, starting at its strip position. */
  private placeTraffic(): void {
    (this.level.traffic ?? []).forEach((def, i) => {
      const t = stripPosition(this.level, def.stageX);
      const phase = (t / this.count) * Math.PI * 2;
      // Stage y 102 is 178 px above the sea (y = 280).
      const y = 280 - def.stageY;
      const traffic = { radius: this.radius * (1.12 + 0.15 * i), y, phase, dir: i % 2 ? -1 : 1, rider: def.rider };
      this.traffic.push(traffic);
      if (def.rider) {
        const [x, ty, z] = this.trafficAt(this.traffic.length - 1, 0);
        this.survivors.push({ x, y: ty - TRAFFIC.riderBelow, z, raft: false, carrier: this.traffic.length - 1 });
      }
    });
  }

  /** Where aircraft i is at tick `tick` on its lap, and its heading (radians, as the copter's). */
  trafficAt(i: number, tick: number): [number, number, number, number] {
    const tr = this.traffic[i];
    const a = tr.phase + (tick * TRAFFIC.speed * tr.dir) / tr.radius;
    const bob = TRAFFIC.bobAmplitude * Math.cos((tick * 4 * Math.PI) / 180);
    // Heading along the circle: tangent direction.
    const heading = a + (Math.PI / 2) * tr.dir;
    return [Math.cos(a) * tr.radius, tr.y + bob, Math.sin(a) * tr.radius, heading];
  }

  /**
   * Level 6 power plant: a building on each scenery 8, 9 and 10 tile, then the
   * fires, workers, transformers, steam valves and fuel rods of score frame 30
   * at their strip positions. A sprite high on the stage (Flames y 194-204,
   * Survivors y 114-165) is on the roof of the building on its tile.
   */
  private placePlant(): void {
    const L = this.level;
    const P = L.plant;
    if (!P) return;
    const { scenery } = L.map;
    const SIZE: Partial<Record<Scenery, [Obstacle['kind'], number, number, number]>> = {
      [Scenery.CoolingTower]: ['cooling', 46, 46, 150],
      [Scenery.Reactor]: ['reactor', 56, 46, 104],
      [Scenery.RodLab]: ['rodLab', 50, 38, 88],
      [Scenery.SnowCabin]: ['cabin', 50, 20, 34],
    };
    // Level 7's fires and masts stand inland, clear of Rescue Control.
    const ring = L.snow ? 0.4 : 0.58;
    const buildings = new Map<number, Obstacle>();
    scenery.forEach((sc, i) => {
      const size = SIZE[sc as Scenery];
      if (!size) return;
      const t = i + 0.5;
      const [x, z] = this.polar(t, this.coastRadius(t) * ring);
      const base = this.terrainHeight(x, z);
      const angle = this.tangentAngle(t);
      const o: Obstacle = { kind: size[0], x, z, halfWidth: size[1], halfDepth: size[2], angle, base, top: base + size[3] };
      this.obstacles.push(o);
      buildings.set(i, o);
      if (o.kind === 'rodLab') {
        // Its two chimneys.
        for (const along of [-22, 4]) {
          const [cx, cz] = this.offset(o, along, -26);
          this.obstacles.push({ kind: 'stack', x: cx, z: cz, halfWidth: 9, halfDepth: 9, angle, base: o.top, top: base + 175 });
        }
      }
    });
    // Along-the-coast offset (px) of strip position t from the centre of tile i, at the plant ring.
    const alongOf = (t: number, i: number): number => (t - (i + 0.5)) * TILE_WIDTH * 1.25 * ring;
    const spot = (stageX: number, stageY: number, k: number, margin: number): { x: number; z: number; y: number; roof: boolean } => {
      const t = stripPosition(L, stageX);
      const i = Math.floor(t);
      const b = buildings.get(i);
      if (b && stageY < 230) {
        const along = Math.max(-b.halfWidth + margin, Math.min(b.halfWidth - margin, alongOf(t, i)));
        const [x, z] = this.offset(b, along, ((k % 3) - 1) * 12);
        return { x, z, y: this.roofAt(x, z), roof: true };
      }
      if (b) {
        // At the foot of the building, on the side facing the sea.
        const [x, z] = this.offset(b, alongOf(t, i) + (k % 2) * 16, b.halfDepth + 30 + margin);
        return { x, z, y: this.terrainHeight(x, z), roof: false };
      }
      const [x, z] = this.polar(t, this.coastRadius(t) * ring);
      return { x, z, y: this.terrainHeight(x, z), roof: false };
    };
    (P.fires ?? []).forEach(([sx, sy], k) => {
      const f = spot(sx, sy, k, 30);
      this.fires.push({ x: f.x, z: f.z, y: f.y, bare: true });
    });
    (P.workers ?? []).forEach(([sx, sy], k) => {
      const w = spot(sx, sy, k, 12);
      this.survivors.push({ x: w.x, z: w.z, y: w.y, raft: false, roof: w.roof || undefined });
    });
    const hazard = (stageX: number, r: number, hw: number, hd: number, h: number, kind: Obstacle['kind'], list: HazardSpot[]): void => {
      const t = stripPosition(L, stageX);
      const [x, z] = this.polar(t, this.coastRadius(t) * r);
      const base = this.terrainHeight(x, z);
      const angle = this.tangentAngle(t);
      this.obstacles.push({ kind, x, z, halfWidth: hw, halfDepth: hd, angle, base, top: base + h });
      list.push({ x, z, base, top: base + h, angle });
    };
    const T = TRANSFORMER;
    for (const sx of P.transformers ?? []) hazard(sx, 0.45, T.halfWidth, T.halfDepth, T.height, 'transformer', this.transformers);
    const V = STEAM_VALVE;
    for (const sx of P.valves ?? []) hazard(sx, ring, V.halfWidth, V.halfDepth, V.height, 'valve', this.valves);
    const R = FUEL_ROD;
    if (P.rodPods !== undefined) {
      const pods: HazardSpot[] = [];
      hazard(P.rodPods, ring, R.podHalfWidth, R.podHalfDepth, R.podHeight, 'rodPod', pods);
      const pod = pods[0];
      for (const dx of P.rods ?? []) {
        const [x, z] = this.offset(pod, dx * 1.4, 0);
        this.rods.push({ x, z, y: pod.top + R.showing - R.length });
      }
    }
  }

  /**
   * Level 7: the researchers buried in the snow, the snowball and the two
   * leaning radio masts (each over one of the fires, as in score frame 32).
   */
  private placeSnow(): void {
    const L = this.level;
    const S = L.snow;
    if (!S) return;
    const ring = 0.55;
    for (const sx of S.researchers) {
      const t = stripPosition(L, sx);
      const [x, z] = this.polar(t, this.coastRadius(t) * ring);
      this.survivors.push({ x, z, y: this.terrainHeight(x, z), raft: false, buried: true });
    }
    {
      const t = stripPosition(L, S.snowball);
      const [x, z] = this.polar(t, this.coastRadius(t) * ring);
      this.snowball = { x, z };
    }
    for (const sx of S.towers) {
      const t = stripPosition(L, sx);
      // The fire burns at the foot of the mast; the mast leans out to sea.
      const [x, z] = this.polar(t, this.coastRadius(t) * 0.4 + 40);
      const base = this.terrainHeight(x, z);
      const lean = (t / this.count) * Math.PI * 2;
      this.towers.push({ x, z, base, lean });
      this.obstacles.push({ kind: 'mastFoot', x, z, halfWidth: 8, halfDepth: 8, angle: lean, base, top: base + 14 });
    }
  }

  /** World (x, z) of a point (along, out) in an obstacle's frame: along its angle, and out towards the sea. */
  private offset(o: Pick<Obstacle, 'x' | 'z' | 'angle'>, along: number, out: number): [number, number] {
    const c = Math.cos(o.angle);
    const s = Math.sin(o.angle);
    // angle is the coast tangent; the outward normal is (s, -c).
    return [o.x + along * c + out * s, o.z + along * s - out * c];
  }

  /** Top of the solid ground or building at (x, z). */
  private roofAt(x: number, z: number): number {
    return Math.max(this.terrainHeight(x, z), this.obstacleTop(x, z));
  }

  private placeScenery(): void {
    const rand = rng(1234 + this.seed);
    // A small isle has room for fewer plants.
    const share = this.level.plants ?? 1;
    const { scenery } = this.level.map;
    const blocked = (x: number, z: number, margin: number): boolean =>
      this.helipads.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + margin) ||
      this.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < Math.max(o.halfWidth, o.halfDepth) + margin);

    // Everything placed so far (pickups too), so new items never intersect old ones.
    const placed: { x: number; z: number; r: number }[] = [];
    // Level 6 fires and workers are already placed.
    for (const f of this.fires) placed.push({ x: f.x, z: f.z, r: 70 });
    for (const w of this.survivors) placed.push({ x: w.x, z: w.z, r: 16 });
    const industrial = this.level.theme === 'industrial';
    // Level 9 lava rock is as bare as the snow: rocks only.
    const snowy = this.level.theme === 'snow' || this.level.theme === 'volcanic' || this.level.theme === 'seabed';
    const fits = (x: number, z: number, r: number): boolean => placed.every((p) => Math.hypot(x - p.x, z - p.z) >= r + p.r);
    const add = (kind: SceneryItem['kind'], x: number, z: number, y: number, scale: number): boolean => {
      const r = SCENERY_FOOTPRINT[kind] * scale;
      if (!fits(x, z, r)) return false;
      placed.push({ x, z, r });
      this.scenery.push({ kind, variant: Math.floor(rand() * 4), x, z, y, scale, angle: rand() * Math.PI * 2 });
      return true;
    };

    const slope = (x: number, z: number): number => {
      const e = 6;
      const hx = this.terrainHeight(x + e, z) - this.terrainHeight(x - e, z);
      const hz = this.terrainHeight(x, z + e) - this.terrainHeight(x, z - e);
      return Math.hypot(hx, hz) / (2 * e);
    };
    const pierBlocked = (x: number, z: number): boolean => {
      const p = this.pier;
      if (!p) return false;
      const lx = (x - p.x) * Math.cos(p.angle) + (z - p.z) * Math.sin(p.angle);
      const lz = -(x - p.x) * Math.sin(p.angle) + (z - p.z) * Math.cos(p.angle);
      return lx > -40 && lx < p.length + 20 && Math.abs(lz) < 40;
    };

    // Burning palms first: nothing else may grow into the fire.
    scenery.forEach((s, i) => {
      if (s !== Scenery.BurningPalm) return;
      for (let k = 0; k < 400; k++) {
        const t = i + 0.3 + rand() * 0.4;
        const r = this.coastRadius(t) * (0.5 + rand() * 0.3);
        const [x, z] = this.polar(t, r);
        const y = this.terrainHeight(x, z);
        if (y < 4 || slope(x, z) > 0.4 || blocked(x, z, 60) || pierBlocked(x, z) || !fits(x, z, 70)) continue;
        this.fires.push({ x, z, y });
        placed.push({ x, z, r: 70 });
        return;
      }
    });
    if (this.level.mapPickups) this.placeMapPickups(blocked, pierBlocked, slope, fits, placed);
    if (this.level.testProps) this.placePickups(blocked, pierBlocked, slope, fits, placed);
    if (this.level.bonusSurvivors) this.placeSurvivors(blocked, pierBlocked, slope, fits, placed);

    // Palm groves where the original map has a palm tree.
    scenery.forEach((s, i) => {
      if (s !== Scenery.Palm) return;
      for (let k = 0; k < 6; k++) {
        const t = i + 0.1 + rand() * 0.8;
        const r = this.coastRadius(t) * (0.8 + rand() * 0.12);
        const [x, z] = this.polar(t, r);
        const y = this.terrainHeight(x, z);
        if (y > 1 && !blocked(x, z, 20)) add('palm', x, z, y, 0.8 + rand() * 0.5);
      }
    });

    // Palms along the beaches, broadleaf trees, bushes and rocks inland.
    let big = 0;
    for (let k = 0; k < 1600 && big < (snowy ? 45 : industrial ? 70 : 210) * share; k++) {
      const t = rand() * this.count;
      const u = Math.sqrt(rand()) * 0.97;
      const r = this.coastRadius(t) * u;
      const [x, z] = this.polar(t, r);
      const y = this.terrainHeight(x, z);
      if (y < 3 || blocked(x, z, 30) || pierBlocked(x, z)) continue;
      if (slope(x, z) > 0.9) continue;
      let kind: SceneryItem['kind'];
      if (snowy) {
        // Rocks breaking through the snow.
        kind = 'rock';
      } else if (industrial) {
        // Scrub and rubble round the plant.
        kind = rand() < 0.55 ? 'bush' : 'rock';
      } else if (u > 0.74) {
        if (rand() < 0.45) continue;
        kind = 'palm';
      } else {
        const roll = rand();
        kind = roll < 0.45 ? 'tree' : roll < 0.8 ? 'bush' : 'rock';
      }
      if (add(kind, x, z, y, 0.75 + rand() * 0.6)) big++;
    }

    // Grass tufts and flowers on gentle grassy slopes.
    for (let k = 0, tufts = 0; k < 6000 && tufts < (snowy ? 0 : industrial ? 900 : 2600) * share; k++) {
      const t = rand() * this.count;
      const r = this.coastRadius(t) * Math.sqrt(rand()) * 0.9;
      const [x, z] = this.polar(t, r);
      const y = this.terrainHeight(x, z);
      if (y < 8 || y > 125 || blocked(x, z, 6) || slope(x, z) > 0.6) continue;
      if (add(rand() < 0.2 && !industrial ? 'flower' : 'grass', x, z, y, 0.8 + rand() * 0.6)) tufts++;
    }

    // Beach umbrellas in small groups on the sand.
    let groups = 0;
    for (let k = 0; k < 400 && groups < (industrial || snowy ? 0 : 4) * share; k++) {
      const t = rand() * this.count;
      const [dx, dz] = this.polar(t, 1);
      let r = this.coastRadius(t) * 0.75;
      while (r < this.radius * 1.3 && this.terrainHeight(dx * r, dz * r) > 6) r += 3;
      r -= 14;
      const [x, z] = [dx * r, dz * r];
      const y = this.terrainHeight(x, z);
      if (y < 1.5 || y > 6 || blocked(x, z, 60) || pierBlocked(x, z)) continue;
      let n = 0;
      for (let j = 0; j < 3; j++) {
        const a = this.tangentAngle(t);
        const ux = x + Math.cos(a) * (j - 1) * 36;
        const uz = z + Math.sin(a) * (j - 1) * 36;
        const uy = this.terrainHeight(ux, uz);
        if (uy > 0.5 && uy < 8 && add('umbrella', ux, uz, uy, 1)) n++;
      }
      if (n > 0) groups++;
    }

    // Rocks breaking the surface in the shallows.
    for (let k = 0; k < 800 && this.scenery.filter((s) => s.kind === 'shoreRock').length < 26 * share; k++) {
      const t = rand() * this.count;
      const r = this.coastRadius(t) * (1 + rand() * 0.12);
      const [x, z] = this.polar(t, r);
      const y = this.terrainHeight(x, z);
      if (y > -3 || y < -12 || pierBlocked(x, z)) continue;
      if (this.buoys.some((b) => Math.hypot(b.x - x, b.z - z) < 80)) continue;
      add('shoreRock', x, z, y, 1 + rand() * 0.8);
    }
  }

  /**
   * Pickups of the original map (QuadTileNear.ls: scenery 4 treasure, 5 fuel,
   * 6 tools). On a land tile they sit inland from the beach; on a sea tile
   * they float out in deep water.
   */
  private placeMapPickups(
    blocked: (x: number, z: number, margin: number) => boolean,
    pierBlocked: (x: number, z: number) => boolean,
    slope: (x: number, z: number) => number,
    fits: (x: number, z: number, r: number) => boolean,
    placed: { x: number; z: number; r: number }[],
  ): void {
    const { types, scenery } = this.level.map;
    const KIND: Record<number, PickupSpot['kind']> = { 4: 'treasure', 5: 'fuel', 6: 'tools', [Scenery.Coconuts]: 'coconuts' };
    const rand = rng(31);
    scenery.forEach((s, i) => {
      const kind = KIND[s];
      if (!kind) return;
      if (types[i] === TileType.Sea) {
        const t = i + 0.5;
        const [dx, dz] = this.polar(t, 1);
        let r = this.coastRadius(t);
        while (r < this.playRadius && this.terrainHeight(dx * r, dz * r) > -30) r += 10;
        r += 50;
        this.pickups.push({ kind, x: dx * r, z: dz * r, y: 0, floating: true });
        placed.push({ x: dx * r, z: dz * r, r: PICKUP_FOOTPRINT });
        return;
      }
      for (let k = 0; k < 600; k++) {
        const t = i + 0.15 + rand() * 0.7;
        const r = this.coastRadius(t) * (0.55 + rand() * 0.3);
        const [x, z] = this.polar(t, r);
        const y = this.terrainHeight(x, z);
        if (y < 3 || slope(x, z) > 0.45 || blocked(x, z, 18) || pierBlocked(x, z) || !fits(x, z, PICKUP_FOOTPRINT + 6)) continue;
        this.pickups.push({ kind, x, z, y, floating: false });
        placed.push({ x, z, r: PICKUP_FOOTPRINT });
        return;
      }
    });
  }

  /**
   * A few things to try the winch on, around the base: two treasure chests,
   * a fuel can and a toolbox on land, and a chest floating off the pier.
   */
  private placePickups(
    blocked: (x: number, z: number, margin: number) => boolean,
    pierBlocked: (x: number, z: number) => boolean,
    slope: (x: number, z: number) => number,
    fits: (x: number, z: number, r: number) => boolean,
    placed: { x: number; z: number; r: number }[],
  ): void {
    const base = this.helipads.find((p) => p.isBase) ?? this.helipads[0];
    const rand = rng(77);
    const put = (p: PickupSpot): void => {
      this.pickups.push(p);
      placed.push({ x: p.x, z: p.z, r: PICKUP_FOOTPRINT });
    };
    const kinds: PickupSpot['kind'][] = ['treasure', 'fuel', 'tools', 'treasure'];
    for (const kind of kinds) {
      for (let k = 0; k < 400; k++) {
        const a = rand() * Math.PI * 2;
        const d = 75 + rand() * 90;
        const x = base.x + Math.cos(a) * d;
        const z = base.z + Math.sin(a) * d;
        const y = this.terrainHeight(x, z);
        if (y < 3 || slope(x, z) > 0.45 || blocked(x, z, 18) || pierBlocked(x, z)) continue;
        if (!fits(x, z, PICKUP_FOOTPRINT) || this.pickups.some((p) => Math.hypot(p.x - x, p.z - z) < 45)) continue;
        put({ kind, x, z, y, floating: false });
        break;
      }
    }
    const pier = this.pier;
    if (pier) {
      for (let d = pier.length + 50; d < pier.length + 300; d += 10) {
        const x = pier.x + Math.cos(pier.angle) * d + Math.cos(pier.angle + Math.PI / 2) * 50;
        const z = pier.z + Math.sin(pier.angle) * d + Math.sin(pier.angle + Math.PI / 2) * 50;
        if (this.terrainHeight(x, z) > -20) continue;
        if (this.buoys.some((b) => Math.hypot(b.x - x, b.z - z) < 120)) continue;
        put({ kind: 'treasure', x, z, y: 0, floating: true });
        break;
      }
    }
  }

  /**
   * Remake: a treasure chest on the far side from the base, for the levels
   * whose original map has none. Placed last, so nothing else moves for it.
   */
  private placeBonusChest(): void {
    const where = this.level.bonusChest;
    if (!where) return;
    const base = this.helipads.find((p) => p.isBase) ?? this.helipads[0];
    const from = base ? (Math.atan2(base.z, base.x) / (Math.PI * 2)) * this.count : 0;
    const rand = rng(505);
    const clear = (x: number, z: number, m: number): boolean =>
      [...this.helipads, ...this.rafts, ...this.bergs].every((p) => Math.hypot(p.x - x, p.z - z) > p.radius + m) &&
      this.obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > Math.max(o.halfWidth, o.halfDepth) + m) &&
      this.scenery.every((s) => Math.hypot(s.x - x, s.z - z) > SCENERY_FOOTPRINT[s.kind] * s.scale + PICKUP_FOOTPRINT) &&
      [...this.pickups, ...this.survivors, ...this.buoys].every((p) => Math.hypot(p.x - x, p.z - z) > 60) &&
      [...this.fires, ...this.valves, ...this.transformers, ...this.towers, ...(this.snowball ? [this.snowball] : []), ...(this.whale ? [this.whale] : [])].every((p) => Math.hypot(p.x - x, p.z - z) > 110);
    for (let k = 0; k < 2000; k++) {
      // First straight across the island from the base, then ever wider.
      const t = from + this.count * (0.5 + (rand() - 0.5) * Math.min(0.7, 0.1 + k / 1000));
      if (where === 'sea') {
        const [x, z] = this.outAtSea(t, 30, 60 + rand() * 80);
        if (this.terrainHeight(x, z) > -25 || !clear(x, z, 50)) continue;
        this.pickups.push({ kind: 'treasure', x, z, y: 0, floating: true });
        return;
      }
      const [x, z] = this.polar(t, this.coastRadius(t) * (0.45 + rand() * 0.45));
      const y = this.terrainHeight(x, z);
      const steep = Math.hypot(this.terrainHeight(x + 6, z) - this.terrainHeight(x - 6, z), this.terrainHeight(x, z + 6) - this.terrainHeight(x, z - 6)) / 12;
      if (y < 3 || steep > 0.45 || !clear(x, z, 30)) continue;
      this.pickups.push({ kind: 'treasure', x, z, y, floating: false });
      return;
    }
  }

  /**
   * Three bonus survivors far from the base: on a beach across the island,
   * on a hilltop and on a life raft out at sea.
   */
  private placeSurvivors(
    blocked: (x: number, z: number, margin: number) => boolean,
    pierBlocked: (x: number, z: number) => boolean,
    slope: (x: number, z: number) => number,
    fits: (x: number, z: number, r: number) => boolean,
    placed: { x: number; z: number; r: number }[],
  ): void {
    const rand = rng(4242);
    const put = (p: SurvivorSpot): void => {
      this.survivors.push(p);
      placed.push({ x: p.x, z: p.z, r: p.raft ? 20 : PICKUP_FOOTPRINT });
    };
    const b = this.baseTile + 0.5;
    // Beach, across the island from the base.
    for (let k = 0; k < 300; k++) {
      const t = b + this.count * (0.4 + rand() * 0.2);
      const [dx, dz] = this.polar(t, 1);
      let r = this.coastRadius(t) * 0.75;
      while (r < this.radius * 1.3 && this.terrainHeight(dx * r, dz * r) > 5) r += 3;
      r -= 10;
      const x = dx * r;
      const z = dz * r;
      const y = this.terrainHeight(x, z);
      if (y < 1.5 || y > 8 || slope(x, z) > 0.5 || blocked(x, z, 30) || pierBlocked(x, z) || !fits(x, z, PICKUP_FOOTPRINT)) continue;
      put({ x, z, y, raft: false });
      break;
    }
    // Hilltop, a third of the way round.
    for (let k = 0; k < 400; k++) {
      const t = b + this.count * (0.2 + rand() * 0.15);
      const r = this.coastRadius(t) * (0.3 + rand() * 0.35);
      const [x, z] = this.polar(t, r);
      const y = this.terrainHeight(x, z);
      if (y < 35 || slope(x, z) > 0.4 || blocked(x, z, 40) || !fits(x, z, PICKUP_FOOTPRINT)) continue;
      put({ x, z, y, raft: false });
      break;
    }
    // Life raft out at sea, two thirds of the way round.
    for (let k = 0; k < 300; k++) {
      const t = b + this.count * (0.6 + rand() * 0.15);
      const [dx, dz] = this.polar(t, 1);
      let r = this.coastRadius(t);
      while (r < this.playRadius && this.terrainHeight(dx * r, dz * r) > -30) r += 10;
      r += 60;
      const x = dx * r;
      const z = dz * r;
      if (this.buoys.some((bb) => Math.hypot(bb.x - x, bb.z - z) < 150)) continue;
      this.rafts.push({ x, z, radius: 10 });
      put({ x, z, y: 3, raft: true, raftIndex: this.rafts.length - 1 });
      break;
    }
  }
}
