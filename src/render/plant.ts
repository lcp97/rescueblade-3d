import * as THREE from 'three';
import { FUEL_ROD, STEAM_VALVE } from '../sim/constants';
import type { Game } from '../sim/game';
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
const PUFFS = 14;
const ARC_POINTS = 12;

interface ValveView {
  root: THREE.Group;
  wheel: THREE.Group;
  puffs: { mesh: THREE.Mesh; age: number; life: number; vel: THREE.Vector3 }[];
  next: number;
}

export class PlantLayer {
  private group = new THREE.Group();
  private rods: { root: THREE.Group; core: THREE.Mesh }[] = [];
  private valves: ValveView[] = [];
  private arcs: THREE.Mesh[][] = [];
  private puffGeo = new THREE.IcosahedronGeometry(1, 3);

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** New level or new attempt. */
  build(game: Game): void {
    this.scene.remove(this.group);
    this.group.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && m.geometry !== this.puffGeo) m.geometry.dispose();
    });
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
      const puffs = Array.from({ length: PUFFS }, () => {
        const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color: 0xdfe4ea, transparent: true, opacity: 0, depthWrite: false }));
        m.visible = false;
        m.userData.noOutline = true;
        this.group.add(m);
        return { mesh: m, age: 0, life: 1, vel: new THREE.Vector3() };
      });
      return { root, wheel, puffs, next: 0 };
    });
    this.arcs = game.island.transformers.map(() =>
      [
        [0xffffff, 0.9],
        [0x8cc8ff, 2.2],
        [0x4f8fff, 1.2],
      ].map(([color, r]) => {
        const bolt = new THREE.Mesh(
          new THREE.BufferGeometry(),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
        );
        bolt.userData.radius = r;
        bolt.userData.noOutline = true;
        bolt.frustumCulled = false;
        bolt.visible = false;
        this.group.add(bolt);
        return bolt;
      }),
    );
  }

  update(game: Game, man: THREE.Vector3, copter: THREE.Vector3, time: number, dt: number): void {
    game.rods.forEach((r, i) => {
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
      v.wheel.rotation.z = (st.angle * Math.PI) / 180;
      const height = game.steamHeight(i);
      v.next -= dt;
      if (st.state === 'steam' && v.next <= 0) {
        v.next = 0.05;
        const p = v.puffs.find((pp) => !pp.mesh.visible);
        if (p) {
          p.mesh.visible = true;
          p.age = 0;
          p.life = 0.55 + Math.random() * 0.25;
          p.mesh.position.set(spot.x + (Math.random() - 0.5) * 4, spot.top, spot.z + (Math.random() - 0.5) * 4);
          p.vel.set((Math.random() - 0.5) * 20, height / p.life, (Math.random() - 0.5) * 20);
        }
      }
      for (const p of v.puffs) {
        if (!p.mesh.visible) continue;
        p.age += dt;
        const f = p.age / p.life;
        if (f >= 1) {
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(5 + f * 22);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - f) * (st.state === 'steam' ? 1 : 0.5);
      }
    });

    game.island.transformers.forEach((t, i) => {
      const st = game.transformers[i];
      const lines = this.arcs[i];
      if (!lines) return;
      const on = st.arc !== null;
      for (const l of lines) l.visible = on;
      if (!on) return;
      const target = st.arc === 'man' ? man : copter;
      const c = Math.cos(t.angle);
      const s = Math.sin(t.angle);
      const along = (st.from / 96) * 24;
      const ax = t.x + along * c;
      const az = t.z + along * s;
      const ay = t.top;
      // A fresh jagged bolt every frame: a white core in a blue glow, and a thinner fork.
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j < ARC_POINTS; j++) {
        const f = j / (ARC_POINTS - 1);
        const jit = j === 0 || j === ARC_POINTS - 1 ? 0 : 14;
        pts.push(
          new THREE.Vector3(
            ax + (target.x - ax) * f + (Math.random() - 0.5) * jit,
            ay + (target.y - ay) * f + (Math.random() - 0.5) * jit,
            az + (target.z - az) * f + (Math.random() - 0.5) * jit,
          ),
        );
      }
      const fork = pts.map((p, j) => (j === 0 || j === ARC_POINTS - 1 ? p.clone() : p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20))));
      lines.forEach((l, k) => {
        l.geometry.dispose();
        l.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(k === 2 ? fork : pts, false, 'catmullrom', 0.1), ARC_POINTS * 2, l.userData.radius, 5);
        (l.material as THREE.MeshBasicMaterial).opacity = k === 1 ? 0.35 + 0.2 * Math.random() : 0.6 + 0.4 * Math.random();
      });
    });
  }
}
