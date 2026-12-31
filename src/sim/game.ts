import type { CallKind } from './missions/calls';
import { solidsOf, sphereVsBox, sphereVsSolid } from './collide';
import { AUTOROTATION, BERG_ENEMY, BLACK_COPTER, BUOY, BUOY_BODY, CABIN, COMM_TOWER, COPTER, ICEBERG, MISSILE, VOLCANO, VOLCANO_COPTER, VOLCANO_GUY, VOLCANO_MISSILE, WARHEAD, WHALE, FIRE, FUEL_ROD, SNOWBALL, SNOW_SURVIVOR, GULL, LOAD, MISSION, NOZZLE, REMAKE, STEAM_VALVE, STORM, SURVIVOR, TICK_RATE, TRAFFIC, TRANSFORMER, WIND, WINCH, WRECK } from './constants';
import { Controls, CopterState, createCopter, stepCopter } from './copter';
import { flyDrop, hoseLanding, launchDrop } from './hose';
import type { Helipad, Island } from './island';
import { makeIsland } from './archipelago';
import { Kit, STANDARD_KIT } from './career';
import { DIVE } from './missions/submarine';
import { GALE, Gale, galeAt } from './gale';
import { BonusState, BonusTracker } from './bonus';
import { injure, INJURED } from './injured';
import { LevelDef } from './level';
import { aimNut, NUTS } from './missions/nuts';
import type { MissionScript, ScriptTarget } from './script';
import { createScript } from './scripts';
import { SurpriseKind, Surprises, SURPRISE } from './surprises';
import { applyPickup, createWinch, GullState, hookPoint, PickupState, stepWinch, SurvivorState, WinchEvent, WinchState } from './winch';

/** 'mission' plays the level; 'free' is free flight: no goals, no fuel use, no time bonus. */
export type GameMode = 'mission' | 'free';

/** What makes one flight of a level differ from another. With none of it, every flight is the same. */
export interface GameOptions {
  /** Draws who is hurt and what goes wrong: the same seed gives the same flight. */
  seed?: number;
  /** Things that go wrong halfway (see surprises.ts); needs a seed. */
  surprises?: boolean;
  /** The pilot works the throttle and holds the tilt himself, as in the original's Pro controls. */
  pro?: boolean;
  /** Turns the wind of the whole flight, radians. */
  windAngle?: number;
  /** On duty in the archipelago: what the workshop has built in, and the pilot's rank. */
  kit?: Kit;
  rank?: number;
}

/** Figures shown on the end-of-mission summary. */
export interface MissionStats {
  /** Ticks from take-off to the end of the mission. */
  ticks: number;
  /** Damage taken in total, in percent (repairs do not take it back). */
  damageTaken: number;
  survivors: number;
  gullsHit: number;
  gullsCaught: number;
  treasures: number;
  /** Lowest the tank got, percent. */
  minFuel: number;
  /** Times a transformer arced, a missile or a laser hit and the claw stole a warhead. */
  arcs: number;
  missileHits: number;
  stolen: number;
  /** Injured survivors brought home in time. */
  inTime: number;
  /** Loads broken or lost, and bites of a marlin. */
  broken: number;
  bites: number;
}

export type TargetKind = 'buoy' | 'pad' | 'base' | 'pickup' | 'survivor' | 'fire' | 'rod' | 'tower' | 'warhead' | 'hold' | 'claw' | 'black' | 'guy' | 'injured' | 'script';

/** Flames.ls: #FLAME, then #DOWSED while the embers shrink, then #NULL. */
export interface FireState {
  x: number;
  y: number;
  z: number;
  /** Flame height (thisHeight) and its speed (heightVel). */
  height: number;
  vel: number;
  hits: number;
  state: 'burning' | 'dying' | 'out';
  /** Level 6: no palm tree under the flames. */
  bare?: boolean;
}

/** WarHead.ls: #ONGROUND, #GRABBED (being unscrewed), #ONCABLE, #ONCLAW, #HOME. */
export interface WarheadState {
  x: number;
  y: number;
  z: number;
  state: 'deck' | 'stuck' | 'cable' | 'claw' | 'home';
  grab: number;
  /** pullCount: ticks pulled while stuck. */
  pull: number;
  /** stolenCount: ticks on the black helicopter's claw. */
  stolen: number;
  /** Snatched back from the claw: gCableItem = 1, so the claw cannot take it again. */
  safe?: boolean;
}

/** IceBerg.ls: tilt in degrees as a vector pointing to the side that dips. */
export interface BergState {
  tx: number;
  tz: number;
  vx: number;
  vz: number;
  /** The rotor wash is on it this tick. */
  blown: boolean;
}

/** BergEnemy.ls: #ONGROUND on the berg, then #PLOPPED into the sea. */
export interface BergEnemyState {
  state: 'on' | 'falling' | 'sunk';
  x: number;
  y: number;
  z: number;
  /** xSlide, as a vector over the berg's top. */
  sx: number;
  sz: number;
  fire: number;
}

/** Missile.ls: #NULL, #FLY homing on the copter, #BOOM. */
export interface MissileState {
  state: 'idle' | 'fly' | 'boom';
  x: number;
  y: number;
  z: number;
  /** Unit direction of flight and speed (thisVel). */
  dx: number;
  dy: number;
  dz: number;
  speed: number;
  age: number;
  /** Damage and upward kick of a hit: 19% from a berg gunner, 34% from the volcano copter. */
  damage: number;
  kick: number;
}

/** BlackCopter.ls: hovers over the cable guy; with a warhead on its claw it flees. */
export interface BlackCopterState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  /** clawHeight: how far the claw hangs below its 40 px rest. */
  claw: number;
  got: boolean;
  /** Level 9 (VolcanoCopter.ls): #FIREMISSILES, then #FLEE after ten missiles. */
  mode?: 'attack' | 'flee';
  fire?: number;
  wait?: number;
  fired?: number;
}

/** VolcanoGuy.ls: the cable guy on the black helicopter's claw, then on the ground, jumping. */
export interface VolcanoGuyState {
  state: 'claw' | 'falling' | 'free';
  x: number;
  y: number;
  z: number;
  vy: number;
  jump: number;
  jumpVel: number;
}

/** Whale.ls: #WAITING, or #ROLL after the cable guy touched its spout. */
export interface WhaleState {
  state: 'wait' | 'roll';
  tilt: number;
}

/** ShipWreck.ls: rocking hull and the spray of waves crashing over it (the "crumpus"). */
export interface WreckState {
  /** Rise and fall of the hull, px. */
  bob: number;
  /** Height of the crash of spray (crumpus.height), and where it is along the hull (crumpusX). */
  spray: number;
  sprayAlong: number;
  bobPtr: number;
  sprayPtr: number;
}

/** A drop of water from the hose (WaterPlosh.ls). */
export interface DropState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Ticks since it left the nozzle (the sprite grows as it falls). */
  age: number;
  /** A coconut, not a drop of water. */
  nut?: boolean;
}

/** FuelRod.ls: #NULL in its pod, #GRABBED on the cable, #UP pulled out and glowing, #COOLED. */
export interface RodState {
  x: number;
  z: number;
  /** Foot of the rod, and where it started. */
  y: number;
  startY: number;
  state: 'in' | 'cable' | 'out' | 'cooled';
  /** glow.blend, 0 to 100. */
  glow: number;
  glowPtr: number;
}

/** SteamValve.ls: #STEAM, or #CLOSED for 70 ticks after the hose shut it. */
export interface ValveState {
  state: 'steam' | 'shut';
  /** Valve wheel angle (degrees); steam height follows it. */
  angle: number;
  vel: number;
  shutTicks: number;
  /** The cable guy is in the steam this tick. */
  scalding: boolean;
}

/** Transformer.ls: who the arc jumps to this tick, if anyone. */
export interface TransformerState {
  arc: 'man' | 'copter' | null;
  /** Where along the transformer the arc starts (boltOffset: 96 - 48 * random(3)). */
  from: number;
}

/** SnowBall.ls: rolled and grown by the rotor wash. */
export interface SnowballState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  /** The wash is blowing on it this tick. */
  blown: boolean;
  ploshCount: number;
}

/** CommTower.ls: #NULL leaning, #GRABBED on the cable, #UP. */
export interface TowerState {
  state: 'leaning' | 'cable' | 'up';
  /** Lean from the vertical, degrees (the original's -tiltAngle). */
  tilt: number;
}

/** WaterNozzle.ls */
export interface HoseState {
  spraying: boolean;
  /** Ticks the winch key has been held (sprayWait). */
  holdTicks: number;
  /** Nozzle swing in degrees from straight down, as a world-space vector (x, z). */
  swingX: number;
  swingZ: number;
  dropDelay: number;
  drops: DropState[];
  /** Where drops hit the ground or the sea this tick. */
  splashes: { x: number; y: number; z: number }[];
  /** Coconuts left to throw: they go before the water (gCoconuts). */
  nuts: number;
}

/** YellowCopter.ls: #FLY, then #HIT, falling into the sea and sinking. */
export interface TrafficState {
  state: 'fly' | 'hit' | 'sunk';
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Spin and roll after the collision (hitRot), degrees. */
  spin: number;
  roll: number;
  /** Ticks into its lap: it stops lapping once hit. */
  lapTick: number;
}

export type MissionState = 'briefing' | 'running' | 'complete' | 'failed';
export type FailReason = 'damage' | 'fuel' | 'water' | 'missed';

export interface BuoyState {
  /** Current position: the mooring plus how far a bump pushed it. */
  x: number;
  z: number;
  anchorX: number;
  anchorZ: number;
  vx: number;
  vz: number;
  /** Rotation of the buoy in degrees (Bell Buoy.ls "rotation"). */
  sway: number;
  swayVel: number;
  /** Axis the buoy tips over, radians. */
  swayAxis: number;
  bob: number;
  rung: boolean;
}

