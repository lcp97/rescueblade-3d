import { TILE_WIDTH } from './constants';

/** Tile types as Copter.ls reads them on contact. */
export enum TileType {
  Sea = 0,
  Ground = 1,
  Shallows = 2,
  Shore = 3,
  Helipad = 4,
}

/** Scenery ids from the third row of a map (QuadTileNear.ls). */
export enum Scenery {
  None = 0,
  HqLeft = 1,
  HqRight = 2,
  Palm = 3,
  /** Burning palm tree (member 139, PALMTR_2): Flames.ls sits on it. */
  BurningPalm = 7,
  /** Level 6 power plant (members 148, 153 and 156): cooling tower, reactor and fuel rod test lab. */
  CoolingTower = 8,
  Reactor = 9,
  RodLab = 10,
  /** Level 7 research hut in the snow (member 188, SNOWCA_1). */
  SnowCabin = 11,
  /** Remake: a sack of coconuts (Bermuda Triangle, days 2 and 3). */
  Coconuts = 40,
}

export interface LevelMap {
  types: number[];
  heights: number[];
  scenery: number[];
}

export interface MedalTarget {
  ticks: number;
  damage: number;
}

export type Medal = 'gold' | 'silver' | 'bronze';

/** Medal for a completed mission: bronze for finishing, silver and gold for speed and care. */
export function medalFor(def: LevelDef, ticks: number, damageTaken: number): Medal {
  const ok = (m: MedalTarget) => ticks <= m.ticks && damageTaken <= m.damage;
  return ok(def.medals.gold) ? 'gold' : ok(def.medals.silver) ? 'silver' : 'bronze';
}

/** What a level asks for (Mission.ls, one branch per level). */
export type LevelGoal = 'pads-buoys' | 'pickups' | 'rescue' | 'fires' | 'plant' | 'snow' | 'warheads' | 'volcano' | 'script';

/** Missions with rules of their own (see script.ts). */
export type ScriptName = 'cargo' | 'tornado' | 'aliens' | 'monsters' | 'submarine' | 'slalom' | 'marks' | 'load' | 'glide' | 'calls' | 'duty';

/** What hangs from the hook on the air lift. */
export type CargoKind = 'crate' | 'medicine' | 'generator' | 'bridge';

/** A life raft with people on board (LifeRaft.ls, with the Survivor sprites that target it). */
export interface RaftDef {
  /** Stage x of the raft sprite. */
  stageX: number;
  people: number;
}

/** An aircraft crossing the level (YellowCopter.ls). */
export interface TrafficDef {
  /** Stage x and y of the sprite. */
  stageX: number;
  stageY: number;
  /** A survivor sprite that targets this one: someone hangs from it, waiting to be winched off. */
  rider: boolean;
  /** Level 7 flies weather balloons (WEATHE_1) on the YellowCopter.ls route. */
  kind?: 'copter' | 'balloon';
}

/** One isle of an archipelago (see archipelago.ts): where it lies, and what a level would say of its land. */
export interface IsleDef {
  name: string;
  x: number;
  z: number;
  /** Its helipad has a Rescue Control beside it, where people can be brought. */
  base?: boolean;
  map: LevelMap;
  land?: Partial<Pick<LevelDef, 'theme' | 'hills' | 'crater' | 'plant' | 'lighthouse' | 'gulls' | 'plants' | 'mapPickups'>>;
}

