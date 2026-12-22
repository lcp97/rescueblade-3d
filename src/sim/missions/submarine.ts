import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { stripPosition } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';
import { Squid } from './squid';

/**
 * Bermuda Triangle, day 4 (Submarine.ls, Camera.ls, Avenger.ls, BlueMarlin.ls,
 * Squid.ls): the lost bombers of Flight 19 lie on the sea bed. The cable guy
 * takes their picture, with twelve shots on the film, and collects treasure;
 * a blue marlin would like to collect him.
 */
export const DIVE = {
  /** The surface, overhead. */
  surface: 330,
  film: 12,
  /** Camera.ls: hold the key for so long, with this much cable out; the shot counts this close to a plane. */
  hold: 10,
  cable: 50,
  reach: 200,
  /** Close enough for the paper: that plane is done. */
  good: 120,
  shotPoints: 100,
  planePoints: 1000,
  /** Shots of the same plane that are worth the full price. */
  paid: 2,
  /** Ticks between two shots. */
  wind: 25,
  /** BlueMarlin.ls: it goes for a cable guy this close, this fast, for this long. */
  marlin: { see: 300, cruise: 2.1, chase: 3.9, turn: 0.055, bite: 22, stamina: 260, sulk: 420, damage: 12 },
} as const;

export interface PlaneState {
  x: number;
  y: number;
  z: number;
  angle: number;
  shots: number;
  /** It has been in a good picture. */
  done: boolean;
}

export interface MarlinState {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Nose up or down, radians. */
  pitch: number;
  mode: 'swim' | 'chase' | 'sulk';
  age: number;
  phase: number;
}