export type GameEvent =
  | { type: 'points'; amount: number; x: number; y: number; z: number }
  | { type: 'bell'; x: number; z: number; first: boolean }
  | { type: 'buoyBump'; x: number; z: number; speed: number }
  | { type: 'padVisited'; pad: number }
  | { type: 'splash' }
  | { type: 'hit' }
  | { type: 'rotorStrike'; x: number; y: number; z: number }
  | { type: 'leaves'; x: number; y: number; z: number }
  | { type: 'rolledOver' }
  | { type: 'refuel' }
  | { type: 'warning' }
  | { type: 'start' }
  | { type: 'complete'; bonus: number; newBest: boolean }
  | { type: 'failed'; reason: FailReason }
  | { type: 'gullHit'; index: number; x: number; y: number; z: number }
  | { type: 'survivorsHome'; count: number; x: number; z: number }
  | { type: 'boarded'; x: number; y: number; z: number }
  | { type: 'trafficHit'; index: number; x: number; y: number; z: number }
  | { type: 'sprayStart' }
  | { type: 'sprayStop' }
  | { type: 'fireOut'; index: number; x: number; y: number; z: number }
  | { type: 'crumpus'; x: number; z: number }
  | { type: 'lightning'; x: number; z: number }
  | { type: 'arc'; on: boolean; x: number; z: number }
  | { type: 'ouch' }
  | { type: 'rodHooked'; index: number }
  | { type: 'rodOut'; index: number }
  | { type: 'rodCooled'; index: number; x: number; y: number; z: number }
  | { type: 'valveShut'; index: number; x: number; z: number }
  | { type: 'steamOn'; index: number; x: number; z: number }
  | { type: 'dugOut'; index: number; x: number; z: number }
  | { type: 'freed'; index: number }
  | { type: 'snowHiss'; x: number; z: number }
  | { type: 'snowballLost' }
  | { type: 'towerHooked'; index: number }
  | { type: 'towerUp'; index: number; x: number; z: number }
  | { type: 'warheadHooked'; index: number }
  | { type: 'warheadLoose'; index: number }
  | { type: 'warheadHome'; index: number; x: number; z: number }
  | { type: 'warheadStolen'; index: number }
  | { type: 'warheadBack'; index: number }
  | { type: 'enemyPlop'; x: number; z: number }
  | { type: 'missileLaunch'; x: number; y: number; z: number; voice: number }
  | { type: 'missileHit'; x: number; y: number; z: number }
  | { type: 'whaleSpout'; x: number; z: number }
  | { type: 'volcanoFlee' }
  | { type: 'guyDropped' }
  | { type: 'guyFree'; x: number; y: number; z: number }
  | { type: 'lava' }
  | { type: 'surprise'; kind: SurpriseKind }
  | { type: 'surpriseOver'; kind: SurpriseKind }
  | { type: 'cough'; x: number; y: number; z: number }
  | { type: 'fainted'; index: number }
  | { type: 'injuredHome'; index: number; bonus: number }
  | { type: 'bonusGoal'; index: number; state: BonusState }
  /** A line for the radio, from a mission script. */
  | { type: 'say'; text: string; weight: 1 | 2 }
  | { type: 'call'; kind: CallKind; number: number; x: number; z: number; place?: string; pay?: number }
  | { type: 'paid'; amount: number; people: number; x: number; y: number; z: number }
  | { type: 'callAnswered'; kind: CallKind; answered: number }
  | { type: 'callMissed'; kind: CallKind; left: number }
  | { type: 'cargoHooked'; index: number }
  | { type: 'cargoBump'; index: number; hard: boolean }
  | { type: 'cargoLost'; index: number; x: number; y: number; z: number; wet: boolean }
  | { type: 'cargoPlaced'; index: number; x: number; z: number }
  | { type: 'gate'; index: number; left: number }
  | { type: 'tooHigh' }
  | { type: 'marked'; off: number; left: number }
  | { type: 'glided'; off: number; left: number }
  /** The copter was put somewhere else at once: nothing to draw in between. */
  | { type: 'moved' }
  | { type: 'debrisHit'; index: number; x: number; y: number; z: number }
  | { type: 'abducted'; x: number; y: number; z: number }
  | { type: 'ufoSeen' }
  | { type: 'ufoCharge'; x: number; y: number; z: number }
  | { type: 'laser'; x: number; y: number; z: number }
  | { type: 'dome'; broken: boolean; x: number; y: number; z: number }
  | { type: 'alienHooked' }
  | { type: 'alienCaught' }
  | { type: 'shotHit'; by: 'laser' | 'fire'; damage: number; x: number; y: number; z: number }
  | { type: 'monster'; what: 'inhale' | 'fire' | 'gargle' | 'bonk' | 'open' | 'shut' | 'spit' | 'gone'; index: number; x: number; y: number; z: number; scale: number }
  | { type: 'squid'; what: 'hook' | 'free'; x: number; y: number; z: number }
  | { type: 'photo'; good: boolean; points: number; left: number; x: number; y: number; z: number }
  | { type: 'noFilm' }
  | { type: 'newFilm' }
  | { type: 'marlin'; what: 'chase' | 'bite'; x: number; y: number; z: number }
  | { type: 'nutThrow'; left: number }
  | { type: 'whaleSlap'; x: number; y: number; z: number; voice: number }
  | WinchEvent;

/**
 * Whole game state for one level, advanced at a fixed 30 Hz. No rendering, no
 * DOM: it can be tested on its own (see src/sim/__tests__).
 */
export class Game {
  readonly island: Island;
  copter: CopterState;
  buoys: BuoyState[];
  winch: WinchState;
  pickups: PickupState[];
  survivors: SurvivorState[];
  gulls: GullState[];
  traffic: TrafficState[];
  fires: FireState[];
  hose: HoseState;
  wreck: WreckState | null;
  rods: RodState[];
  valves: ValveState[];
  transformers: TransformerState[];
  snowball: SnowballState | null;
  towers: TowerState[];
  warheads: WarheadState[];
  bergs: BergState[];
  bergEnemies: BergEnemyState[];
  missile: MissileState;
  blackCopter: BlackCopterState | null;
  whale: WhaleState | null;
  volcanoGuy: VolcanoGuyState | null;
  private volcanoSeed = 777;
  private missileCount = 0;
  private slapCount = 1;
  private plantSeed = 4321;
  /** Tick of the last lightning flash (Lightning.ls), or -1. */
  lightningTick = -1;
  lightningAt = { x: 0, z: 0 };
  private stormSeed = 12345;
  /** Current wind as an acceleration (px/tick²) and its strength from 0 to 1. */
  wind = { x: 0, z: 0, strength: 0, angle: 0 };
  /** Multiplies the wind; 0 gives the calm of the original. */
  windScale = 1;
  mission: MissionState = 'briefing';
  failReason: FailReason | null = null;
  score = 0;
  timeBonus: number;
  /** Helipad tiles still to visit, as Mission.ls tileVisitList. */
  padsToVisit: number[];
  visitedPads = new Set<number>();
  tick = 0;
  /** Ticks spent in the current end state. */
  endTicks = 0;
  bestScore: number;
  private warnDelay = 0;
  /** Survivor.ls survivorOutDelay: one survivor leaves the copter every 16 ticks on the base pad. */
  private unloadDelay = 0;
  private strandedTicks = 0;
  /** The skids rest on top of a buoy this tick. */
  private onBuoy = false;
  stats: MissionStats = { ticks: 0, damageTaken: 0, survivors: 0, gullsHit: 0, gullsCaught: 0, treasures: 0, minFuel: 100, arcs: 0, missileHits: 0, stolen: 0, inTime: 0, broken: 0, bites: 0 };
  /** The rules of a mission that is not one of the nine levels. */
  readonly script: MissionScript | null;
  readonly bonus: BonusTracker;
  readonly surprises: Surprises | null;
  /** Cable, tank and seats of this copter. */
  readonly kit: Kit;

  constructor(readonly level: LevelDef, bestScore = 0, readonly mode: GameMode = 'mission', readonly options: GameOptions = {}) {
    this.island = makeIsland(level);
    this.kit = options.kit ?? STANDARD_KIT;
    this.copter = createCopter(this.island);
    this.buoys = this.island.buoys.map((b, i) => ({
      x: b.x,
      z: b.z,
      anchorX: b.x,
      anchorZ: b.z,
      vx: 0,
      vz: 0,
      sway: 0,
      swayVel: 0,
      swayAxis: 0,
      bob: i * 30,
      rung: false,
    }));
    this.winch = createWinch(this.copter);
    this.pickups = this.island.pickups.map((p) => ({ ...p, state: 'waiting' }));
    this.survivors = this.island.survivors.map((s) => ({ ...s, state: 'waiting', grab: 0 }));
    this.gulls = this.island.gulls.map((_, i) => {
      const [x, y, z] = this.island.gullAt(i, 0);
      return { state: 'fly', x, y, z };
    });
    this.traffic = this.island.traffic.map((_, i) => {
      const [x, y, z, heading] = this.island.trafficAt(i, 0);
      return { state: 'fly', x, y, z, heading, spin: 0, roll: 0, lapTick: 0 };
    });
    this.fires = this.island.fires.map((f) => ({ ...f, height: FIRE.maxHeight, vel: 0, hits: 0, state: 'burning' }));
    this.hose = {
      spraying: false,
      holdTicks: 0,
      swingX: 0,
      swingZ: 0,
      dropDelay: NOZZLE.dropEvery,
      drops: Array.from({ length: NOZZLE.pool }, () => ({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0 })),
      splashes: [],
      nuts: 0,
    };
    this.rods = this.island.rods.map((r) => ({ ...r, startY: r.y, state: 'in', glow: 50, glowPtr: 1 }));
    this.valves = this.island.valves.map(() => ({ state: 'steam', angle: STEAM_VALVE.rest, vel: 0, shutTicks: 0, scalding: false }));
    this.transformers = this.island.transformers.map(() => ({ arc: null, from: 0 }));
    this.snowball = this.island.snowball ? this.newSnowball() : null;
    this.towers = this.island.towers.map(() => ({ state: 'leaning', tilt: COMM_TOWER.startTilt }));
    for (const s of this.survivors) if (s.buried) s.lump = SNOW_SURVIVOR.lumpStart;
    this.warheads = this.island.warheads.map((h) => ({ ...h, state: 'deck', grab: 0, pull: 0, stolen: 0 }));
    this.bergs = this.island.bergs.map(() => ({ tx: 0, tz: 0, vx: 0, vz: 0, blown: false }));
    this.bergEnemies = this.island.bergEnemies.map((e) => {
      const b = this.island.bergs[e.berg];
      const sx = Math.cos(b.angle) * e.along;
      const sz = Math.sin(b.angle) * e.along;
      return { state: 'on', x: b.x + sx, y: b.top, z: b.z + sz, sx, sz, fire: BERG_ENEMY.fireStart };
    });
    this.missile = { state: 'idle', x: 0, y: -1000, z: 0, dx: 1, dy: 0, dz: 0, speed: 0, age: 0, damage: MISSILE.damage, kick: MISSILE.kick };
    const bc = this.island.blackCopter;
    this.blackCopter = bc ? { x: bc.x, y: BLACK_COPTER.hover, z: bc.z, vx: 0, vy: 0, vz: 0, heading: 0, claw: 0, got: false } : null;
    this.whale = this.island.whale ? { state: 'wait', tilt: 0 } : null;
    this.volcanoGuy = null;
    if (level.volcano && this.blackCopter) {
      const b = this.blackCopter;
      b.y = this.island.terrainHeight(b.x, b.z) + VOLCANO_COPTER.minAbove + 60;
      Object.assign(b, { mode: 'attack', fire: 0, wait: VOLCANO_COPTER.firstWait, fired: 0 });
      this.volcanoGuy = { state: 'claw', x: b.x, y: b.y - BLACK_COPTER.clawDrop - 10, z: b.z, vy: 0, jump: 0, jumpVel: VOLCANO_GUY.jump };
    }
    this.wreck = this.island.wreck ? { bob: 0, spray: 1, sprayAlong: -100, bobPtr: 37, sprayPtr: 1 } : null;
    if (options.pro) this.copter.pro = true;
    this.copter.tank = this.kit.tank;
    this.script = createScript(level.script, this);
    if (options.seed !== undefined) injure(this, options.seed);
    this.surprises = options.surprises && options.seed !== undefined && mode === 'mission' ? new Surprises(this, options.seed) : null;
    this.bonus = new BonusTracker(this);
    this.stepWind();
    this.timeBonus = level.timeBonus;
    // Level 2 only asks to land back at the base once every pickup is on board;
    // a rescue ends as soon as enough survivors have reached Rescue Control.
    this.padsToVisit =
      level.goal === 'pickups'
        ? [this.island.baseTile]
        : level.goal === 'rescue' || level.goal === 'fires' || level.goal === 'plant' || level.goal === 'snow' || level.goal === 'warheads' || level.goal === 'volcano' || level.goal === 'script'
          ? []
          : this.island.helipads.map((p) => p.tile);
    if (mode === 'mission') this.copter.damage = level.startDamage;
    this.bestScore = bestScore;
  }

  get baseTile(): number {
    return this.island.baseTile;
  }

  /** Starts the mission (Mission.ls waits for the up key). */
  start(): GameEvent[] {
    if (this.mission !== 'briefing') return [];
    this.mission = 'running';
    return [{ type: 'start' }];
  }

