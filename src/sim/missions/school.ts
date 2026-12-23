import { BUOY } from '../constants';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import type { Medal } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';

/** Remake: the flying school. Short lessons, one thing at a time. */
export const SCHOOL = {
  /** Slalom: half the gap between the two buoys of a gate, and how high one may pass (px above the sea). */
  gateHalf: 62,
  gateHigh: 95,
  gatePoints: 200,
  /** Marks: a landing counts this close to the middle, once the copter has stood still for so long (ticks). */
  markRadius: 60,
  markStill: 24,
  markPoints: 1000,
  /** Glide: how far from the pad each try starts, and how high; ticks on the pad before the next. */
  glides: [430, 560, 690],
  glideHigh: 262,
  glideRest: 36,
  glideSpeed: 5.5,
  glidePoints: 1000,
} as const;

export interface GateSpot {
  x: number;
  z: number;
  /** Direction from one buoy to the other, radians. */
  angle: number;
}

/** Between the pairs of buoys, one gate after the other, low over the water. */
export class SlalomScript extends MissionScript {
  readonly gates: GateSpot[] = [];
  next = 0;
  private px: number;
  private pz: number;

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    this.px = g.copter.x;
    this.pz = g.copter.z;
    const spots = (g.level.gates ?? []).map(([t, out]) => {
      const [dx, dz] = isl.polar(t, 1);
      let r = isl.coastRadius(t);
      while (r < isl.playRadius * 0.85 && isl.terrainHeight(dx * r, dz * r) > -25) r += 8;
      return { x: dx * (r + out), z: dz * (r + out) };
    });
    spots.forEach((s, i) => {
      // Across the line from the gate before to the one after.
      const a = i ? spots[i - 1] : g.copter;
      const b = spots[i + 1] ?? s;
      const angle = Math.atan2(b.z - a.z, b.x - a.x) + Math.PI / 2;
      this.gates.push({ ...s, angle });
      for (const side of [-1, 1]) {
        const x = s.x + Math.cos(angle) * SCHOOL.gateHalf * side;
        const z = s.z + Math.sin(angle) * SCHOOL.gateHalf * side;
        isl.buoys.push({ x, z });
        // Already rung: here the bells are not the point.
        g.buoys.push({ x, z, anchorX: x, anchorZ: z, vx: 0, vz: 0, sway: 0, swayVel: 0, swayAxis: 0, bob: (i * 17 + side * 9 + 30) % BUOY.bobPeriodTicks, rung: true });
      }
    });
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    const c = g.copter;
    const gate = this.gates[this.next];
    if (gate && g.mission === 'running') {
      const ux = Math.cos(gate.angle);
      const uz = Math.sin(gate.angle);
      // Which side of the gate's line, before and after this tick.
      const side = (x: number, z: number) => (x - gate.x) * -uz + (z - gate.z) * ux;
      const a = side(this.px, this.pz);
      const b = side(c.x, c.z);
      const along = (c.x - gate.x) * ux + (c.z - gate.z) * uz;
      if (a < 0 !== b < 0 && Math.abs(along) < SCHOOL.gateHalf) {
        if (c.y < SCHOOL.gateHigh) {
          this.next++;
          events.push({ type: 'gate', index: this.next - 1, left: this.gates.length - this.next });
          g.addPoints(SCHOOL.gatePoints, gate.x, 30, gate.z, events);
        } else events.push({ type: 'tooHigh' });
      }
    }
    this.px = c.x;
    this.pz = c.z;
  }

  get done(): boolean {
    return this.next >= this.gates.length;
  }

  goals(): ScriptGoal[] {
    return [{ icon: 'gate', label: 'Gates', have: this.next, of: this.gates.length }];
  }

  target(): ScriptTarget | null {
    const gate = this.gates[this.next];
    return gate ? { x: gate.x, z: gate.z, label: `Gate ${this.next + 1}` } : null;
  }
}

