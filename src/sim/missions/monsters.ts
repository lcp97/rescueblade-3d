import { WINCH } from '../constants';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import type { Drop } from '../hose';
import type { Obstacle } from '../island';
import { stripPosition } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';
import { NutTarget, nutHits, restock } from './nuts';
import { Squid } from './squid';

/**
 * Bermuda Triangle, day 3 (Bodzilla.ls, FireBall.ls, Squid.ls, Catamaran.ls,
 * Liner.ls): two ships burn, a giant squid holds five swimmers, and four
 * Bodzillas breathe fire. Water in the mouth chokes them, coconuts knock them
 * on the head, and a few of either send them back under.
 */
export const BODZILLA = {
  /** Height of the mouth above the sea at scale 1, and of the top of the head. */
  mouth: 112,
  head: 131,
  /** How far the head stands in front of its feet, at scale 1. */
  neck: 34,
  /** It takes notice of a copter this close, px. */
  range: 340,
  /** Ticks (at scale 1) between two breaths; a breath in, and out again. */
  wait: 150,
  inhale: 40,
  exhale: 30,
  /** Turns towards the copter by this much of the way each tick. */
  turn: 0.03,
  /** A drop this close to the head (at scale 1) goes down the wrong way; it chokes for so long (at scale 1). */
  gulp: 46,
  gargle: 70,
  /** The cable guy this close to the mouth (at scale 1) is snapped up: mouth open, then shut; pull him out. */
  bite: 44,
  open: 34,
  pull: 45,
  biteDamage: 8,
  /** Sinks by this much (at scale 1) for each coconut and each choke. */
  bonk: 24,
  choke: 27,
  bonkRadius: 40,
  points: 2000,
  /** FireBall.ls: 3 px a tick to begin with, 0.2 more each tick, up to 5.5. */
  ball: { speed: 3, accel: 0.2, max: 5.5, life: 110, damage: 10, kick: 3, reach: 30 },
} as const;

export type BodzillaMode = 'stand' | 'inhale' | 'exhale' | 'gargle' | 'open' | 'shut' | 'gone';

export interface BodzillaState {
  x: number;
  z: number;
  scale: number;
  /** Where it looks, radians. */
  heading: number;
  mode: BodzillaMode;
  /** Ticks in this mode. */
  age: number;
  wait: number;
  /** How far it has gone down, and where it is going. */
  sunk: number;
  sink: number;
  pull: number;
}

export interface FireballState {
  state: 'idle' | 'fly';
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  speed: number;
  age: number;
}

/** A pleasure boat on fire, broadside to the coast. */
export interface ShipSpot {
  kind: 'liner' | 'catamaran';
  x: number;
  z: number;
  angle: number;
  deck: number;
}

