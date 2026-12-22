import { WINCH } from '../constants';
import type { Controls } from '../copter';
import type { Game, GameEvent } from '../game';
import { stripPosition } from '../level';
import { MissionScript, ScriptGoal, ScriptTarget } from '../script';
import { NutTarget, nutHits, restock } from './nuts';

/**
 * Bermuda Triangle, day 2 (UFO.ls, UFOGun.ls, LaserBlast.ls, MotherShip.ls,
 * Gray.ls): two mother ships hold guests in their beams while a small UFO
 * hunts the copter. Seven coconuts crack its dome, and then the cable guy can
 * abduct the alien.
 */
export const ALIENS = {
  /** Mother ship: height of its belly, reach of the beam, what it does to the man in it per tick. */
  shipHigh: 256,
  beam: 36,
  /** Remake: as strong as the original's only close to the hull; lower down it leaves him all but weightless. */
  beamLift: 0.62,
  beamFloat: 0.36,
  beamClose: 44,
  beamPull: 0.012,
  shipPoints: 1000,
  /** Guests hang this far under the belly. */
  hang: [134, 157, 180],
  /** UFO.ls: springs, damping and top speed. */
  side: 215,
  high: 128,
  spring: 0.0016,
  lift: 0.005,
  damp: 0.95,
  damp2: 0.96,
  fast: 6.5,
  /** Coconuts to crack the dome (donkCount > 6) and how near they must hit. */
  dome: 7,
  hitRadius: 30,
  /** Shot out of the sky it limps away, this fast, at this height. */
  limp: 2.6,
  limpHigh: 92,
  hook: 24,
  alienPoints: 2500,
  domePoints: 500,
  /** UFOGun.ls: ticks between two charges, charge a tick (fires at 100), and the bolt. */
  wait: 110,
  charge: 2,
  range: 420,
  /** Remake: it comes in raids of so many ticks and keeps its distance in between, unless someone is throwing coconuts. */
  raid: 480,
  every: 1300,
  away: 560,
  bolt: 6.5,
  boltLife: 95,
  boltDamage: 9,
  boltKick: 2.5,
} as const;

export interface UfoState {
  /** Hunting the copter, limping away with a cracked dome, or drifting off with nobody in it. */
  state: 'hunt' | 'broken' | 'empty' | 'gone';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Lean into its way, degrees. */
  tilt: number;
  donks: number;
  /** Ticks since the last coconut. */
  shaken: number;
  /** Charge of the gun, 0 to 100. */
  charge: number;
  wait: number;
  age: number;
}

export interface BoltState {
  state: 'idle' | 'fly';
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  age: number;
}

export interface MotherShipState {
  x: number;
  y: number;
  z: number;
  /** Someone of ours is in its beam this tick. */
  beaming: boolean;
  touched: boolean;
}

export class AlienScript extends MissionScript {
  readonly ships: MotherShipState[];
  readonly ufo: UfoState;
  readonly bolt: BoltState = { state: 'idle', x: 0, y: -500, z: 0, dx: 1, dy: 0, dz: 0, age: 0 };
  /** The alien on the cable, then aboard. */
  alien: 'seat' | 'cable' | 'aboard' = 'seat';
  private seen = false;
  private readonly sacks: { x: number; y: number; z: number }[];

  constructor(g: Game) {
    super(g);
    const isl = g.island;
    this.ships = [666, -666].map((stageX) => {
      const t = stripPosition(g.level, stageX);
      const [x, z] = isl.polar(t, isl.coastRadius(t) + 130);
      return { x, y: ALIENS.shipHigh, z, beaming: false, touched: false };
    });
    this.ships.forEach((s, k) => {
      ALIENS.hang.forEach((_, i) => g.survivors.push({ x: s.x, y: 0, z: s.z, raft: false, air: true, state: 'waiting', grab: 0, seat: k * 3 + i }));
    });
    const [ux, uz] = isl.polar(isl.baseTile + 0.5 + isl.count / 2, isl.radius * 0.9);
    this.ufo = { state: 'hunt', x: ux, y: 200, z: uz, vx: 0, vy: 0, vz: 0, tilt: 0, donks: 0, shaken: 999, charge: 0, wait: -120, age: 0 };
    this.sacks = g.pickups.filter((p) => p.kind === 'coconuts').map(({ x, y, z }) => ({ x, y, z }));
    this.drift();
  }

  drift(): void {
    const { g } = this;
    const t = g.tick;
    this.ships.forEach((s, k) => {
      s.y = ALIENS.shipHigh + 10 * Math.cos((t * 4 * Math.PI) / 180 / 2 + k);
      s.beaming = false;
    });
    for (const v of g.survivors) {
      if (v.state !== 'waiting' || v.seat === undefined) continue;
      const s = this.ships[Math.floor(v.seat / 3)];
      const a = t * 0.02 + v.seat * 2.1;
      v.x = s.x + Math.cos(a) * 9;
      v.z = s.z + Math.sin(a) * 9;
      v.y = s.y - ALIENS.hang[v.seat % 3] + 5 * Math.sin(t * 0.05 + v.seat);
    }
  }

