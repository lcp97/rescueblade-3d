import { solidsOf } from '../collide';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { rng } from '../island';
import type { Medal } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';

/**
 * Remake: rescue calls. Emergencies all over the island, one after the other
 * and faster and faster, each with only so much time. There is no end to them:
 * the shift is over once too many were missed, or the copter gives out.
 */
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
} as const;

export type CallKind = 'land' | 'sea' | 'group' | 'injured' | 'fire';

export interface Call {
  kind: CallKind;
  /** Indices of its survivors, or of its fire. */
  who: number[];
  left: number;
  total: number;
  /** Everybody is off the ground, or the fire is out: the clock has stopped. */
  safe: boolean;
}

const NAME: Record<CallKind, string> = { land: 'Survivor', sea: 'Swimmer', group: 'Shipwrecked crew', injured: 'Injured survivor', fire: 'Fire' };

const clock = (ticks: number) => {
  const s = Math.ceil(ticks / 30);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class CallsScript extends MissionScript {
  readonly calls: Call[] = [];
  answered = 0;
  missed = 0;
  /** Calls so far. */
  count = 0;
  private wait: number = CALLS.first;
  private readonly rand: () => number;
  /** Ticks each person or fire has been out of use. */
  private readonly restP: number[];
  private readonly restF: number[];

  constructor(g: Game) {
    super(g);
    this.rand = rng((g.options.seed ?? 1) ^ 0xca115);
    // All who will ever call are made at the start: the renderer builds its models once.
    const under = { x: 0, y: -900, z: 0 };
    g.survivors.length = g.fires.length = 0;
    for (let i = 0; i < CALLS.people; i++) g.survivors.push({ ...under, raft: false, state: 'idle', grab: 0 });
    for (let i = 0; i < CALLS.fires; i++) g.fires.push({ ...under, height: 0, vel: 0, hits: 0, state: 'out' });
    this.restP = g.survivors.map(() => CALLS.rest);
    this.restF = g.fires.map(() => CALLS.rest);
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
    if (this.calls.filter((c) => !c.safe).length < CALLS.open) this.ring(events);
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

  private close(c: Call, ok: boolean, events: GameEvent[], at: { x: number; y: number; z: number }): void {
    const { g } = this;
    this.calls.splice(this.calls.indexOf(c), 1);
    if (!ok) {
      this.missed++;
      events.push({ type: 'callMissed', kind: c.kind, left: CALLS.misses - this.missed });
      return;
    }
    this.answered++;
    if (c.kind !== 'fire') g.copter.damage = Math.max(0, g.copter.damage - CALLS.repair * c.who.length);
    g.addPoints(CALLS.points + Math.round((CALLS.sooner * c.left) / c.total), at.x, at.y + 40, at.z, events);
    events.push({ type: 'callAnswered', kind: c.kind, answered: this.answered });
  }

  /** A new emergency, somewhere else than the copter and the others. */
  private ring(events: GameEvent[]): void {
    const { g, rand } = this;
    const people = this.restP.map((t, i) => (t >= CALLS.rest ? i : -1)).filter((i) => i >= 0);
    const fire = this.restF.findIndex((t) => t >= CALLS.rest);
    const roll = this.count === 0 ? 0 : rand();
    let kind: CallKind = roll < 0.26 ? 'land' : roll < 0.48 ? 'sea' : roll < 0.62 ? 'injured' : roll < 0.74 && this.count > 5 ? 'group' : 'fire';
    if (kind === 'fire' && fire < 0) kind = 'land';
    const n = kind === 'group' ? 2 + Math.floor(rand() * 2) : 1;
    const spot = kind !== 'fire' && people.length < n ? null : this.spot(kind === 'sea' || kind === 'group');
    if (!spot) {
      this.wait = 60;
      return;
    }
    const scale = ([from, by, least]: readonly number[]) => Math.round(Math.max(least, from * by ** this.count));
    const total = scale(CALLS.wait);
    this.wait = scale(CALLS.every);
    this.count++;
    const { x, z } = spot;
    if (kind === 'fire') {
      const y = g.island.terrainHeight(x, z);
      Object.assign(g.fires[fire], { x, y, z, height: 45, vel: 0, hits: 0, state: 'burning' });
      this.calls.push({ kind, who: [fire], left: total, total, safe: false });
    } else {
      const who = people.slice(0, n);
      who.forEach((i, k) => {
        const a = (k / n) * Math.PI * 2;
        const px = x + (n > 1 ? Math.cos(a) * 17 : 0);
        const pz = z + (n > 1 ? Math.sin(a) * 17 : 0);
        const raft = kind === 'sea' || kind === 'group';
        Object.assign(g.survivors[i], {
          x: px,
          z: pz,
          y: raft ? -7 : g.island.terrainHeight(px, pz),
          raft,
          state: 'waiting',
          grab: 0,
          running: false,
          detour: undefined,
          injury: kind === 'injured' ? { left: total, total } : undefined,
        });
      });
      this.calls.push({ kind, who, left: total, total, safe: false });
    }
    events.push({ type: 'call', kind, number: this.count, x, z });
  }

  private spot(sea: boolean): { x: number; z: number } | null {
    const { g, rand } = this;
    const isl = g.island;
    const busy = [
      ...g.survivors.filter((s) => s.state === 'waiting'),
      ...g.fires.filter((f) => f.state !== 'out'),
    ];
    const far = (o: { x: number; z: number }, x: number, z: number, d: number) => Math.hypot(o.x - x, o.z - z) > d;
    for (let i = 0; i < 80; i++) {
      const t = rand() * isl.count;
      const coast = isl.coastRadius(t);
      const [a, b] = CALLS.offshore;
      const [x, z] = isl.polar(t, sea ? coast + a + rand() * (b - a) : coast * (0.3 + rand() * 0.55));
      const y = isl.terrainHeight(x, z);
      if (sea ? y > -18 : y < 5) continue;
      if (!far(g.copter, x, z, CALLS.away) || !busy.every((o) => far(o, x, z, CALLS.apart))) continue;
      if (!isl.helipads.every((p) => far(p, x, z, CALLS.pads)) || !g.buoys.every((o) => far(o, x, z, 70))) continue;
      // In the open, where a cable reaches them, and on ground they can stand on.
      if (solidsOf(isl).near(x, z).some((o) => !far(o, x, z, o.r + 22))) continue;
      if (isl.obstacles.some((o) => !far(o, x, z, Math.max(o.halfWidth, o.halfDepth) + 45))) continue;
      if (!sea && [[14, 0], [-14, 0], [0, 14], [0, -14]].some(([dx, dz]) => Math.abs(isl.terrainHeight(x + dx, z + dz) - y) > 9)) continue;
      return { x, z };
    }
    return null;
  }

  get done(): boolean {
    return this.missed >= CALLS.misses;
  }

  goals(): ScriptGoal[] {
    const next = this.answered < CALLS.silver ? CALLS.silver : CALLS.gold;
    return [
      { icon: 'radio', label: 'Calls answered', have: this.answered, of: next },
      { icon: 'clock', label: 'Calls missed', have: this.missed, of: CALLS.misses },
    ];
  }

  /** The nearest call, unless another is about to run out; home once the cabin is full or nobody calls. */
  target(): ScriptTarget | null {
    const { g } = this;
    const c = g.copter;
    const spots = this.calls
      .filter((v) => !v.safe && (v.kind === 'fire' || g.cabinFree > 0))
      .map((v) => {
        const at = v.kind === 'fire' ? g.fires[v.who[0]] : v.who.map((i) => g.survivors[i]).find((s) => s.state === 'waiting');
        return at && { at, v, cost: Math.hypot(at.x - c.x, at.z - c.z) + v.left * 0.45 };
      })
      .filter((s) => !!s)
      .sort((a, b) => a.cost - b.cost);
    const aboard = g.survivors.some((s) => s.state === 'aboard');
    const base = g.island.helipads.find((p) => p.isBase);
    if (aboard && base && (g.cabinFree <= 0 || !spots.length)) return { x: base.x, z: base.z, label: 'Back to base' };
    const s = spots[0];
    return s ? { x: s.at.x, z: s.at.z, label: `${NAME[s.v.kind]} ${clock(s.v.left)}` } : null;
  }

  medal(): Medal {
    return this.answered >= CALLS.gold ? 'gold' : this.answered >= CALLS.silver ? 'silver' : 'bronze';
  }
}