  step(input: Controls): GameEvent[] {
    const events: GameEvent[] = [];
    this.tick++;
    this.island.tick = this.tick;
    this.stepWind();
    this.stepSea(events);
    this.stepGullFlight();
    this.stepTraffic();
    this.stepBuoys(events);
    this.stepArctic(events);
    this.stepVolcano(events);
    this.script?.drift(events);
    if (this.mission === 'briefing') return events;
    if (this.mission === 'running') this.surprises?.step(events);

    const c = this.copter;
    if (this.mode === 'free') c.fuel = 100;
    const damageBefore = c.damage;
    // Copter.ls with gWaterFlow = 1: while the hose sprays the stick only aims
    // the jet. Until the water comes, the key brakes (Space was both).
    const spraying = !!this.level.hose && this.hose.spraying;
    const braking = !!this.level.hose && !!input.winch && !spraying;
    // Remake: an engine that misses a beat drops the copter a little.
    const cough = !!this.surprises?.cough && c.contact === 'none' && c.fuel > 0;
    if (cough) {
      c.vy -= SURPRISE.coughSink;
      if (this.tick % 6 === 0) events.push({ type: 'cough', x: c.x, y: c.y, z: c.z });
    }
    const flown = { ...input, brake: input.brake || braking, lift: cough ? Math.min(0, input.lift) : input.lift };
    const ev = stepCopter(c, flown, this.island, spraying);
    if (this.mode === 'free') c.fuel = 100;
    if (ev.splash) events.push({ type: 'splash' });
    if (ev.hit) events.push({ type: 'hit' });
    if (ev.strike) events.push({ type: 'rotorStrike', x: ev.strike[0], y: ev.strike[1], z: ev.strike[2] });
    if (ev.leaves) events.push({ type: 'leaves', x: ev.leaves[0], y: ev.leaves[1], z: ev.leaves[2] });
    if (ev.rolledOver) events.push({ type: 'rolledOver' });
    if (ev.refuel) events.push({ type: 'refuel' });
    // Remake: the pilot holds the hover against the breeze while spraying.
    if (c.contact === 'none' && c.fuel > 0 && c.damage < 100 && !spraying) {
      c.vx += this.wind.x;
      c.vz += this.wind.z;
    }
    this.collideBuoys(events);
    this.collideGulls(events);
    this.collideTraffic(events);
    this.wreckSpray();
    this.stepHose(input, events);
    this.stepWinch(input, events);
    this.stepSnow(events);
    this.stepWarheads(events);
    this.stepFires(events);
    this.meltSnowball(events);
    this.stepPlant(events);
    this.script?.step(input, events);
    this.stepInjured(events);
    this.runToCopter(events);
    this.landSurvivors(events);
    if (this.mission === 'running') {
      this.stats.ticks++;
      if (c.damage > damageBefore) this.stats.damageTaken += c.damage - damageBefore;
      this.stats.minFuel = Math.min(this.stats.minFuel, c.fuel);
      for (const e of events) {
        if (e.type === 'arc' && e.on) this.stats.arcs++;
        else if (e.type === 'missileHit' || e.type === 'shotHit') this.stats.missileHits++;
        else if (e.type === 'warheadStolen') this.stats.stolen++;
        else if (e.type === 'cargoLost') this.stats.broken++;
        else if (e.type === 'marlin' && e.what === 'bite') this.stats.bites++;
      }
    }

    if (this.mission === 'running') {
      this.stepMission(events);
      // Score&Bars.ls beeps every 4 ticks with low fuel or high damage.
      if ((c.fuel < MISSION.lowFuelPercent && this.level.script !== 'glide') || c.damage > MISSION.highDamagePercent) {
        if (++this.warnDelay >= 4) {
          this.warnDelay = 0;
          events.push({ type: 'warning' });
        }
      }
    } else {
      this.endTicks++;
    }
    for (const b of this.bonus.step(this)) events.push({ type: 'bonusGoal', ...b });
    return events;
  }

  /** Remake: the injured get worse until they are home (see injured.ts). */
  private stepInjured(events: GameEvent[]): void {
    if (this.mission !== 'running') return;
    this.survivors.forEach((s, index) => {
      if (!s.injury || s.state === 'home' || s.injury.left <= 0) return;
      if (--s.injury.left <= 0) events.push({ type: 'fainted', index });
    });
  }

  private stepWinch(input: Controls, events: GameEvent[]): void {
    const c = this.copter;
    const alive = this.mission === 'running' || this.mission === 'complete';
    // Out in the gale the man on the cable is blown about too.
    const gale = this.gale();
    const blow = (GALE.onCable / WIND.onCable) * gale.strength * (0.4 + 0.6 * gale.gust);
    const wind = { x: this.wind.x + gale.x * blow, z: this.wind.z + gale.z * blow };
    const world = { pickups: this.pickups, survivors: this.survivors, gulls: this.gulls, wind, cable: this.kit.cable, cabinFree: this.cabinFree, camera: this.level.underwater ? DIVE.hold : 0 };
    // Level 9: the cable guy is in the black helicopter's claw, so there is no winch.
    const held = alive && !!input.winch && !this.level.volcano;
    for (const e of stepWinch(this.winch, c, held, this.island, world)) {
      events.push(e);
      if (e.type === 'deliver' && this.mission === 'running') {
        if (e.kind === 'gull') this.stats.gullsCaught++;
        if (e.kind === 'treasure') this.stats.treasures++;
        if (e.kind === 'coconuts') this.hose.nuts += NUTS.sack;
      }
      if (e.type === 'deliver') {
        const pts = applyPickup(e.kind, c);
        if (pts > 0 && this.mission === 'running') this.addPoints(pts, c.x, c.y, c.z, events);
      }
    }
  }

  /** The strong wind at the end of the map, where the copter is. */
  gale(): Gale {
    return galeAt(this.island, this.copter.x, this.copter.z, this.tick);
  }

  /** Remake: a breeze that slowly turns, with gusts every so often. */
  private stepWind(): void {
    const t = this.tick / TICK_RATE;
    const angle = 0.8 + 0.9 * Math.sin(t * 0.05) + 0.3 * Math.sin(t * 0.17 + 2) + (this.options.windAngle ?? 0) + (this.surprises?.windTurn ?? 0);
    const gust = Math.max(0, Math.sin(t * 0.4) * Math.sin(t * 0.13 + 1));
    const accel = (WIND.base + WIND.gust * gust) * this.windScale * (this.surprises?.windBoost ?? 1);
    this.wind.angle = angle;
    this.wind.strength = Math.min(2, accel / (WIND.base + WIND.gust));
    this.wind.x = Math.cos(angle) * accel;
    this.wind.z = Math.sin(angle) * accel;
  }

  private stepGullFlight(): void {
    const t = this.tick / TICK_RATE;
    this.gulls.forEach((g, i) => {
      if (g.state !== 'fly') return;
      [g.x, g.y, g.z] = this.island.gullAt(i, t);
    });
  }

  /**
   * SeaSwell.ls, LifeRaft.ls and ShipWreck.ls: what floats rides the swell, the
   * wreck rocks and waves crash over it; Lightning.ls flashes now and then.
   */
  private stepSea(events: GameEvent[]): void {
    const isl = this.island;
    if (isl.swell) {
      for (const s of this.survivors) {
        if (s.state === 'waiting' && s.raftIndex !== undefined) {
          const r = isl.rafts[s.raftIndex];
          s.y = 3 + isl.swellAt(r.x, r.z);
        }
      }
      for (const p of this.pickups) if (p.floating && p.state === 'waiting') p.y = isl.swellAt(p.x, p.z);
    }
    const w = this.wreck;
    if (w && isl.wreck) {
      // swellListPointer + 2 over a 180-step list of 15 * cos(2 deg * i).
      w.bobPtr = (w.bobPtr + 2) % 180;
      const sunk = this.surprises?.sunk ?? 0;
      w.bob = WRECK.bobAmplitude * Math.cos((w.bobPtr * WRECK.bobStep * Math.PI) / 360) * Math.max(0, 1 - sunk / SURPRISE.sinkDepth) - sunk;
      const hull = isl.obstacles.find((o) => o.kind === 'wreck');
      if (hull) hull.top = WRECK.deck - sunk;
      w.sprayPtr = (w.sprayPtr + 1) % 180;
      w.sprayAlong += 2;
      const h = WRECK.sprayMax * Math.cos((w.sprayPtr * WRECK.sprayStep * Math.PI) / 180);
      if (h < 1) {
        w.spray = 1;
        w.sprayAlong = -100;
      } else {
        w.spray = h;
      }
      if (w.sprayAlong === -90) {
        const [x, z] = isl.wreckPoint(0, 0);
        events.push({ type: 'crumpus', x, z });
      }
      for (const s of this.survivors) {
        if (s.state !== 'waiting' || !s.wreckSeat) continue;
        const [x, z] = isl.wreckPoint(s.wreckSeat[0], s.wreckSeat[1]);
        s.x = x;
        s.z = z;
        // Remake: once the deck is under, their life jackets keep them afloat.
        s.y = Math.max(s.wreckSeat[2] + w.bob, sunk > 0 ? isl.swellAt(x, z) - 7 : -Infinity);
      }
    }
    if (this.level.storm) {
      // Small deterministic generator, so a replay of the same inputs flashes the same.
      this.stormSeed = (Math.imul(this.stormSeed, 1103515245) + 12345) >>> 0;
      if ((this.stormSeed >>> 8) / 16777216 < STORM.flashChance) {
        const c = this.copter;
        const a = ((this.stormSeed & 255) / 256) * Math.PI * 2;
        this.lightningTick = this.tick;
        this.lightningAt = { x: c.x + Math.cos(a) * 900, z: c.z + Math.sin(a) * 900 };
        events.push({ type: 'lightning', ...this.lightningAt });
      }
    }
  }

  /** ShipWreck.ls: a copter low over the wreck while a wave crashes is pushed down and tipped. */
  private wreckSpray(): void {
    const w = this.wreck;
    const spot = this.island.wreck;
    if (!w || !spot) return;
    const c = this.copter;
    const [sx, sz] = this.island.wreckPoint(w.sprayAlong, 0);
    if (Math.hypot(c.x - sx, c.z - sz) >= WRECK.sprayRadius) return;
    if (c.y - (WRECK.deck + w.bob) >= w.spray) return;
    c.vy -= WRECK.sprayPush;
    c.pitch += WRECK.sprayTilt;
  }

  /**
   * WaterNozzle.ls: holding the winch key for 15 ticks starts the hose and
   * winds the cable up; the stick swings the nozzle towards where it pushes,
   * and it drifts back to straight down. A drop leaves every 3 ticks.
   */
  private stepHose(input: Controls, events: GameEvent[]): void {
    const h = this.hose;
    h.splashes = [];
    const c = this.copter;
    if (this.level.hose) {
      const alive = (this.mission === 'running' || this.mission === 'complete') && c.damage < 100;
      const held = alive && !!input.winch;
      if (held) {
        if (!h.spraying && ++h.holdTicks >= NOZZLE.holdTicks) {
          h.spraying = true;
          // cableGuy.cableState = #GOUP; the release that ends the spray must not lower it again.
          this.winch.lowering = false;
          this.winch.heldTicks = Math.max(this.winch.heldTicks, WINCH.tapTicks);
          events.push({ type: 'sprayStart' });
        }
      } else {
        h.holdTicks = 0;
        if (h.spraying) {
          h.spraying = false;
          events.push({ type: 'sprayStop' });
        }
      }
      // Arrow keys swing the nozzle (nozzleAngle +/- 6, then * 0.95).
      const fx = Math.cos(c.heading);
      const fz = Math.sin(c.heading);
      // Remake: two keys at once push no harder than one, or the jet would swing up over the copter.
      const push = NOZZLE.swingStep / Math.max(1, Math.hypot(input.pitch, input.roll));
      const dx = (input.pitch * fx - input.roll * fz) * push;
      const dz = (input.pitch * fz + input.roll * fx) * push;
      h.swingX = (h.swingX + dx) * NOZZLE.swingDecay;
      h.swingZ = (h.swingZ + dz) * NOZZLE.swingDecay;
      if (h.spraying) {
        const nut = h.nuts > 0;
        if (++h.dropDelay >= (nut ? NUTS.every : NOZZLE.dropEvery)) {
          h.dropDelay = 0;
          const d = h.drops.find((dd) => !dd.active);
          if (d) {
            Object.assign(d, launchDrop(c.x, c.y, c.z, h.swingX, h.swingZ), { active: true, age: 0, nut });
            if (nut) {
              h.nuts--;
              aimNut(d, this.script?.nutTargets() ?? [], NOZZLE.gravity);
              events.push({ type: 'nutThrow', left: h.nuts });
            }
          }
        }
      } else {
        h.dropDelay = NUTS.every;
      }
    }
    // WaterPlosh.ls: the drops fly on even after the hose stops.
    for (const d of h.drops) {
      if (!d.active) continue;
      flyDrop(d);
      d.age++;
      const ground = this.island.surfaceAt(d.x, d.z).height;
      if (d.y <= ground) {
        d.active = false;
        // A coconut puts no fire out.
        if (!d.nut) h.splashes.push({ x: d.x, y: ground, z: d.z });
      }
    }
  }

