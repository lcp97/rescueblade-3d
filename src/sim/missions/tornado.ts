import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { rng } from '../island';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';

/**
 * Bermuda Triangle, day 1 (Tornado.ls, TornadoDebris.ls, TornadoPickups.ls):
 * a tornado stands over the resort with its guests in the air around it. The
 * original scrolls past the funnel; here everything circles it, and the wind
 * carries the copter along at the pace of the guests, so matching them is a
 * matter of going with it, while the heavier junk comes round faster.
 */
export const TORNADO = {
  /** Survivor sprites in the original's score. */
  guests: 10,
  /** The funnel wanders this far from the middle of the island, on a slow loop. */
  wander: 90,
  /** Half its width at the ground and at `top`, px. */
  foot: 20,
  wide: 175,
  top: 460,
  /** Speed of the air (px/tick) at its strongest, and how far out that is. */
  wind: 1.5,
  peak: 210,
  /** No wind past this. */
  reach: 640,
  /** Share of the copter's damping: what push keeps it at the speed of the air. */
  carry: 0.053,
  inward: 0.018,
  /** Inside the funnel: thrown up and about, and scraped by sand. */
  coreDamage: 0.28,
  coreLift: 0.35,
  /** TornadoDebris.ls: damage is a quarter of its width; so long before the same piece hits again. */
  debrisDamage: 0.25,
  debrisAgain: 70,
  debrisKick: 2.4,
} as const;

export type DebrisKind = 'umbrella' | 'lounger' | 'crate' | 'palm' | 'table' | 'surfboard' | 'sign' | 'cow' | 'boat';
/** Half the size of each, px (the original's sprites are 16 to 64 px wide). */
export const DEBRIS_SIZE: Record<DebrisKind, number> = { umbrella: 15, lounger: 14, crate: 9, palm: 26, table: 11, surfboard: 14, sign: 12, cow: 15, boat: 24 };
const KINDS: DebrisKind[] = ['umbrella', 'lounger', 'crate', 'palm', 'table', 'surfboard', 'sign', 'cow', 'boat', 'umbrella', 'crate', 'lounger', 'table', 'palm', 'surfboard'];

export interface DebrisState {
  kind: DebrisKind;
  x: number;
  y: number;
  z: number;
  /** Its spin, degrees. */
  angle: number;
  roll: number;
  /** Orbit: radius it swings about, how far, height, phase and speed (px/tick). */
  r: number;
  swing: number;
  h: number;
  phase: number;
  speed: number;
  turn: number;
  cooldown: number;
}

interface Orbit {
  r: number;
  h: number;
  a: number;
  phase: number;
}

export class TornadoScript extends MissionScript {
  readonly debris: DebrisState[];
  /** Foot of the funnel. */
  readonly eye = { x: 0, y: 0, z: 0 };
  private readonly guests: Orbit[] = [];
  private readonly things: Orbit[] = [];
  /** The copter is inside the funnel this tick. */
  inside = false;

  constructor(g: Game) {
    super(g);
    const rand = rng(615);
    const turn = Math.PI * 2;
    const n = TORNADO.guests;
    for (let i = 0; i < n; i++) {
      this.guests.push({ r: 215 + ((i * 97) % 200), h: 105 + ((i * 59) % 110), a: (i / n) * turn, phase: rand() * turn });
      g.survivors.push({ x: 0, y: 0, z: 0, raft: false, air: true, state: 'waiting', grab: 0 });
    }
    // Two fuel cans, two toolboxes and a chest go round further out.
    (['fuel', 'tools', 'treasure', 'fuel', 'tools'] as const).forEach((kind, i) => {
      this.things.push({ r: 330 + (i % 3) * 50, h: 120 + (i % 2) * 60, a: (i / 5) * turn + 0.4, phase: rand() * turn });
      g.pickups.push({ kind, x: 0, y: 0, z: 0, floating: false, state: 'waiting' });
    });
    this.debris = KINDS.map((kind, i) => ({
      kind, x: 0, y: 0, z: 0, angle: rand() * 360, roll: rand() * 360,
      r: 130 + (i / KINDS.length) * 320, swing: 40 + rand() * 70, h: 70 + rand() * 170,
      phase: rand() * turn, speed: 3.1 + rand() * 1.7, turn: 3 + rand() * 6, cooldown: 0,
    }));
    this.place();
  }

  /** Speed of the air at this distance from the funnel, px/tick. */
  static windAt(d: number): number {
    const T = TORNADO;
    if (d >= T.reach) return 0;
    const k = d < T.peak ? 0.35 + 0.65 * (d / T.peak) : 1 - ((d - T.peak) / (T.reach - T.peak)) ** 2;
    return T.wind * k;
  }

  /** Half the width of the funnel at height y. */
  static widthAt(y: number): number {
    const T = TORNADO;
    return T.foot + (T.wide - T.foot) * Math.min(1, Math.max(0, y / T.top)) ** 1.5;
  }

