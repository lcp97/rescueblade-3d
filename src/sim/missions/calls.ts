import { solidsOf } from '../collide';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { Helipad, Isle, rng } from '../island';
import type { Medal } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';

/**
 * Remake: rescue calls. Emergencies all over the island, one after the other
 * and faster and faster, each with only so much time. There is no end to them:
 * the shift is over once too many were missed, or the copter gives out.
 */
export interface CallRules {
  misses: number;
  first: number;
  every: readonly number[];
  wait: readonly number[];
  open: number;
  people: number;
  fires: number;
  away: number;
  apart: number;
  pads: number;
  offshore: readonly number[];
  points: number;
  sooner: number;
  repair: number;
  rest: number;
  silver: number;
  gold: number;
}

export const CALLS = {
  /** Calls that may be missed; with the last one the shift is over. */
  misses: 5,
  /** Ticks from take-off to the first call. */
  first: 3 * 30,
  /** Ticks to the next call: at first, how it shrinks with every call, and at least. */
  every: [30 * 30, 0.97, 11 * 30],
  /** The same for the time a call can wait. */
  wait: [130 * 30, 0.985, 70 * 30],
  /** More calls at once than this are not taken. */
  open: 7,
  people: 12,
  fires: 6,
  /** Room to the copter, to other calls and to helipads, px. */
  away: 300,
  apart: 110,
  pads: 120,
  /** Swimmers are this far out from the coast. */
  offshore: [90, 380],
  /** Points for a call: this much, plus this much times the share of its time left. */
  points: 500,
  sooner: 1000,
  /** Damage the mechanics put right for each person brought home. */
  repair: 5,
  /** Ticks before the place of somebody who is home, or of a fire that is out, is used again. */
  rest: 150,
  silver: 8,
  gold: 16,
} as const satisfies CallRules;

export type CallKind = 'land' | 'sea' | 'group' | 'injured' | 'fire' | 'rig';

export interface Call {
  kind: CallKind;
  /** Indices of its survivors, or of its fire. */
  who: number[];
  left: number;
  total: number;
  /** Everybody is off the ground, or the fire is out: the clock has stopped. */
  safe: boolean;
  /** On duty in the archipelago: what it pays at most, and where it is. */
  pay?: number;
  place?: string;
}

/** Where a call comes from. */
export interface CallSpot {
  x: number;
  z: number;
  /** One for each who calls, where the ground does not say how they stand (the deck of a rig). */
  each?: { x: number; y: number; z: number }[];
  pay?: number;
  place?: string;
}

export const NAME: Record<CallKind, string> = { land: 'Survivor', sea: 'Swimmer', group: 'Shipwrecked crew', injured: 'Injured survivor', fire: 'Fire', rig: 'Rig workers' };