export interface LevelDef {
  id: string;
  /** Level number in the original menu. */
  number: number;
  name: string;
  goal: LevelGoal;
  /** Damage at take-off, in percent (level 2 starts at 50). */
  startDamage: number;
  /** Second line of the MISSION COMPLETE text. */
  completeText: string;
  /** Explanation under the mission text in the briefing (remake). */
  briefingHint: string;
  /** Treasure, fuel and tools from scenery ids 4, 5 and 6 of the map (QuadTileNear.ls). */
  mapPickups: boolean;
  /** Remake extras for level 1: test props for the winch and bonus survivors. */
  testProps: boolean;
  bonusSurvivors: boolean;
  /** Remake: chests handed over at the end, on a level that has no winch to lift one. */
  gift?: number;
  /** Remake: a treasure chest on the levels whose original map has none. */
  bonusChest?: 'land' | 'sea';
  /** Remake (Pilotwings-style medals): best time in ticks and most damage taken for gold and silver. */
  medals: { gold: MedalTarget; silver: MedalTarget };
  /** Original "Maps" cast text: three comma separated rows of equal length. */
  map: LevelMap;
  /** Mission text shown at the start (Mission.ls). */
  missionText: string;
  timeBonus: number;
  /** Stage x of the bell buoys in the level's score frame. */
  buoyStageX: number[];
  /** Stage x of the copter sprite in the same frame. */
  copterStageX: number;
  /** 'rescue' goal: survivors that must reach Rescue Control (Mission.ls gRescueCount). */
  rescueTarget?: number;
  rafts?: RaftDef[];
  traffic?: TrafficDef[];
  /** Stage x of the oil rig (OilRig.ls), drawn far out at sea. */
  oilRigStageX?: number;
  /** Word for the people to rescue in the HUD and debrief. */
  peopleName?: string;
  /** The copter carries the water nozzle (WaterNozzle.ls): holding the winch key sprays. */
  hose?: boolean;
  /** SeaSwell.ls swellHeight: the sea rises and falls by this much. */
  swell?: number;
  /** Lightning.ls and a dark sky with rain. */
  storm?: boolean;
  /** ShipWreck.ls, with the survivors on it (Survivor sprites targeting the wreck: offsets from its centre). */
  wreck?: { stageX: number; people: [number, number][] };
  /** Look of the island: grass and palms, or a power plant on scrub and concrete. */
  theme?: 'tropical' | 'industrial' | 'snow' | 'volcanic' | 'seabed';
  /** Night sky with a red moon (the REDMOON backdrop of level 6). */
  night?: boolean;
  /** Remake: the isles of an archipelago; the first one is home, and `map` is its map. */
  isles?: IsleDef[];
  /** With isles: an oil rig out at sea, with a helipad to refuel on. */
  rig?: { name: string; x: number; z: number; angle: number };
  /** With isles: how far from the middle the strong wind begins. */
  reach?: number;
  /** For an isle: other hills and plants than on the next one. */
  seed?: number;
  /** For an isle: a cone with a lake of lava, as on level 9. */
  crater?: boolean;
  /** For an isle: false leaves the lighthouse out. */
  lighthouse?: boolean;
  /** For an isle: how many seagulls circle over it, and its share of the plants of a big island. */
  gulls?: number;
  plants?: number;
  /** Remake: how tall the hill in the middle of the island is (1 = as on levels 1-5). */
  hills?: number;
  /**
   * Level 6 sprites from the score: Flames and Survivor sprites as stage (x, y), so a low y
   * (high on the stage) stands on a building's roof; Transformer, SteamValve and FuelRodPods
   * stage x, and the x offsets of the three FuelRod sprites from their pods.
   */
  plant?: {
    fires?: [number, number][];
    workers?: [number, number][];
    transformers?: number[];
    valves?: number[];
    rodPods?: number;
    rods?: number[];
  };
  /** Level 7: SnowSurvivor sprites (stage x), the SnowBall and the CommTower sprites. */
  snow?: { researchers: number[]; snowball: number; towers: number[] };
  /**
   * Level 8: open sea, no island. The ship (ShipGreenPace.ls) is the base; the
   * submarine carries sailors and warheads; icebergs carry soldiers.
   */
  sea?: {
    ship: number;
    sub: number;
    /** Survivor sprites on the submarine: offset along it and up (stage px). */
    subSailors: [number, number][];
    warheads: number[];
    whale: number;
    /** IceBerg sprites and the stage x offsets of the BergEnemy sprites on each; the first of the first fires. */
    bergs: { stageX: number; enemies: number[] }[];
    blackCopter: number;
  };
  /**
   * Level 9: a volcano with a crater in the middle, lightning (VolcanoLightning.ls),
   * and the black helicopter (VolcanoCopter.ls) holding the cable guy in its claw:
   * the copter has no winch.
   */
  volcano?: { blackCopter: number };
  /** 'cargo' and 'load': what to carry, from where to where (strip position in tiles, share of the way to the coast). */
  cargo?: { kind: CargoKind; from: [number, number]; to: [number, number] }[];
  /** 'slalom': strip position and distance from the shallows of each gate. */
  gates?: [number, number][];
  /** 'marks': strip position and share of the way to the coast of each landing mark. */
  marks?: [number, number][];
  /** Bermuda day 4: the whole level is on the sea bed, and the copter is a submarine. */
  underwater?: boolean;
  /** What the menu and the briefing call it instead of "Level 1". */
  tag?: string;
  /** Said instead of time and damage, where the medal goes by something else. */
  medalText?: { gold: string; silver: string };
  /** 'script' goal: which rules. */
  script?: ScriptName;
  /** No end but failure: every flight counts, however it ends, and the longest is the best. */
  endless?: boolean;
  /** Remake: how many of the people waiting are hurt and get worse with time (see injured.ts). */
  injured?: number;
  /** What Rescue Control says at take-off, on the levels that radio.ts does not know. */
  call?: string;
  /** 'plant' goal (Mission.ls level 6): fires out plus fuel rods cooled needed (gRescueCount). */
  hazardTarget?: number;
}

