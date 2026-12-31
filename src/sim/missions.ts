import { LEVELS, LevelDef, parseMap, withBase, LEVEL1_MAP_TEXT, LEVEL4_MAP_TEXT } from './level';

import { ARCHIPELAGO } from './missions/archipelagoMap';

/**
 * Remake: the missions beside the nine levels. The four days of Bermuda
 * Triangle, the sequel by the same authors, use its maps and the positions in
 * its score (extracted/bermuda in rescueblade-recomp); the air lift and the
 * flying school are new. Their rules are in src/sim/missions.
 */

/** What every one of them starts from. */
const PLAIN: Pick<LevelDef, 'goal' | 'startDamage' | 'mapPickups' | 'testProps' | 'bonusSurvivors' | 'buoyStageX' | 'copterStageX'> = {
  goal: 'script',
  startDamage: 0,
  mapPickups: false,
  testProps: false,
  bonusSurvivors: false,
  buoyStageX: [],
  copterStageX: 256,
};

/** The same map text with other scenery on some tiles. */
function scenery(text: string, changes: Record<number, number>): string {
  const rows = text.trim().split(/\s+/).map((r) => r.split(','));
  for (const [i, v] of Object.entries(changes)) rows[2][Number(i)] = String(v);
  return rows.map((r) => r.join(',')).join('\n');
}

const row = (n: number, v: number | string): string => Array.from({ length: n }, () => v).join(',');

/** Bermuda Triangle day 1 (extracted/bermuda/assets/texts/6_001__Level1.txt): flat ground, nothing left standing. */
export const DAY1_MAP_TEXT = `${row(34, 1)}\n${row(34, -90)}\n${row(34, 0)}`;

export const DAY1: LevelDef = {
  ...PLAIN,
  id: 'b1',
  number: 11,
  tag: 'Day 1',
  name: 'Tornado of terror',
  script: 'tornado',
  completeText: 'Every guest is back on solid ground!',
  briefingHint:
    'A tornado has picked the holiday resort clean, guests and all. <b>Fly round with the wind</b> until a guest hangs still ' +
    'beside you, then lower the cable guy and pluck him out of the air. <b>Eight</b> must reach the base. ' +
    'Keep out of the funnel, and look out for umbrellas, palms and the odd cow.',
  medals: { gold: { ticks: 200 * 30, damage: 30 }, silver: { ticks: 340 * 30, damage: 60 } },
  map: withBase(parseMap(scenery(DAY1_MAP_TEXT, { 3: 3, 7: 3, 11: 3, 22: 3, 27: 3, 31: 3 }))),
  missionText: 'Rescue the holiday guests in mid air!\nAvoid debris and hazards at all costs.',
  timeBonus: 2200,
  rescueTarget: 8,
  peopleName: 'Guests',
  hills: 0.16,
  theme: 'tropical',
  call: 'A tornado has hit the holiday resort. The guests are still up there, going round. Go with the wind and pick them off!',
};

/** Bermuda Triangle day 2 (6_002__Level2.txt). */
export const DAY2_MAP_TEXT = `${row(20, 1)},5,4,${row(22, 1)}
50,50,48,30,20,0,-20,10,20,50,70,80,70,50,20,25,40,50,20,0,0,0,0,20,10,0,10,20,25,10,10,-20,-25,-20,-10,0,0,10,20,10,0,0,10,30
5,0,13,5,12,6,12,0,5,15,5,12,5,3,5,0,0,4,0,1,2,0,0,13,0,0,14,7,15,13,3,13,6,5,14,12,13,0,12,15,13,6,5,14`;