  /**
   * Where the hose would hit from (x, y, z) with this swing, and whether water
   * does any good there: on a fire, a glowing rod, an open steam valve, or
   * something of the mission's own on the way down.
   */
  hoseAim(x: number, y: number, z: number, swingX: number, swingZ: number): { x: number; y: number; z: number; helps: boolean } {
    let helps = false;
    const at = hoseLanding(this.island, x, y, z, swingX, swingZ, (d) => (helps ||= !!this.script?.wantsWater(d)));
    const near = (o: { x: number; z: number }, r: number) => Math.hypot(o.x - at.x, o.z - at.z) < r;
    helps ||=
      this.fires.some((f) => f.state === 'burning' && near(f, FIRE.hitRadius)) ||
      this.rods.some((r) => r.state === 'out' && near(r, FUEL_ROD.splashRadius)) ||
      this.island.valves.some((v, i) => this.valves[i]?.state === 'steam' && near(v, STEAM_VALVE.splashRadius));
    return { ...at, helps };
  }

  /**
   * Flames.ls: each flame springs back to full height; a splash close by
   * knocks it down, and the copter close by fans it and gets burnt. It goes
   * out below 40 px or after 50 hits, for 500 points.
   */
  private stepFires(events: GameEvent[]): void {
    const c = this.copter;
    const splashes = [...this.hose.splashes];
    this.fires.forEach((f, i) => {
      if (f.state === 'out') return;
      if (f.state === 'dying') {
        f.height -= FIRE.dieRate;
        if (f.height <= 2) f.state = 'out';
        return;
      }
      f.vel += (FIRE.maxHeight - f.height) * FIRE.spring;
      // One splash per tick puts out one bit of one fire (gPloshX = -2).
      const k = splashes.findIndex((p) => Math.hypot(p.x - f.x, p.z - f.z) < FIRE.hitRadius);
      if (k >= 0) {
        splashes.splice(k, 1);
        f.vel -= FIRE.hitKnock;
        f.hits++;
      }
      if (this.mission !== 'briefing' && Math.hypot(c.x - f.x, c.z - f.z) < FIRE.heatRadius && c.y < f.y + f.height + FIRE.heatAbove) {
        if (c.damage < 100) c.damage = Math.min(100, c.damage + FIRE.heatDamage);
        f.vel += FIRE.heatFan;
      }
      f.vel *= FIRE.damping;
      f.height += f.vel;
      if (f.height < FIRE.outHeight || f.hits >= FIRE.outHits) {
        f.state = 'dying';
        events.push({ type: 'fireOut', index: i, x: f.x, y: f.y, z: f.z });
        if (this.mission === 'running') this.addPoints(FIRE.points, f.x, f.y + 60, f.z, events);
      }
    });
  }

  /** Small deterministic generator for the plant (Lingo random), so replays match. */
  private plantRandom(n: number): number {
    this.plantSeed = (Math.imul(this.plantSeed, 1103515245) + 12345) >>> 0;
    return 1 + ((this.plantSeed >>> 8) % n);
  }

  /** Level 6: transformers, steam valves and fuel rods. */
  private stepPlant(events: GameEvent[]): void {
    if (!this.level.plant) return;
    const c = this.copter;
    const w = this.winch;
    const alive = this.mission !== 'briefing' && c.damage < 100;
    let hurt = false;

    // Transformer.ls: the cable guy within 120 px and less than 168 px above draws an arc,
    // to him or to the copter at random, 0.5% damage a tick.
    this.island.transformers.forEach((t, i) => {
      const st = this.transformers[i];
      const was = st.arc !== null;
      const near = alive && Math.hypot(w.x - t.x, w.z - t.z) < TRANSFORMER.reach && w.y - t.top < TRANSFORMER.above;
      if (near) {
        st.arc = this.plantRandom(2) === 1 ? 'man' : 'copter';
        st.from = 96 - this.plantRandom(3) * 48;
        c.damage = Math.min(100, c.damage + TRANSFORMER.damage);
        hurt = true;
      } else {
        st.arc = null;
      }
      if (near !== was) events.push({ type: 'arc', on: near, x: t.x, z: t.z });
    });

    // SteamValve.ls: the wheel springs open, a splash within 50 px knocks it shut for 70 ticks.
    const V = STEAM_VALVE;
    this.island.valves.forEach((v, i) => {
      const st = this.valves[i];
      st.scalding = false;
      if (st.state === 'steam') {
        st.vel -= V.fall;
        if (st.angle < V.rest) st.vel += (V.rest - st.angle) * V.spring;
        st.angle += st.vel;
        st.vel *= V.damping;
        if (this.hose.splashes.some((p) => Math.hypot(p.x - v.x, p.z - v.z) < V.splashRadius)) st.vel -= V.splashKick;
        if (st.angle <= 0) {
          st.state = 'shut';
          st.angle = 0;
          st.shutTicks = 0;
          events.push({ type: 'valveShut', index: i, x: v.x, z: v.z });
        } else if (alive && Math.hypot(w.x - v.x, w.z - v.z) < V.scaldRadius && w.y < v.top + this.steamHeight(i)) {
          st.scalding = true;
          c.damage = Math.min(100, c.damage + V.damage);
          hurt = true;
        }
      } else if (++st.shutTicks >= V.shutTicks) {
        st.state = 'steam';
        st.angle = 1;
        st.vel = 0;
        events.push({ type: 'steamOn', index: i, x: v.x, z: v.z });
      }
    });
    if (hurt) events.push({ type: 'ouch' });

    // FuelRod.ls
    const R = FUEL_ROD;
    this.rods.forEach((r, i) => {
      const top = r.y + R.length;
      r.glowPtr = (r.glowPtr % 30) + 1;
      const pulse = 50 + 50 * Math.cos((r.glowPtr * 12 * Math.PI) / 180);
      if (r.state === 'in') {
        r.glow = pulse;
        if (!w.item && w.length >= WINCH.grabMinLength && Math.hypot(w.x - r.x, w.z - r.z) <= R.grabRadius && Math.abs(w.y - WINCH.feet - top) < R.grabHeight) {
          r.state = 'cable';
          w.item = { kind: 'rod', index: i };
          events.push({ type: 'rodHooked', index: i });
        }
      } else if (r.state === 'cable') {
        r.glow = pulse;
        // The stretched cable lifts the rod and holds the copter back.
        const [hx, hy, hz] = hookPoint(c);
        const dx = r.x - hx;
        const dy = top - hy;
        const dz = r.z - hz;
        const d = Math.hypot(dx, dy, dz);
        const over = d - w.length;
        if (over > 0 && d > 1e-6) {
          r.y += Math.min(over * R.rise, R.maxRise) * Math.max(0, -dy / d);
          const pull = Math.min(over * LOAD.rod, LOAD.maxPull);
          if (c.contact === 'none') {
            c.vx += (dx / d) * pull;
            c.vy += (dy / d) * pull;
            c.vz += (dz / d) * pull;
          }
        }
        // The cable guy hangs on to the top of the rod.
        w.x = r.x;
        w.z = r.z;
        w.y = r.y + R.length + WINCH.feet;
        w.vx = w.vy = w.vz = 0;
        if (r.y - r.startY >= R.pullOut) {
          r.state = 'out';
          r.glow = R.glowMax;
          w.item = null;
          events.push({ type: 'rodOut', index: i });
        }
      } else if (r.state === 'out') {
        if (r.glow < R.glowMax) r.glow++;
        if (this.hose.splashes.some((p) => Math.hypot(p.x - r.x, p.z - r.z) < R.splashRadius)) {
          if (r.glow >= R.splashCool) {
            r.glow -= R.splashCool;
          } else {
            r.state = 'cooled';
            r.glow = 0;
            events.push({ type: 'rodCooled', index: i, x: r.x, y: top, z: r.z });
            if (this.mission === 'running') this.addPoints(R.points, r.x, top + 20, r.z, events);
          }
        }
      }
    });
  }

  private newSnowball(): SnowballState {
    const { x, z } = this.island.snowball!;
    const r = SNOWBALL.startRadius;
    return { x, z, y: this.island.terrainHeight(x, z) + r * 0.9, vx: 0, vz: 0, radius: r, blown: false, ploshCount: 0 };
  }

  /** Pins the man to (x, y, z) and makes the copter pull against it; returns how far the cable is stretched. */
  anchorCable(x: number, y: number, z: number): { over: number; up: number; dx: number; dz: number } {
    const c = this.copter;
    const w = this.winch;
    const [hx, hy, hz] = hookPoint(c);
    const dx = x - hx;
    const dy = y - hy;
    const dz = z - hz;
    const d = Math.hypot(dx, dy, dz);
    const over = d - w.length;
    if (over > 0 && d > 1e-6 && c.contact === 'none') {
      const pull = Math.min(over * LOAD.rod, LOAD.maxPull);
      c.vx += (dx / d) * pull;
      c.vy += (dy / d) * pull;
      c.vz += (dz / d) * pull;
    }
    w.x = x;
    w.y = y + WINCH.feet;
    w.z = z;
    w.vx = w.vy = w.vz = 0;
    return { over, up: d > 1e-6 ? -dy / d : 0, dx: -dx, dz: -dz };
  }

  /** Level 7: snow lumps (SnowSurvivor.ls), the snowball (SnowBall.ls) and the radio masts (CommTower.ls). */
  private stepSnow(events: GameEvent[]): void {
    if (!this.level.snow) return;
    const c = this.copter;
    const w = this.winch;
    const alive = this.mission !== 'briefing' && c.damage < 100;
    const S = SNOW_SURVIVOR;

    // The cable guy (or the copter, with the cable in) near a buried researcher blows his snow away.
    this.survivors.forEach((s, i) => {
      s.blowing = false;
      if (s.lump === undefined || s.state !== 'waiting' || s.lump <= S.lumpMin || !alive) return;
      if (Math.hypot(w.x - s.x, w.z - s.z) < S.blowReach && Math.abs(w.y - s.y) < S.blowHeight) {
        s.blowing = true;
        s.lump = Math.max(S.lumpMin, s.lump - S.blowRate);
        if (s.lump <= S.lumpMin) events.push({ type: 'dugOut', index: i, x: s.x, z: s.z });
      }
    });
    // Hooked but frozen in: the cable must pull up for 40 ticks.
    const it = w.item;
    if (it?.kind === 'stuck') {
      const s = this.survivors[it.index];
      const a = this.anchorCable(s.x, s.y + 12, s.z);
      if (a.over > 0 && a.up > 0) s.pull = (s.pull ?? 0) + 1;
      if ((s.pull ?? 0) > S.pullTicks) {
        w.item = { kind: 'survivor', index: it.index };
        events.push({ type: 'freed', index: it.index });
        events.push({ type: 'grab', kind: 'survivor', speech: w.speech });
      }
    }

    // Radio masts: hook the tip, pull towards upright from above.
    const T = COMM_TOWER;
    this.island.towers.forEach((spot, i) => {
      const st = this.towers[i];
      if (st.state === 'up') return;
      const tip = this.towerTip(i);
      if (st.state === 'leaning') {
        if (alive && !w.item && w.length > 0 && Math.hypot(w.x - tip.x, w.y - WINCH.feet - tip.y, w.z - tip.z) < T.grabRadius) {
          st.state = 'cable';
          w.item = { kind: 'tower', index: i };
          events.push({ type: 'towerHooked', index: i });
        }
        return;
      }
      const a = this.anchorCable(tip.x, tip.y, tip.z);
      // The copter is on the far side from the lean and above the tip: the mast comes up.
      const back = c.x - tip.x;
      const backZ = c.z - tip.z;
      const against = -(back * Math.cos(spot.lean) + backZ * Math.sin(spot.lean));
      if (a.over > 0 && a.up > 0 && against > 0) st.tilt -= T.pullStep;
      if (st.tilt <= 0) {
        st.tilt = 0;
        st.state = 'up';
        w.item = null;
        events.push({ type: 'towerUp', index: i, x: spot.x, z: spot.z });
        if (this.mission === 'running') this.addPoints(T.points, spot.x, spot.base + T.height, spot.z, events);
      }
    });

    // The snowball.
    const b = this.snowball;
    if (!b) return;
    const B = SNOWBALL;
    b.blown = false;
    const d = Math.hypot(b.x - c.x, b.z - c.z);
    if (alive && d < B.reach && c.y - b.y < B.above && c.y > b.y - b.radius) {
      const k = Math.max(0, 1 - Math.abs(d - B.reach / 2) / (B.reach / 2));
      const nx = d > 1e-3 ? (b.x - c.x) / d : Math.cos(c.heading);
      const nz = d > 1e-3 ? (b.z - c.z) / d : Math.sin(c.heading);
      b.vx += nx * B.push * k;
      b.vz += nz * B.push * k;
      if (b.radius < B.maxRadius) b.radius += B.grow;
      b.blown = true;
    }
    const isl = this.island;
    b.vx *= B.friction;
    b.vz *= B.friction;
    const nx = b.x + b.vx;
    const nz = b.z + b.vz;
    const ground = isl.terrainHeight(nx, nz);
    if (isl.surfaceAt(nx, nz).height > ground + 2) {
      // Bumped into a building or a mast: it bounces back.
      b.vx *= -0.5;
      b.vz *= -0.5;
    } else {
      b.x = nx;
      b.z = nz;
    }
    b.y = isl.terrainHeight(b.x, b.z) + b.radius * 0.9;
    if (isl.terrainHeight(b.x, b.z) < -b.radius) {
      // Rolled into the sea: a new one at the start (remake).
      this.snowball = this.newSnowball();
      events.push({ type: 'snowballLost' });
      return;
    }
    // Every 4 ticks it smothers fires like a splash of water (gPloshX = Xpos).
    if (++b.ploshCount >= B.ploshEvery) {
      b.ploshCount = 0;
      this.hose.splashes.push({ x: b.x, y: b.y, z: b.z });
    }
  }

