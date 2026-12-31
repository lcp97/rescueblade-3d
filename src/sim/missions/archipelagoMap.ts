import { IsleDef, LevelDef, LevelMap, Scenery, withBase } from '../level';

/**
 * Remake: the map of the open archipelago. Each isle is written as the
 * original levels are, a strip of tiles that goes round it: `coast` holds one
 * tile type a digit (0 sea, 1 ground, 2 and 3 shallows, 4 helipad), `heights`
 * the land behind some of them, `scenery` what stands there.
 */
function strip(coast: string, heights: Record<number, number>, scenery: Record<number, number> = {}): LevelMap {
  const types = [...coast].map(Number);
  // Rescue Control stands in the middle of the strip: only an even one has a middle.
  if (types.length % 2) throw new Error('An isle needs an even number of tiles');
  return { types, heights: types.map((_, i) => heights[i] ?? 0), scenery: types.map((_, i) => scenery[i] ?? 0) };
}

const { Palm, CoolingTower, Reactor, RodLab, SnowCabin } = Scenery;
const TREASURE = 4;
const FUEL = 5;
const TOOLS = 6;

export const ISLES: IsleDef[] = [
  {
    name: 'Rescue Bay',
    x: 0,
    z: 0,
    base: true,
    map: withBase(strip('113002111111111111111120031111', { 6: 20, 7: 40, 8: 30, 18: 10, 19: 30, 20: 40, 26: 20, 27: 40 }, { 2: Palm, 9: Palm, 17: Palm, 24: Palm })),
    land: { gulls: 4, plants: 0.85 },
  },
  {
    name: 'Palm Cay',
    x: -2700,
    z: 1500,
    map: strip('112011411203', {}, { 0: Palm, 4: Palm, 8: Palm }),
    land: { hills: 0.22, gulls: 2, plants: 0.3, lighthouse: false },
  },
  {
    name: 'Cinder Peak',
    x: 3300,
    z: -2300,
    map: strip('11111311111411111121111111', { 0: 30, 1: 10, 5: -20, 11: 0, 12: 0, 16: 10, 17: 25, 18: 20, 22: 30 }),
    land: { theme: 'volcanic', crater: true, gulls: 0, plants: 0.6 },
  },
  {
    name: 'Frostholm',
    x: -700,
    z: -4300,
    base: true,
    map: withBase(strip('1131111111111111120111', { 0: 40, 1: 30, 5: 50, 6: 60, 7: 40, 14: 25, 15: 30, 19: 20 }, { 4: SnowCabin, 16: SnowCabin })),
    land: { theme: 'snow', hills: 0.9, plant: {}, gulls: 0, plants: 0.7 },
  },
  {
    name: 'Smelter Point',
    x: -4300,
    z: -1700,
    map: strip('1111113041111111121111', { 1: 10, 12: 15, 13: 20 }, { 2: CoolingTower, 3: CoolingTower, 13: Reactor, 16: RodLab }),
    land: { theme: 'industrial', hills: 0.45, plant: {}, gulls: 1, plants: 0.5, lighthouse: false },
  },
  {
    name: 'Green Horn',
    x: 4100,
    z: 1900,
    base: true,
    map: withBase(strip('110311111111111111110211', { 4: 60, 5: 80, 6: 70, 7: 40, 14: 20, 15: 50, 16: 60, 17: 40, 22: 30 }, { 0: Palm, 8: Palm, 18: Palm })),
    land: { hills: 1.3, gulls: 3, plants: 0.6, lighthouse: false },
  },
  {
    name: 'Gull Rock',
    x: 900,
    z: 2900,
    map: strip('11113111', { 0: 60, 1: 70, 2: 50, 5: 40, 6: 60 }, { 5: TOOLS }),
    land: { hills: 0.8, gulls: 5, plants: 0.12, mapPickups: true },
  },
  {
    name: 'Turtle Sands',
    x: -1900,
    z: 4500,
    map: strip('111203411302', { 0: 10 }, { 1: Palm, 7: Palm, 8: TREASURE }),
    land: { hills: 0.18, gulls: 2, plants: 0.25, mapPickups: true, lighthouse: false },
  },
  {
    name: 'Twin Palms',
    x: 2100,
    z: 5000,
    map: strip('1120114103', {}, { 0: Palm, 4: Palm, 5: FUEL }),
    land: { hills: 0.25, gulls: 1, plants: 0.2, mapPickups: true, lighthouse: false },
  },
];

export const ARCHIPELAGO: LevelDef = {
  id: 'duty',
  number: 41,
  tag: 'Archipelago',
  name: 'Open archipelago',
  goal: 'script',
  script: 'duty',
  endless: true,
  startDamage: 0,
  completeText: 'The next crew takes over from here.',
  briefingHint:
    'Nine isles, an oil rig and one helicopter. Calls come in from <b>all over the map</b>, each with its reward: the pointer shows where to go next, ' +
    'and pausing the game opens the map. Bring people to <b>any of the three bases</b> (orange pads) and refuel on every other pad. ' +
    'Stay on duty for as long as you like and <b>end the shift from the pause page</b>. Five missed calls end it too, and a wreck costs you half of what the shift earned.',
  mapPickups: false,
  testProps: false,
  bonusSurvivors: false,
  medals: { gold: { ticks: 1e9, damage: 1e9 }, silver: { ticks: 1e9, damage: 1e9 } },
  medalText: { gold: 'Answer 20 calls in one shift.', silver: 'Answer 10 calls in one shift.' },
  map: ISLES[0].map,
  isles: ISLES,
  rig: { name: 'North Star rig', x: 2300, z: -5300, angle: 0.5 },
  reach: 6300,
  missionText: 'Answer the calls, earn your pay\nand climb the ranks.',
  timeBonus: 0,
  buoyStageX: [],
  copterStageX: 256,
  hose: true,
  call: 'Good morning, RescueBlade. From today the whole archipelago is yours. Mind the fuel: it is a long way between pads.',
};
