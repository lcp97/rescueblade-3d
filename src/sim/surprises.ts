import type { Game, GameEvent } from './game';
import { rng } from './island';

/**
 * Remake: things that go wrong halfway through a mission. Which ones, how many
 * and when is drawn from the flight's seed, so no two flights are the same,
 * while a flight with the same seed always is. None of them can make a
 * mission impossible.
 */
export const SURPRISE = {
  /** Chances of a flight with no surprise, and with two (one otherwise). */
  none: 0.15,
  two: 0.25,
  /** The first comes this many ticks after take-off, at random between the two; a second one this much later. */
  first: [25 * 30, 95 * 30],
  gap: [40 * 30, 80 * 30],
  /** The wind turns by up to this angle (radians) and blows harder, for this long. */
  windTurn: 2.4,
  windBoost: 3.2,
  windTicks: 45 * 30,
  /** A raft breaks loose: speed (px/tick) and how far it can go. */
  driftSpeed: 0.3,
  driftFar: 380,
  /** The wreck goes down this deep in this many ticks; its people are left afloat in their life jackets. */
  sinkDepth: 62,
  sinkTicks: 75 * 30,
  /** The engine coughs: for how long, how often, and what one cough costs. */
  engineTicks: 26 * 30,
  coughEvery: [38, 72],
  coughTicks: 13,
  coughSink: 0.13,
} as const;

export type SurpriseKind = 'wind' | 'drift' | 'sinking' | 'engine';

export interface Surprise {
  kind: SurpriseKind;
  /** Tick after take-off when it begins. */
  at: number;
  state: 'waiting' | 'on' | 'over';
  /** Ticks since it began. */
  age: number;
}

/** What can go wrong on this level. */
export function surpriseKinds(g: Game): SurpriseKind[] {
  const L = g.level;
  if (L.script && L.script !== 'cargo') return [];
  const kinds: SurpriseKind[] = ['wind', 'engine'];
  if (g.island.rafts.length) kinds.push('drift');
  if (g.island.wreck) kinds.push('sinking');
  return kinds;
}

export class Surprises {
  readonly list: Surprise[] = [];
  /** Added to the wind's direction, and multiplies its strength. */
  windTurn = 0;
  windBoost = 1;
  /** How far the wreck has gone down, px. */
  sunk = 0;
  /** The raft adrift, and where it was moored. */
  raft = -1;
  private readonly from = { x: 0, z: 0 };
  /** The engine misses a beat this tick. */
  cough = false;
  private nextCough = 0;
  private coughLeft = 0;
  private readonly rand: () => number;
  private turn = 0;

  constructor(private readonly g: Game, seed: number) {
    const rand = (this.rand = rng(seed ^ 0x5eed));
    const kinds = surpriseKinds(g);
    const roll = rand();
    const n = kinds.length === 0 || roll < SURPRISE.none ? 0 : roll > 1 - SURPRISE.two ? 2 : 1;
    let at = between(rand, SURPRISE.first);
    for (let i = 0; i < n; i++) {
      const kind = kinds.splice(Math.floor(rand() * kinds.length), 1)[0];
      this.list.push({ kind, at: Math.round(at), state: 'waiting', age: 0 });
      at += between(rand, SURPRISE.gap);
    }
  }

  get active(): Surprise[] {
    return this.list.filter((s) => s.state === 'on');
  }

  step(events: GameEvent[]): void {
    this.cough = false;
    for (const s of this.list) {
      if (s.state === 'waiting' && this.g.stats.ticks >= s.at) this.begin(s, events);
      if (s.state !== 'on') continue;
      s.age++;
      if (this.run(s)) {
        s.state = 'over';
        events.push({ type: 'surpriseOver', kind: s.kind });
      }
    }
  }

  private begin(s: Surprise, events: GameEvent[]): void {
    if (s.kind === 'drift') {
      // Only a raft with somebody still on it.
      const { rafts } = this.g.island;
      const manned = rafts.map((_, i) => i).filter((i) => this.g.survivors.some((v) => v.raftIndex === i && v.state === 'waiting'));
      if (!manned.length) {
        s.state = 'over';
        return;
      }
      this.raft = manned[Math.floor(this.rand() * manned.length)];
      this.from.x = rafts[this.raft].x;
      this.from.z = rafts[this.raft].z;
    }
    if (s.kind === 'wind') this.turn = (this.rand() < 0.5 ? -1 : 1) * SURPRISE.windTurn * (0.5 + 0.5 * this.rand());
    if (s.kind === 'engine') this.nextCough = 1;
    s.state = 'on';
    events.push({ type: 'surprise', kind: s.kind });
  }

  /** One tick of it; true once it is over. */
  private run(s: Surprise): boolean {
    const S = SURPRISE;
    if (s.kind === 'wind') {
      const k = Math.min(1, s.age / 90, Math.max(0, (S.windTicks - s.age) / 150));
      this.windBoost = 1 + (S.windBoost - 1) * k;
      this.windTurn = this.turn * Math.min(1, s.age / 90);
      return s.age >= S.windTicks;
    }
    if (s.kind === 'sinking') {
      this.sunk = S.sinkDepth * Math.min(1, s.age / S.sinkTicks);
      return s.age >= S.sinkTicks;
    }
    if (s.kind === 'drift') return this.drift();
    // A helipad, where the mechanics are, puts the engine right.
    if (this.g.copter.pad >= 0 || s.age >= S.engineTicks) return true;
    if (this.coughLeft > 0) this.coughLeft--;
    else if (--this.nextCough <= 0) {
      this.coughLeft = S.coughTicks;
      this.nextCough = Math.round(between(this.rand, S.coughEvery));
    }
    this.cough = this.coughLeft > 0;
    return false;
  }

  /** The raft goes with the wind, in deep water and inside the play area. */
  private drift(): boolean {
    const { island, wind, survivors } = this.g;
    const r = island.rafts[this.raft];
    const riders = survivors.filter((v) => v.raftIndex === this.raft && v.state === 'waiting');
    if (!riders.length || Math.hypot(r.x - this.from.x, r.z - this.from.z) > SURPRISE.driftFar) return true;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) {
      const a = wind.angle + turn;
      const dx = Math.cos(a) * SURPRISE.driftSpeed;
      const dz = Math.sin(a) * SURPRISE.driftSpeed;
      const px = r.x + (dx * 60) / SURPRISE.driftSpeed;
      const pz = r.z + (dz * 60) / SURPRISE.driftSpeed;
      const clear =
        Math.hypot(px, pz) < island.playRadius * 0.92 &&
        island.terrainHeight(px, pz) < -25 &&
        island.obstacles.every((o) => Math.hypot(o.x - px, o.z - pz) > Math.max(o.halfWidth, o.halfDepth) + 30) &&
        island.rafts.every((o, i) => i === this.raft || Math.hypot(o.x - px, o.z - pz) > 60);
      if (!clear) continue;
      r.x += dx;
      r.z += dz;
      for (const v of riders) {
        v.x += dx;
        v.z += dz;
      }
      return false;
    }
    return true;
  }
}

function between(rand: () => number, [a, b]: readonly [number, number] | readonly number[]): number {
  return a + (b - a) * rand();
}