/** Parses the original map text. Throws when the three rows differ in length. */
export function parseMap(text: string): LevelMap {
  const rows = text
    .trim()
    .split(/\s+/)
    .map((row) => row.split(',').map((v) => parseInt(v, 10)));
  if (rows.length < 3) throw new Error(`Map needs 3 rows, got ${rows.length}`);
  const [types, heights, scenery] = rows;
  if (types.length !== heights.length || heights.length !== scenery.length) {
    throw new Error('List mismatch in map rows');
  }
  return { types, heights, scenery };
}

/** Index (0-based) of the base helipad: the middle tile, as in Mission.ls. */
export function baseTileIndex(map: LevelMap): number {
  return map.types.length / 2 - 1;
}

/**
 * Position along the strip, in tiles (0-based, fractional), of a sprite that
 * starts at stage x `stageX` while the copter starts at `copterStageX`.
 *
 * Copter.ls starts the copter at mapXPos = 256 - 64 - Xpos + count/2 * 128 and
 * the map scrolls under it, so a sprite placed dx pixels to the right of the
 * copter is dx pixels further along the strip.
 */
export function stripPosition(def: LevelDef, stageX: number): number {
  const count = def.map.types.length;
  const copterMapX = 256 - 64 - def.copterStageX + (count / 2) * TILE_WIDTH;
  const mapX = copterMapX + (stageX - def.copterStageX);
  const loop = count * TILE_WIDTH;
  return (((mapX % loop) + loop) % loop) / TILE_WIDTH;
}

/** Level 1 map, identical to extracted/rescueblade/assets/texts/6_001__Level1.txt. */
export const LEVEL1_MAP_TEXT = `0,0,3,4,2,0,0,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,4,2,0,0,0,3,1,1,2,0,0
0,0,0,0,0,0,0,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,0,0,0,0,0,0,0,10,20,0,0
0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,0,0`;

export const LEVEL1: LevelDef = {
  id: 'rb1',
  number: 1,
  name: 'Helipads and bell buoys',
  goal: 'pads-buoys',
  startDamage: 0,
  completeText: 'Superb piloting skills!',
  briefingHint:
    'Rescue Control asks for <b>500 points</b>: each bell buoy and each helipad is worth 100. ' +
    'Ring every buoy and touch every pad, following the arrow and the light beams, then land back on the orange base pad.',
  mapPickups: false,
  testProps: true,
  bonusSurvivors: true,
  medals: { gold: { ticks: 90 * 30, damage: 10 }, silver: { ticks: 150 * 30, damage: 35 } },
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Touch down on every HeliPad\nand ring each Bell Buoy.',
  timeBonus: 2200,
  // score.json, frame 20, sprites 57-59 (Bell Buoy behavior) and sprite 4 (Copter).
  buoyStageX: [1600, 2300, 2600],
  copterStageX: 257,
};

/** Level 2 map, identical to extracted/rescueblade/assets/texts/6_002__Level2.txt. */
export const LEVEL2_MAP_TEXT = `0,0,0,0,0,3,1,1,2,0,0,0,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,2,0,0,0,0,0,0,0,3,1,1,2,0,0,0,0
0,0,0,0,0,0,0,10,10,0,0,0,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,10,0,0,0,0,0,0,0,0,10,20,10,0,0,0,0
5,0,0,0,0,0,4,3,0,0,0,0,0,0,0,0,0,3,0,1,2,0,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6,3,0,0,0,5,0`;

