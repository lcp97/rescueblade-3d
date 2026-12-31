import * as THREE from 'three';
import { FIRE, NOZZLE, TICK_RATE } from '../sim/constants';
import type { FireState, Game, HoseState } from '../sim/game';
import type { Island } from '../sim/island';
import { TileType } from '../sim/level';
import type { Motion } from './motion';
import type { Effects } from './effects';
import { buildBurntPalm, buildDebris, buildNozzle } from './models';

/**
 * Burning palms (Flames.ls) and the water hose (WaterNozzle.ls, WaterPlosh.ls).
 *
 * The flames are particles whose reach follows the simulated flame height, so
 * water visibly knocks them down and they spring back. Smoke rises from each
 * fire, thick while it burns and thin and white once it is out.
 */

/** World height of a full flame: the original sprite is 183 px tall. */
const FLAME_SCALE = 0.75;
/** Strength of the light of a full flame. */
const GLOW = 9;

interface FireView {
  root: THREE.Group;
  /** Seconds of steam left after it went out. */
  steam: number;
}

/**
 * Lamps that throw the light of the fires on what is round them. Every lamp
 * costs on every pixel, so there are only a few, at the fires nearest to the
 * copter. Their number never changes on a level: shaders are built for it.
 */
interface Lamp {
  light: THREE.PointLight;
  /** The fire it stands at, and how far it is faded in. */
  fire: number;
  level: number;
}
const LAMPS = { low: 0, medium: 2, high: 4 } as const;
/** A lamp moves on only to a fire this much nearer, px. */
const LAMP_STAY = 60;

const RING_OFF = 0xffffff;
const RING_ON = 0x4dff7c;

/** Drawn over everything, so neither grass, slopes nor flames hide it; the dark rim shows it on sand and foam. */
export function buildAimRing(): { root: THREE.Group; color: THREE.MeshBasicMaterial } {
  const root = new THREE.Group();
  const part = (inner: number, outer: number, color: number, opacity: number, order: number) => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2), material);
    mesh.renderOrder = order;
    root.add(mesh);
    return material;
  };
  part(15, 23, 0x10263f, 0.55, 20);
  const color = part(16.5, 21.5, RING_OFF, 0.95, 21);
  root.visible = false;
  return { root, color };
}