export const clock = (ticks: number) => {
  const s = Math.ceil(ticks / 30);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class CallsScript extends MissionScript {
  readonly calls: Call[] = [];
  answered = 0;
  missed = 0;
  /** Calls so far. */
  count = 0;
  protected wait: number;
  protected readonly rand: () => number;
  /** Ticks each person or fire has been out of use. */
  protected readonly restP: number[];
  protected readonly restF: number[];

  constructor(g: Game, protected readonly rules: CallRules = CALLS) {
    super(g);
    this.wait = rules.first;
    this.rand = rng((g.options.seed ?? 1) ^ 0xca115);
    // All who will ever call are made at the start: the renderer builds its models once.
    const under = { x: 0, y: -900, z: 0 };
    g.survivors.length = g.fires.length = 0;
    for (let i = 0; i < rules.people; i++) g.survivors.push({ ...under, raft: false, state: 'idle', grab: 0 });
    for (let i = 0; i < rules.fires; i++) g.fires.push({ ...under, height: 0, vel: 0, hits: 0, state: 'out' });
    this.restP = g.survivors.map(() => rules.rest);
    this.restF = g.fires.map(() => rules.rest);
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    g.survivors.forEach((s, i) => (this.restP[i] = s.state === 'home' || s.state === 'idle' ? this.restP[i] + 1 : 0));
    g.fires.forEach((f, i) => (this.restF[i] = f.state === 'out' ? this.restF[i] + 1 : 0));
    // In their life jackets they ride the swell.
    for (const s of g.survivors) if (s.raft && s.state === 'waiting') s.y = g.island.swellAt(s.x, s.z) - 7;
    if (g.mission !== 'running') return;
    for (const c of [...this.calls]) this.follow(c, events);
    if (--this.wait > 0) return;
    if (this.calls.filter((c) => !c.safe).length < this.rules.open) this.ring(events);
    // Ring again soon if nobody could.
    else this.wait = 60;
  }

  private follow(c: Call, events: GameEvent[]): void {
    const { g } = this;
    if (c.kind === 'fire') {
      const f = g.fires[c.who[0]];
      if (f.state !== 'burning') return this.close(c, true, events, f);
      if (--c.left > 0) return;
      f.state = 'dying';
      return this.close(c, false, events, f);
    }
    const people = c.who.map((i) => g.survivors[i]);
    const out = people.filter((s) => s.state === 'waiting');
    if (!out.length) {
      c.safe = people.every((s) => s.state === 'aboard' || s.state === 'home');
      if (people.every((s) => s.state === 'home')) this.close(c, true, events, g.copter);
      return;
    }
    c.safe = false;
    // Nobody is given up while the winch man is with them.
    c.left = Math.max(people.some((s) => s.state === 'cable') || out.some((s) => s.grab > 0 || s.running) ? 1 : 0, c.left - 1);
    if (c.left > 0) return;
    const at = { x: out[0].x, y: out[0].y, z: out[0].z };
    for (const s of out) {
      s.state = 'idle';
      s.injury = undefined;
      s.y = -900;
    }
    this.close(c, false, events, at);
  }

  protected close(c: Call, ok: boolean, events: GameEvent[], at: { x: number; y: number; z: number }): void {
    const { g } = this;
    this.calls.splice(this.calls.indexOf(c), 1);
    if (!ok) {
      this.missed++;
      events.push({ type: 'callMissed', kind: c.kind, left: this.rules.misses - this.missed });
      return;
    }
    this.answered++;
    if (c.kind !== 'fire') g.copter.damage = Math.max(0, g.copter.damage - this.rules.repair * c.who.length);
    g.addPoints(this.rules.points + Math.round((this.rules.sooner * c.left) / c.total), at.x, at.y + 40, at.z, events);
    events.push({ type: 'callAnswered', kind: c.kind, answered: this.answered });
  }

  /** What happens next, with `free` people left to call; null when nobody can. */
  protected draw(free: number): { kind: CallKind; n: number } {
    const { rand } = this;
    const roll = this.count === 0 ? 0 : rand();
    const kind: CallKind = roll < 0.26 ? 'land' : roll < 0.48 ? 'sea' : roll < 0.62 ? 'injured' : roll < 0.74 && this.count > 5 && free > 1 ? 'group' : 'fire';
    return { kind, n: kind === 'group' ? 2 + Math.floor(rand() * 2) : 1 };
  }

  /** The place of a fire that can burn at a spot, or -1. */
  protected freeFire(_at: CallSpot): number {
    return this.restF.findIndex((t) => t >= this.rules.rest);
  }

  /** A new emergency, somewhere else than the copter and the others. */
  private ring(events: GameEvent[]): void {
    const { g } = this;
    const people = this.restP.map((t, i) => (t >= this.rules.rest ? i : -1)).filter((i) => i >= 0);
    let { kind, n } = this.draw(people.length);
    if (kind === 'fire' && !this.restF.some((t) => t >= this.rules.rest)) kind = 'land';
    const spot = kind !== 'fire' && people.length < n ? null : this.spot(kind, n);
    const fire = spot && kind === 'fire' ? this.freeFire(spot) : -1;
    if (!spot || (kind === 'fire' && fire < 0)) {
      this.wait = 60;
      return;
    }
    const scale = ([from, by, least]: readonly number[]) => Math.round(Math.max(least, from * by ** this.count));
    const total = scale(this.rules.wait);
    this.wait = scale(this.rules.every);
    this.count++;
    const { x, z, pay, place } = spot;
    if (kind === 'fire') {
      const y = g.island.terrainHeight(x, z);
      Object.assign(g.fires[fire], { x, y, z, height: 45, vel: 0, hits: 0, state: 'burning' });
      this.calls.push({ kind, who: [fire], left: total, total, safe: false, pay, place });
    } else {
      // The last ones on the list are the crew of the rig.
      const who = kind === 'rig' ? people.slice(-n) : people.slice(0, n);
      who.forEach((i, k) => {
        const a = (k / n) * Math.PI * 2;
        const own = spot.each?.[k];
        const px = own?.x ?? x + (n > 1 ? Math.cos(a) * 17 : 0);
        const pz = own?.z ?? z + (n > 1 ? Math.sin(a) * 17 : 0);
        const raft = kind === 'sea' || kind === 'group';
        Object.assign(g.survivors[i], {
          x: px,
          z: pz,
          y: own ? own.y : raft ? -7 : g.island.terrainHeight(px, pz),
          raft,
          roof: own ? true : undefined,
          state: 'waiting',
          grab: 0,
          running: false,
          detour: undefined,
          injury: kind === 'injured' ? { left: total, total } : undefined,
        });
      });
      this.calls.push({ kind, who, left: total, total, safe: false, pay, place });
    }
    events.push({ type: 'call', kind, number: this.count, x, z, place, pay });
  }

  protected spot(kind: CallKind, _n: number): CallSpot | null {
    return this.spotOn(this.g.island.isles[0], kind === 'sea' || kind === 'group');
  }

  /** A place on an isle, or off its coast, where somebody can be helped. */
  protected spotOn(isle: Isle, sea: boolean): { x: number; z: number } | null {
    const { g, rand } = this;
    const isl = g.island;
    const { land } = isle;
    const busy = [
      ...g.survivors.filter((s) => s.state === 'waiting'),
      ...g.fires.filter((f) => f.state !== 'out'),
    ];
    const far = (o: { x: number; z: number }, x: number, z: number, d: number) => Math.hypot(o.x - x, o.z - z) > d;
    for (let i = 0; i < 80; i++) {
      const t = rand() * land.count;
      const coast = land.coastRadius(t);
      const [a, b] = this.rules.offshore;
      const [lx, lz] = land.polar(t, sea ? coast + a + rand() * (b - a) : coast * (0.3 + rand() * 0.55));
      const x = lx + isle.x;
      const z = lz + isle.z;
      const y = isl.terrainHeight(x, z);
      if (sea ? y > -18 : y < 5) continue;
      if (!far(g.copter, x, z, this.rules.away) || !busy.every((o) => far(o, x, z, this.rules.apart))) continue;
      if (!isl.helipads.every((p) => far(p, x, z, this.rules.pads)) || !g.buoys.every((o) => far(o, x, z, 70))) continue;
      // In the open, where a cable reaches them, and on ground they can stand on.
      if (solidsOf(isl).near(x, z).some((o) => !far(o, x, z, o.r + 22))) continue;
      if (isl.obstacles.some((o) => !far(o, x, z, Math.max(o.halfWidth, o.halfDepth) + 45))) continue;
      if (!sea && [[14, 0], [-14, 0], [0, 14], [0, -14]].some(([dx, dz]) => Math.abs(isl.terrainHeight(x + dx, z + dz) - y) > 9)) continue;
      return { x, z };
    }
    return null;
  }

  get done(): boolean {
    return this.missed >= this.rules.misses;
  }

  goals(): ScriptGoal[] {
    const { silver, gold } = this.rules;
    const next = this.answered < silver ? silver : gold;
    return [
      { icon: 'radio', label: 'Calls answered', have: this.answered, of: next },
      { icon: 'clock', label: 'Calls missed', have: this.missed, of: this.rules.misses },
    ];
  }

  /** The nearest call, unless another is about to run out; home once the cabin is full or nobody calls. */
  target(): ScriptTarget | null {
    const { call, home } = this.next();
    if (home) return { x: home.x, z: home.z, label: 'Back to base' };
    return call && { x: call.at.x, z: call.at.z, label: `${NAME[call.v.kind]} ${clock(call.v.left)}` };
  }

  /** Where help is still needed for a call, if it is. */
  siteOf(v: Call): { x: number; z: number } | undefined {
    if (v.kind === 'fire') return this.g.fires[v.who[0]];
    return v.who.map((i) => this.g.survivors[i]).find((s) => s.state === 'waiting');
  }

  protected next(): { call: { at: { x: number; z: number }; v: Call } | null; home: Helipad | null } {
    const { g } = this;
    const c = g.copter;
    const spots = this.calls
      .filter((v) => !v.safe && (v.kind === 'fire' || g.cabinFree > 0))
      .map((v) => {
        const at = this.siteOf(v);
        return at && { at, v, cost: Math.hypot(at.x - c.x, at.z - c.z) + v.left * 0.45 };
      })
      .filter((s) => !!s)
      .sort((a, b) => a.cost - b.cost);
    const aboard = g.survivors.some((s) => s.state === 'aboard');
    const base = g.nearestBase();
    return { call: spots[0] ?? null, home: aboard && base && (g.cabinFree <= 0 || !spots.length) ? base : null };
  }

  medal(): Medal {
    return this.answered >= this.rules.gold ? 'gold' : this.answered >= this.rules.silver ? 'silver' : 'bronze';
  }
}