export const LEVEL2: LevelDef = {
  id: 'rb2',
  number: 2,
  name: 'The cable guy',
  goal: 'pickups',
  // Mission.ls: gDamagePercent = 50 on level 2, so the toolbox is worth fetching.
  startDamage: 50,
  completeText: 'Great winch control!',
  briefingHint:
    'Hover over each item, tap the winch key to lower the cable guy onto it, then tap again to wind him in. ' +
    'You take off with <b>50% damage</b>: the toolbox repairs the copter, the fuel cans fill the tank. ' +
    'Bring back the treasure, two fuel cans and the toolbox, then land on the base pad.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  medals: { gold: { ticks: 120 * 30, damage: 10 }, silver: { ticks: 180 * 30, damage: 35 } },
  map: parseMap(LEVEL2_MAP_TEXT),
  missionText: 'Use the cable guy to grab every pickup.\nQuickly TAP the winch key to winch UP / DOWN.',
  timeBonus: 2200,
  buoyStageX: [],
  copterStageX: 257,
};

/** Level 3 map, identical to extracted/rescueblade/assets/texts/6_003__Level3.txt. */
export const LEVEL3_MAP_TEXT = `1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1
50,50,48,30,20,0,-20,10,20,50,70,80,70,50,20,25,40,50,20,0,0,0,0,10,30,40,40,30,10,0,0,0,0,0,0,0,0,10,20,10,0,0,10,30
0,0,0,0,7,6,7,0,5,0,0,7,0,3,0,0,0,4,0,1,2,0,0,0,0,3,0,7,0,0,0,0,6,5,0,3,0,0,7,0,0,6,0,0`;

export const LEVEL3: LevelDef = {
  id: 'rb3',
  number: 3,
  name: 'Fire fighting',
  goal: 'fires',
  startDamage: 0,
  completeText: 'Great fire fighting!',
  briefingHint:
    'Five palm trees are on fire. <b>Hold the winch key</b> to spray water from the hose under the copter, ' +
    'and the helicopter hovers on the spot while the stick swings the jet: put the ring where the water lands on the flames. ' +
    'Keep your distance: flying near a fire fans it ' +
    'and burns the copter. Tap the winch key as usual to lower the cable guy for fuel and tools.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  medals: { gold: { ticks: 150 * 30, damage: 15 }, silver: { ticks: 240 * 30, damage: 40 } },
  map: parseMap(LEVEL3_MAP_TEXT),
  missionText: 'HOLD DOWN the winch key to spray!\nExtinguish all\nburning Palm Trees!',
  timeBonus: 5000,
  buoyStageX: [],
  copterStageX: 257,
  hose: true,
};

/** Level 5 map, identical to extracted/rescueblade/assets/texts/6_005__Level5.txt. */
export const LEVEL5_MAP_TEXT = `0,0,0,0,0,0,0,0,0,0,0,0,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
0,0,0,0,0,0,0,0,0,0,0,0,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,10,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
5,0,0,0,0,0,5,0,0,5,0,0,0,0,0,0,0,3,0,1,2,0,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5,0,0`;

export const LEVEL5: LevelDef = {
  id: 'rb5',
  number: 5,
  name: 'Storm rescue',
  goal: 'rescue',
  startDamage: 0,
  completeText: 'You saved every single survivor!',
  briefingHint:
    'A ship has run aground in the storm. Its crew clings to the wreck and to two life rafts, and one more hangs ' +
    'under the yellow helicopter. Winch them up and bring them to the base: <b>twelve</b> must reach Rescue Control. ' +
    'Waves crashing over the wreck push the copter down, and the swell lifts and drops everything at sea.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  bonusChest: 'sea',
  medals: { gold: { ticks: 375 * 30, damage: 15 }, silver: { ticks: 630 * 30, damage: 40 } },
  map: parseMap(LEVEL5_MAP_TEXT),
  missionText: "You are cleared for take off.\nHurry! They can't survive much longer!",
  timeBonus: 5000,
  // score.json frame 28: Bell Buoy sprites 57-59.
  buoyStageX: [1600, 2600, 3000],
  copterStageX: 257,
  rescueTarget: 12,
  injured: 3,
  rafts: [
    { stageX: 3350, people: 3 },
    { stageX: 4400, people: 2 },
  ],
  traffic: [{ stageX: 3000, stageY: 115, rider: true }],
  // Sprite 86 (ShipWreck) and the seven Survivor sprites that target it.
  wreck: { stageX: 3800, people: [[-100, -15], [-15, -17], [10, 0], [16, -16], [45, 10], [-30, 7], [-38, -7]] },
  swell: 15,
  storm: true,
};