  /** SnowBall.ls gPloshX = -2: a fire took its splash, so it shrinks and slows. */
  private meltSnowball(events: GameEvent[]): void {
    const b = this.snowball;
    if (!b || b.ploshCount !== 0) return;
    if (!this.fires.some((f) => f.state === 'burning' && Math.hypot(f.x - b.x, f.z - b.z) < FIRE.hitRadius)) return;
    if (b.radius > SNOWBALL.minRadius) b.radius -= SNOWBALL.melt;
    b.vx *= SNOWBALL.slow;
    b.vz *= SNOWBALL.slow;
    events.push({ type: 'snowHiss', x: b.x, z: b.z });
  }

  /** Level 8 (WarHead.ls): hook a warhead, unscrew it, carry it to the ship's hold. The black helicopter wants it. */
  private stepWarheads(events: GameEvent[]): void {
    if (!this.level.sea) return;
    const c = this.copter;
    const w = this.winch;
    const W = WARHEAD;
    const alive = this.mission !== 'briefing' && c.damage < 100;
    const feet = w.y - WINCH.feet;
    if (alive && !w.item && w.length >= WINCH.grabMinLength) {
      this.warheads.forEach((h, i) => {
        if (w.item || h.state !== 'deck') return;
        if (Math.hypot(h.x - w.x, h.z - w.z) <= W.grabRadius && Math.abs(feet - (h.y + 6)) < W.grabHeight) {
          if (++h.grab >= 2) {
            h.state = 'stuck';
            w.item = { kind: 'warhead', index: i };
            events.push({ type: 'warheadHooked', index: i });
          }
        } else {
          h.grab = 0;
        }
      });
    }
    const it = w.item;
    if (it?.kind === 'warhead') {
      const h = this.warheads[it.index];
      if (h.state === 'stuck') {
        // Screwed down: the cable pulls the copter back; pulling up turns it loose.
        const a = this.anchorCable(h.x, h.y + 6, h.z);
        if (a.over > 0 && a.up > 0) {
          h.y += W.rise;
          h.pull++;
        }
        if (h.pull > W.pullTicks) {
          h.state = 'cable';
          events.push({ type: 'warheadLoose', index: it.index });
        }
      } else if (h.state === 'cable') {
        // #ONCABLE: cableState = #GODOWN, it cannot be wound in.
        w.lowering = true;
        h.x = w.x;
        h.y = feet - 8;
        h.z = w.z;
        const ship = this.island.ship!;
        const [hx, , hz] = this.island.holdPoint();
        const dx = h.x - hx;
        const dz = h.z - hz;
        const along = dx * Math.cos(ship.angle) + dz * Math.sin(ship.angle);
        const across = -dx * Math.sin(ship.angle) + dz * Math.cos(ship.angle);
        if (Math.abs(along) < W.holdReach * 0.6 && Math.abs(across) < 40 && h.y - ship.deck < W.holdHeight) {
          h.state = 'home';
          h.x = hx;
          h.y = ship.deck - 20;
          h.z = hz;
          w.item = null;
          events.push({ type: 'warheadHome', index: it.index, x: hx, z: hz });
          if (this.mission === 'running') this.addPoints(W.points, hx, ship.deck + 20, hz, events);
        }
      }
    }
    this.stepBlackCopter(alive, events);
  }

  /** BlackCopter.ls: it shadows the cable guy and lowers its claw on a warhead hanging from the cable. */
  private stepBlackCopter(alive: boolean, events: GameEvent[]): void {
    const b = this.blackCopter;
    if (!b) return;
    const B = BLACK_COPTER;
    const c = this.copter;
    const w = this.winch;
    const it = w.item;
    const carried = it?.kind === 'warhead' && this.warheads[it.index].state === 'cable' && !this.warheads[it.index].safe ? it.index : -1;
    if (b.got) {
      // Remake: with the warhead it laps the level, as the original scrolls off and comes round again.
      const r = Math.hypot(b.x, b.z) || 1;
      const ux = b.x / r;
      const uz = b.z / r;
      const ring = this.island.radius * 1.05;
      b.vx += -uz * B.flee + ux * (ring - r) * B.spring;
      b.vz += ux * B.flee + uz * (ring - r) * B.spring;
      b.vy += (B.escape - b.y) * B.spring;
      b.claw = Math.max(0, b.claw - B.clawStep);
    } else {
      const lead = carried >= 0 ? B.lead : 0;
      b.vx += (w.x + c.vx * lead - b.x) * B.spring;
      b.vz += (w.z + c.vz * lead - b.z) * B.spring;
      b.vy += (B.hover - b.y) * B.spring;
      if (carried >= 0 && alive) {
        const clawY = b.y - B.clawDrop - b.claw;
        b.claw = w.y < clawY ? Math.min(B.clawMax, b.claw + B.clawStep) : Math.max(0, b.claw - B.clawStep);
      } else {
        b.claw = Math.max(0, b.claw - B.clawStep);
      }
    }
    // Remake: it keeps clear of the player's rotor.
    const ax = b.x - c.x;
    const az = b.z - c.z;
    const d = Math.hypot(ax, az);
    if (d < B.keepAway && d > 1e-3 && Math.abs(b.y - c.y) < 50) {
      b.vx += (ax / d) * (B.keepAway - d) * 0.02;
      b.vz += (az / d) * (B.keepAway - d) * 0.02;
    }
    b.vx *= B.damp;
    b.vy *= B.damp;
    b.vz *= B.damp;
    b.x += b.vx;
    b.y += b.vy;
    b.z += b.vz;
    if (Math.hypot(b.vx, b.vz) > 0.3) b.heading = Math.atan2(b.vz, b.vx);
    const clawY = b.y - B.clawDrop - b.claw;
    if (carried >= 0 && alive) {
      const h = this.warheads[carried];
      if (Math.hypot(h.x - b.x, h.z - b.z) < B.grabRadius + 4 && Math.abs(h.y + 6 - clawY) < B.grabRadius + 4) {
        h.state = 'claw';
        h.stolen = 0;
        w.item = null;
        b.got = true;
        events.push({ type: 'warheadStolen', index: carried });
      }
    }
    this.warheads.forEach((h, i) => {
      if (h.state !== 'claw') return;
      h.x = b.x;
      h.y = clawY - 10;
      h.z = b.z;
      h.stolen++;
      const feet = w.y - WINCH.feet;
      if (
        alive &&
        h.stolen > WARHEAD.stolenTicks &&
        !w.item &&
        w.length >= WINCH.grabMinLength &&
        Math.hypot(h.x - w.x, h.z - w.z) < WARHEAD.grabRadius + 4 &&
        Math.abs(feet - (h.y + 6)) < WARHEAD.grabHeight + 4
      ) {
        h.state = 'cable';
        h.safe = true;
        w.item = { kind: 'warhead', index: i };
        b.got = false;
        events.push({ type: 'warheadBack', index: i });
      }
    });
  }

  /** Level 8: icebergs tilting in the rotor wash, soldiers sliding off, homing missiles, the whale. */
  private stepArctic(events: GameEvent[]): void {
    if (!this.level.sea) return;
    const isl = this.island;
    const c = this.copter;
    const w = this.winch;
    const alive = this.mission === 'running' && c.damage < 100;
    const I = ICEBERG;
    this.bergs.forEach((st, i) => {
      const spot = isl.bergs[i];
      const dx = c.x - spot.x;
      const dz = c.z - spot.z;
      const d = Math.hypot(dx, dz);
      // The copter 20 to 90 px above the berg's middle (6 px under the sea line): the higher, the harder.
      const h = c.y + 10 - (spot.top - 46);
      st.blown = alive && d < I.reach && h > I.below && h < I.above;
      if (st.blown) {
        const push = (90 + h) * I.push;
        st.vx += d > 1e-3 ? (dx / d) * push : push;
        st.vz += d > 1e-3 ? (dz / d) * push : 0;
      }
      st.vx = (st.vx - st.tx * I.spring) * I.damp;
      st.vz = (st.vz - st.tz * I.spring) * I.damp;
      st.tx += st.vx;
      st.tz += st.vz;
    });

    const E = BERG_ENEMY;
    const m = this.missile;
    this.bergEnemies.forEach((e, i) => {
      const spot = isl.bergEnemies[i];
      const berg = isl.bergs[spot.berg];
      const bs = this.bergs[spot.berg];
      if (e.state === 'on') {
        e.sx += bs.tx * E.slide;
        e.sz += bs.tz * E.slide;
        const tilt = Math.hypot(bs.tx, bs.tz);
        const down = tilt > 1e-6 ? (e.sx * bs.tx + e.sz * bs.tz) / tilt : 0;
        e.x = berg.x + e.sx;
        e.z = berg.z + e.sz;
        e.y = berg.top - down * Math.sin((tilt * Math.PI) / 180);
        if (Math.hypot(e.sx, e.sz) > E.fallOff) {
          e.state = 'falling';
          events.push({ type: 'enemyPlop', x: e.x, z: e.z });
          return;
        }
        // The gunner fires while the copter is within a screen of him, one missile at a time.
        if (spot.gunner && alive && Math.hypot(c.x - e.x, c.z - e.z) < E.range && ++e.fire > E.fireEvery && m.state === 'idle') {
          e.fire = 0;
          const ax = c.x - e.x;
          const az = c.z - e.z;
          const ad = Math.hypot(ax, az) || 1;
          // Launched at 45 degrees up towards the copter's side (rotation 225 or 315).
          m.state = 'fly';
          m.x = e.x;
          m.y = e.y + 30;
          m.z = e.z;
          m.dx = (ax / ad) * Math.SQRT1_2;
          m.dy = Math.SQRT1_2;
          m.dz = (az / ad) * Math.SQRT1_2;
          m.speed = 0;
          m.age = 0;
          m.damage = MISSILE.damage;
          m.kick = MISSILE.kick;
          events.push({ type: 'missileLaunch', x: m.x, y: m.y, z: m.z, voice: this.missileCount++ % 2 });
        }
      } else if (e.state === 'falling') {
        e.y -= E.sink;
        if (e.y < -40) e.state = 'sunk';
      }
    });

    this.stepMissile(events);

    // Whale.ls: touch the spout and it rolls over, slapping the cable guy away.
    const wh = this.whale;
    const ws = isl.whale;
    if (wh && ws) {
      const [sx, sy, sz] = this.whaleSpout();
      if (wh.state === 'wait') {
        if (alive && w.length > 0 && Math.hypot(w.x - sx, w.z - sz) < WHALE.touch && Math.abs(w.y - WINCH.feet - sy) < WHALE.touch) {
          wh.state = 'roll';
          wh.tilt = 360;
        }
      } else {
        const prev = wh.tilt;
        wh.tilt *= WHALE.roll;
        if (wh.tilt < 270 && prev >= 270) {
          const ax = w.x - ws.x;
          const az = w.z - ws.z;
          const ad = Math.hypot(ax, az) || 1;
          w.vx += (ax / ad) * WHALE.slap * 0.4;
          w.vz += (az / ad) * WHALE.slap * 0.4;
          w.vy += 6;
          events.push({ type: 'whaleSlap', x: ws.x, y: 20, z: ws.z, voice: this.slapCount++ % 2 });
          if (this.mission === 'running') this.addPoints(WHALE.points, ws.x, 60, ws.z, events);
        }
        if (wh.tilt < 2) {
          wh.tilt = 0;
          wh.state = 'wait';
          events.push({ type: 'whaleSpout', x: ws.x, z: ws.z });
        }
      }
    }
  }

