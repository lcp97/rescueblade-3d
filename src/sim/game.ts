import { BUOY, MISSION, REMAKE } from './constants';
import { Controls, CopterState, createCopter, stepCopter } from './copter';
import { Island } from './island';
import { LevelDef } from './level';

export type MissionState = 'briefing' | 'running' | 'complete' | 'failed';
export type FailReason = 'damage' | 'fuel';

export interface BuoyState {
  x: number;
  z: number;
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
  | { type: 'bell'; x: number; z: number }
  | { type: 'padVisited'; pad: number }
  | { type: 'splash' }
  | { type: 'hit' }
  | { type: 'refuel' }
  | { type: 'warning' }
  | { type: 'start' }
  | { type: 'complete'; bonus: number; newBest: boolean }
  | { type: 'failed'; reason: FailReason };

/**
 * Whole game state for one level, advanced at a fixed 30 Hz. No rendering, no
 * DOM: it can be tested on its own (see src/sim/__tests__).
 */
export class Game {
  readonly island: Island;
  copter: CopterState;
  buoys: BuoyState[];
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

  constructor(readonly level: LevelDef, bestScore = 0) {
    this.island = new Island(level);
    this.copter = createCopter(this.island);
    this.buoys = this.island.buoys.map((b, i) => ({
      x: b.x,
      z: b.z,
      sway: 0,
      swayVel: 0,
      swayAxis: 0,
      bob: i * 30,
      rung: false,
    }));
    this.timeBonus = level.timeBonus;
    this.padsToVisit = this.island.helipads.map((p) => p.tile);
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
    this.stepBuoys(events);
    if (this.mission === 'briefing') return events;

    const c = this.copter;
    const ev = stepCopter(c, input, this.island);
    if (ev.splash) events.push({ type: 'splash' });
    if (ev.hit) events.push({ type: 'hit' });
    if (ev.refuel) events.push({ type: 'refuel' });

    if (this.mission === 'running') {
      this.stepMission(events);
      // Score&Bars.ls beeps every 4 ticks with low fuel or high damage.
      if (c.fuel < MISSION.lowFuelPercent || c.damage > MISSION.highDamagePercent) {
        if (++this.warnDelay >= 4) {
          this.warnDelay = 0;
          events.push({ type: 'warning' });
        }
      }
    } else {
      this.endTicks++;
    }
    return events;
  }

  /** Mission.ls, level 1 branch, plus the common failure checks. */
  private stepMission(events: GameEvent[]): void {
    const c = this.copter;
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
      } else if (this.padsToVisit.length === 1 && this.padsToVisit[0] === this.baseTile) {
        this.padsToVisit = [];
        this.visitedPads.add(c.pad);
        events.push({ type: 'padVisited', pad: c.pad });
      }
    }

    if (this.padsToVisit.length === 0 && this.score >= MISSION.level1MinScore) {
      this.mission = 'complete';
      this.endTicks = 0;
      const bonus = this.timeBonus;
      this.addPoints(bonus, c.x, c.y, c.z, events);
      const newBest = this.score > this.bestScore;
      if (newBest) this.bestScore = this.score;
      events.push({ type: 'complete', bonus, newBest });
      return;
    }
    if (c.damage >= 100) this.fail('damage', events);
    else if (c.fuel <= 0) this.fail('fuel', events);
  }

  private fail(reason: FailReason, events: GameEvent[]): void {
    this.mission = 'failed';
    this.failReason = reason;
    this.endTicks = 0;
    events.push({ type: 'failed', reason });
  }

  private addPoints(amount: number, x: number, y: number, z: number, events: GameEvent[]): void {
    this.score = Math.min(MISSION.maxScore, this.score + amount);
    events.push({ type: 'points', amount, x, y, z });
  }

  /** Bell Buoy.ls: the rotor wash rocks the buoy; past 20 degrees the bell rings. */
  private stepBuoys(events: GameEvent[]): void {
    const c = this.copter;
    for (const b of this.buoys) {
      b.bob = (b.bob + 1) % BUOY.bobPeriodTicks;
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
      if (Math.abs(b.sway) > BUOY.ringAngle && !b.rung) {
        b.rung = true;
        events.push({ type: 'bell', x: b.x, z: b.z });
        if (this.mission === 'running') this.addPoints(BUOY.points, b.x, 40, b.z, events);
      }
    }
  }

  /** Height of a buoy's waterline, with the original 5 px swell. */
  buoyY(b: BuoyState): number {
    return BUOY.bobAmplitude * Math.cos(((b.bob * 360) / BUOY.bobPeriodTicks) * (Math.PI / 180));
  }

  /** Target the compass should point at: nearest buoy or pad still needed. */
  nextTarget(): { x: number; z: number; kind: 'buoy' | 'pad' | 'base' } | null {
    const c = this.copter;
    const options: { x: number; z: number; kind: 'buoy' | 'pad' | 'base' }[] = [];
    for (const b of this.buoys) if (!b.rung) options.push({ x: b.x, z: b.z, kind: 'buoy' });
    for (const p of this.island.helipads) {
      if (!p.isBase && this.padsToVisit.includes(p.tile)) options.push({ x: p.x, z: p.z, kind: 'pad' });
    }
    if (options.length === 0) {
      const base = this.island.helipads.find((p) => p.isBase);
      if (base && this.padsToVisit.includes(base.tile)) return { x: base.x, z: base.z, kind: 'base' };
      return null;
    }
    options.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    return options[0];
  }
}
