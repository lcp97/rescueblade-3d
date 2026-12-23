import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { hoseLanding } from '../hose';

const clamp = (v: number, m = 1): number => Math.max(-m, Math.min(m, v));

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Flies a game with the player's own controls, to prove that a mission can be done. */
export class Bot {
  readonly events: GameEvent[] = [];
  private tap = 0;
  private lastX = 0;
  private lastZ = 0;
  private seen = false;

  constructor(readonly g: Game) {}

  get over(): boolean {
    return this.g.mission === 'complete' || this.g.mission === 'failed';
  }

  /** The stick towards (x, y, z), carried along with a target that moves by (tx, tz) a tick. */
  stick(x: number, y: number, z: number, speed = 7, tx = 0, tz = 0): Controls {
    const c = this.g.copter;
    const dvx = clamp((x - c.x) * 0.04, speed) + tx - c.vx;
    const dvz = clamp((z - c.z) * 0.04, speed) + tz - c.vz;
    const fx = Math.cos(c.heading);
    const fz = Math.sin(c.heading);
    return { pitch: clamp((dvx * fx + dvz * fz) * 0.6), roll: clamp((-dvx * fz + dvz * fx) * 0.6), yaw: 0, lift: clamp((y - c.y) * 0.08 - c.vy * 0.6), brake: false, winch: false };
  }

  /** Holds the winch key and pushes the stick so that the water lands on (x, z). */
  spray(x: number, z: number): Partial<Controls> {
    const { copter: c, hose: h, island } = this.g;
    const at = hoseLanding(island, c.x, c.y, c.z, h.swingX, h.swingZ);
    const dx = (x - at.x) * 0.05;
    const dz = (z - at.z) * 0.05;
    const fx = Math.cos(c.heading);
    const fz = Math.sin(c.heading);
    return { winch: true, pitch: clamp(dx * fx + dz * fz), roll: clamp(-dx * fz + dz * fx) };
  }

  step(input: Controls): GameEvent[] {
    if (this.tap > 0) this.tap--;
    const ev = this.g.step({ ...input, winch: input.winch || this.tap > 1 });
    this.events.push(...ev);
    return ev;
  }

  /** Lowers or winds in with a tap. */
  cable(down: boolean): void {
    if (this.g.winch.lowering !== down && this.tap === 0) this.tap = 5;
  }

  /** Highest ground or roof between here and there, plus room to spare. */
  private cruise(x: number, z: number): number {
    const c = this.g.copter;
    let top = 0;
    for (let k = 0; k <= 12; k++) {
      const px = c.x + ((x - c.x) * k) / 12;
      const pz = c.z + ((z - c.z) * k) / 12;
      top = Math.max(top, this.g.island.surfaceAt(px, pz).height);
    }
    return Math.min(255, Math.max(150, top + 75));
  }

  /** Flies over a point (it may move) and holds there at `up` above it; stops when `until` says so. */
  follow(at: () => Point, up: number, until: () => boolean, ticks = 1800, act?: (near: boolean) => Partial<Controls> | void): boolean {
    this.seen = false;
    for (let i = 0; i < ticks && !this.over; i++) {
      if (until()) return true;
      const p = at();
      const tx = this.seen ? p.x - this.lastX : 0;
      const tz = this.seen ? p.z - this.lastZ : 0;
      this.lastX = p.x;
      this.lastZ = p.z;
      this.seen = true;
      const c = this.g.copter;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      const y = d > 45 ? Math.max(p.y + up, this.cruise(p.x, p.z)) : p.y + up;
      const near = d < 14 && Math.abs(c.y - p.y - up) < 14;
      const extra = act?.(near) ?? {};
      // Up first, then over.
      const rise = d > 45 && c.y < y - 45;
      this.step({ ...(rise ? this.stick(c.x, y, c.z) : this.stick(p.x, y, p.z, 7, tx, tz)), ...extra });
    }
    return until();
  }

  /** Lowers the cable guy onto something, hooks it and winds him in. `foot` is where his feet should be. */
  fetch(at: () => Point, foot: number, cable = 80, ticks = 2400): boolean {
    const { g } = this;
    const w = g.winch;
    const hooked = this.follow(
      at,
      foot + 13 + cable,
      () => w.item !== null,
      ticks,
      (near) => {
        if (near || w.length > 0) this.cable(w.length < cable || !near);
      },
    );
    if (!hooked) return false;
    return this.reel();
  }

  /** Climbs a little and winds in until nothing hangs on the cable. */
  reel(ticks = 900): boolean {
    const { g } = this;
    const c = g.copter;
    const x = c.x;
    const z = c.z;
    const y = Math.min(250, c.y + 40);
    for (let i = 0; i < ticks && !this.over; i++) {
      if (!g.winch.item && g.winch.length === 0) return true;
      this.cable(false);
      this.step(this.stick(x, y, z, 3));
    }
    return !g.winch.item;
  }

  /** Lands at a point and stays until `until`. */
  land(x: number, z: number, top: number, until: () => boolean, ticks = 1500): boolean {
    const c = this.g.copter;
    for (let i = 0; i < ticks && !this.over; i++) {
      if (until()) return true;
      this.cable(false);
      const d = Math.hypot(x - c.x, z - c.z);
      const down = d < 14 && Math.hypot(c.vx, c.vz) < 1;
      const y = down ? c.y - 14 : d > 45 ? this.cruise(x, z) : top + 60;
      const stick = d > 45 && c.y < y - 45 ? this.stick(c.x, y, c.z) : this.stick(x, y, z);
      if (down) stick.lift = clamp((-1.1 - c.vy) * 1.2);
      this.step(stick);
    }
    return until();
  }

  home(until: () => boolean): boolean {
    const p = this.g.island.helipads.find((h) => h.isBase)!;
    return this.land(p.x, p.z, p.top, until);
  }

  /** Home for fuel when the tank is getting low, after a toolbox when the copter is falling apart. */
  refuel(below = 45): void {
    const c = this.g.copter;
    const box = this.g.pickups
      .filter((p) => p.kind === 'tools' && p.state === 'waiting')
      .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
    if (c.damage > 55 && box && !this.g.winch.item) this.fetch(() => box, 10);
    if (this.g.copter.fuel < below && !this.over) this.home(() => this.g.copter.fuel > 95);
  }

  /** Brings everybody out who is waiting, a full cabin at a time. */
  rescue(at: (i: number) => Point, foot: number, cable = 80): void {
    const { g } = this;
    for (let guard = 0; guard < 30 && !this.over && g.rescued < g.rescueTarget; guard++) {
      const aboard = g.survivors.filter((s) => s.state === 'aboard').length;
      const left = g.survivors.map((s, i) => ({ s, i })).filter(({ s }) => s.state === 'waiting' || s.state === 'held');
      if (g.cabinFree <= 0 || !left.length || g.rescued + aboard >= g.rescueTarget) {
        const all = g.rescued + aboard;
        if (!this.home(() => g.rescued >= all && g.copter.fuel > 95)) return;
        continue;
      }
      this.refuel();
      const c = g.copter;
      left.sort((a, b) => Math.hypot(a.s.x - c.x, a.s.z - c.z) - Math.hypot(b.s.x - c.x, b.s.z - c.z));
      this.fetch(() => at(left[0].i), foot, cable);
    }
  }
}
