import * as THREE from 'three';
import { BLACK_COPTER } from '../sim/constants';
import type { Game } from '../sim/game';
import { TileType } from '../sim/level';
import { newWhale, type Whale } from './animals';
import { BLACK, buildCopter, CopterModel } from './copter';
import type { Motion } from './motion';
import type { Effects } from './effects';
import { buildBazooka, buildClaw, buildWinchMan, buildDeconShip, buildIceberg, buildMissile, buildSubmarine, buildWarhead } from './models';
import { hold, release } from './figure';
import { buildSoldier, Person } from './people';

/**
 * Level 8 out at sea: the DECON ship, the submarine and its warheads
 * (WarHead.ls), the icebergs (IceBerg.ls) with their soldiers (BergEnemy.ls),
 * the homing missile (Missile.ls), the whale (Whale.ls) and the black
 * helicopter with its claw (BlackCopter.ls).
 */

/** A soldier, and the bazooka on the shoulder of a gunner. */
type Soldier = { person: Person; gun: THREE.Group | null };

/** Arms of a soldier with a bazooka on his shoulder. */
function aim({ person: p, gun }: Soldier): void {
  if (!gun) return;
  p.arms[0].rotation.set(-1.55, 0, -0.1);
  p.arms[1].rotation.set(-1.75, -0.6, 0);
  for (const e of p.elbows) e.rotation.x = -0.9;
  gun.updateMatrix();
  hold(p, 0, new THREE.Vector3(1.1, -2.6, 0).applyMatrix4(gun.matrix), new THREE.Vector3(-0.7, -1, 0));
  hold(p, 1, new THREE.Vector3(3.9, -2.3, 0).applyMatrix4(gun.matrix), new THREE.Vector3(0.6, -1, 0));
}