  /** Where the funnel's middle is at height y: it leans and sways (Tornado.ls: 80 * cos(skew + 60 * i)). */
  axisAt(y: number, tick = this.g.tick): [number, number] {
    const k = Math.min(1.2, Math.max(0, y / TORNADO.top));
    const t = tick / 30;
    return [this.eye.x + k * 60 * Math.cos(t * 0.7 + k * 3.4), this.eye.z + k * 60 * Math.sin(t * 0.55 + k * 3.1)];
  }

  private place(): void {
    const { g } = this;
    const t = g.tick;
    const { eye } = this;
    eye.x = Math.cos(t * 0.0021) * TORNADO.wander;
    eye.z = Math.sin(t * 0.0033) * TORNADO.wander;
    eye.y = g.island.terrainHeight(eye.x, eye.z);
    const ride = (o: Orbit, s: { x: number; y: number; z: number }) => {
      o.a += TornadoScript.windAt(o.r) / o.r;
      s.x = eye.x + Math.cos(o.a) * o.r;
      s.z = eye.z + Math.sin(o.a) * o.r;
      // TornadoPickups.ls: they bob by 30 px.
      s.y = Math.max(g.island.terrainHeight(s.x, s.z) + 45, o.h + 18 * Math.sin(t * 0.03 + o.phase));
    };
    this.guests.forEach((o, i) => g.survivors[i].state === 'waiting' && ride(o, g.survivors[i]));
    this.things.forEach((o, i) => g.pickups[i].state === 'waiting' && ride(o, g.pickups[i]));
    for (const d of this.debris) {
      const r = d.r + d.swing * Math.sin(t * 0.011 + d.phase);
      d.phase += d.speed / Math.max(120, r);
      d.x = eye.x + Math.cos(d.phase) * r;
      d.z = eye.z + Math.sin(d.phase) * r;
      d.y = Math.max(g.island.terrainHeight(d.x, d.z) + DEBRIS_SIZE[d.kind] + 8, d.h + 40 * Math.sin(t * 0.017 + d.phase * 0.5));
      d.angle = (d.angle + d.turn) % 360;
      d.roll = (d.roll + d.turn * 0.7) % 360;
      if (d.cooldown > 0) d.cooldown--;
    }
  }

  drift(): void {
    this.place();
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g, eye } = this;
    const c = g.copter;
    const w = g.winch;
    const T = TORNADO;
    this.inside = false;
    if (c.damage >= 100) return;
    /** The wind on something at (x, z): along the circle and a little inwards. */
    const blow = (o: { x: number; z: number; vx: number; vz: number }, share: number) => {
      const dx = o.x - eye.x;
      const dz = o.z - eye.z;
      const d = Math.hypot(dx, dz) || 1;
      const v = TornadoScript.windAt(d);
      o.vx += ((-dz / d) * v * T.carry - (dx / d) * v * T.inward) * share;
      o.vz += ((dx / d) * v * T.carry - (dz / d) * v * T.inward) * share;
    };
    if (c.contact === 'none') {
      blow(c, 1);
      const [ax, az] = this.axisAt(c.y);
      const d = Math.hypot(c.x - ax, c.z - az);
      if (d < TornadoScript.widthAt(c.y) + 14) {
        this.inside = true;
        this.hurt(T.coreDamage);
        c.vy += T.coreLift * (0.6 + 0.6 * Math.sin(g.tick * 0.37));
        c.heading += 0.05;
        // Flung out along the circle.
        c.vx += (((c.x - ax) - (c.z - az)) / (d || 1)) * 0.3;
        c.vz += (((c.z - az) + (c.x - ax)) / (d || 1)) * 0.3;
        if (g.tick % 12 === 0) events.push({ type: 'hit' });
      }
    }
    if (w.touching === 'air' && w.length > 0) blow(w, 0.35);
    for (const [index, d] of this.debris.entries()) {
      if (d.cooldown > 0) continue;
      const size = DEBRIS_SIZE[d.kind];
      if (Math.hypot(d.x - c.x, d.z - c.z) > size + 22 || Math.abs(d.y - c.y) > size + 12) continue;
      d.cooldown = T.debrisAgain;
      // Yvel +/- 5, rotVel +/- 8, the copter's Yvel +/- 2.
      this.hurt(size * 2 * T.debrisDamage);
      const out = Math.hypot(c.x - d.x, c.z - d.z) || 1;
      c.vx += ((c.x - d.x) / out) * T.debrisKick;
      c.vz += ((c.z - d.z) / out) * T.debrisKick;
      c.vy += c.y > d.y ? 1.6 : -1.6;
      d.h = Math.min(250, Math.max(70, d.h + (d.y > c.y ? 45 : -45)));
      d.turn = -d.turn;
      events.push({ type: 'debrisHit', index, x: d.x, y: d.y, z: d.z });
    }
  }

  get done(): boolean {
    return this.g.rescued >= this.g.rescueTarget;
  }

  goals(): ScriptGoal[] {
    return [];
  }

  target(): ScriptTarget | null {
    return this.g.rescueTargetPoint('Guest');
  }

  moving(): object[] {
    return [this.eye, ...this.debris];
  }
}

