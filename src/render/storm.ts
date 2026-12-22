import * as THREE from 'three';
import { WRECK } from '../sim/constants';
import type { Game } from '../sim/game';
import { TileType } from '../sim/level';
import { Bolt, lightning } from './bolt';
import type { Motion } from './motion';
import type { Effects } from './effects';
import { buildShipWreck } from './models';
import { Weather } from './weather';

/**
 * Weather (Lightning.ls and the DarkSkyDrop backdrop of level 5): dark sky and
 * fog, rain streaming past the camera and bursting on the sea, lightning bolts
 * and flashes; light snow on level 7 and falling ash on level 9.
 * Also the ship wreck of ShipWreck.ls, rocking, with the spray of waves
 * crashing over it.
 */

/** Seconds a bolt stays in the sky, and how long it takes to come down. */
const BOLT_TIME = 0.42;
const BOLT_FALL = 0.06;
/** Height the bolts start from: up among the clouds. */
const CLOUDS = 620;

export interface Lights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
  scene: THREE.Scene;
}

export class StormLayer {
  private readonly weather: Weather;
  /** The stroke of the simulation, and a farther one where the player is looking. */
  private readonly bolts = [new Bolt(0x6f9dff), new Bolt(0x7f8cff)];
  private boltTime = Infinity;
  private struck = false;
  private lastFlash = -1;
  private readonly foot = new THREE.Vector3();
  private on = false;
  /** Level 9 (VolcanoLightning.ls): flashes without the rain, under a red sky. */
  private volcanic = false;
  private wreck: THREE.Group | null = null;
  private readonly base: { hemi: number; sun: number; fog: THREE.Color; bg: THREE.Color; near: number; far: number; sky: THREE.Color; ground: THREE.Color; sunColor: THREE.Color };
  /** The red moon of level 6's night sky (REDMOON backdrop). */
  private moon: THREE.Group;

  constructor(readonly l: Lights, private readonly fx: Effects) {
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
    this.weather = new Weather(l.scene);
    for (const b of this.bolts) l.scene.add(b.mesh);
  }

  /** Compiles the shader of the bolts (and arcs) ahead of time, so the first one does not stutter. */
  warmUp(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    renderer.compile(this.bolts[0].mesh, camera, scene);
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.weather.setQuality(q);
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
    this.weather.set(this.on ? 'rain' : game.level.id === 'rb7' ? 'snow' : this.volcanic ? 'ash' : null);
    this.boltTime = Infinity;
    this.lastFlash = -1;
    for (const b of this.bolts) b.show(0);
    if (this.wreck) {
      this.l.scene.remove(this.wreck);
      this.wreck.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
      this.wreck = null;
    }
    if (game.island.wreck) {
      this.wreck = buildShipWreck();
      this.l.scene.add(this.wreck);
    }
  }

  update(game: Game, camera: THREE.Camera, motion: Motion, time: number, dt: number): void {
    const cam = camera.position;
    if (this.moon.visible) {
      // Far away above the horizon, always facing the camera.
      this.moon.position.set(cam.x - 5200, cam.y + 2300, cam.z - 4200);
      this.moon.lookAt(cam);
    }
    // The wreck rocks in the swell; the spray of a breaking wave climbs its side.
    const spot = game.island.wreck;
    const w = game.wreck && motion.of(game.wreck);
    if (this.wreck && spot && w) {
      this.wreck.position.set(spot.x, w.bob - 6, spot.z);
      this.wreck.rotation.set(0.12 + Math.sin(time * 0.9) * 0.03, -spot.angle, 0.05 + w.bob * 0.004);
      const [sx, sz] = game.island.wreckPoint(w.sprayAlong, WRECK.halfBeam + 6);
      if (w.spray > 6) this.fx.breaker(sx, 4 + w.bob, sz, WRECK.deck + w.spray * 0.8, dt);
    }
    if (this.volcanic) {
      // VolcanoLightning.ls: the flash fades by 10% a tick, flaring once more at 40%.
      const flash = this.flash(game);
      this.l.hemi.intensity = this.base.hemi * 0.65 + flash * 1.3;
      this.l.sun.intensity = this.base.sun * 0.55 + flash * 1;
      (this.l.sky.material as THREE.MeshBasicMaterial).color.setRGB(0.69 + flash * 0.2, 0.31 + flash * 0.3, 0.23 + flash * 0.36);
      this.drawBolts(game, camera, dt);
      this.weather.update(cam, game.wind, 1 + flash, dt);
      return;
    }
    this.weather.update(cam, game.wind, 1, dt);
    if (!this.on) return;
    const flash = this.flash(game);
    // A flash lights the clouds and the sea a cold blue-white; it does not bring the day back.
    this.l.hemi.intensity = this.base.hemi * 0.4 + flash * 1.5;
    this.l.sun.intensity = this.base.sun * 0.18 + flash * 1.1;
    (this.l.sky.material as THREE.MeshBasicMaterial).color.setRGB(0.13 + flash * 0.4, 0.13 + flash * 0.43, 0.13 + flash * 0.52);
    this.weather.update(cam, game.wind, 0.55 + flash * 0.9, dt);
    this.drawBolts(game, camera, dt);
    this.rainOnGround(game, camera, dt);
  }

