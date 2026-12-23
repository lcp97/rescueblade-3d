import { SURVIVOR, WINCH } from '../constants';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import type { CargoKind } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';

/**
 * Remake: things too big for the cabin, carried on the cable and set down on
 * their mark. The load swings, pulls and breaks when it is dropped too hard:
 * then another one is waiting where the first came from.
 */
export const CARGO = {
  /** Hooked when the man's feet are this close to its top. */
  grabRadius: 18,
  grabHeight: 20,
  /** The cable is not wound in further than this with a load on it: it does not fit in the cabin. */
  cable: 46,
  /** Room between the man's feet and the load, for the slings. */
  slings: 9,
  /** Set down when it touches this close to the mark, no faster than this (px/tick). */
  near: 24,
  still: 1.6,
  /** Falling faster than this when it touches the ground cracks it, this much for each px/tick over. */
  soft: 3,
  crack: 22,
  /** Ticks before another one stands at the depot. */
  again: 75,
  points: 1500,
  /** More for setting it down right on the mark. */
  exact: 500,
} as const;

/** Height, half width and weight (share of the cable's pull) of each load. */
export const LOADS: Record<CargoKind, { name: string; height: number; half: number; weight: number }> = {
  crate: { name: 'Crate', height: 20, half: 12, weight: 0.16 },
  medicine: { name: 'Medicine', height: 18, half: 11, weight: 0.12 },
  generator: { name: 'Generator', height: 22, half: 17, weight: 0.24 },
  bridge: { name: 'Bridge section', height: 9, half: 46, weight: 0.3 },
};

export interface LoadState {
  kind: CargoKind;
  state: 'depot' | 'cable' | 'placed' | 'lost';
  /** Its foot. */
  x: number;
  y: number;
  z: number;
  vy: number;
  /** Turn round the vertical axis, degrees. */
  angle: number;
  /** 100 whole, 0 in pieces. */
  whole: number;
  /** Ticks since it was lost. */
  age: number;
  grab: number;
  /** Standing on the ground, on the cable or not. */
  down: boolean;
}

export interface SiteSpot {
  x: number;
  z: number;
  /** Height the load rests at: the ground, or the piers of the bridge. */
  y: number;
  /** Degrees. */
  angle: number;
}

