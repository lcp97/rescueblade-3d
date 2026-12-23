import { WINCH } from '../constants';
import type { Game, GameEvent } from '../game';

/**
 * Squid.ls and SquidArm.ls (Bermuda Triangle, days 3 and 4): five arms, each
 * wrapped round a survivor or a treasure. The cable guy grabs what an arm
 * holds, and the copter pulls until the arm lets go.
 */
export const SQUID = {
  arms: 5,
  /** Distance of the arms from the middle, and height of their tips above its foot. */
  spread: 74,
  high: 60,
  /** The arms wave by this much, px. */
  wave: 13,
  grab: 20,
  grabHeight: 26,
  /** Ticks of pulling that pluck something loose (pullCount), or a pull this hard at once (px of stretch). */
  pull: 55,
  stretch: 80,
  points: 500,
} as const;

export interface ArmState {
  /** Tip of the arm. */
  x: number;
  y: number;
  z: number;
  /** Which survivor or pickup it holds, or -1. */
  holds: number;
  pull: number;
  /** Ticks since it was robbed, or -1. */
  hurt: number;
}

export class Squid {
  readonly arms: ArmState[];
  private grab = 0;

  constructor(readonly x: number, readonly y: number, readonly z: number, private readonly what: 'survivors' | 'pickups', first: number) {
    this.arms = Array.from({ length: SQUID.arms }, (_, i) => ({ x, y, z, holds: first + i, pull: 0, hurt: -1 }));
  }

  private rest(i: number, tick: number): [number, number, number] {
    const a = (i / SQUID.arms) * Math.PI * 2 + 0.4;
    const t = tick * 0.045 + i * 1.7;
    const r = SQUID.spread + SQUID.wave * Math.sin(t * 0.8);
    return [this.x + Math.cos(a) * r, this.y + SQUID.high + (i % 2) * 16 + SQUID.wave * Math.sin(t), this.z + Math.sin(a) * r];
  }

  /** The arms wave, and what they hold goes with them. */
  drift(g: Game): void {
    const held = g.winch.item?.kind === 'arm' ? g.winch.item.index : -1;
    this.arms.forEach((arm, i) => {
      if (arm.hurt >= 0) arm.hurt++;
      const [x, y, z] = this.rest(i, g.tick);
      if (i !== held) {
        arm.x += (x - arm.x) * (g.tick ? 0.12 : 1);
        arm.y += (y - arm.y) * (g.tick ? 0.12 : 1);
        arm.z += (z - arm.z) * (g.tick ? 0.12 : 1);
      }
      this.carry(g, arm);
    });
  }

  private carry(g: Game, arm: ArmState): void {
    if (arm.holds < 0) return;
    const it = g[this.what][arm.holds];
    it.x = arm.x;
    it.y = arm.y - 14;
    it.z = arm.z;
  }

  step(g: Game, alive: boolean, events: GameEvent[]): void {
    const w = g.winch;
    const feet = w.y - WINCH.feet;
    if (w.item?.kind === 'arm') {
      const arm = this.arms[w.item.index];
      // The arm gives way a little while it is pulled.
      const [rx, ry, rz] = this.rest(w.item.index, g.tick);
      const a = g.anchorCable(arm.x, arm.y - 2, arm.z);
      if (a.over > 0) {
        arm.pull++;
        const give = Math.min(1.2, a.over * 0.05);
        const d = Math.hypot(a.dx, a.over, a.dz) || 1;
        arm.x += (a.dx / d) * give;
        arm.z += (a.dz / d) * give;
        arm.y += a.up * give;
      }
      const far = Math.hypot(arm.x - rx, arm.y - ry, arm.z - rz);
      if (far > 45) {
        arm.x = rx + ((arm.x - rx) * 45) / far;
        arm.y = ry + ((arm.y - ry) * 45) / far;
        arm.z = rz + ((arm.z - rz) * 45) / far;
      }
      this.carry(g, arm);
      if (arm.pull < SQUID.pull && a.over < SQUID.stretch) return;
      const index = arm.holds;
      arm.holds = -1;
      arm.hurt = 0;
      const it = g[this.what][index];
      it.state = 'cable';
      w.item = { kind: this.what === 'survivors' ? 'survivor' : 'pickup', index };
      events.push({ type: 'squid', what: 'free', x: arm.x, y: arm.y, z: arm.z });
      if (g.mission === 'running') g.addPoints(SQUID.points, arm.x, arm.y + 20, arm.z, events);
      return;
    }
    if (!alive || w.item || w.length < WINCH.grabMinLength || (this.what === 'survivors' && g.cabinFree <= 0)) return;
    const i = this.arms.findIndex((arm) => arm.holds >= 0 && Math.hypot(arm.x - w.x, arm.z - w.z) < SQUID.grab && Math.abs(feet - arm.y) < SQUID.grabHeight);
    this.grab = i >= 0 ? this.grab + 1 : 0;
    if (this.grab < 4) return;
    this.grab = 0;
    this.arms[i].pull = 0;
    w.item = { kind: 'arm', index: i };
    events.push({ type: 'squid', what: 'hook', x: this.arms[i].x, y: this.arms[i].y, z: this.arms[i].z });
  }
}