  /** Lightning.ls: the flash fades by 10% a tick and flares once more at 40%. */
  private flash(game: Game): number {
    const since = (game.tick - game.lightningTick) / 30;
    if (game.lightningTick < 0 || since >= 0.35) return 0;
    const t = since * 30;
    return t < 6 ? 1 - t / 10 : t < 12 ? 1 - (t - 6) / 10 : 0;
  }

  private drawBolts(game: Game, camera: THREE.Camera, dt: number): void {
    if (game.lightningTick >= 0 && game.lightningTick !== this.lastFlash && game.tick - game.lightningTick < 4) {
      // A new stroke, from the clouds down to the sea.
      this.boltTime = 0;
      this.struck = false;
      const { x, z } = game.lightningAt;
      this.foot.set(x, game.island.surfaceAt(x, z).height, z);
      lightning(this.bolts[0], new THREE.Vector3(x + (Math.random() - 0.5) * 260, CLOUDS, z + (Math.random() - 0.5) * 260), this.foot, 15);
      // Remake: the stroke is often behind the player, so a farther one falls in view.
      const look = camera.getWorldDirection(new THREE.Vector3());
      const a = Math.atan2(look.z, look.x) + (Math.random() - 0.5) * 0.9;
      const d = 1900 + Math.random() * 900;
      const far = new THREE.Vector3(camera.position.x + Math.cos(a) * d, 0, camera.position.z + Math.sin(a) * d);
      lightning(this.bolts[1], far.clone().add(new THREE.Vector3((Math.random() - 0.5) * 500, CLOUDS * 1.5, (Math.random() - 0.5) * 500)), far, 17);
      // The clouds it comes out of light up.
      this.fx.glow(x, CLOUDS, z, 420, 0x86a4ff, 2.2, 1.6);
      this.fx.glow(far.x, CLOUDS * 1.4, far.z, 620, 0x7f95ff, 1.7, 1.6);
    }
    this.lastFlash = game.lightningTick;
    this.boltTime += dt;
    const t = this.boltTime;
    if (t >= BOLT_TIME) {
      for (const b of this.bolts) b.show(0);
      return;
    }
    const grow = Math.min(1, t / BOLT_FALL + 0.12);
    if (grow >= 1 && !this.struck) {
      this.struck = true;
      const f = this.foot;
      this.fx.glow(f.x, f.y + 75, f.z, 105, 0x9db8ff, 3, 1.4);
      this.fx.sparks(f.x, f.y + 3, f.z, 16, 130, f.y, 0xd5e4ff);
      if (f.y < 1) this.fx.splash(f.x, f.y, f.z, 2.6);
      else this.fx.thud('grass', f.x, f.y, f.z, 1.6);
    }
    // It flares when it lands, dims, and strikes again down the same channel.
    const pulse = t < 0.14 ? 1 - (t / 0.14) * 0.7 : t < 0.19 ? 0.95 : 0.95 * (1 - (t - 0.19) / (BOLT_TIME - 0.19)) ** 1.4;
    this.bolts[0].show(pulse, grow);
    this.bolts[1].show(pulse * 0.8, Math.min(1, t / (BOLT_FALL * 1.6)));
  }

  /** Drops bursting on whatever lies around the copter, and rings on the sea. */
  private rainOnGround(game: Game, camera: THREE.Camera, dt: number): void {
    const c = game.copter;
    for (let k = this.fx.p.count(150, dt); k > 0; k--) {
      // Between the camera and a little beyond the copter, where they can be made out.
      const f = Math.random() * 1.5;
      const x = camera.position.x + (c.x - camera.position.x) * f + (Math.random() - 0.5) * 300;
      const z = camera.position.z + (c.z - camera.position.z) * f + (Math.random() - 0.5) * 300;
      const s = game.island.surfaceAt(x, z);
      this.fx.plip(x, s.height, z, 1 + Math.random() * 0.8, s.type === TileType.Sea || s.type === TileType.Shallows);
    }
  }
}