  step(_input: Controls, events: GameEvent[]): void {
    this.stepShips(events);
    this.stepUfo(events);
    this.stepBolt(events);
    restock(this.g, this.sacks, this.ufo.state === 'hunt');
  }

  /** The beam lifts the man on the cable; touching the hull is worth 1000, once (MotherShip.ls). */
  private stepShips(events: GameEvent[]): void {
    const { g } = this;
    const w = g.winch;
    const c = g.copter;
    for (const s of this.ships) {
      if (w.length > 0 && w.y < s.y && Math.hypot(w.x - s.x, w.z - s.z) < ALIENS.beam) {
        s.beaming = true;
        w.vy += s.y - w.y < ALIENS.beamClose ? ALIENS.beamLift : ALIENS.beamFloat;
        w.vx += (s.x - w.x) * ALIENS.beamPull;
        w.vz += (s.z - w.z) * ALIENS.beamPull;
        if (s.y - w.y < 26 && !s.touched) {
          s.touched = true;
          events.push({ type: 'abducted', x: s.x, y: s.y, z: s.z });
          if (g.mission === 'running') g.addPoints(ALIENS.shipPoints, s.x, s.y, s.z, events);
        }
      }
      // The hull is solid.
      const d = Math.hypot(c.x - s.x, c.z - s.z);
      if (d < 98 && Math.abs(c.y - s.y - 12) < 30) {
        const up = c.y > s.y + 12;
        const k = d > 80 ? (98 - d) * 0.05 : 0;
        c.vx += ((c.x - s.x) / (d || 1)) * (0.4 + k);
        c.vz += ((c.z - s.z) / (d || 1)) * (0.4 + k);
        c.vy = up ? Math.max(c.vy, 1) : Math.min(c.vy, -1);
        if (g.tick % 15 === 0) {
          this.hurt(3);
          events.push({ type: 'hit' });
        }
      }
    }
  }

  /** It is attacking. */
  private get bold(): boolean {
    return this.g.hose.nuts > 0 || this.ufo.age % ALIENS.every > ALIENS.every - ALIENS.raid;
  }

  private stepUfo(events: GameEvent[]): void {
    const { g } = this;
    const u = this.ufo;
    const c = g.copter;
    const w = g.winch;
    const A = ALIENS;
    if (u.state === 'gone') return;
    u.age++;
    u.shaken++;
    const ground = Math.max(0, g.island.terrainHeight(u.x, u.z));
    if (u.state === 'hunt') {
      // To the side of the copter it is already on, and a little ahead (UFO.ls: 240 px to its right).
      const dx = u.x - c.x;
      const dz = u.z - c.z;
      const d = Math.hypot(dx, dz) || 1;
      // It swings round slowly, and now and then sweeps right under the copter.
      const a = Math.atan2(dz, dx) + 0.22;
      const side = this.bold ? A.side * (0.62 + 0.38 * Math.cos(u.age * 0.012)) : A.away;
      u.vx += (c.x + Math.cos(a) * side - u.x) * A.spring;
      u.vz += (c.z + Math.sin(a) * side - u.z) * A.spring;
      const high = Math.max(ground + 55, Math.min(A.high, c.y - 62));
      u.vy += (high - u.y) * A.lift;
      if (!this.seen && d < 420 && g.mission === 'running') {
        this.seen = true;
        events.push({ type: 'ufoSeen' });
      }
      const hits = nutHits(g, u.x, u.y + 6, u.z, A.hitRadius);
      if (hits > 0) {
        u.donks += hits;
        u.shaken = 0;
        u.vy -= 2;
        const broken = u.donks >= A.dome;
        events.push({ type: 'dome', broken, x: u.x, y: u.y, z: u.z });
        if (broken) {
          u.state = 'broken';
          u.charge = 0;
          if (g.mission === 'running') g.addPoints(A.domePoints, u.x, u.y + 20, u.z, events);
        }
      }
      this.gun(d, events);
    } else if (u.state === 'broken') {
      // Limps round the island, slower than the copter.
      const r = Math.hypot(u.x, u.z) || 1;
      const ring = g.island.radius * 0.95;
      u.vx += (-u.z / r) * A.limp * 0.09 - (u.x / r) * (r - ring) * 0.0006;
      u.vz += (u.x / r) * A.limp * 0.09 - (u.z / r) * (r - ring) * 0.0006;
      u.vy += (Math.max(ground + 60, A.limpHigh) - u.y) * A.lift;
      const feet = w.y - WINCH.feet;
      if (this.alive && !w.item && w.length >= WINCH.grabMinLength && Math.hypot(w.x - u.x, w.z - u.z) < A.hook && Math.abs(feet - u.y - 14) < 26) {
        u.state = 'empty';
        u.age = 0;
        this.alien = 'cable';
        w.item = { kind: 'alien', index: 0, weight: 0.12 };
        events.push({ type: 'alienHooked' });
      }
    } else {
      // Gray gone: it drifts up and away (#PILOTLESS).
      u.vy += 0.09;
      u.vx += Math.cos(u.age * 0.05) * 0.1;
      u.vz += Math.sin(u.age * 0.05) * 0.1;
      if (u.y > 700) u.state = 'gone';
    }
    u.vx *= A.damp;
    u.vz *= A.damp;
    u.vy *= A.damp2;
    const v = Math.hypot(u.vx, u.vz);
    if (v > A.fast) {
      u.vx *= A.fast / v;
      u.vz *= A.fast / v;
    }
    u.x += u.vx;
    u.y += u.vy;
    u.z += u.vz;
    u.tilt = Math.min(24, v * 3.4);

    if (this.alien === 'cable' && w.length === 0 && !w.lowering) {
      this.alien = 'aboard';
      w.item = null;
      events.push({ type: 'alienCaught' });
      if (g.mission === 'running') g.addPoints(A.alienPoints, c.x, c.y, c.z, events);
    }
  }