export class SubmarineScript extends MissionScript {
  readonly planes: PlaneState[];
  readonly marlins: MarlinState[];
  readonly squid: Squid;
  film: number = DIVE.film;
  /** Shots taken in all, on however many films. */
  shots = 0;
  /** Ticks since the last shot (for the flash). */
  sinceShot = 999;
  private readonly total: number;

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    // Avenger sprites at stage x 669, 1000, 1415, 1800 and 2074; the rest of the ring is the squid's.
    this.planes = [669, 1000, 1415, 1800, 2074].map((stageX, i) => {
      const t = stripPosition(g.level, stageX);
      const [x, z] = isl.polar(t, isl.radius * [0.98, 1.4, 0.85, 1.5, 1.05][i]);
      isl.clear(x, z, 90);
      return { x, z, y: isl.terrainHeight(x, z), angle: i * 2.1 + 0.4, shots: 0, done: false };
    });
    const t = stripPosition(g.level, 3061);
    const [sx, sz] = isl.polar(t, isl.radius * 1.15);
    isl.clear(sx, sz, 120);
    this.squid = new Squid(sx, isl.terrainHeight(sx, sz), sz, 'pickups', g.pickups.length);
    for (let i = 0; i < 5; i++) g.pickups.push({ kind: 'treasure', x: sx, y: 0, z: sz, floating: false, state: 'held' });
    this.total = g.pickups.filter((p) => p.kind === 'treasure').length;
    this.marlins = [0, 1].map((i) => ({ x: 0, y: 150, z: 0, heading: 0, pitch: 0, mode: 'swim', age: 0, phase: i * Math.PI + 1 }));
    for (const m of this.marlins) [m.x, m.y, m.z] = this.lap(m);
    this.squid.drift(g);
  }

  /** Where a marlin on its rounds should be. */
  private lap(m: MarlinState): [number, number, number] {
    const r = this.g.island.radius * (1.1 + 0.28 * Math.sin(m.phase * 2.3));
    return [Math.cos(m.phase) * r, 120 + 45 * Math.sin(m.phase * 3.1), Math.sin(m.phase) * r];
  }

  drift(): void {
    this.squid.drift(this.g);
    for (const m of this.marlins) if (m.mode !== 'chase') this.swim(m);
  }

  private swim(m: MarlinState): void {
    m.phase += DIVE.marlin.cruise / (this.g.island.radius * 1.1);
    const [x, y, z] = this.lap(m);
    this.head(m, x, y, z, DIVE.marlin.cruise * (m.mode === 'sulk' ? 1.6 : 1.15));
  }

  /** Turns a marlin towards a point and swims on. */
  private head(m: MarlinState, x: number, y: number, z: number, speed: number): void {
    const flat = Math.hypot(x - m.x, z - m.z);
    const want = Math.atan2(z - m.z, x - m.x) - m.heading;
    m.heading += Math.max(-1, Math.min(1, Math.atan2(Math.sin(want), Math.cos(want)) * 3)) * DIVE.marlin.turn;
    const up = Math.max(-0.7, Math.min(0.7, Math.atan2(y - m.y, flat + 20)));
    m.pitch += (up - m.pitch) * 0.12;
    m.x += Math.cos(m.heading) * Math.cos(m.pitch) * speed;
    m.z += Math.sin(m.heading) * Math.cos(m.pitch) * speed;
    m.y = Math.max(this.g.island.terrainHeight(m.x, m.z) + 14, m.y + Math.sin(m.pitch) * speed);
  }

  step(_input: Controls, events: GameEvent[]): void {
    const { g } = this;
    this.squid.step(g, this.alive, events);
    this.camera(events);
    for (const m of this.marlins) this.hunt(m, events);
  }

  private camera(events: GameEvent[]): void {
    const { g } = this;
    const w = g.winch;
    this.sinceShot++;
    if (g.copter.pad >= 0 && this.film < DIVE.film) {
      this.film = DIVE.film;
      events.push({ type: 'newFilm' });
    }
    if (!this.alive || !w.lowering || w.length <= DIVE.cable || w.heldTicks !== DIVE.hold || this.sinceShot < DIVE.wind) return;
    if (this.film <= 0) {
      events.push({ type: 'noFilm' });
      return;
    }
    this.film--;
    this.shots++;
    this.sinceShot = 0;
    const near = this.planes.map((p) => ({ p, d: Math.hypot(p.x - w.x, p.y + 12 - w.y, p.z - w.z) })).sort((a, b) => a.d - b.d)[0];
    let points = 0;
    let good = false;
    if (near.d < DIVE.reach) {
      const k = 1 - near.d / DIVE.reach;
      near.p.shots++;
      points = Math.round(DIVE.shotPoints * k + (near.p.shots <= DIVE.paid ? DIVE.planePoints * k : 0));
      good = near.d < DIVE.good;
      if (good) near.p.done = true;
    }
    events.push({ type: 'photo', good, points, left: this.film, x: w.x, y: w.y, z: w.z });
    if (points) g.addPoints(points, w.x, w.y + 20, w.z, events);
  }

  private hunt(m: MarlinState, events: GameEvent[]): void {
    const { g } = this;
    const M = DIVE.marlin;
    const w = g.winch;
    m.age++;
    const out = this.alive && w.length > 25;
    const d = Math.hypot(w.x - m.x, w.y - m.y, w.z - m.z);
    if (m.mode === 'sulk') {
      if (m.age > M.sulk) m.mode = 'swim';
      return;
    }
    if (m.mode === 'swim') {
      if (!out || d > M.see) return;
      m.mode = 'chase';
      m.age = 0;
      events.push({ type: 'marlin', what: 'chase', x: m.x, y: m.y, z: m.z });
    }
    const give = () => {
      m.mode = 'sulk';
      m.age = 0;
      m.phase = Math.atan2(m.z, m.x) + 0.6;
    };
    if (!out || m.age > M.stamina) {
      give();
      return;
    }
    // Slow to start with, so that there is time to wind him in.
    this.head(m, w.x, w.y, w.z, M.cruise + (M.chase - M.cruise) * Math.min(1, m.age / 70));
    if (d > M.bite) return;
    give();
    this.hurt(M.damage);
    w.vx += Math.cos(m.heading) * 5;
    w.vz += Math.sin(m.heading) * 5;
    w.lowering = false;
    const it = w.item;
    // What he had in his hands goes down to the sea bed.
    if (it?.kind === 'pickup') {
      const p = g.pickups[it.index];
      p.state = 'waiting';
      p.y = g.island.terrainHeight(p.x, p.z);
    }
    if (it?.kind !== 'arm') w.item = null;
    events.push({ type: 'marlin', what: 'bite', x: w.x, y: w.y, z: w.z });
  }

  get treasures(): number {
    return this.g.pickups.filter((p) => p.kind === 'treasure' && p.state === 'delivered').length;
  }

  get treasureTarget(): number {
    return Math.min(this.total, 5);
  }

  get everyTreasure(): boolean {
    return this.treasures >= this.total;
  }

  private get photographed(): number {
    return this.planes.filter((p) => p.done).length;
  }

  get done(): boolean {
    return this.photographed === this.planes.length && this.treasures >= this.treasureTarget;
  }

  goals(): ScriptGoal[] {
    return [
      { icon: 'chest', label: 'Treasure', have: this.treasures, of: this.treasureTarget },
      { icon: 'camera', label: 'Planes photographed', have: this.photographed, of: this.planes.length },
      { icon: 'film', label: 'Shots left', have: this.film, of: DIVE.film },
    ];
  }

  target(): ScriptTarget | null {
    const { g } = this;
    const c = g.copter;
    const base = g.island.start;
    const list: ScriptTarget[] = [];
    const left = this.planes.filter((p) => !p.done);
    if (left.length && this.film === 0) list.push({ x: base.x, z: base.z, label: 'Base: new film' });
    else for (const p of left) list.push({ x: p.x, z: p.z, label: 'Wreck of Flight 19' });
    if (this.treasures < this.treasureTarget) {
      for (const p of g.pickups) if (p.kind === 'treasure' && (p.state === 'waiting' || p.state === 'held')) list.push({ x: p.x, z: p.z, label: 'Treasure' });
    }
    return list.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0] ?? null;
  }

  moving(): object[] {
    return [...this.marlins, ...this.squid.arms];
  }
}
