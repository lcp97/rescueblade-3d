import * as THREE from 'three';
import type { Squid } from '../../sim/missions/squid';
import { type Arm, newArm, newSquidHead } from '../animals';
import { pickLook } from '../traits';
import type { Frame } from './view';

/** The giant squid: its head in the middle and five arms, each curled round what it holds. */
export class SquidView {
  readonly root = new THREE.Group();
  private readonly look = pickLook('squid');
  private readonly head = newSquidHead(this.look);
  private readonly arms: Arm[];
  private readonly points = Array.from({ length: 13 }, () => new THREE.Vector3());
  private readonly side = new THREE.Vector3();
  private readonly out = new THREE.Vector3();
  private readonly tan = new THREE.Vector3();

  /** `lift`: how far its eyes are above its foot. */
  constructor(squid: Squid, private readonly lift: number) {
    this.arms = squid.arms.map(() => {
      const arm = newArm(this.look);
      this.root.add(...arm.meshes);
      return arm;
    });
    this.root.add(this.head.root);
  }

  update(f: Frame, squid: Squid): void {
    const { time, at } = f;
    const { head } = this;
    const y = squid.y + this.lift + Math.sin(time * 0.9) * 3;
    head.root.position.set(squid.x, y, squid.z);
    // It keeps an eye on the copter.
    const want = -Math.atan2(at.z - squid.z, at.x - squid.x);
    const turn = Math.atan2(Math.sin(want - head.root.rotation.y), Math.cos(want - head.root.rotation.y));
    head.root.rotation.y += turn * Math.min(1, f.dt * 1.5);
    head.root.rotation.z = Math.sin(time * 0.7) * 0.05;
    const hurt = Math.max(0, ...squid.arms.map((a) => (a.hurt >= 0 ? 1 - a.hurt / 90 : 0)));
    head.live(time, Math.max(-1, Math.min(1, (at.y - y) / 130)), hurt);

    squid.arms.forEach((state, i) => {
      const arm = f.motion.of(state);
      const { points, side, out, tan } = this;
      out.set(arm.x - squid.x, 0, arm.z - squid.z);
      const far = out.length() || 1;
      out.divideScalar(far);
      tan.set(-out.z, 0, out.x);
      const flail = state.hurt >= 0 ? Math.max(0, 1 - state.hurt / 90) : 0;
      // From under the head, down and out, then up to the tip.
      const foot = y - 16;
      const sag = Math.min(foot - 6, squid.y + 6);
      for (let k = 0; k < 8; k++) {
        const t = k / 7;
        const r = 9 + (far - 9) * (1 - (1 - t) ** 1.35);
        const low = foot * (1 - t) ** 2 + 2 * t * (1 - t) * sag + t * t * arm.y;
        const wave = Math.sin(time * 1.7 + i * 1.3 - t * 4) * 7 * Math.sin(Math.PI * t) + flail * Math.sin(time * 14 - t * 6) * 9 * t;
        points[k].set(squid.x + out.x * r + tan.x * wave, low, squid.z + out.z * r + tan.z * wave);
      }
      // The end is wound once round what it holds, or lashes about.
      const holds = state.holds >= 0;
      for (let k = 8; k < 13; k++) {
        const t = (k - 7) / 5;
        const a = t * 5.2;
        if (holds) {
          const r = 9.5 - t * 1.5;
          points[k].set(arm.x + out.x * (r - Math.cos(a) * r) + tan.x * Math.sin(a) * r, arm.y + 2 - t * 9, arm.z + out.z * (r - Math.cos(a) * r) + tan.z * Math.sin(a) * r);
        } else {
          const r = 12 * (1 - t * 0.55);
          points[k].set(arm.x + out.x * Math.sin(a) * r, arm.y + (1 - Math.cos(a)) * r + Math.sin(time * 3 + i) * 2 * t, arm.z + out.z * Math.sin(a) * r);
        }
      }
      side.copy(out).multiplyScalar(-1);
      side.y = -0.6;
      this.arms[i].lay(points, side.normalize());
    });
  }
}