/** Level 4 map, identical to extracted/rescueblade/assets/texts/6_004__Level4.txt. */
export const LEVEL4_MAP_TEXT = `0,0,0,0,0,3,1,1,2,0,0,0,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,2,0,0,0,0,0,0,0,3,1,1,2,0,0,0,0
0,0,0,0,0,0,0,10,10,0,0,0,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,10,0,0,0,0,0,0,0,0,10,20,10,0,0,0,0
5,0,0,0,0,0,4,3,0,0,0,0,0,0,0,0,0,3,0,1,2,0,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,0,0,5,0`;

export const LEVEL4: LevelDef = {
  id: 'rb4',
  number: 4,
  name: 'Oil rig',
  goal: 'rescue',
  startDamage: 0,
  completeText: 'You saved every single survivor!',
  briefingHint:
    'The rig crew took to the life rafts. Lower the cable guy onto each worker and wind him in, ' +
    'then land on the orange base pad to drop them off: the cabin holds four. ' +
    '<b>Seven workers</b> must reach Rescue Control. Keep clear of the yellow helicopter: touching it is fatal.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  medals: { gold: { ticks: 225 * 30, damage: 10 }, silver: { ticks: 390 * 30, damage: 35 } },
  map: parseMap(LEVEL4_MAP_TEXT),
  missionText: 'Rescue all the oil rig workers!\nAvoid Seagulls and other aircraft.',
  timeBonus: 5000,
  buoyStageX: [],
  copterStageX: 257,
  rescueTarget: 7,
  injured: 2,
  // score.json frame 26: LifeRaft sprites 63, 68 and 73 with the Survivor sprites that target them.
  rafts: [
    { stageX: 2750, people: 2 },
    { stageX: 3350, people: 3 },
    { stageX: 4400, people: 2 },
  ],
  // Sprite 80 (YellowCopter) and survivor sprite 79, which targets it.
  traffic: [{ stageX: 1000, stageY: 102, rider: true }],
  oilRigStageX: 950,
  peopleName: 'Workers',
};

/** Levels built so far, in menu order. */
/** Level 6 map, identical to extracted/rescueblade/assets/texts/6_006__Level6.txt. */
export const LEVEL6_MAP_TEXT = `1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1
0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
0,9,8,5,0,8,0,6,5,9,8,8,5,0,0,6,0,5,8,0,5,0,0,8,8,0,0,0,5,8,6,0,5,10`;

/**
 * The original level 6 has no helipad: the workers stay on board and the
 * mission ends with all eight in the cabin (gRescuedList). The remake's cabin
 * holds four, so it adds the base pad and Rescue Control in the middle of the
 * strip, where the HQ sprite of score frame 30 stands (the tools on tile 15 go).
 */
export function withBase(map: LevelMap): LevelMap {
  const base = baseTileIndex(map);
  // Level 7 snow tiles (type 6) and level 9 rock (types 7 and 8) are ground.
  const types = map.types.map((t) => (t >= 6 ? TileType.Ground : t));
  const scenery = [...map.scenery];
  types[base - 1] = 5;
  types[base] = TileType.Helipad;
  scenery[base - 2] = Scenery.HqLeft;
  scenery[base - 1] = Scenery.HqRight;
  return { types, heights: [...map.heights], scenery };
}