export class FireLayer {
  private fires: FireView[] = [];
  private lamps: Lamp[] = [];
  private quality: keyof typeof LAMPS = 'high';
  private nozzle: THREE.Group;
  private muzzle = new THREE.Vector3();
  /** Remake: a ring where the water lands, green when it lands on something that needs it. */
  private readonly ring = buildAimRing();
  /** Hits already drawn: the simulation makes a new list every tick, and a tick can last several frames. */
  private drawn: HoseState['splashes'] | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    // Nozzle under the belly: a short brass pipe that swings with the jet.
    this.nozzle = new THREE.Group();
    this.nozzle.add(buildNozzle());
    this.nozzle.visible = false;
    scene.add(this.nozzle, this.ring.root);
  }

  /** New level or new attempt: what is left of a palm under each fire. */
  build(fires: FireState[]): void {
    for (const f of this.fires) {
      this.scene.remove(f.root);
      f.root.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    }
    this.fires = fires.map((f, i) => {
      const root = new THREE.Group();
      root.position.set(f.x, f.y, f.z);
      // On call: nothing to see before the first fire is reported.
      root.visible = f.state !== 'out';
      // Level 6 flames burn on roofs and bare ground: a scorch mark instead of a palm.
      const palm = f.bare ? buildDebris(i) : buildBurntPalm(i + 3);
      if (!f.bare) palm.scale.setScalar(1.5);
      palm.rotation.y = i * 1.7;
      root.add(palm);
      this.scene.add(root);
      return { root, steam: 0 };
    });
    this.setQuality(this.quality);
  }

  setQuality(q: keyof typeof LAMPS): void {
    this.quality = q;
    for (const l of this.lamps) this.scene.remove(l.light);
    this.lamps = Array.from({ length: Math.min(LAMPS[q], this.fires.length) }, () => {
      const light = new THREE.PointLight(0xff8a2a, 0, 280, 0.35);
      this.scene.add(light);
      return { light, fire: -1, level: 0 };
    });
  }

  /** Keeps the lamps at the fires nearest to the copter, fading each one out before it moves. */
  private shine(fires: FireState[], copter: { x: number; z: number }, time: number, dt: number): void {
    if (!this.lamps.length) return;
    const far = (i: number) => Math.hypot(fires[i].x - copter.x, fires[i].z - copter.z);
    const lit = (i: number) => fires[i].state !== 'out' && fires[i].height * FLAME_SCALE > 1;
    const wanted = fires
      .map((_, i) => i)
      .filter(lit)
      .sort((a, b) => far(a) - (this.lamps.some((l) => l.fire === a) ? LAMP_STAY : 0) - far(b) + (this.lamps.some((l) => l.fire === b) ? LAMP_STAY : 0))
      .slice(0, this.lamps.length);
    const free = wanted.filter((i) => !this.lamps.some((l) => l.fire === i));
    for (const l of this.lamps) {
      const stay = wanted.includes(l.fire);
      l.level = THREE.MathUtils.clamp(l.level + (stay ? dt : -dt) * 2.5, 0, 1);
      if (!stay && l.level <= 0) l.fire = free.shift() ?? -1;
      const f = fires[l.fire];
      if (!f) {
        l.light.intensity = 0;
        continue;
      }
      const flicker = 1 + Math.sin(time * 17 + l.fire) * 0.12 + Math.sin(time * 31 + l.fire * 2) * 0.1;
      l.light.position.set(f.x, f.y + 45, f.z);
      l.light.intensity = GLOW * l.level * flicker * Math.min(1, Math.max(0, f.height * FLAME_SCALE) / 80);
    }
  }

  update(fires: FireState[], hoseState: HoseState | null, copter: { x: number; y: number; z: number }, island: Island, aim: Game['hoseAim'], motion: Motion, time: number, dt: number): void {
    const fx = this.fx;
    this.shine(fires, copter, time, dt);
    fires.forEach((f, i) => {
      const v = this.fires[i];
      if (!v) return;
      if (f.x !== v.root.position.x || f.z !== v.root.position.z) {
        v.root.position.set(f.x, f.y, f.z);
        v.root.visible = true;
        v.steam = 0;
      }
      const h = Math.max(0, f.height) * FLAME_SCALE;
      const lit = f.state !== 'out' && h > 1;
      if (lit) {
        fx.fire(f.x, f.y, f.z, h, 21, dt, f.state === 'burning' ? 1 : 0.25);
        v.steam = 5;
      }
      // Embers dying: pale smoke, then a last wisp once it is out.
      if (f.state !== 'burning' && v.steam > 0) {
        v.steam -= dt;
        fx.smoke(f.x, f.y + 12, f.z, 12, 5 * Math.min(1, v.steam / 3), dt, { color: 0xc9c6c0, size: 0.6, under: 0, alpha: 0.6 });
      }
    });

    this.nozzle.visible = !!hoseState;
    this.ring.root.visible = false;
    if (!hoseState) return;
    const hose = motion.of(hoseState);
    this.nozzle.position.set(copter.x, copter.y - 12, copter.z);
    const swing = Math.hypot(hose.swingX, hose.swingZ);
    const ang = (swing * Math.PI) / 180;
    // Tilt the pipe from straight down towards the swing direction.
    this.nozzle.rotation.set(0, -Math.atan2(hose.swingZ, hose.swingX), 0);
    this.nozzle.rotateZ(ang);
    // Coconuts are thrown by hand (see missions/coconuts.ts).
    if (hose.spraying && !hose.nuts) {
      const at = aim(copter.x, copter.y, copter.z, hose.swingX, hose.swingZ);
      this.ring.root.visible = true;
      this.ring.root.position.set(at.x, at.y + 3, at.z);
      this.ring.color.color.set(at.helps ? RING_ON : RING_OFF);
      const v = NOZZLE.dropSpeed * TICK_RATE;
      const side = swing > 0.01 ? (Math.sin(ang) * v) / swing : 0;
      const dir = this.muzzle.set(hose.swingX * side, -Math.cos(ang) * v, hose.swingZ * side);
      const k = 9.2 / v;
      const x = copter.x + dir.x * k;
      const y = copter.y - 12 + dir.y * k;
      const z = copter.z + dir.z * k;
      // About where it lands: the drops fly on for half a second.
      const floor = island.surfaceAt(x + dir.x * 0.4, z + dir.z * 0.4).height;
      fx.jet(x, y, z, dir.x, dir.y, dir.z, floor, dt);
    }
    if (hose.splashes === this.drawn) return;
    this.drawn = hose.splashes;
    for (const p of hose.splashes) {
      const type = island.surfaceAt(p.x, p.z).type;
      const hot = fires.some((f) => f.state === 'burning' && Math.hypot(p.x - f.x, p.z - f.z) < FIRE.hitRadius * 0.6);
      fx.jetHit(p.x, p.y, p.z, type === TileType.Sea || type === TileType.Shallows, hot);
    }
  }
}
