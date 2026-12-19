import * as THREE from 'three';
import { COMM_TOWER, SNOW_SURVIVOR } from '../sim/constants';
import type { Game } from '../sim/game';
import { buildCommTower, buildSnowball, buildSnowLump } from './models';

/**
 * Level 7 snow fields, the moving parts: lumps of snow over the buried
 * researchers (SnowSurvivor.ls), the snowball rolled by the rotor wash
 * (SnowBall.ls), the leaning radio masts (CommTower.ls) and the snow the
 * rotor blows off them (SnowBlow.ls).
 */

const PUFFS = 40;

export class SnowLayer {
  private group = new THREE.Group();
  private lumps: (THREE.Mesh | null)[] = [];
  private ball: THREE.Mesh | null = null;
  private masts: THREE.Group[] = [];
  private puffs: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number; life: number }[] = [];
  private puffIndex = 0;
  private puffGeo = new THREE.IcosahedronGeometry(1, 1);
  private ballQuat = new THREE.Quaternion();

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    this.group.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && m.geometry !== this.puffGeo) m.geometry.dispose();
    });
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
    this.puffs = [];
    if (game.level.snow) {
      for (let i = 0; i < PUFFS; i++) {
        const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
        m.visible = false;
        m.userData.noOutline = true;
        this.group.add(m);
        this.puffs.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 1 });
      }
    }
  }

  private puff(x: number, y: number, z: number, away: THREE.Vector3): void {
    const p = this.puffs[this.puffIndex++ % this.puffs.length];
    if (!p) return;
    p.mesh.visible = true;
    p.age = 0;
    p.life = 0.5 + Math.random() * 0.4;
    p.mesh.position.set(x + (Math.random() - 0.5) * 16, y, z + (Math.random() - 0.5) * 16);
    p.vel.set(away.x * 50 + (Math.random() - 0.5) * 40, 20 + Math.random() * 30, away.z * 50 + (Math.random() - 0.5) * 40);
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
      if (s.blowing && Math.random() < 0.7) {
        away.set(s.x - copter.x, 0, s.z - copter.z).normalize();
        this.puff(s.x, s.y + lump * 0.6, s.z, away);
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
      if (b.blown && Math.random() < 0.8) {
        away.set(b.x - copter.x, 0, b.z - copter.z).normalize();
        this.puff(b.x - away.x * b.radius, b.y - b.radius * 0.6, b.z - away.z * b.radius, away);
      }
    }
    game.towers.forEach((t, i) => {
      const m = this.masts[i];
      if (m) m.rotation.z = (-t.tilt * Math.PI) / 180;
    });
    for (const p of this.puffs) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const f = p.age / p.life;
      if (f >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 40 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(3 + f * 9);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - f);
    }
  }
}