/** Landing on three marks: the closer to the middle and the softer, the better. */
export class MarksScript extends MissionScript {
  readonly marks: { x: number; y: number; z: number; off: number }[] = [];
  next = 0;
  private still = 0;
  private hard = 0;

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    for (const [t, share] of g.level.marks ?? []) {
      // The flattest ground around the wanted spot, clear of trees and buildings.
      let best = { x: 0, y: 0, z: 0, bad: Infinity };
      for (let k = 0; k < 90; k++) {
        const a = k * 2.4;
        const d = 9 * Math.sqrt(k);
        const [x0, z0] = isl.polar(t, isl.coastRadius(t) * share);
        const x = x0 + Math.cos(a) * d * 1.6;
        const z = z0 + Math.sin(a) * d * 1.6;
        const h = [0, 1, 2, 3, 4, 5].map((i) => isl.terrainHeight(x + Math.cos(i) * 24, z + Math.sin(i) * 24));
        const tilt = Math.max(...h) - Math.min(...h);
        const crowd = isl.scenery.filter((s) => s.kind !== 'grass' && s.kind !== 'flower' && s.kind !== 'bush' && Math.hypot(s.x - x, s.z - z) < 62).length;
        const wall = isl.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(o.halfWidth, o.halfDepth) + 60);
        const bad = tilt + crowd * 40 + (wall ? 500 : 0) + (Math.min(...h) < 2 ? 500 : 0) + d * 0.02;
        if (bad < best.bad) best = { x, y: isl.terrainHeight(x, z), z, bad };
      }
      this.marks.push({ x: best.x, y: best.y, z: best.z, off: -1 });
    }
    const base = isl.helipads.find((p) => p.isBase)!;
    this.marks.push({ x: base.x, y: base.top, z: base.z, off: -1 });
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    const c = g.copter;
    const m = this.marks[this.next];
    if (!m || g.mission !== 'running') return;
    const landed = (c.contact === 'ground' || c.contact === 'pad') && !c.sliding;
    const off = Math.hypot(c.x - m.x, c.z - m.z);
    if (!landed) {
      this.hard = Math.max(0, -c.vy);
      this.still = 0;
      return;
    }
    if (off > SCHOOL.markRadius || ++this.still !== SCHOOL.markStill) return;
    m.off = off;
    this.next++;
    const points = Math.round(SCHOOL.markPoints * Math.max(0, 1 - off / SCHOOL.markRadius) * (this.hard > 2 ? 0.5 : 1));
    events.push({ type: 'marked', off, left: this.marks.length - this.next });
    g.addPoints(points, m.x, m.y + 30, m.z, events);
  }

  get done(): boolean {
    return this.next >= this.marks.length;
  }

  /** Average distance from the middle of the marks, px. */
  get average(): number {
    const hit = this.marks.filter((m) => m.off >= 0);
    return hit.length ? hit.reduce((s, m) => s + m.off, 0) / hit.length : SCHOOL.markRadius;
  }

  goals(): ScriptGoal[] {
    return [{ icon: 'pad', label: 'Landings', have: this.next, of: this.marks.length }];
  }

  target(): ScriptTarget | null {
    const m = this.marks[this.next];
    return m ? { x: m.x, z: m.z, label: this.next === this.marks.length - 1 ? 'Back to base' : `Mark ${this.next + 1}` } : null;
  }

  medal(): Medal {
    const { damageTaken } = this.g.stats;
    return this.average <= 11 && damageTaken < 5 ? 'gold' : this.average <= 24 && damageTaken < 20 ? 'silver' : 'bronze';
  }
}

/** Three descents with a stopped engine, each from further away. */
export class GlideScript extends MissionScript {
  round = 0;
  private rest = 0;
  private readonly offs: number[] = [];
  private readonly from: number;

  constructor(g: Game) {
    super(g);
    const base = g.island.start;
    // Over the sea, so no hill stands in the way.
    this.from = Math.atan2(base.z, base.x);
    this.launch();
  }

  /** Puts the copter up in the air with an empty tank, nose to the pad. */
  private launch(): void {
    const { g } = this;
    const c = g.copter;
    const base = g.island.start;
    const far = SCHOOL.glides[this.round];
    const a = this.from + [0, 0.5, -0.5][this.round];
    const heading = a + Math.PI;
    Object.assign(c, {
      x: base.x + Math.cos(a) * far, y: SCHOOL.glideHigh, z: base.z + Math.sin(a) * far, heading,
      vx: Math.cos(heading) * SCHOOL.glideSpeed, vy: 0, vz: Math.sin(heading) * SCHOOL.glideSpeed,
      pitch: 0, roll: 0, fuel: 0, contact: 'none', pad: -1, rotor: 1, autorotating: true,
    });
    c.groundY = g.island.surfaceAt(c.x, c.z).height;
    this.rest = 0;
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    const c = g.copter;
    if (g.mission !== 'running' || this.done) return;
    if (c.pad < 0) {
      if (this.rest === 0) c.fuel = 0;
      return;
    }
    // No fuel on the pad between two tries.
    c.fuel = 0;
    if (this.rest++ === 0) {
      const base = g.island.start;
      const off = Math.hypot(c.x - base.x, c.z - base.z);
      this.offs.push(off);
      events.push({ type: 'glided', left: SCHOOL.glides.length - 1 - this.round, off });
      g.addPoints(Math.round(SCHOOL.glidePoints * (1 - (0.5 * off) / 60)), c.x, c.y, c.z, events);
    }
    if (this.rest < SCHOOL.glideRest) return;
    this.round++;
    if (!this.done) {
      this.launch();
      events.push({ type: 'moved' });
    }
  }

  get done(): boolean {
    return this.round >= SCHOOL.glides.length;
  }

  goals(): ScriptGoal[] {
    return [{ icon: 'engine', label: 'Glides', have: Math.min(this.offs.length, SCHOOL.glides.length), of: SCHOOL.glides.length }];
  }

  target(): ScriptTarget | null {
    const base = this.g.island.start;
    return this.done ? null : { x: base.x, z: base.z, label: 'Glide to the pad' };
  }

  medal(): Medal {
    const { damageTaken } = this.g.stats;
    const off = this.offs.reduce((s, v) => s + v, 0) / Math.max(1, this.offs.length);
    return damageTaken < 1 && off <= 26 ? 'gold' : damageTaken < 12 ? 'silver' : 'bronze';
  }
}