export const DAY2: LevelDef = {
  ...PLAIN,
  id: 'b2',
  number: 12,
  tag: 'Day 2',
  name: 'Alien abductathon',
  script: 'aliens',
  completeText: 'Alien invaders repelled!',
  briefingHint:
    'Two mother ships are hauling <b>six guests</b> up their beams: winch them out and bring them home. ' +
    'Put out the <b>three fires</b> with the hose. Then hook a sack of <b>coconuts</b>, get above the little UFO and hold the ' +
    'winch key to throw: <b>seven</b> hits crack the dome, and the cable guy can abduct the alien. ' +
    'Keep moving when its gun glows.',
  mapPickups: true,
  medals: { gold: { ticks: 330 * 30, damage: 30 }, silver: { ticks: 540 * 30, damage: 70 } },
  map: parseMap(scenery(DAY2_MAP_TEXT, { 6: 7, 38: 7, 15: 40, 25: 40, 8: 0, 14: 0 })),
  missionText: 'Fight off the UFOs.\nRescue all the guests\nand abduct the alien!',
  timeBonus: 8000,
  rescueTarget: 6,
  peopleName: 'Guests',
  hose: true,
  night: true,
  call: 'This is going to sound odd, but aliens are abducting the guests. Bring them back. And bring coconuts.',
};

/** Bermuda Triangle day 3 (6_003__Level3.txt). */
export const DAY3_MAP_TEXT = `0,0,0,0,0,3,1,2,0,3,1,2,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,2,0,0,0,0,0,0,3,1,1,2,0,0,0,0,0
0,0,0,0,0,0,0,10,20,0,10,20,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,10,0,0,0,0,0,0,0,10,20,10,0,0,0,0,0
5,0,0,0,0,4,12,5,0,0,12,4,0,0,0,0,0,3,0,1,2,0,3,0,0,0,0,0,0,0,0,0,0,0,0,5,12,6,0,0,0,0,0,5`;

export const DAY3: LevelDef = {
  ...PLAIN,
  id: 'b3',
  number: 13,
  tag: 'Day 3',
  name: 'Monster movie mayhem',
  script: 'monsters',
  completeText: 'Brilliant Bodzilla bonking!',
  briefingHint:
    'A liner and a catamaran burn, and a giant squid has five swimmers in its arms. Put out the <b>three fires</b> and ' +
    'bring <b>ten people</b> home; hook a swimmer and <b>pull</b> until the arm lets go. ' +
    'Bodzillas breathe fire: a jet of <b>water in the mouth</b> chokes them, and they hate coconuts. ' +
    'Do not dangle the cable guy in front of one.',
  mapPickups: true,
  medals: { gold: { ticks: 360 * 30, damage: 35 }, silver: { ticks: 600 * 30, damage: 75 } },
  map: parseMap(scenery(DAY3_MAP_TEXT, { 15: 40, 25: 40 })),
  missionText: 'Save the crews and the swimmers.\nTry to get rid of the Bodzillas!',
  timeBonus: 9000,
  rescueTarget: 10,
  peopleName: 'People',
  hose: true,
  swell: 5,
  call: 'Mayday from two ships on fire! And there is something in the water. Several somethings. Big ones.',
};

/** Bermuda Triangle day 4 (6_004__Level4.txt): type 6 is sea bed, all the way round. */
export const DAY4_MAP_TEXT = `${row(44, 6)}
0,0,0,0,0,0,0,10,10,0,0,0,0,10,20,25,40,50,20,10,0,5,0,10,30,40,40,30,10,0,10,20,25,30,40,45,25,10,20,10,0,0,0,0
${row(28, 0)},4,0,0,0,4,0,0,0,0,0,0,0,5,0,0,0`;

/** No Rescue Control on the sea bed: only the pad. */
function dive(text: string): LevelDef['map'] {
  const map = withBase(parseMap(text));
  return { ...map, scenery: map.scenery.map((s) => (s === 1 || s === 2 ? 0 : s)) };
}

export const DAY4: LevelDef = {
  ...PLAIN,
  id: 'b4',
  number: 14,
  tag: 'Day 4',
  name: 'Submarine cash dash',
  script: 'submarine',
  completeText: 'cableGuy has ample holiday cash to splash!',
  briefingHint:
    'The lost bombers of <b>Flight 19</b> lie on the sea bed. Lower the cable guy close to a plane and <b>hold the winch key</b> ' +
    'to take its picture: closer is better, and there are twelve shots on the film (a new one waits at the base). ' +
    'Photograph all <b>five planes</b> and bring up <b>five treasures</b>, two of them lying about and the rest in the arms ' +
    'of a giant squid. When a blue marlin turns up, wind the cable guy in.',
  mapPickups: true,
  medals: { gold: { ticks: 240 * 30, damage: 15 }, silver: { ticks: 420 * 30, damage: 45 } },
  map: dive(DAY4_MAP_TEXT),
  missionText: 'Grab the sunken treasure!\nHOLD the winch key to snap the plane wrecks.',
  timeBonus: 9000,
  underwater: true,
  theme: 'seabed',
  call: 'Dive, dive! The papers pay well for pictures of Flight 19. And whatever glitters down there is yours.',
};