export class MonsterScript extends MissionScript {
  readonly bodzillas: BodzillaState[] = [];
  readonly balls: FireballState[] = [];
  readonly ships: ShipSpot[] = [];
  readonly squid: Squid;
  private readonly sacks: { x: number; y: number; z: number }[];

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    const out = (stageX: number, extra: number): { x: number; z: number; t: number } => {
      const t = stripPosition(g.level, stageX);
      const [dx, dz] = isl.polar(t, 1);
      let r = isl.coastRadius(t);
      while (r < isl.playRadius && isl.terrainHeight(dx * r, dz * r) > -35) r += 10;
      r = Math.min(r + extra, isl.playRadius * 0.86);
      return { x: dx * r, z: dz * r, t };
    };
    this.ship('catamaran', out(1747, 120), 50, 24, 20, [[18, -7], [30, 6], [42, -2]], [-30]);
    this.ship('liner', out(2923, 190), 150, 27, 38, [[-36, 13], [-12, -14], [14, 13], [38, -13]], [-122, 122]);
    for (const [stageX, scale, extra] of [[4242, 1, 200], [2732, 0.8, 430], [3554, 0.45, 60], [1880, 0.55, 380]] as const) {
      const p = out(stageX, extra);
      this.bodzillas.push({ x: p.x, z: p.z, scale, heading: Math.atan2(-p.z, -p.x), mode: 'stand', age: 0, wait: 0, sunk: 0, sink: 0, pull: 0 });
      this.balls.push({ state: 'idle', x: p.x, y: -500, z: p.z, dx: 1, dy: 0, dz: 0, speed: 0, age: 0 });
    }
    const s = out(3390, 230);
    this.squid = new Squid(s.x, 0, s.z, 'survivors', g.survivors.length);
    for (let i = 0; i < 5; i++) g.survivors.push({ x: s.x, y: 0, z: s.z, raft: false, air: true, state: 'held', grab: 0 });
    this.sacks = g.pickups.filter((p) => p.kind === 'coconuts').map(({ x, y, z }) => ({ x, y, z }));
    this.squid.drift(g);
  }

  private ship(kind: ShipSpot['kind'], at: { x: number; z: number; t: number }, halfWidth: number, halfDepth: number, deck: number, people: [number, number][], fires: number[]): void {
    const { g } = this;
    const angle = g.island.tangentAngle(at.t);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const point = (along: number, across: number) => ({ x: at.x + along * c - across * s, z: at.z + along * s + across * c });
    const box = (kindOf: Obstacle['kind'], along: number, hw: number, hd: number, base: number, top: number) =>
      g.island.obstacles.push({ kind: kindOf, ...point(along, 0), halfWidth: hw, halfDepth: hd, angle, base, top });
    box(kind, 0, halfWidth, halfDepth, -30, deck);
    // The liner's funnel stands aft of the open deck, the bridge ahead of it.
    if (kind === 'liner') {
      box('shipPart', 78, 17, 20, deck, deck + 26);
      box('shipPart', -76, 15, 17, deck, deck + 30);
    }
    this.ships.push({ kind, x: at.x, z: at.z, angle, deck });
    for (const [along, across] of people) g.survivors.push({ ...point(along, across), y: deck, raft: false, roof: true, state: 'waiting', grab: 0 });
    for (const along of fires) g.fires.push({ ...point(along, 0), y: deck, bare: true, height: 183, vel: 0, hits: 0, state: 'burning' });
  }

  /** Where the mouth is now. */
  mouth(b: BodzillaState): [number, number, number] {
    const B = BODZILLA;
    return [b.x + Math.cos(b.heading) * B.neck * b.scale, B.mouth * b.scale - b.sunk, b.z + Math.sin(b.heading) * B.neck * b.scale];
  }

  drift(events: GameEvent[]): void {
    const { g } = this;
    this.squid.drift(g);
    this.bodzillas.forEach((b, i) => {
      if (b.mode === 'gone') {
        b.sunk = Math.min(BODZILLA.head * b.scale + 60, b.sunk + 1.6);
        return;
      }
      b.sunk += Math.max(-1, Math.min(2.4, b.sink - b.sunk));
      if (b.sunk < BODZILLA.head * b.scale * 0.93) return;
      b.mode = 'gone';
      b.age = 0;
      const [x, , z] = this.mouth(b);
      events.push({ type: 'monster', what: 'gone', index: i, x, y: 10, z, scale: b.scale });
      if (g.winch.item?.kind === 'mouth' && g.winch.item.index === i) g.winch.item = null;
      if (g.mission === 'running') g.addPoints(Math.round(BODZILLA.points * b.scale), x, 40, z, events);
    });
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    this.squid.step(g, this.alive, events);
    this.bodzillas.forEach((b, i) => this.stepBodzilla(b, i, events));
    this.balls.forEach((f) => this.stepBall(f, events));
    restock(g, this.sacks, this.bodzillas.some((b) => b.mode !== 'gone'));
  }

  private stepBodzilla(b: BodzillaState, index: number, events: GameEvent[]): void {
    if (b.mode === 'gone') return;
    const { g } = this;
    const B = BODZILLA;
    const c = g.copter;
    const w = g.winch;
    b.age++;
    const say = (what: Extract<GameEvent, { type: 'monster' }>['what']) => {
      const [x, y, z] = this.mouth(b);
      events.push({ type: 'monster', what, index, x, y, z, scale: b.scale });
    };
    const to = (mode: BodzillaMode) => {
      b.mode = mode;
      b.age = 0;
    };
    const d = Math.hypot(c.x - b.x, c.z - b.z);
    const near = this.alive && d < B.range;
    const [mx, my, mz] = this.mouth(b);
    if (near && b.mode !== 'shut' && b.mode !== 'gargle') {
      const want = Math.atan2(c.z - b.z, c.x - b.x) - b.heading;
      b.heading += Math.atan2(Math.sin(want), Math.cos(want)) * B.turn;
    }
    // Solid: the copter bounces off its shoulders.
    const wide = 36 * b.scale + 22;
    if (d < wide && c.y - 14 < B.head * b.scale - b.sunk) {
      const push = 0.5 + (wide - d) * 0.05;
      c.vx += ((c.x - b.x) / (d || 1)) * push;
      c.vz += ((c.z - b.z) / (d || 1)) * push;
      if (g.tick % 15 === 0) {
        this.hurt(3);
        events.push({ type: 'hit' });
      }
    }

    // Coconuts on the head.
    if (nutHits(g, mx, my + 14 * b.scale, mz, B.bonkRadius * b.scale + 9) > 0) {
      b.sink += B.bonk * b.scale;
      say('bonk');
      if (b.mode === 'inhale') to('stand');
      b.wait = 0;
    }
    // Water in the mouth.
    if (b.mode !== 'gargle' && b.mode !== 'shut') {
      if (g.hose.drops.some((q) => q.active && !q.nut && this.inMouth(b, q))) {
        to('gargle');
        b.sink += B.choke * b.scale;
        say('gargle');
        return;
      }
    }

    switch (b.mode) {
      case 'stand': {
        // The cable guy dangles in front of its nose.
        const guy = this.alive && w.length > 20 && !w.item && Math.hypot(w.x - mx, w.y - my, w.z - mz) < B.bite * b.scale + 10;
        if (guy) {
          to('open');
          say('open');
        } else if (near && ++b.wait > B.wait * (0.5 + 0.5 * b.scale)) {
          b.wait = 0;
          to('inhale');
          say('inhale');
        }
        break;
      }
      case 'inhale':
        if (b.age >= B.inhale) {
          to('exhale');
          say('fire');
          this.shoot(this.balls[index], mx, my, mz);
        }
        break;
      case 'exhale':
        if (b.age >= B.exhale) to('stand');
        break;
      case 'gargle':
        if (b.age >= 30 + B.gargle * b.scale) {
          b.wait = 0;
          to('stand');
        }
        break;
      case 'open':
        if (b.age < B.open) break;
        if (this.alive && !w.item && w.length > 20 && Math.hypot(w.x - mx, w.y - my, w.z - mz) < B.bite * b.scale + 14) {
          w.item = { kind: 'mouth', index };
          b.pull = 0;
          to('shut');
          say('shut');
          this.hurt(B.biteDamage);
        } else to('stand');
        break;
      case 'shut': {
        // Holds on to him until he is pulled out.
        if (w.item?.kind !== 'mouth' || w.item.index !== index) {
          to('stand');
          break;
        }
        const a = g.anchorCable(mx, my - WINCH.feet, mz);
        if (a.over > 0) b.pull++;
        if (b.pull > B.pull) {
          w.item = null;
          w.vy = 2;
          b.wait = 0;
          to('stand');
          say('spit');
        }
        break;
      }
      default:
        break;
    }
  }

  /** A falling drop goes past its mouth this tick. */
  private inMouth(b: BodzillaState, q: Drop): boolean {
    const [x, y, z] = this.mouth(b);
    const r = BODZILLA.gulp * b.scale + 6;
    return Math.hypot(q.x - x, q.z - z) < r && q.y < y + r && q.y - q.vy > y - r;
  }

  wantsWater(q: Drop): boolean {
    return this.bodzillas.some((b) => b.mode !== 'gone' && this.inMouth(b, q));
  }

  private shoot(f: FireballState, x: number, y: number, z: number): void {
    const c = this.g.copter;
    const n = Math.hypot(c.x - x, c.y - y, c.z - z) || 1;
    Object.assign(f, { state: 'fly', x, y, z, dx: (c.x - x) / n, dy: (c.y - y) / n, dz: (c.z - z) / n, speed: BODZILLA.ball.speed, age: 0 });
  }

  private stepBall(f: FireballState, events: GameEvent[]): void {
    if (f.state !== 'fly') return;
    const { g } = this;
    const c = g.copter;
    const B = BODZILLA.ball;
    f.speed = Math.min(B.max, f.speed + B.accel);
    f.x += f.dx * f.speed;
    f.y += f.dy * f.speed;
    f.z += f.dz * f.speed;
    if (Math.hypot(c.x - f.x, c.y - f.y, c.z - f.z) < B.reach && c.damage < 100) {
      f.state = 'idle';
      this.hurt(B.damage);
      c.vy += B.kick;
      events.push({ type: 'shotHit', by: 'fire', damage: B.damage, x: f.x, y: f.y, z: f.z });
    } else if (++f.age > B.life || f.y < g.island.surfaceAt(f.x, f.z).height) f.state = 'idle';
  }

  nutTargets(): NutTarget[] {
    return this.bodzillas
      .filter((b) => b.mode !== 'gone')
      .map((b) => {
        const [x, y, z] = this.mouth(b);
        return { x, y: y + 14 * b.scale, z, vx: 0, vz: 0 };
      });
  }

  /** How many Bodzillas were sent back under. */
  get beaten(): number {
    return this.bodzillas.filter((b) => b.mode === 'gone').length;
  }

  private get firesOut(): number {
    return this.g.fires.filter((f) => f.state !== 'burning').length;
  }

  get done(): boolean {
    return this.g.rescued >= this.g.rescueTarget && this.firesOut === this.g.fires.length;
  }

  goals(): ScriptGoal[] {
    return [
      { icon: 'fire', label: 'Ship fires out', have: this.firesOut, of: this.g.fires.length },
      { icon: 'monster', label: 'Bodzillas (bonus)', have: this.beaten, of: this.bodzillas.length },
    ];
  }

  target(): ScriptTarget | null {
    const { g } = this;
    const c = g.copter;
    const who = g.rescueTargetPoint('Survivor');
    if (who?.label === 'Back to base') return who;
    const list: ScriptTarget[] = who ? [who] : [];
    for (const f of g.fires) if (f.state === 'burning') list.push({ x: f.x, z: f.z, label: 'Ship on fire' });
    return list.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0] ?? null;
  }

  moving(): object[] {
    return [...this.bodzillas, ...this.balls, ...this.squid.arms];
  }
}
