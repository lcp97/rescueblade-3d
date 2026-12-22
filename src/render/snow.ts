import * as THREE from 'three';
import { COMM_TOWER, SNOW_SURVIVOR } from '../sim/constants';
import type { Game } from '../sim/game';
import type { Effects } from './effects';
import { buildCommTower, buildSnowball, buildSnowLump } from './models';

/**
 * Level 7 snow fields, the moving parts: lumps of snow over the buried
 * researchers (SnowSurvivor.ls), the snowball rolled by the rotor wash
 * (SnowBall.ls), the leaning radio masts (CommTower.ls) and the snow the
 * rotor blows off them (SnowBlow.ls).
 */

export class SnowLayer {
  private group = new THREE.Group();
  private lumps: (THREE.Mesh | null)[] = [];
  private ball: THREE.Mesh | null = null;
  private masts: THREE.Group[] = [];
  private ballQuat = new THREE.Quaternion();

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    this.group.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.lumps = game.survivors.map((s) => {
      if (s.lump === undefined) return null;
      const m = buildSnowLump();
      m.position.set(s.x, s.y - 1, s.z);
      this.group.add(m);
      return m;
    });
    this.ball = null;
    if (game.snowball) {
      this.ball = buildSnowball();
      this.group.add(this.ball);
    }
    this.masts = game.island.towers.map((t) => {
      const { root, mast } = buildCommTower(COMM_TOWER.height);
      root.position.set(t.x, t.base - 2, t.z);
      root.rotation.y = -t.lean;
      this.group.add(root);
      return mast;
    });
  }

  update(game: Game, copter: THREE.Vector3, dt: number): void {
    const away = new THREE.Vector3();
    game.survivors.forEach((s, i) => {
      const m = this.lumps[i];
      if (!m) return;
      const lump = s.lump ?? 0;
      // Down to a thin crust (6 px) once blown away; gone when he leaves.
      m.visible = s.state === 'waiting' || (s.state === 'cable' && game.winch.item?.kind === 'stuck');
      m.scale.set(0.6 + 0.4 * (lump / SNOW_SURVIVOR.lumpStart), Math.max(0.05, lump / SNOW_SURVIVOR.lumpStart), 0.6 + 0.4 * (lump / SNOW_SURVIVOR.lumpStart));
      if (s.blowing) {
        away.set(s.x - copter.x, 0, s.z - copter.z).normalize();
        this.fx.blow('snow', s.x, s.y + lump * 0.6, s.z, away.x, away.z, dt);
      }
    });
    const b = game.snowball;
    if (b && this.ball) {
      // Roll: turn around the axis across the direction of travel.
      const v = Math.hypot(b.vx, b.vz);
      if (v > 1e-3) {
        const axis = new THREE.Vector3(b.vz / v, 0, -b.vx / v);
        this.ballQuat.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, v / b.radius));
      }
      this.ball.quaternion.copy(this.ballQuat);
      this.ball.position.set(b.x, b.y, b.z);
      this.ball.scale.setScalar(b.radius);
      if (b.blown) {
        away.set(b.x - copter.x, 0, b.z - copter.z).normalize();
        this.fx.blow('snow', b.x - away.x * b.radius, b.y - b.radius * 0.6, b.z - away.z * b.radius, away.x, away.z, dt);
      }
    }
    game.towers.forEach((t, i) => {
      const m = this.masts[i];
      if (m) m.rotation.z = (-t.tilt * Math.PI) / 180;
    });
  }
}