export const AIR_LIFT: LevelDef = {
  ...PLAIN,
  id: 'c1',
  number: 21,
  tag: 'Air lift',
  name: 'Special delivery',
  script: 'cargo',
  completeText: 'Signed for and delivered!',
  briefingHint:
    'Medicine for the village, a crate for the outpost, a generator for the lighthouse and a <b>new section for the bridge</b>. ' +
    'Lower the hook onto a load, lift it off, and carry it to its <b>marked spot</b>: it swings, so fly smoothly and slow down early. ' +
    'Set it down gently and it stays; drop it and it breaks. With a load on, the cable does not wind in all the way.',
  medals: { gold: { ticks: 210 * 30, damage: 8 }, silver: { ticks: 360 * 30, damage: 30 } },
  map: parseMap(scenery(LEVEL4_MAP_TEXT, { 6: 0 })),
  missionText: 'Carry the four loads on the cable\nand set each one down on its mark.',
  timeBonus: 5000,
  theme: 'tropical',
  hills: 0.7,
  cargo: [
    { kind: 'medicine', from: [23.6, 0.72], to: [7, 0.66] },
    { kind: 'crate', from: [24.5, 0.72], to: [37.4, 0.7] },
    { kind: 'generator', from: [23.9, 0.5], to: [14.6, 0.66] },
    { kind: 'bridge', from: [25.6, 0.6], to: [27, 0.4] },
  ],
  call: 'The road is out and the boats cannot land, so it is up to you: four loads, four addresses. Gently, please.',
};

export const RESCUE_CALLS: LevelDef = {
  ...PLAIN,
  id: 'calls',
  number: 22,
  tag: 'Rescue calls',
  name: 'On call',
  script: 'calls',
  endless: true,
  completeText: 'Too many calls for one helicopter',
  briefingHint:
    'Swimmers, castaways, the injured and fires, <b>faster and faster</b>. The pointer shows who to help next, and for how much longer they can wait. ' +
    'Tap the winch key for the cable guy, <b>hold it to spray</b>. Four fit in the cabin: a call is answered once everybody is at the base, ' +
    'and the mechanics patch the copter up for each person you bring. <b>Five missed calls</b> and the shift is over.',
  medals: { gold: { ticks: 1e9, damage: 1e9 }, silver: { ticks: 1e9, damage: 1e9 } },
  medalText: { gold: 'Answer 16 calls in one shift.', silver: 'Answer 8 calls in one shift.' },
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Answer as many calls as you can.\nHow long will you last?',
  timeBonus: 0,
  theme: 'tropical',
  hose: true,
  call: 'Good morning, RescueBlade. You are on call today. It is quiet so far, and it never stays that way.',
};

export const SCHOOL_SLALOM: LevelDef = {
  ...PLAIN,
  id: 's1',
  number: 31,
  tag: 'Lesson 1',
  name: 'Buoy slalom',
  script: 'slalom',
  completeText: 'You can steer!',
  briefingHint:
    'Fly <b>between the two buoys</b> of each gate, low over the water, in the order the arrow shows. ' +
    'Lean into the turns early: the copter slides on where it was going.',
  medals: { gold: { ticks: 45 * 30, damage: 5 }, silver: { ticks: 75 * 30, damage: 25 } },
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Fly through all the gates, low and fast.',
  timeBonus: 0,
  gates: [[18.6, 260], [20.6, 170], [22.4, 290], [24.2, 170], [26, 290], [28.2, 170], [30.4, 290], [32.6, 170]],
  call: 'Lesson one: the slalom. Between the buoys, below the lamp of the lighthouse, and no showing off.',
};