  /** Missile.ls and VolcanoMissile.ls: it turns 2.5 degrees a tick towards the copter and speeds up to 6. */
  private stepMissile(events: GameEvent[]): void {
    const M = MISSILE;
    const m = this.missile;
    const c = this.copter;
    const isl = this.island;
    if (m.state === 'fly') {
      const tx = c.x - m.x;
      const ty = c.y + 8 - m.y;
      const tz = c.z - m.z;
      const td = Math.hypot(tx, ty, tz) || 1;
      const ux = tx / td;
      const uy = ty / td;
      const uz = tz / td;
      const dot = Math.max(-1, Math.min(1, m.dx * ux + m.dy * uy + m.dz * uz));
      const angle = Math.acos(dot);
      const turn = (M.turn * Math.PI) / 180;
      if (angle <= turn) {
        m.dx = ux;
        m.dy = uy;
        m.dz = uz;
      } else {
        // Turn by 2.5 degrees in the plane of the current heading and the copter.
        let px = ux - m.dx * dot;
        let py = uy - m.dy * dot;
        let pz = uz - m.dz * dot;
        const pd = Math.hypot(px, py, pz) || 1;
        px /= pd;
        py /= pd;
        pz /= pd;
        const co = Math.cos(turn);
        const si = Math.sin(turn);
        m.dx = m.dx * co + px * si;
        m.dy = m.dy * co + py * si;
        m.dz = m.dz * co + pz * si;
      }
      if (m.speed < M.maxSpeed) m.speed += M.accel;
      m.x += m.dx * m.speed;
      m.y += m.dy * m.speed;
      m.z += m.dz * m.speed;
      m.age++;
      if (Math.hypot(c.x - m.x, c.z - m.z) < M.hitRadius && Math.abs(c.y + 8 - m.y) < M.hitHeight && c.damage < 100) {
        m.state = 'boom';
        m.age = 0;
        c.damage = Math.min(100, c.damage + m.damage);
        c.vy += m.kick;
        events.push({ type: 'missileHit', x: m.x, y: m.y, z: m.z });
      } else if (m.y < Math.max(isl.swellAt(m.x, m.z), isl.terrainHeight(m.x, m.z))) {
        m.state = 'idle';
        events.push({ type: 'enemyPlop', x: m.x, z: m.z });
      } else if (m.age > M.life || m.y > 700) {
        m.state = 'idle';
      }
    } else if (m.state === 'boom') {
      if (++m.age > M.boomTicks) m.state = 'idle';
    }

  }

  /**
   * Level 9 (VolcanoCopter.ls, VolcanoGuy.ls): the black helicopter keeps ahead of
   * the copter and fires at it while it is chased fast; after ten missiles it flees
   * low over the island and the cable guy drops off its claw.
   */
  private stepVolcano(events: GameEvent[]): void {
    if (!this.level.volcano) return;
    const isl = this.island;
    const c = this.copter;
    const b = this.blackCopter;
    const guy = this.volcanoGuy;
    const V = VOLCANO_COPTER;
    const running = this.mission === 'running';
    if (b && guy) {
      const ground = isl.terrainHeight(b.x, b.z);
      const speed = Math.hypot(c.vx, c.vz);
      if (b.mode === 'attack') {
        if (running) b.fire = (b.fire ?? 0) + 1;
        // Ahead of the copter along its way (or its nose when it hovers).
        const dx = speed > 0.5 ? c.vx / speed : Math.cos(c.heading);
        const dz = speed > 0.5 ? c.vz / speed : Math.sin(c.heading);
        const ahead = V.ahead + speed * V.lead;
        b.vx += (c.x + dx * ahead - b.x) * V.spring;
        b.vz += (c.z + dz * ahead - b.z) * V.spring;
        b.vy += (c.y - b.y) * V.spring;
        if (b.y < ground + V.minAbove) b.vy += (ground + V.minAbove - b.y) * V.lift;
        const m = this.missile;
        if (running && (b.fire ?? 0) > (b.wait ?? 0) && speed > V.chaseSpeed && m.state === 'idle') {
          b.fire = 0;
          b.fired = (b.fired ?? 0) + 1;
          this.volcanoSeed = (Math.imul(this.volcanoSeed, 1103515245) + 12345) >>> 0;
          b.wait = V.waitMin + ((this.volcanoSeed >>> 8) % V.waitRand);
          // Launched 10 px under it, at the copter's bearing and 20 degrees down.
          const ax = c.x - b.x;
          const az = c.z - b.z;
          const ad = Math.hypot(ax, az) || 1;
          const pitch = (VOLCANO_MISSILE.pitch * Math.PI) / 180;
          Object.assign(m, {
            state: 'fly',
            x: b.x,
            y: b.y - 10,
            z: b.z,
            dx: (ax / ad) * Math.cos(pitch),
            dy: -Math.sin(pitch),
            dz: (az / ad) * Math.cos(pitch),
            speed: 0,
            age: 0,
            damage: VOLCANO_MISSILE.damage,
            kick: VOLCANO_MISSILE.kick,
          });
          events.push({ type: 'missileLaunch', x: m.x, y: m.y, z: m.z, voice: b.fired === 2 ? 2 : 1 });
          if ((b.fired ?? 0) >= V.missiles) {
            b.mode = 'flee';
            events.push({ type: 'volcanoFlee' });
          }
        }
      } else {
        // #FLEE: away from the copter, down low over the island (remake), so the claw can let him go.
        const ax = b.x - c.x;
        const az = b.z - c.z;
        const ad = Math.hypot(ax, az) || 1;
        b.vx += (ax / ad) * V.flee;
        b.vz += (az / ad) * V.flee;
        if (ad < 100) {
          b.vx += (ax / ad) * (ad / 100);
          b.vz += (az / ad) * (ad / 100);
        }
        // Stay over the island: the further out, the harder it turns back.
        const r = Math.hypot(b.x, b.z);
        const out = r - isl.radius * 0.7;
        if (out > 0) {
          b.vx -= (b.x / r) * out * 0.004;
          b.vz -= (b.z / r) * out * 0.004;
        }
        b.vy += (ground + V.fleeAbove - b.y) * V.fleeSpring;
      }
      b.vx *= V.damp;
      b.vy *= V.damp;
      b.vz *= V.damp;
      b.x += b.vx;
      b.y += b.vy;
      b.z += b.vz;
      b.y = Math.max(b.y, isl.terrainHeight(b.x, b.z) + 30);
      if (Math.hypot(b.vx, b.vz) > 0.3) b.heading = Math.atan2(b.vz, b.vx);
      const clawY = b.y - BLACK_COPTER.clawDrop - b.claw;

      if (guy.state === 'claw') {
        guy.x = b.x;
        guy.y = clawY - 18;
        guy.z = b.z;
        if (b.mode === 'flee' && guy.y - isl.terrainHeight(guy.x, guy.z) < V.drop) {
          guy.state = 'falling';
          guy.vy = 0;
          events.push({ type: 'guyDropped' });
        }
      } else if (guy.state === 'falling') {
        guy.vy -= VOLCANO_GUY.gravity;
        guy.y += guy.vy;
        const g = isl.surfaceAt(guy.x, guy.z).height;
        if (guy.y <= g) {
          guy.y = g;
          guy.state = 'free';
          events.push({ type: 'guyFree', x: guy.x, y: guy.y, z: guy.z });
        }
      } else {
        // #ONGROUND: jumping for joy.
        guy.y = isl.surfaceAt(guy.x, guy.z).height;
        guy.jumpVel -= VOLCANO_GUY.gravity;
        guy.jump += guy.jumpVel;
        if (guy.jump < 0) {
          guy.jump = 0;
          guy.jumpVel = VOLCANO_GUY.jump;
        }
      }
    }

    this.stepMissile(events);

    // Remake: the lava in the crater burns like a crash landing.
    const pool = isl.lavaPool();
    if (running && Math.hypot(c.x, c.z) < pool.radius && c.y - COPTER.skidOffset < pool.y + 2) {
      c.damage = Math.min(100, c.damage + VOLCANO.lavaDamage);
      c.vy += 0.6;
      if (this.tick % 10 === 0) events.push({ type: 'lava' });
    }

    // VolcanoLightning.ls: a flash now and then, about once every 200 ticks.
    this.volcanoSeed = (Math.imul(this.volcanoSeed, 1103515245) + 12345) >>> 0;
    if ((this.volcanoSeed >>> 8) % 200 === 50) {
      const a = ((this.volcanoSeed & 255) / 256) * Math.PI * 2;
      this.lightningTick = this.tick;
      this.lightningAt = { x: c.x + Math.cos(a) * 900, z: c.z + Math.sin(a) * 900 };
      events.push({ type: 'lightning', ...this.lightningAt });
    }
  }

  /** Top of the whale's spout: 93 px up and 16 px back from its middle, which lies 38 px under the sea. */
  whaleSpout(): [number, number, number] {
    const ws = this.island.whale!;
    return [ws.x - Math.cos(ws.angle) * WHALE.spoutBack, WHALE.spoutUp - 38, ws.z - Math.sin(ws.angle) * WHALE.spoutBack];
  }

  /** Warheads safe in the ship's hold. */
  get warheadsHome(): number {
    return this.warheads.filter((h) => h.state === 'home').length;
  }

  /** Where the cable guy grabs mast i: 100 px up the mast. */
  towerTip(i: number): { x: number; y: number; z: number } {
    const spot = this.island.towers[i];
    const a = (this.towers[i].tilt * Math.PI) / 180;
    const along = COMM_TOWER.grabAlong;
    return {
      x: spot.x + Math.cos(spot.lean) * Math.sin(a) * along,
      y: spot.base + Math.cos(a) * along,
      z: spot.z + Math.sin(spot.lean) * Math.sin(a) * along,
    };
  }

  /** Level 7 (Mission.ls gRescueCount): researchers on board or home, masts up and fires out. */
  get snowDone(): number {
    return (
      this.survivors.filter((s) => s.state === 'aboard' || s.state === 'home').length +
      this.towers.filter((t) => t.state === 'up').length +
      this.fires.filter((f) => f.state !== 'burning').length
    );
  }