export class ArcticLayer {
  private group = new THREE.Group();
  private warheads: THREE.Group[] = [];
  private bergs: THREE.Group[] = [];
  private soldiers: Soldier[] = [];
  private missile: { root: THREE.Group; flame: THREE.Mesh } | null = null;
  private boomed = false;
  private whale: Whale | null = null;
  /** Level 9: the cable guy on the claw, then jumping for joy. */
  private guy: { root: THREE.Group; legs: THREE.Object3D[] } | null = null;
  private black: { model: CopterModel; claw: { root: THREE.Group; prongs: THREE.Group[] }; cable: THREE.Mesh; rotor: number } | null = null;
  private spoutTime = 0;

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    release(this.group);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.warheads = [];
    this.bergs = [];
    this.soldiers = [];
    this.missile = null;
    this.boomed = false;
    this.whale = null;
    this.black = null;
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
      const p = buildSoldier();
      const gun = e.gunner ? buildBazooka() : null;
      if (gun) {
        // On his right shoulder, aimed up at the copter, both hands on the grips.
        gun.position.set(-3.2, 15.3, 2.2);
        gun.rotation.set(-0.35, -Math.PI / 2, 0);
        p.root.add(gun);
      }
      this.group.add(p.root);
      return { person: p, gun };
    });
    this.missile = buildMissile();
    this.missile.root.visible = false;
    this.group.add(this.missile.root);
    if (isl.whale) {
      this.whale = newWhale();
      this.whale.root.position.set(isl.whale.x, -4, isl.whale.z);
      this.whale.root.rotation.y = -isl.whale.angle;
      this.group.add(this.whale.root);
    }
    if (game.blackCopter) {
      // ENEMYC_1 is black all over.
      const model = buildCopter(BLACK);
      this.group.add(model.root);
      const claw = buildClaw();
      this.group.add(claw.root);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, -0.5, 0), new THREE.MeshLambertMaterial({ color: 0x2a2d38 }));
      this.group.add(cable);
      this.black = { model, claw, cable, rotor: 0 };
    }
    if (game.volcanoGuy) {
      this.guy = buildWinchMan();
      this.group.add(this.guy.root);
    }
  }

  update(game: Game, motion: Motion, time: number, dt: number): void {
    if (!game.level.sea && !game.level.volcano) return;
    const isl = game.island;
    game.warheads.forEach((state, i) => {
      const h = motion.of(state);
      const m = this.warheads[i];
      m.visible = h.state !== 'home';
      m.position.set(h.x, h.y, h.z);
      // Spinning loose while it is unscrewed.
      if (h.state === 'stuck') m.rotation.y = h.pull * 0.4;
    });
    game.bergs.forEach((state, i) => {
      const st = motion.of(state);
      const m = this.bergs[i];
      const t = Math.hypot(st.tx, st.tz);
      const bob = isl.swellAt(isl.bergs[i].x, isl.bergs[i].z, game.tick - motion.lag) * 0.5;
      m.position.y = bob;
      if (t > 1e-4) m.quaternion.setFromAxisAngle(new THREE.Vector3(st.tz / t, 0, -st.tx / t), (-t * Math.PI) / 180);
      else m.quaternion.identity();
      if (st.blown) {
        const b = isl.bergs[i];
        const a = Math.random() * Math.PI * 2;
        this.fx.blow('snow', b.x + Math.cos(a) * 30, b.top + 2, b.z + Math.sin(a) * 30, Math.cos(a), Math.sin(a), dt, 16);
      }
    });
    const c = motion.of(game.copter);
    game.bergEnemies.forEach((state, i) => {
      const e = motion.of(state);
      const p = this.soldiers[i].person;
      p.root.visible = e.state !== 'sunk';
      p.root.position.set(e.x, e.y, e.z);
      p.root.rotation.set(0, Math.atan2(c.x - e.x, c.z - e.z), 0);
      if (e.state === 'falling') {
        // Arms up as he goes in.
        p.arms[0].rotation.set(0, 0, -2.6);
        p.arms[1].rotation.set(0, 0, 2.6);
        p.root.rotation.x = 0.6;
      } else if (this.soldiers[i].gun) {
        aim(this.soldiers[i]);
      } else {
        const sway = Math.sin(time * 3 + i) * 0.15;
        p.arms[0].rotation.set(0, 0, -0.3 - sway);
        p.arms[1].rotation.set(0, 0, 0.3 - sway);
      }
    });

    // A new missile does not glide over from where the last one burst.
    const ms = game.missile.age <= 1 ? game.missile : motion.of(game.missile);
    if (this.missile) {
      const mr = this.missile.root;
      mr.visible = ms.state === 'fly';
      if (ms.state === 'fly') {
        mr.position.set(ms.x, ms.y, ms.z);
        mr.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(ms.dx, ms.dy, ms.dz).normalize());
        this.missile.flame.scale.set(0.8 + Math.random() * 0.6, 1, 1);
        this.fx.rocket(ms.x - ms.dx * 8, ms.y - ms.dy * 8, ms.z - ms.dz * 8, ms.dx, ms.dy, ms.dz, dt);
      }
      if (ms.state === 'boom' && !this.boomed) {
        const surf = isl.surfaceAt(ms.x, ms.z);
        const kind = surf.type === TileType.Sea || surf.type === TileType.Shallows ? 'water' : game.level.volcano ? 'ash' : 'snow';
        this.fx.explosion(ms.x, ms.y, ms.z, 0.75, ms.y - surf.height < 45 ? { y: surf.height, kind } : null);
      }
      this.boomed = ms.state === 'boom';
    }

    const wh = game.whale;
    const ws = isl.whale;
    if (this.whale && wh && ws) {
      this.whale.roll((motion.of(wh).tilt * Math.PI) / 180);
      this.whale.live(time);
      this.whale.root.position.y = -4 + Math.sin(time * 0.8) * 2;
      // A blow from the spout every few seconds while it waits.
      this.spoutTime += dt;
      if (wh.state === 'wait' && this.spoutTime % 4 < 0.6) {
        const [sx, , sz] = game.whaleSpout();
        this.fx.spout(sx, this.whale.spout, sz, dt);
      }
    }

    const b = game.blackCopter && motion.of(game.blackCopter);
    if (this.black && b) {
      const m = this.black.model;
      m.root.position.set(b.x, b.y, b.z);
      m.root.rotation.y = -b.heading;
      m.body.rotation.set(-b.vx * 0, 0, (-Math.min(6, Math.hypot(b.vx, b.vz)) * 3 * Math.PI) / 180);
      this.black.rotor += 40 * dt;
      m.rotor.rotation.y = this.black.rotor;
      m.tailRotor.rotation.z = this.black.rotor * 1.7;
      m.navLights.beacon.visible = time % 1 < 0.5;
      const clawY = b.y - BLACK_COPTER.clawDrop - b.claw;
      const cl = this.black.claw;
      cl.root.position.set(b.x, clawY + 9, b.z);
      const open = b.got ? 0.05 : 0.5;
      for (const p of cl.prongs) p.rotation.z = open;
      const top = b.y - 10;
      this.black.cable.position.set(b.x, top, b.z);
      this.black.cable.scale.set(1, Math.max(1, top - clawY - 12), 1);
    }

    const guy = game.volcanoGuy && motion.of(game.volcanoGuy);
    if (this.guy && guy) {
      const m = this.guy;
      const hanging = guy.state === 'claw';
      m.root.position.set(guy.x, guy.y + 5 + guy.jump * 0.7, guy.z);
      m.root.rotation.set(0, hanging ? time * 0.8 : Math.atan2(c.x - guy.x, c.z - guy.z), 0);
      const kick = hanging ? Math.sin(time * 6) * 0.5 : guy.state === 'falling' ? 0.8 : guy.jump > 0 ? 0.4 : 0;
      m.legs[0].rotation.x = kick;
      m.legs[1].rotation.x = hanging ? -kick : kick;
    }
  }
}
