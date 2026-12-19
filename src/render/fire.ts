import * as THREE from 'three';
import { FIRE } from '../sim/constants';
import type { FireState, HoseState } from '../sim/game';
import { buildBurntPalm } from './models';

/** Blackened patch and a few charred beams where a level 6 fire burns. */
function buildScorch(seed: number): THREE.Group {
  const g = new THREE.Group();
  const mark = new THREE.Mesh(new THREE.CircleGeometry(26, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d1a18, transparent: true, opacity: 0.75, depthWrite: false }));
  mark.position.y = 0.6;
  mark.userData.noOutline = true;
  g.add(mark);
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(22, 3, 3), new THREE.MeshLambertMaterial({ color: 0x2a2320 }));
    b.position.set(Math.sin(seed + k * 1.9) * 8, 2 + k * 1.2, Math.cos(seed * 2 + k) * 8);
    b.rotation.set(0, k * 1.3 + seed, 0.2 * Math.sin(k + seed));
    g.add(b);
  }
  return g;
}

/**
 * Burning palms (Flames.ls) and the water hose (WaterNozzle.ls, WaterPlosh.ls).
 *
 * A flame is a few additive cones that flicker; their height follows the
 * simulated flame height, so water visibly knocks it down and it springs back.
 * Smoke rises from each fire, thick while it burns and thin and white once
 * it is out.
 */

/** Tongues of flame: outer ones red-orange and tall, inner ones yellow and shorter. */
const TONGUES: { color: number; x: number; z: number; r: number; h: number; opacity: number }[] = [
  { color: 0xff4a1a, x: 0, z: 0, r: 1, h: 1, opacity: 0.55 },
  { color: 0xff6a20, x: 7, z: 4, r: 0.6, h: 0.8, opacity: 0.6 },
  { color: 0xff6a20, x: -6, z: -5, r: 0.6, h: 0.75, opacity: 0.6 },
  { color: 0xff8a2a, x: -3, z: 7, r: 0.55, h: 0.9, opacity: 0.6 },
  { color: 0xffb030, x: 4, z: -6, r: 0.5, h: 0.7, opacity: 0.65 },
  { color: 0xffc43a, x: 0, z: 0, r: 0.55, h: 0.62, opacity: 0.7 },
  { color: 0xfff0a0, x: 1, z: 1, r: 0.32, h: 0.42, opacity: 0.75 },
];

/** A tongue of flame: round at the bottom, licking up to a point. Height 1, radius 1. */
function flameGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // Bulb low down, long taper to the tip.
    const r = Math.sin(Math.min(1, t * 3.2) * Math.PI * 0.5) * Math.pow(1 - t, 1.3);
    pts.push(new THREE.Vector2(Math.max(0.001, r), t));
  }
  pts[0].x = 0.001;
  return new THREE.LatheGeometry(pts, 14);
}
/** World height of a full flame: the original sprite is 183 px tall. */
const FLAME_SCALE = 0.75;

interface Puff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

interface FireView {
  root: THREE.Group;
  palm: THREE.Group;
  flames: THREE.Mesh[];
  glow: THREE.PointLight | null;
  puffs: Puff[];
  nextPuff: number;
}

