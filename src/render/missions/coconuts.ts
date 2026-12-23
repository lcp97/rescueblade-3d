import * as THREE from 'three';
import type { Game } from '../../sim/game';
import { coconutGeo } from '../models';
import { part } from '../kit';
import type { Frame, MissionView } from './view';

/** Coconuts on their way down. */
export class CoconutView implements MissionView {
  readonly root = new THREE.Group();
  private readonly nuts: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly turn = new THREE.Euler();
  private readonly q = new THREE.Quaternion();

  constructor(game: Game) {
    const proto = part(coconutGeo(4), 0xffffff);
    this.nuts = new THREE.InstancedMesh(proto.geometry, proto.material, game.hose.drops.length);
    this.nuts.castShadow = true;
    this.nuts.frustumCulled = false;
    this.root.add(this.nuts);
  }

  update(f: Frame): void {
    let n = 0;
    const { lag } = f.motion;
    f.game.hose.drops.forEach((d, i) => {
      if (!d.active || !d.nut) return;
      const spin = (d.age - lag) * 0.35;
      this.q.setFromEuler(this.turn.set(spin + i, i * 2.1, spin * 0.7));
      this.m.makeRotationFromQuaternion(this.q).setPosition(d.x - d.vx * lag, d.y - d.vy * lag, d.z - d.vz * lag);
      this.nuts.setMatrixAt(n++, this.m);
    });
    this.nuts.count = n;
    this.nuts.visible = n > 0;
    this.nuts.instanceMatrix.needsUpdate = true;
  }
}