export const LEVEL6: LevelDef = {
  id: 'rb6',
  number: 6,
  name: 'Fuel rods',
  goal: 'plant',
  startDamage: 0,
  completeText: 'Incredible bravery!',
  briefingHint:
    'The power plant is on fire. Winch the <b>eight workers</b> off the roofs and bring them to Rescue Control. ' +
    'Hook each of the <b>three fuel rods</b> with the cable guy and climb to pull it out of its pod, then ' +
    '<b>hold the winch key</b> to spray it until it stops glowing. Fires out and rods cooled: <b>seven</b> are needed. ' +
    'Keep the cable guy away from transformers (they arc) and steam valves (spray them shut).',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  bonusChest: 'land',
  medals: { gold: { ticks: 315 * 30, damage: 15 }, silver: { ticks: 540 * 30, damage: 40 } },
  map: withBase(parseMap(LEVEL6_MAP_TEXT)),
  missionText: 'Save the workers.\nPULL UP the three fuel rods,\nand SPRAY to cool them down!',
  timeBonus: 7000,
  buoyStageX: [],
  copterStageX: 256,
  rescueTarget: 8,
  hazardTarget: 7,
  injured: 2,
  peopleName: 'Workers',
  hose: true,
  theme: 'industrial',
  night: true,
  hills: 0.3,
  // score.json frame 30.
  plant: {
    fires: [[-1907, 204], [-640, 200], [508, 268], [1031, 270], [-1139, 262], [-500, 270], [-1664, 194]],
    workers: [[-1964, 165], [-1894, 242], [503, 114], [-1161, 272], [-1170, 271], [542, 115], [-517, 115], [-687, 115]],
    transformers: [1000, -114, -1010, -1306],
    valves: [1600, -2200],
    rodPods: -1785,
    rods: [0, 25, -25],
  },
};

/** Level 7 map, identical to extracted/rescueblade/assets/texts/6_007__Level7.txt. */
export const LEVEL7_MAP_TEXT = `6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6
-10,-5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,10,20,40,50,60,50,30,25,10,5,0,-10,-30,-35,-30,-20
0,0,0,0,0,0,0,0,0,0,0,11,5,11,0,0,0,0,6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`;

export const LEVEL7: LevelDef = {
  id: 'rb7',
  number: 7,
  name: 'Snow fields',
  goal: 'snow',
  startDamage: 0,
  completeText: 'Nice SnowBall!',
  briefingHint:
    'Three researchers are buried in the snow: hover low over a mound so the rotor blows the snow away, then hook ' +
    'him and climb to pull him free. Four fires burn, two at the foot of the leaning radio masts: <b>blow the snowball</b> ' +
    'with the rotor wash to roll it over the flames. Then hook the top of each mast and pull it upright. ' +
    'Researchers, masts and fires: all <b>nine</b> are needed. Keep clear of the weather balloons.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  bonusChest: 'land',
  medals: { gold: { ticks: 285 * 30, damage: 10 }, silver: { ticks: 480 * 30, damage: 35 } },
  map: withBase(parseMap(LEVEL7_MAP_TEXT)),
  missionText: 'Save the researchers and\nfind a way to put out the fires!',
  timeBonus: 7000,
  buoyStageX: [],
  copterStageX: 256,
  hazardTarget: 9,
  peopleName: 'Researchers',
  theme: 'snow',
  hills: 0.8,
  // score.json frame 32.
  traffic: [
    { stageX: 0, stageY: 133, rider: false, kind: 'balloon' },
    { stageX: -1000, stageY: 180, rider: false, kind: 'balloon' },
    { stageX: -3000, stageY: 200, rider: false, kind: 'balloon' },
  ],
  plant: {
    fires: [[-161, 294], [-399, 302], [48, 302], [-900, 302]],
    transformers: [1351],
  },
  snow: { researchers: [400, -1200, -600], snowball: 999, towers: [48, -900] },
};

/** Level 8 map, identical to extracted/rescueblade/assets/texts/6_008__Level8.txt: all sea. */
export const LEVEL8_MAP_TEXT = `0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
0,0,0,0,0,5,0,0,5,0,0,0,0,0,0,0,6,0,5,0,0,0,5,0,0,0,0,0,0,6,0,5,0,0`;