  /** SteamValve.ls STEAM.height without the random flicker: valveAngle + 70 + 40. */
  steamHeight(i: number): number {
    const st = this.valves[i];
    return st.state === 'steam' ? st.angle + STEAM_VALVE.steamBase + STEAM_VALVE.steamRandom / 2 : 0;
  }

  /** Fires out plus fuel rods cooled (Mission.ls level 6: gRescueCount). */
  get hazardsDone(): number {
    return this.fires.filter((f) => f.state !== 'burning').length + this.rods.filter((r) => r.state === 'cooled').length;
  }

  get hazardTarget(): number {
    return this.level.hazardTarget ?? this.fires.length + this.rods.length;
  }

  /** YellowCopter.ls: laps the island; once hit it spins down into the sea and sinks. */
  private stepTraffic(): void {
    this.traffic.forEach((t, i) => {
      if (t.state === 'fly') {
        t.lapTick++;
        [t.x, t.y, t.z, t.heading] = this.island.trafficAt(i, t.lapTick);
      } else if (t.state === 'hit') {
        t.spin *= 0.95;
        t.heading += (t.spin * Math.PI) / 180;
        t.roll = Math.min(70, t.roll + 1.5);
        t.y -= TRAFFIC.fallSpeed * 3;
        if (t.y < -40) t.state = 'sunk';
      }
      // Its rider hangs under the skids until the winch man takes him.
      this.survivors.forEach((s) => {
        if (s.carrier !== i || s.state !== 'waiting') return;
        s.x = t.x;
        s.y = t.y - TRAFFIC.riderBelow;
        s.z = t.z;
      });
    });
  }

  /** YellowCopter.ls: touching it is 100% damage at once, and it goes down too. */
  private collideTraffic(events: GameEvent[]): void {
    const c = this.copter;
    this.traffic.forEach((t, i) => {
      if (t.state !== 'fly') return;
      if (Math.hypot(t.x - c.x, t.z - c.z) >= TRAFFIC.hitRadius) return;
      if (Math.abs(t.y - c.y) >= TRAFFIC.hitHeight) return;
      t.state = 'hit';
      // hitRot = -gXVel * 3
      t.spin = -Math.hypot(c.vx, c.vz) * 3 - 4;
      c.damage = Math.max(c.damage, TRAFFIC.damage);
      c.vx = 0;
      c.vz = 0;
      events.push({ type: 'trafficHit', index: i, x: t.x, y: t.y, z: t.z });
      events.push({ type: 'hit' });
    });
  }

  /** SeaGull.ls: flying into a gull kills it, damages the copter and stops it dead. */
  private collideGulls(events: GameEvent[]): void {
    const c = this.copter;
    this.gulls.forEach((g, i) => {
      if (g.state !== 'fly') return;
      if (Math.hypot(g.x - c.x, g.z - c.z) >= GULL.hitRadius) return;
      if (g.y <= c.y - GULL.hitBelow || g.y >= c.y + GULL.hitAbove) return;
      g.state = 'dead';
      if (this.mission === 'running') this.stats.gullsHit++;
      c.damage = Math.min(100, c.damage + GULL.damage);
      c.vx *= GULL.speedKept;
      c.vz *= GULL.speedKept;
      events.push({ type: 'gullHit', index: i, x: g.x, y: g.y, z: g.z });
    });
  }

  /** Survivors in the cabin, counting one on the cable. */
  get cabinCount(): number {
    const onCable = this.winch.item?.kind === 'survivor' || this.winch.item?.kind === 'stuck' ? 1 : 0;
    return this.survivors.filter((s) => s.state === 'aboard').length + onCable;
  }

  get cabinFree(): number {
    return this.kit.seats - this.cabinCount;
  }

  /** The nearest pad with a Rescue Control beside it. */
  nearestBase(): Helipad | undefined {
    return this.nearestPad((p) => p.isBase);
  }

