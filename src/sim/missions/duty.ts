import { Archipelago } from '../archipelago';
import { money, RANK_PAY } from '../career';
import { COPTER, VOLCANO } from '../constants';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import type { Helipad, Isle } from '../island';
import type { ScriptGoal, ScriptTarget } from '../script';
import { Call, CallKind, CallRules, CallSpot, CallsScript, clock, NAME } from './calls';

/** Remake: on duty in the archipelago. Rescue calls from every isle, each with its pay, for as long as the pilot likes. */
export const DUTY: CallRules = {
  misses: 5,
  first: 4 * 30,
  every: [50 * 30, 0.985, 24 * 30],
  wait: [280 * 30, 0.99, 170 * 30],
  open: 5,
  people: 18,
  fires: 7,
  away: 300,
  apart: 110,
  pads: 120,
  offshore: [90, 480],
  points: 500,
  sooner: 1000,
  repair: 5,
  rest: 150,
  silver: 10,
  gold: 20,
};

/** The next call comes this soon, in ticks, when nobody else is waiting. */
const IDLE = 7 * 30;

export const PAY = {
  /** For each who calls; a fire is paid as one. */
  each: { land: 60, sea: 80, injured: 110, group: 70, rig: 75, fire: 90 } as Record<CallKind, number>,
  /** One more dollar for so many px from the nearest base. */
  far: 25,
  /** Share paid with no time left; all of it only at once. */
  least: 0.6,
  /** The first calls come from isles no further than this from the base. */
  near: 3500,
  nearCalls: 2,
} as const;

export const FUEL = {
  /** The pointer leads to a pad below this much in the tank, percent. */
  low: 25,
  /** On a pad it waits for this much. */
  full: 92,
  /** px a full standard tank lasts, with some to spare. */
  range: 19000,
} as const;

/** Where the workers of the oil rig wait on its deck. */
const DECK = [
  [-36, 36],
  [-20, 44],
  [-22, 24],
  [-42, 18],
  [-44, 50],
] as const;

export class DutyScript extends CallsScript {
  /** Dollars earned so far in this shift. */
  earned = 0;
  people = 0;
  private ended = false;
  private readonly rank: number;
  private last = -1;

  constructor(g: Game) {
    super(g, DUTY);
    this.rank = g.options.rank ?? 0;
    // Snow, rock and concrete have no palm to burn.
    g.fires.forEach((f, i) => (f.bare = i >= 4));
  }

  private get map(): Archipelago {
    return this.g.island as Archipelago;
  }

  /** The pilot calls it a day. */
  finish(): void {
    this.ended = true;
  }

  override get done(): boolean {
    return this.ended || super.done;
  }

  override step(input: Controls, events: GameEvent[]): void {
    // With nothing left to do the next call does not keep a pilot waiting.
    if (this.count > 0 && !this.calls.length) this.wait = Math.min(this.wait, IDLE);
    super.step(input, events);
    if (this.alive) this.scald(events);
  }

  /** The lava in a crater burns like a crash landing (see Game.stepVolcano). */
  private scald(events: GameEvent[]): void {
    const c = this.g.copter;
    for (const { x, z, land } of this.map.isles) {
      if (!land.level.crater) continue;
      const pool = land.lavaPool();
      if (Math.hypot(c.x - x, c.z - z) > pool.radius || c.y - COPTER.skidOffset > pool.y + 2) continue;
      c.damage = Math.min(100, c.damage + VOLCANO.lavaDamage);
      c.vy += 0.6;
      if (this.g.tick % 10 === 0) events.push({ type: 'lava' });
    }
  }

  protected override draw(free: number): { kind: CallKind; n: number } {
    const { rand } = this;
    const { seats } = this.g.kit;
    const roll = this.count === 0 ? 0 : rand();
    // The more experienced the pilot, the larger the crews in need.
    const crew = Math.min(free, seats, 2 + Math.floor(rand() * (1.5 + this.rank * 0.6)));
    if (roll < 0.24) return { kind: 'land', n: 1 };
    if (roll < 0.42) return { kind: 'sea', n: 1 };
    if (roll < 0.58) return { kind: 'injured', n: 1 };
    if (roll < 0.72 && crew > 1) return { kind: 'group', n: crew };
    if (roll < 0.8 && crew > 1 && this.count > 2) return { kind: 'rig', n: crew };
    return { kind: 'fire', n: 1 };
  }