export const LEVEL8: LevelDef = {
  id: 'rb8',
  number: 8,
  name: 'Warheads',
  goal: 'warheads',
  startDamage: 0,
  completeText: 'All WarHeads Disarmed!',
  briefingHint:
    'A submarine has surfaced in the ice with three sailors and three nuclear warheads on deck, and three more sailors ' +
    'drift on a life raft. Land the sailors on the deck of the ship. Hook each warhead and climb to <b>unscrew</b> it, ' +
    'then carry it on the cable and lower it into the <b>ship\'s hold</b>. The black helicopter will try to pluck a ' +
    'warhead off your cable with its claw: chase it and grab the warhead back. Hover over the icebergs to tip the ' +
    'soldiers into the sea before their homing missiles find you.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  bonusChest: 'sea',
  medals: { gold: { ticks: 315 * 30, damage: 20 }, silver: { ticks: 510 * 30, damage: 45 } },
  map: parseMap(LEVEL8_MAP_TEXT),
  missionText: "Save the sailors.\nUnscrew the WarHeads then\ndrop them into the ship's hold!",
  timeBonus: 7000,
  buoyStageX: [],
  copterStageX: 256,
  rescueTarget: 6,
  hazardTarget: 3,
  injured: 1,
  peopleName: 'Sailors',
  theme: 'snow',
  swell: 5,
  // score.json frame 34: LifeRaft sprite 73 with Survivor sprites 74-76.
  rafts: [{ stageX: 1800, people: 3 }],
  sea: {
    ship: 1,
    sub: 1351,
    // Survivor sprites 64-66 (targetSprite 63) and WarHead sprites 85-87.
    subSailors: [[-2, -12], [-36, -10], [-101, -20]],
    warheads: [1369, 1389, 1408],
    whale: -1000,
    // IceBerg sprites 91, 97 and 104 with BergEnemy sprites 93-95, 99-101, 106-108 (sprite 102 is a stray copy of 97).
    bergs: [
      { stageX: 406, enemies: [0, -20, 20] },
      { stageX: 1600, enemies: [0, -20, 20] },
      { stageX: 2000, enemies: [0, -20, 20] },
    ],
    blackCopter: -6,
  },
};

/** Level 9 map, identical to extracted/rescueblade/assets/texts/6_009__Level8.txt (Maps member 9). */
export const LEVEL9_MAP_TEXT = `7,7,8,8,7,8,7,7,8,8,7,7,8,7,8,8,7,7,8,7,8,7,7,8,8,7,7,7,8,7,8,7,7,8
40,-5,-10,-20,30,0,20,-30,-20,-5,-5,-10,-20,-25,-25,-20,-10,5,10,20,25,25,20,10,5,0,0,0,0,0,0,0,0,0
0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`;

export const LEVEL9: LevelDef = {
  id: 'rb9',
  number: 9,
  name: 'The volcano',
  goal: 'volcano',
  gift: 1,
  startDamage: 0,
  completeText: 'YES! You saved cableGuy!<br>TRULY SUPERB FLYING!',
  briefingHint:
    'The black helicopter has snatched the <b>cable guy</b> and hangs him from its claw over the volcano. ' +
    'Chase it: it only fires its homing missiles at a copter flying fast, and each hit costs a third of your copter. ' +
    'Make it fire all <b>ten</b> and dodge them; then it flees low over the island and lets him go. ' +
    'Refuel at the base pad when you need to.',
  mapPickups: true,
  testProps: false,
  bonusSurvivors: false,
  medals: { gold: { ticks: 75 * 30, damage: 34 }, silver: { ticks: 150 * 30, damage: 68 } },
  map: withBase(parseMap(LEVEL9_MAP_TEXT)),
  // Mission.ls has three empty lines for level 9: the briefing says it all.
  missionText: "They've got the cable guy!\nChase the black helicopter.",
  timeBonus: 7000,
  buoyStageX: [],
  copterStageX: 256,
  theme: 'volcanic',
  // score.json frame 36: VolcanoCopter sprite 79 with the claw (80) and VolcanoGuy (81).
  volcano: { blackCopter: -6 },
};

export const LEVELS: LevelDef[] = [LEVEL1, LEVEL2, LEVEL3, LEVEL4, LEVEL5, LEVEL6, LEVEL7, LEVEL8, LEVEL9];

/**
 * Original lock-out (Mission.ls gLockOut): levels 4 to 6 open once 1 to 3 have
 * a score, 7 to 9 once 4 to 6 do. Levels not built yet are skipped, so the
 * groups open with what there is. `all` (the options toggle) opens every level.
 */
export function levelUnlocked(number: number, scored: (id: string) => boolean, all = false): boolean {
  if (all) return true;
  const group = Math.floor((number - 1) / 3);
  return LEVELS.every((l) => Math.floor((l.number - 1) / 3) >= group || scored(l.id));
}
