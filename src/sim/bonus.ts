import type { Game } from './game';
import { AlienScript } from './missions/aliens';
import { CallsScript } from './missions/calls';
import { DutyScript } from './missions/duty';
import { MonsterScript } from './missions/monsters';
import { SubmarineScript } from './missions/submarine';

/**
 * Remake: three bonus goals for each mission, on top of the medal. The ones to
 * `keep` hold from take-off and are lost by a single slip; the others are to
 * be reached at any time.
 */
export interface BonusGoal {
  text: string;
  /** 'keep': true as long as it still holds. 'reach': true once it is done. */
  kind: 'keep' | 'reach';
  ok: (g: Game) => boolean;
}

export type BonusState = 'open' | 'done' | 'lost';

const keep = (text: string, ok: (g: Game) => boolean): BonusGoal => ({ text, kind: 'keep', ok });
const reach = (text: string, ok: (g: Game) => boolean): BonusGoal => ({ text, kind: 'reach', ok });

const noGull = keep('Do not hit a single seagull', (g) => g.stats.gullsHit === 0);
const noDamage = keep('Bring the copter back without a scratch', (g) => g.stats.damageTaken < 0.5);
const maxDamage = (n: number) => keep(`Take no more than ${n}% damage`, (g) => g.stats.damageTaken <= n);
const halfTank = keep('Never drop below half a tank', (g) => g.stats.minFuel >= 50);
const under = (m: number, s = 0) => keep(`Finish within ${m}:${String(s).padStart(2, '0')}`, (g) => g.stats.ticks <= (m * 60 + s) * 30);
const chest = reach('Bring back a treasure chest', (g) => g.stats.treasures > 0);
const everyone = (who = 'survivors') => reach(`Bring home all the ${who}, not just enough`, (g) => g.rescued >= g.survivors.length);
const inTime = keep('Get every injured survivor home in time', (g) => g.survivors.every((s) => !s.injury || s.injury.left > 0));

/** By level id. */
export const BONUS: Record<string, BonusGoal[]> = {
  rb1: [noDamage, noGull, reach('Bring the three survivors home too', (g) => g.rescued >= 3)],
  rb2: [halfTank, noGull, reach('Catch a seagull on the cable', (g) => g.stats.gullsCaught > 0)],
  rb3: [maxDamage(8), chest, under(3)],
  rb4: [inTime, everyone('workers'), noGull],
  rb5: [inTime, maxDamage(10), chest],
  rb6: [
    inTime,
    keep('Never let a transformer arc at you', (g) => g.stats.arcs === 0),
    reach('Put out every fire and cool every rod', (g) => g.hazardsDone >= g.fires.length + g.rods.length),
  ],
  rb7: [halfTank, noDamage, chest],
  rb8: [
    keep('Never let the claw take a warhead', (g) => g.stats.stolen === 0),
    keep('Take no missile hit', (g) => g.stats.missileHits === 0),
    reach('Tip every soldier off the icebergs', (g) => g.bergEnemies.every((e) => e.state !== 'on')),
  ],
  rb9: [keep('Take no missile hit', (g) => g.stats.missileHits === 0), under(2), halfTank],
  b1: [everyone('guests'), maxDamage(25), chest],
  b2: [
    keep('Never let the UFO hit you', (g) => g.stats.missileHits === 0),
    reach('Lift the cable guy up to a mother ship', (g) => g.script instanceof AlienScript && g.script.ships.some((s) => s.touched)),
    chest,
  ],
  b3: [
    everyone('people'),
    reach('Send all four Bodzillas back under', (g) => g.script instanceof MonsterScript && g.script.beaten === 4),
    keep('Take no hit from a fireball', (g) => g.stats.missileHits === 0),
  ],
  b4: [
    reach('Bring up every single treasure', (g) => g.script instanceof SubmarineScript && g.script.everyTreasure),
    keep('Never let a marlin bite', (g) => g.stats.bites === 0),
    keep('Take no more than seven shots', (g) => !(g.script instanceof SubmarineScript) || g.script.shots <= 7),
  ],
  calls: [
    reach('Bring ten people home in one shift', (g) => g.stats.survivors >= 10),
    reach('Get three of the injured home in time', (g) => g.stats.inTime >= 3),
    reach('Answer ten calls and miss none', (g) => g.script instanceof CallsScript && g.script.missed === 0 && g.script.answered >= 10),
  ],
  duty: [
    reach('Bring twelve people home in one shift', (g) => g.stats.survivors >= 12),
    reach('Earn $2,000 in one shift', (g) => g.script instanceof DutyScript && g.script.earned >= 2000),
    reach('Answer eight calls and miss none', (g) => g.script instanceof DutyScript && g.script.missed === 0 && g.script.answered >= 8),
  ],
  c1: [keep('Do not break a single load', (g) => g.stats.broken === 0), noDamage, under(3)],
};

/** Follows the bonus goals of one mission. */
export class BonusTracker {
  readonly goals: BonusGoal[];
  readonly states: BonusState[];

  constructor(g: Game) {
    this.goals = g.mode === 'mission' ? (BONUS[g.level.id] ?? []) : [];
    this.states = this.goals.map(() => 'open');
  }

  /** After every tick; returns the goals that were just reached or lost. */
  step(g: Game): { index: number; state: BonusState }[] {
    const news: { index: number; state: BonusState }[] = [];
    if (g.mission !== 'running' && g.mission !== 'complete') return news;
    this.goals.forEach((goal, index) => {
      if (this.states[index] !== 'open') return;
      const ok = goal.ok(g);
      const state = goal.kind === 'keep' ? (!ok ? 'lost' : g.mission === 'complete' ? 'done' : 'open') : ok ? 'done' : 'open';
      if (state === 'open') return;
      this.states[index] = state;
      news.push({ index, state });
    });
    return news;
  }

  /** The goals reached, one bit each, as kept in the records. */
  get bits(): number {
    return this.states.reduce((sum, s, i) => sum | (s === 'done' ? 1 << i : 0), 0);
  }
}
