import * as THREE from 'three';
import type { Game, GameEvent } from '../../sim/game';
import { BODZILLA, MonsterScript } from '../../sim/missions/monsters';
import type { Effects } from '../effects';
import { STYLES } from '../effects';
import { Bodzilla, buildBodzilla, buildCatamaran, buildLiner } from '../models';
import { SquidView } from './squid';
import type { Frame, MissionView } from './view';
import { own } from './view';

/** Hide, belly and the glow of the plates of each of the four. */
const COATS: [number, number, number][] = [
  [0x4f9a52, 0xe9dc9a, 0x5fe0ff],
  [0x7a5fb0, 0xf0c9a8, 0xff7ad0],
  [0xf08a3a, 0xffe6b0, 0xffe04a],
  [0x2f9aa8, 0xe6eebc, 0x8dff7a],
];

/** Day 3: two ships on fire, the squid, and the Bodzillas with their fireballs. */
export class MonsterView implements MissionView {
  readonly root = new THREE.Group();
  private readonly beasts: { model: Bodzilla; jaw: number; head: number; glow: number; blink: number }[];
  private readonly balls: THREE.Group[];
  private readonly squid: SquidView;

  constructor(_game: Game, script: MonsterScript, private readonly fx: Effects) {
    for (const s of script.ships) {
      const m = s.kind === 'liner' ? buildLiner() : buildCatamaran();
      m.position.set(s.x, 0, s.z);
      m.rotation.y = -s.angle;
      this.root.add(m);
    }
    this.beasts = script.bodzillas.map((b, i) => {
      const model = buildBodzilla(...COATS[i % COATS.length]);
      model.root.scale.setScalar(b.scale);
      this.root.add(model.root);
      return { model, jaw: 0, head: 0, glow: 0, blink: i };
    });
    this.balls = script.balls.map(() => {
      const g = new THREE.Group();
      const layer = (r: number, color: number, alpha: number) => new THREE.Mesh(new THREE.IcosahedronGeometry(r, 3), own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));
      g.add(layer(5, 0xfff6c8, 1), layer(8, 0xffa52a, 0.7), layer(12, 0xff4a12, 0.35));
      this.root.add(g);
      return g;
    });
    this.squid = new SquidView(script.squid, 26);
    this.root.add(this.squid.root);
  }

  update(f: Frame): void {
    const script = f.game.script as MonsterScript;
    const { time, dt, motion } = f;
    this.squid.update(f, script.squid);
    script.bodzillas.forEach((state, i) => {
      const b = motion.of(state);
      const v = this.beasts[i];
      const m = v.model;
      const s = state.scale;
      m.root.visible = !(state.mode === 'gone' && b.sunk > BODZILLA.head * s + 40);
      if (!m.root.visible) return;
      const heave = Math.sin(time * 1.4 + i * 2);
      m.root.position.set(b.x, -b.sunk, b.z);
      m.root.rotation.set(heave * 0.015, -b.heading, Math.sin(time * 0.9 + i) * 0.02);
      const { mode, age } = state;
      const breath = mode === 'inhale' ? Math.min(1, age / BODZILLA.inhale) : 0;
      const want = {
        stand: [0.06 + 0.03 * heave, 0],
        inhale: [0.12 + 0.3 * breath, 0.16 * breath],
        exhale: [0.62, -0.12],
        gargle: [0.5 + 0.1 * Math.sin(time * 24), 0.3],
        open: [0.72, 0],
        shut: [0.02 + 0.06 * Math.abs(Math.sin(time * 9)), 0.04 * Math.sin(time * 12)],
        gone: [0.55, 0.35],
      }[mode];
      const k = 1 - Math.exp(-dt * 14);
      v.jaw += (want[0] - v.jaw) * k;
      v.head += (want[1] - v.head) * (1 - Math.exp(-dt * 8));
      v.glow += ((mode === 'inhale' ? breath : mode === 'exhale' ? 1 : 0) - v.glow) * k;
      // z turns the nose up; the jaw drops the other way.
      m.jaw.rotation.z = -v.jaw;
      m.head.rotation.z = v.head;
      m.head.rotation.x = mode === 'shut' ? Math.sin(time * 7) * 0.08 : 0;
      m.plates.emissiveIntensity = v.glow * (0.9 + 0.2 * Math.sin(time * 30));
      m.arms.forEach((a, n) => (a.rotation.set(0, 0, mode === 'gargle' || mode === 'gone' ? 0.6 + Math.sin(time * 18 + n * 2) * 0.35 : Math.sin(time * 1.4 + n + i) * 0.1 + breath * 0.35)));
      m.tail.rotation.set(0, Math.sin(time * 0.8 + i) * 0.35, Math.sin(time * 1.1 + i) * 0.07);
      v.blink = (v.blink + dt) % 4.3;
      const shut = v.blink < 0.13 || mode === 'gargle' || mode === 'gone';
      for (const l of m.lids) l.visible = shut;

      const [mx, my, mz] = script.mouth(state);
      const { fx } = this;
      if (breath > 0) {
        fx.glow(mx, my, mz, (10 + 26 * breath) * s, 0xff8a2a, 0.5 * breath, 0.5);
        // Air drawn in.
        for (let n = fx.p.count(18 * breath, dt); n > 0; n--) fx.trail(mx + (Math.random() - 0.5) * 60 * s, my + (Math.random() - 0.5) * 40 * s, mz + (Math.random() - 0.5) * 60 * s, 0.18, false, 1000, 0.001);
      }
      if (mode === 'gargle' && Math.random() < dt * 22) fx.jetHit(mx, my + 6 * s, mz, true, false);
      if (mode === 'stand' && Math.random() < dt * 1.5) fx.smoke(mx + Math.cos(b.heading) * 20 * s, my + 10 * s, mz + Math.sin(b.heading) * 20 * s, 2 * s, 1000, 0.0015, { size: 0.25 * s, color: 0xb8b4b0, alpha: 0.5, life: 0.5, under: 0 });
      // The sea washes round its waist.
      if (Math.random() < dt * 9) {
        const a = Math.random() * 6.283;
        fx.bubble(b.x + Math.cos(a) * 42 * s, b.z + Math.sin(a) * 42 * s, 10 * s);
      }
    });

    script.balls.forEach((state, i) => {
      const b = state.age <= 1 ? state : motion.of(state);
      const g = this.balls[i];
      g.visible = state.state === 'fly';
      if (!g.visible) return;
      g.position.set(b.x, b.y, b.z);
      g.scale.setScalar((0.8 + 0.4 * script.bodzillas[i].scale) * (0.92 + 0.16 * Math.random()));
      const { fx } = this;
      for (let k = fx.p.count(70, dt); k > 0; k--) fx.p.emit(STYLES.FIREBALL, b.x + (Math.random() - 0.5) * 9, b.y + (Math.random() - 0.5) * 9, b.z + (Math.random() - 0.5) * 9, -b.dx * 40, -b.dy * 40, -b.dz * 40, { size: 0.55, life: 0.6 });
      fx.trail(b.x - b.dx * 14, b.y - b.dy * 14, b.z - b.dz * 14, 0.32, true, 12, dt);
      fx.glow(b.x, b.y, b.z, 62, 0xff7a22, 0.7, 0.5);
    });
  }

  event(e: GameEvent, game: Game): void {
    const { fx } = this;
    if (e.type === 'monster') {
      const script = game.script as MonsterScript;
      const b = script.bodzillas[e.index];
      if (e.what === 'fire') {
        fx.fireball(e.x, e.y, e.z, 0.55 * e.scale);
        fx.glow(e.x, e.y, e.z, 120 * e.scale, 0xff8a2a, 1.4, 1);
      } else if (e.what === 'bonk') fx.sparks(e.x, e.y + 24 * e.scale, e.z, 20, 130, undefined, 0xffe27a);
      else if (e.what === 'gargle') fx.steam(e.x, e.y + 8, e.z, 12, 1.2 * e.scale);
      else if (e.what === 'gone') {
        fx.splash(b.x, 0, b.z, 5 * e.scale);
        for (let k = 0; k < 6; k++) fx.splash(b.x + Math.cos(k) * 34 * e.scale, 0, b.z + Math.sin(k) * 34 * e.scale, 2.4 * e.scale);
      }
    } else if (e.type === 'squid' && e.what === 'free') fx.splash(e.x, 0, e.z, 1.6);
    else if (e.type === 'shotHit') {
      fx.fireball(e.x, e.y, e.z, 0.6);
      fx.sparks(e.x, e.y, e.z, 26, 190);
    }
  }
}
