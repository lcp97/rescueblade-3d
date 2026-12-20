import * as THREE from 'three';
import { WRECK } from '../sim/constants';
import type { Game } from '../sim/game';
import { buildShipWreck } from './models';

/**
 * Storm weather (Lightning.ls and the DarkSkyDrop backdrop of level 5): dark
 * sky and fog, rain streaming past the camera, lightning bolts and flashes.
 * Also the ship wreck of ShipWreck.ls, rocking, with the spray of waves
 * crashing over it.
 */

const RAIN_COUNT = 1400;
const RAIN_BOX = 520;

export interface Lights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
  scene: THREE.Scene;
}

export class StormLayer {
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private bolt: THREE.Line;
  private on = false;
  /** Level 9 (VolcanoLightning.ls): flashes without the rain, under a red sky. */
  private volcanic = false;
  private wreck: THREE.Group | null = null;
  private spray: THREE.Mesh[] = [];
  private readonly base: { hemi: number; sun: number; fog: THREE.Color; bg: THREE.Color; near: number; far: number; sky: THREE.Color; ground: THREE.Color; sunColor: THREE.Color };
  /** The red moon of level 6's night sky (REDMOON backdrop). */
  private moon: THREE.Group;

  constructor(private readonly l: Lights) {
    const fog = l.scene.fog as THREE.Fog;
    this.base = {
      hemi: l.hemi.intensity,
      sun: l.sun.intensity,
      fog: fog.color.clone(),
      bg: (l.scene.background as THREE.Color).clone(),
      near: fog.near,
      far: fog.far,
      sky: l.hemi.color.clone(),
      ground: l.hemi.groundColor.clone(),
      sunColor: l.sun.color.clone(),
    };
    this.moon = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(260, 48), new THREE.MeshBasicMaterial({ color: 0xf1ecd6, fog: false }));
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(520, 48),
      new THREE.MeshBasicMaterial({ color: 0xb0603a, transparent: true, opacity: 0.25, fog: false, depthWrite: false }),
    );
    halo.position.z = -2;
    for (let k = 0; k < 7; k++) {
      const crater = new THREE.Mesh(new THREE.CircleGeometry(20 + (k % 3) * 18, 20), new THREE.MeshBasicMaterial({ color: 0xc9c3a8, fog: false }));
      crater.position.set(Math.sin(k * 2.4) * 150, Math.cos(k * 1.7) * 140, 1);
      this.moon.add(crater);
    }
    this.moon.add(disc, halo);
    this.moon.visible = false;
    this.moon.renderOrder = -1;
    l.scene.add(this.moon);
    this.rainPos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * RAIN_BOX;
      const y = Math.random() * RAIN_BOX - RAIN_BOX / 3;
      const z = (Math.random() - 0.5) * RAIN_BOX;
      this.rainPos.set([x, y, z, x - 2, y - 14, z - 1], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xbfd2e0, transparent: true, opacity: 0.45, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    l.scene.add(this.rain);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.bolt = new THREE.Line(boltGeo, new THREE.LineBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 1, fog: false }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    l.scene.add(this.bolt);
  }

  /** New level: storm or fair weather, and the wreck if there is one. */
  setLevel(game: Game): void {
    this.on = !!game.level.storm;
    this.volcanic = !!game.level.volcano;
    const fog = this.l.scene.fog as THREE.Fog;
    const skyMat = this.l.sky.material as THREE.MeshBasicMaterial;
    const night = !!game.level.night;
    this.moon.visible = night;
    this.l.hemi.color.copy(night ? new THREE.Color(0x8d86c8) : this.base.sky);
    this.l.hemi.groundColor.copy(night ? new THREE.Color(0x5a3a3a) : this.base.ground);
    this.l.sun.color.copy(night ? new THREE.Color(0xc8d4ff) : this.base.sunColor);
    if (this.volcanic) {
      // VOLCAN backdrop: a smoky red sky, the ground lit by the glow of the lava.
      skyMat.color.set(0xb0503a);
      fog.color.set(0x5a2c26);
      (this.l.scene.background as THREE.Color).set(0x5a2c26);
      fog.near = 900;
      fog.far = 3400;
      this.l.hemi.color.set(0xd88a6a);
      this.l.hemi.groundColor.set(0x4a2620);
      this.l.sun.color.set(0xffa070);
      this.l.hemi.intensity = this.base.hemi * 0.65;
      this.l.sun.intensity = this.base.sun * 0.55;
    } else if (game.level.theme === 'snow') {
      // Arctic sky (ARCTIC_1): deep blue overhead, pink at the horizon.
      skyMat.color.set(0xd9d2ff);
      fog.color.set(0xe9d9f0);
      (this.l.scene.background as THREE.Color).set(0xe9d9f0);
      fog.near = this.base.near;
      fog.far = this.base.far;
      this.l.hemi.intensity = this.base.hemi;
      this.l.sun.intensity = this.base.sun;
    } else if (night) {
      // Dark purple sky turning red at the horizon, under a big moon.
      skyMat.color.set(0x3d2a5a);
      fog.color.set(0x3a2232);
      (this.l.scene.background as THREE.Color).set(0x3a2232);
      fog.near = 900;
      fog.far = 3600;
      this.l.hemi.intensity = this.base.hemi * 0.5;
      this.l.sun.intensity = this.base.sun * 0.3;
    } else if (this.on) {
      skyMat.color.set(0x59616c);
      fog.color.set(0x4e5862);
      (this.l.scene.background as THREE.Color).set(0x4e5862);
      fog.near = 700;
      fog.far = 2600;
    } else {
      skyMat.color.set(0xffffff);
      fog.color.copy(this.base.fog);
      (this.l.scene.background as THREE.Color).copy(this.base.bg);
      fog.near = this.base.near;
      fog.far = this.base.far;
      this.l.hemi.intensity = this.base.hemi;
      this.l.sun.intensity = this.base.sun;
    }
    this.rain.visible = this.on;
    if (this.wreck) {
      this.l.scene.remove(this.wreck);
      this.wreck.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
      this.wreck = null;
    }
    for (const s of this.spray) this.l.scene.remove(s);
    this.spray = [];
    if (game.island.wreck) {
      this.wreck = buildShipWreck();
      this.l.scene.add(this.wreck);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
      const geo = new THREE.SphereGeometry(1, 10, 8);
      for (let i = 0; i < 9; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.visible = false;
        this.l.scene.add(m);
        this.spray.push(m);
      }
    }
  }

  update(game: Game, cam: THREE.Vector3, time: number, dt: number): void {
    if (this.moon.visible) {
      // Far away above the horizon, always facing the camera.
      this.moon.position.set(cam.x - 5200, cam.y + 2300, cam.z - 4200);
      this.moon.lookAt(cam);
    }
    // The wreck rocks in the swell; the spray of a breaking wave climbs its side.
    const spot = game.island.wreck;
    const w = game.wreck;
    if (this.wreck && spot && w) {
      this.wreck.position.set(spot.x, w.bob - 6, spot.z);
      this.wreck.rotation.set(0.12 + Math.sin(time * 0.9) * 0.03, -spot.angle, 0.05 + w.bob * 0.004);
      const [sx, sz] = game.island.wreckPoint(w.sprayAlong, WRECK.halfBeam + 6);
      const h = w.spray > 2 ? w.spray : 0;
      this.spray.forEach((m, k) => {
        m.visible = h > 0;
        if (!h) return;
        const f = k / this.spray.length;
        const r = 10 + f * 22 + Math.sin(time * 6 + k) * 3;
        m.position.set(sx + Math.sin(k * 2.3) * 14, WRECK.deck + w.bob + h * (0.15 + f * 0.75), sz + Math.cos(k * 1.7) * 14);
        m.scale.set(r, r * 1.4, r);
      });
    }
    if (this.volcanic) {
      // VolcanoLightning.ls: the flash fades by 10% a tick, flaring once more at 40%.
      const flash = this.flash(game);
      this.l.hemi.intensity = this.base.hemi * 0.65 + flash * 2;
      this.l.sun.intensity = this.base.sun * 0.55 + flash * 1.2;
      (this.l.sky.material as THREE.MeshBasicMaterial).color.setRGB(0.69 + flash * 0.3, 0.31 + flash * 0.6, 0.23 + flash * 0.7);
      this.drawBolt(game, flash);
      return;
    }
    if (!this.on) return;
    // Rain falls through a box that follows the camera, slanting with the wind.
    this.rain.position.copy(cam);
    const fall = 900 * dt;
    const drift = (game.wind.x * 2000 + 40) * dt;
    const driftZ = game.wind.z * 2000 * dt;
    const a = this.rainPos;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 6;
      let x = a[o] + drift;
      let y = a[o + 1] - fall;
      let z = a[o + 2] + driftZ;
      if (y < -RAIN_BOX / 3) y += RAIN_BOX;
      if (x > RAIN_BOX / 2) x -= RAIN_BOX;
      if (x < -RAIN_BOX / 2) x += RAIN_BOX;
      if (z > RAIN_BOX / 2) z -= RAIN_BOX;
      if (z < -RAIN_BOX / 2) z += RAIN_BOX;
      a[o] = x;
      a[o + 1] = y;
      a[o + 2] = z;
      a[o + 3] = x - 3;
      a[o + 4] = y - 16;
      a[o + 5] = z - 1;
    }
    (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    const flash = this.flash(game);
    this.l.hemi.intensity = this.base.hemi * 0.4 + flash * 2.4;
    this.l.sun.intensity = this.base.sun * 0.18 + flash * 1.6;
    (this.l.sky.material as THREE.MeshBasicMaterial).color.setScalar(0.13 + flash * 0.8);
    this.drawBolt(game, flash);
  }

  /** Lightning.ls: the flash fades by 10% a tick and flares once more at 40%. */
  private flash(game: Game): number {
    const since = (game.tick - game.lightningTick) / 30;
    if (game.lightningTick < 0 || since >= 0.35) return 0;
    const t = since * 30;
    return t < 6 ? 1 - t / 10 : t < 12 ? 1 - (t - 6) / 10 : 0;
  }

  private drawBolt(game: Game, flash: number): void {
    this.bolt.visible = flash > 0.3;
    if (this.bolt.visible && game.tick - game.lightningTick <= 1) {
      // A new jagged bolt from the clouds down to the sea.
      const p = this.bolt.geometry.attributes.position as THREE.BufferAttribute;
      const { x, z } = game.lightningAt;
      let bx = x;
      let bz = z;
      for (let k = 0; k < 16; k++) {
        const y = 900 - (k / 15) * 900;
        p.setXYZ(k, bx, y, bz);
        bx += (Math.random() - 0.5) * 70;
        bz += (Math.random() - 0.5) * 70;
      }
      p.needsUpdate = true;
    }
    (this.bolt.material as THREE.LineBasicMaterial).opacity = flash;
  }
}