export class FireLayer {
  private fires: FireView[] = [];
  private drops: THREE.Mesh[] = [];
  private nozzle: THREE.Group;
  private splash: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number }[] = [];
  private flameGeo = flameGeometry();
  private puffGeo = new THREE.IcosahedronGeometry(1, 1);

  constructor(private scene: THREE.Scene) {
    // Nozzle under the belly: a short brass pipe that swings with the jet.
    this.nozzle = new THREE.Group();
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.8, 9, 10).translate(0, -4.5, 0),
      new THREE.MeshLambertMaterial({ color: 0xc9a23a }),
    );
    this.nozzle.add(pipe);
    this.nozzle.visible = false;
    scene.add(this.nozzle);
    const dropMat = new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.8, depthWrite: false });
    const dropGeo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.visible = false;
      scene.add(m);
      this.drops.push(m);
    }
    const splashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
    const splashGeo = new THREE.SphereGeometry(1.3, 6, 4);
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(splashGeo, splashMat);
      m.visible = false;
      scene.add(m);
      this.splash.push({ mesh: m, vel: new THREE.Vector3(), age: 0 });
    }
  }

  /** New level or new attempt: one burnt palm and flame per fire. */
  build(fires: FireState[], lights: boolean): void {
    for (const f of this.fires) {
      this.scene.remove(f.root);
      f.root.traverse((n) => {
        const m = n as THREE.Mesh;
        if (m.geometry && m.geometry !== this.flameGeo && m.geometry !== this.puffGeo) m.geometry.dispose();
      });
    }
    this.fires = fires.map((f, i) => {
      const root = new THREE.Group();
      root.position.set(f.x, f.y, f.z);
      // Level 6 flames burn on roofs and bare ground: a scorch mark instead of a palm.
      const palm = f.bare ? buildScorch(i) : buildBurntPalm(i + 3);
      if (!f.bare) palm.scale.setScalar(1.5);
      palm.rotation.y = i * 1.7;
      root.add(palm);
      const flames = TONGUES.map((tg) => {
        const m = new THREE.Mesh(
          this.flameGeo,
          new THREE.MeshBasicMaterial({ color: tg.color, transparent: true, opacity: tg.opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
        );
        m.userData.noOutline = true;
        root.add(m);
        return m;
      });
      // A warm light on the ground near the copter's view is costly: only on high quality.
      let glow: THREE.PointLight | null = null;
      if (lights) {
        glow = new THREE.PointLight(0xff8a2a, 2.5, 260, 1.6);
        glow.position.set(0, 50, 0);
        root.add(glow);
      }
      const puffs: Puff[] = [];
      for (let k = 0; k < 10; k++) {
        const m = new THREE.Mesh(this.puffGeo, new THREE.MeshLambertMaterial({ color: 0x3d3a3f, transparent: true, opacity: 0, depthWrite: false, flatShading: true }));
        m.visible = false;
        root.add(m);
        puffs.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 1 });
      }
      this.scene.add(root);
      return { root, palm, flames, glow, puffs, nextPuff: i * 0.13 };
    });
  }

  update(fires: FireState[], hose: HoseState | null, copter: { x: number; y: number; z: number }, time: number, dt: number, wind: { x: number; z: number }): void {
    fires.forEach((f, i) => {
      const v = this.fires[i];
      if (!v) return;
      const h = Math.max(0, f.height) * FLAME_SCALE;
      const lit = f.state !== 'out' && h > 1;
      const full = Math.min(1, h / (FIRE.maxHeight * FLAME_SCALE));
      v.flames.forEach((m, k) => {
        m.visible = lit;
        if (!lit) return;
        const tg = TONGUES[k];
        // Each tongue flickers and sways on its own, leaning with the wind.
        const flick = 1 + 0.16 * Math.sin(time * (9 + k * 2.3) + i * 1.7) + 0.1 * Math.sin(time * (21 + k * 3.1) + k);
        const r = 24 * tg.r * (0.6 + 0.4 * full) * (1 + 0.08 * Math.sin(time * 13 + k));
        m.scale.set(r, h * tg.h * flick, r);
        m.position.set(tg.x * (0.5 + full), 2, tg.z * (0.5 + full));
        m.rotation.set(wind.z * 5 + Math.sin(time * 2.2 + k) * 0.08, 0, -wind.x * 5 + Math.cos(time * 1.9 + k) * 0.08);
      });
      if (v.glow) {
        v.glow.visible = lit;
        v.glow.intensity = (2 + Math.sin(time * 17 + i) * 0.5) * Math.min(1, h / 80);
      }
      // Smoke: thick and dark while burning, thin and pale while the embers die, then a last wisp.
      const smoking = f.state === 'burning' || f.state === 'dying' || v.puffs.some((p) => p.mesh.visible);
      v.nextPuff -= dt;
      if (smoking && v.nextPuff <= 0 && f.state !== 'out') {
        v.nextPuff = f.state === 'burning' ? 0.18 : 0.35;
        const p = v.puffs.find((pp) => !pp.mesh.visible);
        if (p) {
          p.mesh.visible = true;
          p.age = 0;
          p.life = 2.6 + Math.random();
          p.mesh.position.set((Math.random() - 0.5) * 12, Math.max(30, h * 0.9), (Math.random() - 0.5) * 12);
          p.vel.set(wind.x * 400 + (Math.random() - 0.5) * 8, 28 + Math.random() * 10, wind.z * 400 + (Math.random() - 0.5) * 8);
          (p.mesh.material as THREE.MeshLambertMaterial).color.set(f.state === 'burning' ? 0x3d3a3f : 0xc9c6c0);
        }
      }
      for (const p of v.puffs) {
        if (!p.mesh.visible) continue;
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1) {
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(8 + k * 26);
        (p.mesh.material as THREE.MeshLambertMaterial).opacity = 0.55 * (1 - k);
      }
    });

    // The hose: nozzle, flying drops and splashes where they land.
    this.nozzle.visible = !!hose;
    if (!hose) {
      for (const d of this.drops) d.visible = false;
      return;
    }
    this.nozzle.position.set(copter.x, copter.y - 12, copter.z);
    const ang = (Math.hypot(hose.swingX, hose.swingZ) * Math.PI) / 180;
    const yaw = Math.atan2(hose.swingZ, hose.swingX);
    // Tilt the pipe from straight down towards the swing direction.
    this.nozzle.rotation.set(0, -yaw, 0);
    this.nozzle.rotateZ(ang);
    hose.drops.forEach((d, i) => {
      const m = this.drops[i];
      if (!m) return;
      m.visible = d.active;
      if (!d.active) return;
      m.position.set(d.x, d.y, d.z);
      // WaterPlosh.ls: the drop sprite grows as it flies (width 2 -> 50).
      const s = Math.min(9, 2 + d.age * 0.8);
      m.scale.set(s, s * 1.6, s);
    });
    for (const p of hose.splashes) {
      for (let k = 0; k < 5; k++) {
        const sp = this.splash.find((x) => !x.mesh.visible);
        if (!sp) break;
        sp.mesh.visible = true;
        sp.age = 0;
        sp.mesh.position.set(p.x, p.y + 1, p.z);
        sp.vel.set((Math.random() - 0.5) * 70, 40 + Math.random() * 50, (Math.random() - 0.5) * 70);
      }
    }
    for (const sp of this.splash) {
      if (!sp.mesh.visible) continue;
      sp.age += dt;
      sp.vel.y -= 220 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      if (sp.age > 0.7) sp.mesh.visible = false;
    }
  }
}