  protected override spot(kind: CallKind, n: number): CallSpot | null {
    if (kind === 'rig') return this.rigSpot(n);
    const { isles } = this.map;
    const base = isles[0];
    const open = isles.map((_, i) => i).filter((i) => i !== this.last && (this.count >= PAY.nearCalls || Math.hypot(isles[i].x - base.x, isles[i].z - base.z) < PAY.near));
    // The larger the isle, the more there is to go wrong on it.
    let pick = this.rand() * open.reduce((sum, i) => sum + isles[i].land.radius + 200, 0);
    const i = open.find((k) => (pick -= isles[k].land.radius + 200) <= 0) ?? open[0];
    const isle = isles[i];
    const spot = this.count === 0 ? this.spotOn(base, false) : this.spotOn(isle, kind === 'sea' || kind === 'group');
    if (!spot || this.crater(isle, spot)) return null;
    this.last = this.count === 0 ? 0 : i;
    return { ...spot, place: (this.count === 0 ? base : isle).name, pay: this.payFor(kind, n, spot) };
  }

  private crater(isle: Isle, at: { x: number; z: number }): boolean {
    return !!isle.land.level.crater && Math.hypot(at.x - isle.x, at.z - isle.z) < isle.land.radius * VOLCANO.rimU * 1.6;
  }

  private rigSpot(n: number): CallSpot | null {
    const { rig } = this.map.level;
    // One crew at a time, and nobody appears next to the copter.
    if (!rig || this.calls.some((c) => c.kind === 'rig') || Math.hypot(this.g.copter.x - rig.x, this.g.copter.z - rig.z) < this.rules.away) return null;
    const y = this.map.obstacles.find((o) => o.kind === 'oilrig')!.top;
    const each = DECK.slice(0, n).map(([a, b]) => {
      const [x, z] = this.map.onRig(a, b);
      return { x, y, z };
    });
    return { x: each[0].x, z: each[0].z, each, place: rig.name, pay: this.payFor('rig', n, rig) };
  }

  private payFor(kind: CallKind, n: number, at: { x: number; z: number }): number {
    const home = Math.min(...this.map.helipads.filter((p) => p.isBase).map((p) => Math.hypot(p.x - at.x, p.z - at.z)));
    return Math.round(((PAY.each[kind] * n + home / PAY.far) * (1 + RANK_PAY * this.rank)) / 5) * 5;
  }

  protected override freeFire(at: CallSpot): number {
    const { theme } = this.map.isleAt(at.x, at.z)!.land.level;
    const ready = (bare: boolean) => this.restF.findIndex((t, i) => t >= this.rules.rest && !!this.g.fires[i].bare === bare);
    const palm = theme ? -1 : ready(false);
    return palm >= 0 ? palm : ready(true);
  }

  protected override close(c: Call, ok: boolean, events: GameEvent[], at: { x: number; y: number; z: number }): void {
    super.close(c, ok, events, at);
    if (!ok) return;
    const amount = Math.round(((c.pay ?? 0) * (PAY.least + ((1 - PAY.least) * c.left) / c.total)) / 5) * 5;
    const people = c.kind === 'fire' ? 0 : c.who.length;
    this.earned += amount;
    this.people += people;
    events.push({ type: 'paid', amount, people, x: at.x, y: at.y + 60, z: at.z });
  }

  override goals(): ScriptGoal[] {
    return [...super.goals(), { icon: 'coin', label: 'Earned this shift', have: 0, of: 1, text: money(this.earned) }];
  }

  /** The nearest pad, once what is left in the tank only just gets there. */
  private refuel(): Helipad | null {
    const { copter: c, kit } = this.g;
    if (c.pad >= 0) return c.fuel < FUEL.full ? this.map.helipads[c.pad] : null;
    const pad = this.g.nearestPad();
    if (!pad) return null;
    const range = (c.fuel / 100) * FUEL.range * kit.tank;
    return c.fuel < FUEL.low || Math.hypot(pad.x - c.x, pad.z - c.z) > range * 0.75 ? pad : null;
  }

  override wantsPad(p: Helipad): boolean {
    if (p.isBase && this.g.survivors.some((s) => s.state === 'aboard')) return true;
    return this.refuel() === p;
  }

  override target(): ScriptTarget | null {
    const pad = this.refuel();
    if (pad) return { x: pad.x, z: pad.z, label: 'Refuel here' };
    const { call, home } = this.next();
    if (home) return { x: home.x, z: home.z, label: `Bring them to ${this.placeOf(home)}` };
    return call && { x: call.at.x, z: call.at.z, label: `${NAME[call.v.kind]}, ${call.v.place} ${clock(call.v.left)}` };
  }

  /** Name of the isle, or the rig, that a pad stands on. */
  placeOf(p: { x: number; z: number }): string {
    return this.map.isleAt(p.x, p.z)?.name ?? this.map.level.rig?.name ?? '';
  }
}
