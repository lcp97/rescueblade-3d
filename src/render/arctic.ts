import * as THREE from 'three';
import { BLACK_COPTER, MISSILE } from '../sim/constants';
import type { Game } from '../sim/game';
import { buildCopter, CopterModel, repaintCopter } from './copter';
import { buildBazooka, buildClaw, buildWinchMan, buildDeconShip, buildIceberg, buildMissile, buildSubmarine, buildWarhead, buildWhale } from './models';
import { buildPerson, Person } from './people';

/**
 * Level 8 out at sea: the DECON ship, the submarine and its warheads
 * (WarHead.ls), the icebergs (IceBerg.ls) with their soldiers (BergEnemy.ls),
 * the homing missile (Missile.ls), the whale (Whale.ls) and the black
 * helicopter with its claw (BlackCopter.ls).
 */

const SPRAY = 36;

export class ArcticLayer {
  private group = new THREE.Group();
  private warheads: THREE.Group[] = [];
  private bergs: THREE.Group[] = [];
  private soldiers: Person[] = [];
  private missile: { root: THREE.Group; flame: THREE.Mesh } | null = null;
  private boom: THREE.Mesh | null = null;
  private whale: { root: THREE.Group; body: THREE.Group } | null = null;
  /** Level 9: the cable guy on the claw, then jumping for joy. */
  private guy: { root: THREE.Group; legs: THREE.Object3D[] } | null = null;
  private black: { model: CopterModel; claw: { root: THREE.Group; prongs: THREE.Group[] }; cable: THREE.Mesh; rotor: number } | null = null;
  private spray: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number; life: number }[] = [];
  private sprayIndex = 0;
  private sprayGeo = new THREE.IcosahedronGeometry(1, 1);
  private spoutTime = 0;
  private smooth = new THREE.Vector3();
  private missileSmooth = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    this.group.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && m.geometry !== this.sprayGeo) m.geometry.dispose();
    });
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.warheads = [];
    this.bergs = [];
    this.soldiers = [];
    this.missile = null;
    this.boom = null;
    this.whale = null;
    this.black = null;
    this.spray = [];
    const isl = game.island;
    this.guy = null;
    if (!game.level.sea && !game.level.volcano) return;

    if (isl.ship) {
      const ship = buildDeconShip();
      ship.position.set(isl.ship.x, 0, isl.ship.z);
      ship.rotation.y = -isl.ship.angle;
      this.group.add(ship);
    }
    if (isl.sub) {
      const sub = buildSubmarine();
      sub.position.set(isl.sub.x, 0, isl.sub.z);
      sub.rotation.y = -isl.sub.angle;
      this.group.add(sub);
    }
    this.warheads = game.warheads.map(() => {
      const w = buildWarhead();
      this.group.add(w);
      return w;
    });
    this.bergs = isl.bergs.map((b, i) => {
      const berg = buildIceberg(40 + i * 7, b.radius, b.top);
      berg.position.set(b.x, 0, b.z);
      this.group.add(berg);
      return berg;
    });
    this.soldiers = isl.bergEnemies.map((e) => {
      const p = buildPerson({ skin: 0xc98b5e, top: 0x23252e, bottom: 0x23252e, shoes: 0x111111, hair: null, helmet: true, suit: true });
      if (e.gunner) {
        const gun = buildBazooka();
        gun.position.set(0, 13, 2.2);
        gun.rotation.z = 0.5;
        p.root.add(gun);
      }
      this.group.add(p.root);
      return p;
    });
    this.missile = buildMissile();
    this.missile.root.visible = false;
    this.group.add(this.missile.root);
    this.boom = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, depthWrite: false }));
    this.boom.visible = false;
    this.group.add(this.boom);
    if (isl.whale) {
      this.whale = buildWhale();
      this.whale.root.position.set(isl.whale.x, -4, isl.whale.z);
      this.whale.root.rotation.y = -isl.whale.angle;
      this.group.add(this.whale.root);
    }
    if (game.blackCopter) {
      const model = buildCopter();
      repaintCopter(model, 0x1f2333, 0x2b3550);
      // ENEMYC_1 is black all over: darken the white and grey parts too (lights stay lit).
      model.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const col = mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (col) {
          mesh.geometry = mesh.geometry.clone();
          const a = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
          for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * 0.3, a.getY(i) * 0.3, a.getZ(i) * 0.35);
        }
        const darken = (m: THREE.Material): THREE.Material => {
          if (m instanceof THREE.MeshBasicMaterial || !('color' in m)) return m;
          const c = m.clone() as THREE.MeshToonMaterial;
          c.color.multiplyScalar(0.35);
          return c;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(darken) : darken(mesh.material);
      });
      this.group.add(model.root);
      const claw = buildClaw();
      this.group.add(claw.root);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, -0.5, 0), new THREE.MeshLambertMaterial({ color: 0x2a2d38 }));
      this.group.add(cable);
      this.black = { model, claw, cable, rotor: 0 };
      this.smooth.set(game.blackCopter.x, game.blackCopter.y, game.blackCopter.z);
    }
    if (game.volcanoGuy) {
      this.guy = buildWinchMan();
      this.group.add(this.guy.root);
    }
    for (let i = 0; i < SPRAY; i++) {
      const m = new THREE.Mesh(this.sprayGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.noOutline = true;
      this.group.add(m);
      this.spray.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 1 });
    }
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const p = this.spray[this.sprayIndex++ % this.spray.length];
    if (!p) return;
    p.mesh.visible = true;
    p.age = 0;
    p.life = 0.6 + Math.random() * 0.5;
    p.mesh.position.set(x, y, z);
    p.vel.set(vx + (Math.random() - 0.5) * 12, vy + Math.random() * 10, vz + (Math.random() - 0.5) * 12);
  }

  update(game: Game, time: number, dt: number): void {
    if (!game.level.sea && !game.level.volcano) return;
    const isl = game.island;
    const k = 1 - Math.exp(-dt * 25);
    game.warheads.forEach((h, i) => {
      const m = this.warheads[i];
      m.visible = h.state !== 'home';
      m.position.set(h.x, h.y, h.z);
      // Spinning loose while it is unscrewed.
      if (h.state === 'stuck') m.rotation.y = h.pull * 0.4;
    });
    game.bergs.forEach((st, i) => {
      const m = this.bergs[i];
      const t = Math.hypot(st.tx, st.tz);
      const bob = isl.swellAt(isl.bergs[i].x, isl.bergs[i].z) * 0.5;
      m.position.y = bob;
      if (t > 1e-4) m.quaternion.setFromAxisAngle(new THREE.Vector3(st.tz / t, 0, -st.tx / t), (-t * Math.PI) / 180);
      else m.quaternion.identity();
      if (st.blown && Math.random() < 0.6) {
        const b = isl.bergs[i];
        const a = Math.random() * Math.PI * 2;
        this.puff(b.x + Math.cos(a) * 30, b.top + 2, b.z + Math.sin(a) * 30, Math.cos(a) * 30, 10, Math.sin(a) * 30);
      }
    });
    const c = game.copter;
    game.bergEnemies.forEach((e, i) => {
      const p = this.soldiers[i];
      p.root.visible = e.state !== 'sunk';
      p.root.position.set(e.x, e.y, e.z);
      p.root.rotation.set(0, Math.atan2(c.x - e.x, c.z - e.z), 0);
      if (e.state === 'falling') {
        // Arms up as he goes in.
        p.arms[0].rotation.set(0, 0, -2.6);
        p.arms[1].rotation.set(0, 0, 2.6);
        p.root.rotation.x = 0.6;
      } else {
        const sway = Math.sin(time * 3 + i) * 0.15;
        p.arms[0].rotation.set(0, 0, -0.3 - sway);
        p.arms[1].rotation.set(0, 0, 0.3 - sway);
      }
    });

    const ms = game.missile;
    if (this.missile && this.boom) {
      const mr = this.missile.root;
      mr.visible = ms.state === 'fly';
      if (ms.state === 'fly') {
        if (ms.age <= 1) this.missileSmooth.set(ms.x, ms.y, ms.z);
        this.missileSmooth.lerp(new THREE.Vector3(ms.x, ms.y, ms.z), k);
        mr.position.copy(this.missileSmooth);
        mr.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(ms.dx, ms.dy, ms.dz));
        this.missile.flame.scale.set(0.8 + Math.random() * 0.6, 1, 1);
        if (Math.random() < 0.5) this.puff(ms.x - ms.dx * 10, ms.y - ms.dy * 10, ms.z - ms.dz * 10, 0, 4, 0);
      }
      this.boom.visible = ms.state === 'boom';
      if (ms.state === 'boom') {
        const f = ms.age / MISSILE.boomTicks;
        this.boom.position.set(ms.x, ms.y, ms.z);
        this.boom.scale.setScalar(8 + f * 26);
        (this.boom.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - f);
      }
    }

    const wh = game.whale;
    const ws = isl.whale;
    if (this.whale && wh && ws) {
      this.whale.body.rotation.x = (wh.tilt * Math.PI) / 180;
      this.whale.root.position.y = -4 + Math.sin(time * 0.8) * 2;
      // A blow from the spout every few seconds while it waits.
      this.spoutTime += dt;
      if (wh.state === 'wait' && this.spoutTime % 4 < 0.6 && Math.random() < 0.8) {
        const [sx, , sz] = game.whaleSpout();
        this.puff(sx, 8, sz, 0, 50, 0);
      }
    }

    const b = game.blackCopter;
    if (this.black && b) {
      const m = this.black.model;
      this.smooth.lerp(new THREE.Vector3(b.x, b.y, b.z), k);
      m.root.position.copy(this.smooth);
      m.root.rotation.y = -b.heading;
      m.body.rotation.set(-b.vx * 0, 0, (-Math.min(6, Math.hypot(b.vx, b.vz)) * 3 * Math.PI) / 180);
      this.black.rotor += 40 * dt;
      m.rotor.rotation.y = this.black.rotor;
      m.tailRotor.rotation.z = this.black.rotor * 1.7;
      m.navLights.beacon.visible = time % 1 < 0.5;
      const clawY = this.smooth.y - BLACK_COPTER.clawDrop - b.claw;
      const cl = this.black.claw;
      cl.root.position.set(this.smooth.x, clawY + 9, this.smooth.z);
      const open = b.got ? 0.05 : 0.5;
      for (const p of cl.prongs) p.rotation.z = open;
      const top = this.smooth.y - 10;
      this.black.cable.position.set(this.smooth.x, top, this.smooth.z);
      this.black.cable.scale.set(1, Math.max(1, top - clawY - 12), 1);
    }

    const guy = game.volcanoGuy;
    if (this.guy && guy) {
      const m = this.guy;
      const hanging = guy.state === 'claw';
      m.root.position.set(guy.x, guy.y + 5 + guy.jump * 0.7, guy.z);
      m.root.rotation.set(0, hanging ? time * 0.8 : Math.atan2(c.x - guy.x, c.z - guy.z), 0);
      const kick = hanging ? Math.sin(time * 6) * 0.5 : guy.state === 'falling' ? 0.8 : guy.jump > 0 ? 0.4 : 0;
      m.legs[0].rotation.x = kick;
      m.legs[1].rotation.x = hanging ? -kick : kick;
    }
    for (const p of this.spray) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const f = p.age / p.life;
      if (f >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 40 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(2 + f * 7);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - f);
    }
  }
}
