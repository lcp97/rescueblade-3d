import * as THREE from 'three';
import { FIRE, NOZZLE, TICK_RATE } from '../sim/constants';
import type { FireState, HoseState } from '../sim/game';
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

interface FireView {
  root: THREE.Group;
  glow: THREE.PointLight | null;
  /** Seconds of steam left after it went out. */
  steam: number;
}

export class FireLayer {
  private fires: FireView[] = [];
  private nozzle: THREE.Group;
  private muzzle = new THREE.Vector3();
  /** Hits already drawn: the simulation makes a new list every tick, and a tick can last several frames. */
  private drawn: HoseState['splashes'] | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    // Nozzle under the belly: a short brass pipe that swings with the jet.
    this.nozzle = new THREE.Group();
    this.nozzle.add(buildNozzle());
    this.nozzle.visible = false;
    scene.add(this.nozzle);
  }

  /** New level or new attempt: what is left of a palm under each fire. */
  build(fires: FireState[], lights: boolean): void {
    for (const f of this.fires) {
      this.scene.remove(f.root);
      f.root.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    }
    this.fires = fires.map((f, i) => {
      const root = new THREE.Group();
      root.position.set(f.x, f.y, f.z);
      // Level 6 flames burn on roofs and bare ground: a scorch mark instead of a palm.
      const palm = f.bare ? buildDebris(i) : buildBurntPalm(i + 3);
      if (!f.bare) palm.scale.setScalar(1.5);
      palm.rotation.y = i * 1.7;
      root.add(palm);
      // A warm light on the ground near the copter's view is costly: only on high quality.
      let glow: THREE.PointLight | null = null;
      if (lights) {
        glow = new THREE.PointLight(0xff8a2a, 2.5, 260, 1.6);
        glow.position.set(0, 50, 0);
        root.add(glow);
      }
      this.scene.add(root);
      return { root, glow, steam: 0 };
    });
  }

  update(fires: FireState[], hoseState: HoseState | null, copter: { x: number; y: number; z: number }, island: Island, motion: Motion, time: number, dt: number): void {
    const fx = this.fx;
    fires.forEach((f, i) => {
      const v = this.fires[i];
      if (!v) return;
      const h = Math.max(0, f.height) * FLAME_SCALE;
      const lit = f.state !== 'out' && h > 1;
      if (lit) {
        fx.fire(f.x, f.y, f.z, h, 21, dt, f.state === 'burning' ? 1 : 0.25);
        v.steam = 5;
      }
      if (v.glow) {
        v.glow.visible = lit;
        v.glow.intensity = (2 + Math.sin(time * 17 + i) * 0.3 + Math.sin(time * 31 + i * 2) * 0.25) * Math.min(1, h / 80);
      }
      // Embers dying: pale smoke, then a last wisp once it is out.
      if (f.state !== 'burning' && v.steam > 0) {
        v.steam -= dt;
        fx.smoke(f.x, f.y + 12, f.z, 12, 5 * Math.min(1, v.steam / 3), dt, { color: 0xc9c6c0, size: 0.6, under: 0, alpha: 0.6 });
      }
    });

    this.nozzle.visible = !!hoseState;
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