/** Where the stream under the bridge and the two roads up to it run. */
export function bridgeLines(s: SiteSpot): { stream: [number, number][]; roads: [number, number][][] } {
  const a = (s.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const n = Math.sin(a);
  /** `d` along the bridge and `off` across it. */
  const at = (d: number, off: number): [number, number] => [s.x + c * d - n * off, s.z + n * d + c * off];
  return {
    stream: ([[-230, 30], [-120, -14], [-40, 4], [40, -4], [120, 12], [230, -26]] as const).map(([d, off]) => at(off, d)),
    roads: [-1, 1].map((side) => ([[48, 0], [80, 4], [125, -5], [180, 6]] as const).map(([d, off]) => at(side * d, off))),
  };
}

export class CargoScript extends MissionScript {
  readonly loads: LoadState[] = [];
  readonly depots: SiteSpot[] = [];
  readonly sites: SiteSpot[] = [];

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    for (const def of g.level.cargo ?? []) {
      const spot = ([t, share]: [number, number], up: number): SiteSpot => {
        const [x, z] = isl.polar(t, isl.coastRadius(t) * share);
        return { x, z, y: isl.terrainHeight(x, z) + up, angle: (isl.tangentAngle(t) * 180) / Math.PI };
      };
      const from = spot(def.from, 0);
      const there = isl.polar(def.to[0], isl.coastRadius(def.to[0]) * def.to[1]);
      isl.clear(from.x, from.z, 48);
      isl.clear(...there, def.kind === 'bridge' ? 80 : 48);
      const to = spot(def.to, def.kind === 'bridge' ? 16 : 0);
      if (def.kind === 'bridge') {
        const { stream, roads } = bridgeLines(to);
        for (const line of [stream, ...roads]) {
          line.forEach(([x, z], k) => {
            const [px, pz] = line[Math.max(0, k - 1)];
            for (let t = 0; t < 1; t += 0.2) isl.clear(px + (x - px) * t, pz + (z - pz) * t, 30);
          });
        }
      }
      this.depots.push(from);
      this.sites.push(to);
      this.loads.push({ kind: def.kind, state: 'depot', x: from.x, y: from.y, z: from.z, vy: 0, angle: from.angle, whole: 100, age: 0, grab: 0, down: true });
    }
  }

  /** The load on the cable, or -1. */
  get carried(): number {
    const it = this.g.winch.item;
    return it?.kind === 'cargo' ? it.index : -1;
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    const w = g.winch;
    const feet = w.y - WINCH.feet;
    this.loads.forEach((l, i) => {
      if (l.state === 'lost' && ++l.age >= CARGO.again) {
        const d = this.depots[i];
        Object.assign(l, { state: 'depot', x: d.x, y: d.y, z: d.z, vy: 0, angle: d.angle, whole: 100, grab: 0, down: true });
      }
      if (l.state !== 'depot' || !this.alive || w.item || w.length < WINCH.grabMinLength) return;
      const { height, half } = LOADS[l.kind];
      const over = feet - (l.y + height);
      const near = Math.hypot(l.x - w.x, l.z - w.z) < CARGO.grabRadius + half * 0.4 && Math.abs(over) < CARGO.grabHeight + 6;
      // It is solid: he stands on top of it, not in it.
      if (over < 0 && Math.hypot(l.x - w.x, l.z - w.z) < half + 3) {
        w.y -= over;
        w.vy = Math.max(0, w.vy);
      }
      l.grab = near ? l.grab + 1 : 0;
      if (l.grab < SURVIVOR.grabTicks) return;
      l.state = 'cable';
      l.grab = 0;
      w.item = { kind: 'cargo', index: i, weight: LOADS[l.kind].weight };
      events.push({ type: 'cargoHooked', index: i });
    });
    if (this.carried >= 0) this.carry(this.carried, events);
  }

  private carry(i: number, events: GameEvent[]): void {
    const { g } = this;
    const w = g.winch;
    const l = this.loads[i];
    const site = this.sites[i];
    w.length = Math.max(CARGO.cable, w.length);
    const size = LOADS[l.kind];
    const was = l.y;
    l.x = w.x;
    l.z = w.z;
    l.y = w.y - WINCH.feet - CARGO.slings - size.height;
    // The mark's own height, close to it: the piers of the bridge.
    const off = Math.hypot(l.x - site.x, l.z - site.z);
    const surf = g.island.surfaceAt(l.x, l.z, was + 12);
    const floor = off < CARGO.near + 8 ? Math.max(site.y, surf.height) : surf.height;
    l.vy = l.y - was;
    // Near its mark the load turns to lie as it should.
    const want = off < 160 ? site.angle : l.angle + 0.35;
    const turn = ((((want - l.angle) % 180) + 270) % 180) - 90;
    l.angle += turn * 0.06;
    if (l.y > floor) {
      l.down = false;
      return;
    }
    const fall = -l.vy;
    if (!l.down && fall > CARGO.soft) {
      l.whole -= (fall - CARGO.soft) * CARGO.crack + 10;
      events.push({ type: 'cargoBump', index: i, hard: true });
    } else if (!l.down) events.push({ type: 'cargoBump', index: i, hard: false });
    const wet = surf.type !== 1 && surf.type !== 4 && off > CARGO.near + 8;
    if (l.whole <= 0 || (wet && l.y < floor - 6)) {
      l.state = 'lost';
      l.age = 0;
      w.item = null;
      events.push({ type: 'cargoLost', index: i, x: l.x, y: l.y, z: l.z, wet });
      return;
    }
    if (wet) return;
    // It stands on the ground: the man on top of it is held up, and it drags.
    w.y += floor - l.y;
    l.y = floor;
    w.vy = Math.max(0, w.vy);
    w.vx *= 0.7;
    w.vz *= 0.7;
    l.down = true;
    if (off < CARGO.near && Math.hypot(w.vx, w.vz) < CARGO.still) {
      l.state = 'placed';
      l.x = site.x;
      l.z = site.z;
      l.angle = site.angle;
      w.item = null;
      events.push({ type: 'cargoPlaced', index: i, x: l.x, z: l.z });
      if (g.mission === 'running') g.addPoints(CARGO.points + Math.round(CARGO.exact * (1 - off / CARGO.near)), l.x, l.y + 30, l.z, events);
    }
  }

  get placed(): number {
    return this.loads.filter((l) => l.state === 'placed').length;
  }

  get done(): boolean {
    return this.placed === this.loads.length;
  }

  goals(): ScriptGoal[] {
    return [{ icon: 'crate', label: 'Loads set down', have: this.placed, of: this.loads.length }];
  }

  target(): ScriptTarget | null {
    const i = this.carried;
    if (i >= 0) return { x: this.sites[i].x, z: this.sites[i].z, label: 'Set it down here' };
    const c = this.g.copter;
    const l = this.loads
      .filter((v) => v.state === 'depot')
      .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
    return l ? { x: l.x, z: l.z, label: LOADS[l.kind].name } : null;
  }

  moving(): object[] {
    return this.loads;
  }
}