  /** UFOGun.ls: it glows brighter for a while, then lets go a bolt at the copter. */
  private gun(d: number, events: GameEvent[]): void {
    const { g } = this;
    const u = this.ufo;
    const c = g.copter;
    const A = ALIENS;
    if (!this.alive || !this.bold || d > A.range || c.contact === 'pad') {
      u.charge = Math.max(0, u.charge - 4);
      return;
    }
    if (this.bolt.state === 'fly' || ++u.wait < A.wait) return;
    if (u.charge === 0) events.push({ type: 'ufoCharge', x: u.x, y: u.y, z: u.z });
    u.charge += A.charge;
    if (u.charge < 100) return;
    u.charge = 0;
    u.wait = 0;
    const b = this.bolt;
    // At where the copter is now: keep moving and it misses.
    const y0 = u.y - 12;
    const dx = c.x - u.x;
    const dy = c.y - y0;
    const dz = c.z - u.z;
    const n = Math.hypot(dx, dy, dz) || 1;
    Object.assign(b, { state: 'fly', x: u.x, y: y0, z: u.z, dx: dx / n, dy: dy / n, dz: dz / n, age: 0 });
    events.push({ type: 'laser', x: u.x, y: y0, z: u.z });
  }

  private stepBolt(events: GameEvent[]): void {
    const { g } = this;
    const b = this.bolt;
    const c = g.copter;
    if (b.state !== 'fly') return;
    b.x += b.dx * ALIENS.bolt;
    b.y += b.dy * ALIENS.bolt;
    b.z += b.dz * ALIENS.bolt;
    if (Math.hypot(c.x - b.x, c.z - b.z) < 27 && Math.abs(c.y - b.y) < 19 && c.damage < 100) {
      b.state = 'idle';
      this.hurt(ALIENS.boltDamage);
      c.vy += ALIENS.boltKick;
      events.push({ type: 'shotHit', by: 'laser', damage: ALIENS.boltDamage, x: b.x, y: b.y, z: b.z });
    } else if (++b.age > ALIENS.boltLife || b.y < g.island.surfaceAt(b.x, b.z).height) b.state = 'idle';
  }

  nutTargets(): NutTarget[] {
    const u = this.ufo;
    return u.state === 'hunt' ? [{ x: u.x, y: u.y + 6, z: u.z, vx: u.vx, vz: u.vz }] : [];
  }

  private get firesOut(): number {
    return this.g.fires.filter((f) => f.state !== 'burning').length;
  }

  get done(): boolean {
    return this.g.rescued >= this.g.rescueTarget && this.alien === 'aboard' && this.firesOut === this.g.fires.length;
  }

  goals(): ScriptGoal[] {
    const u = this.ufo;
    return [
      { icon: 'fire', label: 'Beach fires out', have: this.firesOut, of: this.g.fires.length },
      u.state === 'hunt'
        ? { icon: 'coconut', label: 'Coconuts on the dome', have: Math.min(u.donks, ALIENS.dome), of: ALIENS.dome }
        : { icon: 'ufo', label: 'Abduct the alien', have: this.alien === 'aboard' ? 1 : 0, of: 1 },
    ];
  }

  target(): ScriptTarget | null {
    const { g } = this;
    const c = g.copter;
    const u = this.ufo;
    if (u.state === 'broken' && !g.winch.item) return { x: u.x, z: u.z, label: 'Hook the alien' };
    const list: ScriptTarget[] = [];
    const guest = g.rescueTargetPoint('Guest');
    if (guest?.label === 'Back to base') return guest;
    if (guest) list.push(guest);
    for (const f of g.fires) if (f.state === 'burning') list.push({ x: f.x, z: f.z, label: 'Beach fire' });
    list.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    if (list.length) return list[0];
    if (u.state !== 'hunt') return null;
    if (g.hose.nuts > 0) return { x: u.x, z: u.z, label: 'UFO: throw coconuts' };
    const sack = g.pickups
      .filter((p) => p.kind === 'coconuts' && p.state === 'waiting')
      .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
    return sack ? { x: sack.x, z: sack.z, label: 'Coconuts' } : null;
  }

  moving(): object[] {
    return [this.ufo, this.bolt, ...this.ships];
  }
}