export const SCHOOL_MARKS: LevelDef = {
  ...PLAIN,
  id: 's2',
  number: 32,
  tag: 'Lesson 2',
  name: 'Spot landing',
  script: 'marks',
  completeText: 'Right on the spot!',
  briefingHint:
    'Set the copter down on each painted mark, as close to the <b>middle</b> as you can, and stand still for a second. ' +
    'Come in slowly, hover above it, then sink. The last landing is the base pad. The medal goes by <b>distance</b>, not by time.',
  medals: { gold: { ticks: 1e9, damage: 5 }, silver: { ticks: 1e9, damage: 20 } },
  medalText: { gold: 'Two metres from the middle on average, and hardly a scratch.', silver: 'Five metres, with less than 20% damage.' },
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Land in the middle of every mark.',
  timeBonus: 0,
  marks: [[19.6, 0.72], [9.6, 0.7], [26, 0.62]],
  call: 'Lesson two: landing. Anyone can land on an island. We want the middle of the circle.',
};

export const SCHOOL_LOAD: LevelDef = {
  ...PLAIN,
  id: 's3',
  number: 33,
  tag: 'Lesson 3',
  name: 'Swinging load',
  script: 'load',
  completeText: 'Steady hands!',
  briefingHint:
    'Hook a crate and carry it to its mark. When it <b>swings</b>, do not chase it: move the copter over the load as it reaches ' +
    'the end of its swing, and it calms down. Set it down gently, three times.',
  medals: { gold: { ticks: 110 * 30, damage: 5 }, silver: { ticks: 190 * 30, damage: 25 } },
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Set the three crates down on their marks.',
  timeBonus: 0,
  cargo: [
    { kind: 'crate', from: [18.2, 0.76], to: [20.6, 0.7] },
    { kind: 'crate', from: [18.9, 0.6], to: [13, 0.7] },
    { kind: 'crate', from: [18.9, 0.78], to: [22, 0.5] },
  ],
  call: 'Lesson three: something heavy on a string. It goes where you were, not where you are.',
};

export const SCHOOL_GLIDE: LevelDef = {
  ...PLAIN,
  id: 's4',
  number: 34,
  tag: 'Lesson 4',
  name: 'Engine off',
  script: 'glide',
  completeText: 'Who needs an engine?',
  briefingHint:
    'We switch the engine off and you glide home to the orange pad, three times, each from further out. ' +
    '<b>Nose down</b> to keep your speed, so that the air keeps the rotor turning, then <b>pull up</b> just above the pad to ' +
    'trade that spin for a soft landing. Pull too early and there is nothing left to pull with.',
  medals: { gold: { ticks: 1e9, damage: 1 }, silver: { ticks: 1e9, damage: 12 } },
  medalText: { gold: 'Within five metres of the middle on average, without a scratch.', silver: 'All three glides with less than 12% damage.' },
  map: parseMap(LEVEL4_MAP_TEXT),
  missionText: 'Glide to the base pad with the engine off.',
  timeBonus: 0,
  call: 'Lesson four: the engine is off. No, really. Nose down, and wait for it.',
};

export const BERMUDA: LevelDef[] = [DAY1, DAY2, DAY3, DAY4];
export const SCHOOL: LevelDef[] = [SCHOOL_SLALOM, SCHOOL_MARKS, SCHOOL_LOAD, SCHOOL_GLIDE];
export const EXTRA: LevelDef[] = [RESCUE_CALLS, AIR_LIFT, ...SCHOOL];

/** Everything that can be flown. */
export const MISSIONS: LevelDef[] = [...LEVELS, ...BERMUDA, ...EXTRA, ARCHIPELAGO];

export const missionById = (id: string): LevelDef | undefined => MISSIONS.find((m) => m.id === id);

/** What comes after a mission in its own group, or undefined after the last. */
export function missionAfter(id: string): LevelDef | undefined {
  const group = [LEVELS, BERMUDA, [AIR_LIFT], SCHOOL].find((g) => g.some((m) => m.id === id)) ?? [];
  return group[group.findIndex((m) => m.id === id) + 1];
}

/** How a mission is called in a line of text: "Level 4", "Day 2". */
export const missionTag = (m: LevelDef): string => m.tag ?? `Level ${m.number}`;

