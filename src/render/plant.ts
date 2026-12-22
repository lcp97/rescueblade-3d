import * as THREE from 'three';
import { FUEL_ROD, STEAM_VALVE } from '../sim/constants';
import type { Game } from '../sim/game';
import { Bolt, jag } from './bolt';
import type { Motion } from './motion';
import type { Effects } from './effects';
import { buildFuelRod, buildSteamValve } from './models';

/**
 * Level 6 power plant, the moving parts: fuel rods rising out of their pods
 * and glowing until the hose cools them (FuelRod.ls), steam valves whose jet
 * the hose knocks shut (SteamValve.ls), and the arcs transformers throw at the
 * cable guy or the copter (Transformer.ls). The buildings are static and come
 * with the island (world.ts).
 */

const HOT = new THREE.Color(0xe8ff3a);
const WARM = new THREE.Color(0xff9a2a);
const COLD = new THREE.Color(0x46524a);
/** Seconds an arc keeps its shape before it jumps to a new one. */
const ARC_HOLD = 0.045;

interface ValveView {
  root: THREE.Group;
  wheel: THREE.Group;
}

export class PlantLayer {
  private group = new THREE.Group();
  private rods: { root: THREE.Group; core: THREE.Mesh }[] = [];
  private valves: ValveView[] = [];
  private arcs: { bolt: Bolt; hold: number }[] = [];

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    scene.add(this.group);
  }

  /** New level or new attempt. */
  build(game: Game): void {
    this.scene.remove(this.group);
    for (const a of this.arcs) a.bolt.dispose();
    this.group.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.rods = game.rods.map(() => {
      const r = buildFuelRod(FUEL_ROD.length);
      (r.core.material as THREE.MeshBasicMaterial) = (r.core.material as THREE.MeshBasicMaterial).clone();
      this.group.add(r.root);
      return r;
    });
    this.valves = game.island.valves.map((v) => {
      const { root, wheel } = buildSteamValve(STEAM_VALVE.halfWidth, STEAM_VALVE.height);
      root.position.set(v.x, v.base - 2, v.z);
      root.rotation.y = -v.angle + Math.PI;
      this.group.add(root);
      return { root, wheel };
    });
    this.arcs = game.island.transformers.map(() => {
      const bolt = new Bolt(0x3f8cff);
      this.group.add(bolt.mesh);
      return { bolt, hold: 0 };
    });
  }

  update(game: Game, man: THREE.Vector3, copter: THREE.Vector3, motion: Motion, time: number, dt: number): void {
    game.rods.forEach((state, i) => {
      const r = motion.of(state);
      const v = this.rods[i];
      if (!v) return;
      v.root.position.set(r.x, r.y, r.z);
      const mat = v.core.material as THREE.MeshBasicMaterial;
      const k = r.glow / FUEL_ROD.glowMax;
      if (r.state === 'cooled') mat.color.copy(COLD);
      else if (r.state === 'out') mat.color.copy(WARM).lerp(HOT, k).multiplyScalar(0.6 + 0.4 * k);
      else mat.color.copy(HOT).multiplyScalar(0.55 + 0.45 * k);
      // A cooling rod hisses: it shakes a little.
      v.root.rotation.z = r.state === 'out' ? Math.sin(time * 40) * 0.01 * k : 0;
    });

    game.island.valves.forEach((spot, i) => {
      const v = this.valves[i];
      const st = game.valves[i];
      if (!v) return;
      v.wheel.rotation.z = (motion.of(st).angle * Math.PI) / 180;
      const height = game.steamHeight(i);
      if (st.state === 'steam') this.fx.steamJet(spot.x, spot.top, spot.z, height, dt);
      // Shut: it only leaks a little.
      else if (Math.random() < dt * 5) this.fx.steam(spot.x, spot.top, spot.z, 1, 0.4, 16);
    });

    game.island.transformers.forEach((t, i) => {
      const st = game.transformers[i];
      const arc = this.arcs[i];
      if (!arc) return;
      if (st.arc === null) {
        arc.bolt.show(0);
        arc.hold = 0;
        return;
      }
      const target = st.arc === 'man' ? man : copter;
      const along = (st.from / 96) * 24;
      arc.hold -= dt;
      if (arc.hold <= 0 && dt > 0) {
        arc.hold = ARC_HOLD * (0.7 + Math.random() * 0.8);
        const a = new THREE.Vector3(t.x + along * Math.cos(t.angle), t.top, t.z + along * Math.sin(t.angle));
        const b = new THREE.Vector3(target.x, target.y - (st.arc === 'man' ? 0 : 12), target.z);
        const { bolt } = arc;
        bolt.clear();
        const main = jag(a, b, 0.3, 5);
        bolt.add(main, [6, 4.5]);
        bolt.add(jag(a, b, 0.42, 4), [3.2, 2.4], 0.6);
        // Tongues that lick out and find nothing.
        for (let k = 0; k < 4; k++) {
          const p = main[4 + Math.floor(Math.random() * 24)];
          const reach = 10 + Math.random() * 20;
          bolt.add(jag(p, p.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).multiplyScalar(reach * 2)), 0.35, 3), [2.4, 0.8], 0.5);
        }
        bolt.commit();
        this.fx.sparks(a.x, a.y, a.z, 2, 55, t.base, 0x9fd0ff);
        this.fx.sparks(b.x, b.y, b.z, 3, 60, undefined, 0xbfe0ff);
        this.fx.glow(a.x, a.y, a.z, 34, 0x3f8cff, 2.2, 0.5);
        this.fx.glow(b.x, b.y, b.z, 40, 0x5fa4ff, 2.4, 0.5);
      }
      arc.bolt.show(0.75 + Math.random() * 0.25);
    });
  }
}