  nearestPad(ok: (p: Helipad) => boolean = () => true): Helipad | undefined {
    const c = this.copter;
    let best: Helipad | undefined;
    for (const p of this.island.helipads) {
      if (ok(p) && (!best || Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z))) best = p;
    }
    return best;
  }

  /** Whether a pad is to be landed on now: its lights blink and a beam stands over it. */
  padWanted(p: Helipad): boolean {
    if (this.script?.wantsPad(p)) return true;
    return this.padsToVisit.includes(p.tile) && (!p.isBase || this.baseReady());
  }

  /**
   * Remake (Choplifter): survivors on land run to a copter that has landed
   * near them and climb in, as long as there are seats. They stop when it
   * takes off again.
   */
  private runToCopter(events: GameEvent[]): void {
    const c = this.copter;
    const landed = (c.contact === 'ground' || c.contact === 'pad') && Math.abs(c.vy) < 1;
    let free = this.cabinFree;
    const near = this.survivors
      .filter((s) => s.state === 'waiting' && !s.raft && s.carrier === undefined && !s.wreckSeat && !s.roof && !s.air && Math.hypot(s.x - c.x, s.z - c.z) < CABIN.callRadius)
      .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    for (const s of this.survivors) if (!near.includes(s)) s.running = false;
    for (const s of near) {
      if (!landed || free <= 0) {
        if (landed && free <= 0 && !s.running && this.tick % 60 === 0) events.push({ type: 'cabinFull' });
        s.running = false;
        continue;
      }
      free--;
      const dx = c.x - s.x;
      const dz = c.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < CABIN.boardRadius) {
        s.running = false;
        s.state = 'aboard';
        events.push({ type: 'boarded', x: s.x, y: s.y, z: s.z });
        if (this.mission === 'running') this.addPoints(SURVIVOR.pickupPoints, s.x, s.y + 20, s.z, events);
        continue;
      }
      // Remake: walk around trunks, rocks and buildings instead of through them.
      const step = this.freeStep(s, dx / d, dz / d, CABIN.runSpeed * (s.injury ? INJURED.limp : 1));
      if (!step) {
        s.running = false;
        continue;
      }
      const [nx, nz] = step;
      const ny = this.island.terrainHeight(nx, nz);
      // They will not wade into the sea.
      if (ny < 1) {
        s.running = false;
        continue;
      }
      s.running = true;
      s.x = nx;
      s.z = nz;
      s.y = ny;
    }
  }

  /**
   * The next step of someone walking towards (ux, uz): straight on if the
   * way is clear, else turned a little more each try to the side they
   * already picked. Null when boxed in.
   */
  private freeStep(s: { x: number; z: number; y: number; detour?: number }, ux: number, uz: number, speed: number): [number, number] | null {
    const isl = this.island;
    const blocked = (x: number, z: number): boolean => {
      const y = isl.terrainHeight(x, z) + 6;
      if (solidsOf(isl).near(x, z).some((o) => !o.soft && sphereVsSolid(x, y, z, 4, o))) return true;
      return isl.obstacles.some((o) => sphereVsBox(x, y, z, 4, o) !== null);
    };
    const side = s.detour ?? 1;
    for (const turn of [0, 0.5, 1, 1.5, 2]) {
      for (const sign of turn === 0 ? [1] : [side, -side]) {
        const a = turn * sign;
        const vx = ux * Math.cos(a) - uz * Math.sin(a);
        const vz = ux * Math.sin(a) + uz * Math.cos(a);
        const nx = s.x + vx * speed;
        const nz = s.z + vz * speed;
        if (!blocked(nx, nz)) {
          if (turn > 0) s.detour = sign;
          else s.detour = undefined;
          return [nx, nz];
        }
      }
    }
    return null;
  }

  /**
   * Survivor.ls #GOTOHQ: on the base pad the survivors on board climb out one
   * at a time, every 16 ticks, and walk to Rescue Control.
   */
  private landSurvivors(events: GameEvent[]): void {
    const c = this.copter;
    // The injured get out first.
    const aboard = this.survivors.filter((s) => s.state === 'aboard').sort((a, b) => (b.injury ? 1 : 0) - (a.injury ? 1 : 0));
    if (c.pad < 0 || !this.island.helipads[c.pad].isBase || aboard.length === 0) {
      this.unloadDelay = 0;
      return;
    }
    if (++this.unloadDelay < SURVIVOR.unloadTicks) return;
    this.unloadDelay = 0;
    const pad = this.island.helipads[c.pad];
    const s = aboard[0];
    s.state = 'home';
    s.x = pad.x;
    s.y = pad.top;
    s.z = pad.z;
    if (this.mission === 'running') {
      this.stats.survivors++;
      const { injury } = s;
      const saved = injury && injury.left > 0 ? Math.round(INJURED.points + (INJURED.sooner * injury.left) / injury.total) : 0;
      this.addPoints(SURVIVOR.homePoints + saved, pad.x, pad.top + 20, pad.z, events);
      if (saved) {
        this.stats.inTime++;
        events.push({ type: 'injuredHome', index: this.survivors.indexOf(s), bonus: saved });
      }
    }
    events.push({ type: 'survivorsHome', count: 1, x: pad.x, z: pad.z });
  }

  /** Mission.ls, level 1 branch, plus the common failure checks. */
  private stepMission(events: GameEvent[]): void {
    const c = this.copter;
    if (this.mode === 'free') {
      if (c.ditched) this.fail('water', events);
      else if (c.damage >= 100) this.fail('damage', events);
      return;
    }
    if (this.timeBonus > 0) this.timeBonus--;

    const padTile = c.pad >= 0 ? this.island.helipads[c.pad].tile : -1;
    if (padTile >= 0) {
      if (padTile !== this.baseTile) {
        const i = this.padsToVisit.indexOf(padTile);
        if (i >= 0) {
          this.padsToVisit.splice(i, 1);
          this.visitedPads.add(c.pad);
          this.addPoints(MISSION.helipadPoints, c.x, c.y, c.z, events);
          events.push({ type: 'padVisited', pad: c.pad });
        }
      } else if (this.baseReady()) {
        this.padsToVisit = [];
        this.visitedPads.add(c.pad);
        events.push({ type: 'padVisited', pad: c.pad });
      }
    }

    // Remake: the bell buoys are required, as the mission text says. In the
    // original they were the only way to reach 500 points on level 1; here
    // chests, gulls and survivors also give points.
    const scoreOk = this.level.goal !== 'pads-buoys' || this.score >= MISSION.level1MinScore;
    if (this.padsToVisit.length === 0 && this.goalsDone && scoreOk) {
      this.mission = 'complete';
      this.endTicks = 0;
      const bonus = this.timeBonus;
      this.addPoints(bonus, c.x, c.y, c.z, events);
      const newBest = this.score > this.bestScore;
      if (newBest) this.bestScore = this.score;
      events.push({ type: 'complete', bonus, newBest });
      return;
    }
    if (c.ditched) this.fail('water', events);
    else if (c.damage >= 100) this.fail('damage', events);
    else if (this.stranded()) this.fail(this.level.script === 'glide' ? 'missed' : 'fuel', events);
  }

  /**
   * Out of fuel. The original failed the mission at once; the remake lets the
   * copter autorotate down, and only fails once it sits on land (or on top of
   * a buoy) with an empty tank (a helipad refuels it, so it can take off again).
   */
  private stranded(): boolean {
    const c = this.copter;
    const resting = c.contact === 'ground' || c.contact === 'pad' || this.onBuoy;
    const still = resting && Math.abs(c.vy) < 0.5 && c.fuel <= 0;
    this.strandedTicks = still ? this.strandedTicks + 1 : 0;
    return this.strandedTicks >= AUTOROTATION.strandedTicks;
  }

  fail(reason: FailReason, events: GameEvent[]): void {
    this.mission = 'failed';
    this.failReason = reason;
    this.endTicks = 0;
    events.push({ type: 'failed', reason });
  }

  addPoints(amount: number, x: number, y: number, z: number, events: GameEvent[]): void {
    this.score = Math.min(MISSION.maxScore, this.score + amount);
    events.push({ type: 'points', amount, x, y, z });
  }

  /** Bell Buoy.ls: the rotor wash rocks the buoy; past 20 degrees the bell rings. */
  private stepBuoys(events: GameEvent[]): void {
    const c = this.copter;
    for (const b of this.buoys) {
      b.bob = (b.bob + 1) % BUOY.bobPeriodTicks;
      // Drift back to the mooring after a bump.
      b.vx = (b.vx + (b.anchorX - b.x) * BUOY_BODY.mooringSpring) * BUOY_BODY.drag;
      b.vz = (b.vz + (b.anchorZ - b.z) * BUOY_BODY.mooringSpring) * BUOY_BODY.drag;
      b.x += b.vx;
      b.z += b.vz;
      const ox = b.x - b.anchorX;
      const oz = b.z - b.anchorZ;
      const off = Math.hypot(ox, oz);
      if (off > BUOY_BODY.maxDrift) {
        // The mooring chain is taut.
        b.x = b.anchorX + (ox / off) * BUOY_BODY.maxDrift;
        b.z = b.anchorZ + (oz / off) * BUOY_BODY.maxDrift;
        const out = (b.vx * ox + b.vz * oz) / off;
        if (out > 0) {
          b.vx -= (ox / off) * out;
          b.vz -= (oz / off) * out;
        }
      }
      if (this.mission !== 'briefing') {
        const dx = c.x - b.x;
        const dz = c.z - b.z;
        // Original: copter centre 60 to 150 px above the buoy's sprite.
        const above = c.y - this.buoyY(b);
        if (Math.hypot(dx, dz) < REMAKE.buoyRadius && above > BUOY.minHeightAbove && above < BUOY.maxHeightAbove) {
          b.swayVel += BUOY.swayPush;
          if (Math.abs(b.sway) < 1) b.swayAxis = Math.atan2(dz, dx) + Math.PI / 2;
        }
      }
      b.swayVel -= b.sway * BUOY.swaySpring;
      b.swayVel *= BUOY.swayDamping;
      b.sway += b.swayVel;
      // A buoy is bottom-heavy: it can heel over but never capsizes.
      if (Math.abs(b.sway) > BUOY_BODY.maxSway) {
        b.sway = Math.sign(b.sway) * BUOY_BODY.maxSway;
        b.swayVel *= -0.3;
      }
      if (Math.abs(b.sway) > BUOY.ringAngle && !b.rung) {
        b.rung = true;
        events.push({ type: 'bell', x: b.x, z: b.z, first: true });
        if (this.mission === 'running') this.addPoints(BUOY.points, b.x, 40, b.z, events);
      }
    }
  }

  /**
   * Solid buoys: the copter bounces off the float and tower, can sit on top,
   * and pushes the buoy, which rocks, drifts and swings back on its mooring.
   * A hard bump damages the copter with the same rule as a hard landing.
   */
  private collideBuoys(events: GameEvent[]): void {
    const c = this.copter;
    const B = BUOY_BODY;
    this.onBuoy = false;
    for (const b of this.buoys) {
      const wl = this.buoyY(b);
      const top = wl + B.top;
      const cBottom = c.y - B.copterBelow;
      if (cBottom > top || c.y + B.copterAbove < wl + B.bottom) continue;
      const dx = c.x - b.x;
      const dz = c.z - b.z;
      const dist = Math.hypot(dx, dz);
      const reach = B.radius + B.copterRadius;
      if (dist >= reach) continue;

      let speed: number;
      let nx: number;
      let nz: number;
      if (cBottom > top - 10 && c.vy <= 0.5) {
        // From above: the skids land on the lamp cage and tip the buoy over.
        speed = Math.max(0, -c.vy);
        this.onBuoy = true;
        c.y = top + B.copterBelow;
        c.vy = speed * B.restitution;
        nx = dist > 0.01 ? dx / dist : Math.cos(c.heading);
        nz = dist > 0.01 ? dz / dist : Math.sin(c.heading);
        b.swayVel += (speed > 0.3 ? speed * B.swayPerSpeed : 0.05) * (0.3 + dist / reach);
      } else {
        nx = dist > 0.01 ? dx / dist : -Math.cos(c.heading);
        nz = dist > 0.01 ? dz / dist : -Math.sin(c.heading);
        // Push the copter out, then bounce along the contact normal.
        c.x = b.x + nx * reach;
        c.z = b.z + nz * reach;
        const vn = (c.vx - b.vx) * nx + (c.vz - b.vz) * nz;
        if (vn >= 0) continue;
        speed = -vn;
        const j = (1 + B.restitution) * speed;
        c.vx += nx * j * (1 - B.buoyShare);
        c.vz += nz * j * (1 - B.buoyShare);
        b.vx -= nx * j * B.buoyShare;
        b.vz -= nz * j * B.buoyShare;
        b.swayVel += speed * B.swayPerSpeed;
      }
      // The top of the buoy tips away from the copter.
      b.swayAxis = Math.atan2(nz, nx) + Math.PI / 2;
      if (speed > 0.3) events.push({ type: 'buoyBump', x: b.x, z: b.z, speed });
      if (speed > B.safeSpeed) {
        c.damage = Math.min(100, c.damage + (speed - B.safeSpeed) * B.damagePerSpeed);
        events.push({ type: 'hit' });
      }
      if (b.rung && Math.abs(b.sway) > BUOY.ringAngle && speed > 1) {
        events.push({ type: 'bell', x: b.x, z: b.z, first: false });
      }
    }
  }

  /** Height of a buoy's waterline, with the original 5 px swell, now or `lag` ticks ago. */
  buoyY(b: BuoyState, lag = 0): number {
    return this.island.swellAt(b.anchorX, b.anchorZ, this.tick - lag) + BUOY.bobAmplitude * Math.cos((((b.bob - lag) * 360) / BUOY.bobPeriodTicks) * (Math.PI / 180));
  }

  /** Survivors who reached Rescue Control (Survivor.ls #HOME: gRescueCount). */
  get rescued(): number {
    return this.survivors.filter((s) => s.state === 'home').length;
  }

  get rescueTarget(): number {
    return this.level.rescueTarget ?? this.survivors.length;
  }

  get allBuoysRung(): boolean {
    return this.buoys.every((b) => b.rung);
  }

  /** Everything but the final landing: buoys (level 1) or pickups on board (level 2). */
  get goalsDone(): boolean {
    if (this.level.goal === 'pickups') return this.pickups.every((p) => p.state === 'delivered');
    if (this.level.goal === 'rescue') return this.rescued >= this.rescueTarget;
    if (this.level.goal === 'fires') return this.fires.every((f) => f.state !== 'burning');
    if (this.level.goal === 'plant') return this.rescued >= this.rescueTarget && this.hazardsDone >= this.hazardTarget;
    if (this.level.goal === 'snow') return this.snowDone >= this.hazardTarget;
    if (this.level.goal === 'warheads') return this.rescued >= this.rescueTarget && this.warheadsHome >= this.hazardTarget;
    if (this.level.goal === 'volcano') return this.volcanoGuy?.state === 'free';
    if (this.level.goal === 'script') return !!this.script?.done;
    return this.allBuoysRung;
  }

  /** For the mission scripts: who to fetch next, or the way home once the cabin is full or there is nobody left. */
  rescueTargetPoint(label: string): ScriptTarget | null {
    const c = this.copter;
    const aboard = this.survivors.filter((s) => s.state === 'aboard').length;
    if (this.rescued >= this.rescueTarget) return null;
    if (!this.winch.item && this.cabinFree > 0 && this.rescued + aboard < this.rescueTarget) {
      const near = this.survivors
        .filter((s) => s.state === 'waiting' || s.state === 'held')
        .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
      if (near) return { x: near.x, z: near.z, label };
    }
    const base = this.island.helipads.find((p) => p.isBase);
    return base && aboard > 0 ? { x: base.x, z: base.z, label: 'Back to base' } : null;
  }

  /** True when the base is the last goal: everything else done. */
  baseReady(): boolean {
    return this.goalsDone && this.padsToVisit.length === 1 && this.padsToVisit[0] === this.baseTile;
  }

  /** Target the compass should point at: nearest buoy or pad still needed. */
  nextTarget(): { x: number; z: number; kind: TargetKind; label?: string } | null {
    if (this.mode === 'free') return null;
    if (this.script) {
      const t = this.script.target();
      return t && { ...t, kind: 'script' };
    }
    const c = this.copter;
    const options: { x: number; z: number; kind: TargetKind }[] = [];
    for (const b of this.buoys) if (!b.rung) options.push({ x: b.x, z: b.z, kind: 'buoy' });
    if (this.level.goal === 'pickups' && !this.winch.item) {
      for (const p of this.pickups) if (p.state === 'waiting') options.push({ x: p.x, z: p.z, kind: 'pickup' });
    }
    if (this.level.goal === 'fires') {
      for (const f of this.fires) if (f.state === 'burning') options.push({ x: f.x, z: f.z, kind: 'fire' });
    }
    if (this.level.goal === 'plant' && this.hazardsDone < this.hazardTarget) {
      // Rods first (pull out, then cool), then the fires.
      for (const r of this.rods) {
        if (r.state === 'out' || (r.state === 'in' && !this.winch.item)) options.push({ x: r.x, z: r.z, kind: 'rod' });
      }
      if (options.length === 0) for (const f of this.fires) if (f.state === 'burning') options.push({ x: f.x, z: f.z, kind: 'fire' });
    }
    if (this.level.goal === 'snow') {
      if (!this.winch.item) for (const s of this.survivors) if (s.state === 'waiting') options.push({ x: s.x, z: s.z, kind: 'survivor' });
      this.towers.forEach((t, i) => {
        if (t.state === 'leaning') options.push({ x: this.island.towers[i].x, z: this.island.towers[i].z, kind: 'tower' });
      });
      for (const f of this.fires) if (f.state === 'burning') options.push({ x: f.x, z: f.z, kind: 'fire' });
    }
    if (this.level.goal === 'volcano') {
      const guy = this.volcanoGuy;
      const b = this.blackCopter;
      if (guy && guy.state !== 'claw') return { x: guy.x, z: guy.z, kind: 'guy' };
      if (b) return { x: b.x, z: b.z, kind: 'black' };
    }
    if (this.level.goal === 'warheads') {
      const it = this.winch.item;
      const carried = it?.kind === 'warhead' ? this.warheads[it.index] : null;
      if (carried?.state === 'cable') {
        const [x, , z] = this.island.holdPoint();
        return { x, z, kind: 'hold' };
      }
      if (carried) return { x: carried.x, z: carried.z, kind: 'warhead' };
      const clawed = this.warheads.find((h) => h.state === 'claw');
      if (clawed) return { x: clawed.x, z: clawed.z, kind: 'claw' };
      if (!it) for (const h of this.warheads) if (h.state === 'deck') options.push({ x: h.x, z: h.z, kind: 'warhead' });
    }
    if (this.level.goal === 'rescue' || this.level.goal === 'plant' || this.level.goal === 'warheads') {
      const aboard = this.survivors.filter((s) => s.state === 'aboard').length;
      const enough = this.rescued + aboard >= this.rescueTarget;
      if (!this.winch.item && this.cabinFree > 0 && !enough) {
        // Remake: the injured first, while they can still be brought home in time.
        const waiting = this.survivors.filter((s) => s.state === 'waiting');
        const hurt = waiting.filter((s) => s.injury && s.injury.left > 0);
        for (const s of hurt.length ? hurt : waiting) options.push({ x: s.x, z: s.z, kind: hurt.length ? 'injured' : 'survivor' });
      }
      if (options.length === 0 && aboard > 0) {
        const base = this.island.helipads.find((p) => p.isBase);
        if (base) return { x: base.x, z: base.z, kind: 'base' };
      }
    }
    for (const p of this.island.helipads) {
      if (!p.isBase && this.padsToVisit.includes(p.tile)) options.push({ x: p.x, z: p.z, kind: 'pad' });
    }
    if (options.length === 0) {
      // Something still on the cable: wind it in first.
      if (!this.goalsDone) return null;
      const base = this.island.helipads.find((p) => p.isBase);
      if (base && this.padsToVisit.includes(base.tile)) return { x: base.x, z: base.z, kind: 'base' };
      return null;
    }
    options.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    return options[0];
  }
}
