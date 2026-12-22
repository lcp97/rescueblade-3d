import * as THREE from 'three';
import { Game } from '../sim/game';
import { solidsOf, sphereVsBox, sphereVsSolid } from '../sim/collide';
import { buildBuoy, buildChest, buildFuelCan, buildRaft, buildSurvivor, buildToolbox, buildWeatherBalloon, buildWinchMan } from './models';
import { buildCopter, CopterModel, YELLOW } from './copter';
import { layerIndex, setSurfaceQuality, TEX } from './surfaces';
import { ENV } from './toon';
import { TileType } from '../sim/level';
import type { Person } from './people';
import { SNOW_SURVIVOR, TICK_RATE, WINCH } from '../sim/constants';
import { FireLayer } from './fire';
import { StormLayer } from './storm';
import { PlantLayer } from './plant';
import { SnowLayer } from './snow';
import { ArcticLayer } from './arctic';
import { VolcanoLayer } from './volcano';
import { buildWorld, Gull, LOD_DISTANCE, SWAY, WorldView } from './world';
import { Wreck, WreckKind } from './wreck';
import { Cascades, PostFx } from './post';

/** Light beam and floating marker over a goal still to reach. */
interface Beacon {
  root: THREE.Group;
  beam: THREE.Mesh;
  marker: THREE.Mesh;
}

const BEACON_YELLOW = 0xffd23f;
const BEACON_BASE = 0xf0642d;
const BEAM_HEIGHT = 700;

function buildBeacon(color: number): Beacon {
  const root = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 16, BEAM_HEIGHT, 16, 1, true).translate(0, BEAM_HEIGHT / 2, 0),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  beam.renderOrder = 2;
  // A chevron pointing down, floating above the goal.
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(9, 16, 4).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, fog: false }),
  );
  root.add(beam, marker);
  root.visible = false;
  return { root, beam, marker };
}

export type CameraMode = 'chase' | 'high' | 'side';
const CAMERA_MODES: CameraMode[] = ['chase', 'high', 'side'];

const SKY_TOP = new THREE.Color(0x58b6f0);
const SKY_HORIZON = new THREE.Color(0xcdeefa);

export interface Snapshot {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
}

export function snapshot(g: Game): Snapshot {
  const c = g.copter;
  return { x: c.x, y: c.y, z: c.z, heading: c.heading, pitch: c.pitch, roll: c.roll };
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function skyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(9000, 24, 12);
  const col: number[] = [];
  const pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / 9000);
    c.copy(SKY_HORIZON).lerp(SKY_TOP, Math.pow(t, 0.6));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  // Painted high clouds, a shade lighter than the sky behind them whatever its colour.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTex = TEX.uTex;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkyDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkyDir = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkyDir;\nuniform sampler2DArray uTex;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 dir = normalize(vSkyDir);
        vec2 high = dir.xz / (max(dir.y, 0.0) + 0.22);
        float wisp = max(texture(uTex, vec3(high * 0.31, ${layerIndex('cirrus')}.0)).x - 0.19, 0.0) * 1.6;
        float bank = texture(uTex, vec3(high.yx * 0.23 + 0.37, ${layerIndex('cirrus')}.0)).w;
        float veil = min(wisp * 0.8 + bank * 0.45, 1.0) * smoothstep(0.02, 0.22, dir.y);
        float bright = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(bright), 0.75) * 1.08, veil);`,
      );
  };
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -1;
  return m;
}

/** Three.js view of a Game. Reads the simulation, never writes to it. */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  cameraMode: CameraMode = 'chase';
  /** Camera heading on the map (radians), for the compass and mini-map. */
  cameraYaw = 0;

  private world: WorldView;
  private copter: CopterModel;
  private buoys: { root: THREE.Group; tilt: THREE.Group; lamp: THREE.Mesh }[] = [];
  private sun: THREE.DirectionalLight;
  private blob: THREE.Mesh;
  private smoke: THREE.Mesh[] = [];
  private smokeIndex = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private rotorAngle = 0;
  private time = 0;
  private sky: THREE.Mesh;
  private feathers: { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; age: number; life: number }[] = [];
  private winchMan: { root: THREE.Group; legs: THREE.Object3D[] };
  private cable: THREE.Mesh;
  private pickups: THREE.Group[] = [];
  private survivors: (Person & { homeTime: number })[] = [];
  private rafts: THREE.Group[] = [];
  /** YellowCopter.ls aircraft, with the rope ladder their rider hangs from. */
  private traffic: { model: CopterModel; ladder: THREE.Mesh; rotor: number }[] = [];
  private man = new THREE.Vector3();
  private spray: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number; life: number }[] = [];
  private sprayIndex = 0;
  /** Suspension: how far the body has sunk onto the skids, and how fast. */
  private susp = 0;
  private suspVel = 0;
  private lastTick = -1;
  private lastSmokeTime = -1;
  private sparks: { mesh: THREE.Mesh; vel: THREE.Vector3; age: number }[] = [];
  private sparkIndex = 0;
  private shakeAmp = 0;
  /** Camera shake on/off (options). */
  shakeEnabled = true;
  private buoyBeacons: Beacon[] = [];
  private pickupBeacons: Beacon[] = [];
  private levelId = '';
  private quality: 'low' | 'medium' | 'high' = 'high';
  private washRing: THREE.Mesh;
  /** High quality extras: post-processing and cascaded shadows (?fx=0 turns them off). */
  private post: PostFx | null = null;
  private cascades: Cascades | null = null;
  private readonly fancyAllowed = new URLSearchParams(location.search).get('fx') !== '0';
  private width = 1;
  private height = 1;
  private padBeacons: Beacon[] = [];
  private wreck: Wreck;
  private fire: FireLayer;
  private storm: StormLayer;
  private plant: PlantLayer;
  private snow: SnowLayer;
  private arctic: ArcticLayer;
  private volcano: VolcanoLayer;
  /** Camera heading when the copter was destroyed; the camera then circles the wreck. */
  private wreckHeading = 0;
  private lastHeading = 0;

  constructor(canvas: HTMLCanvasElement, private game: Game) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // The wreck's broken hull is cut with clipping planes.
    this.renderer.localClippingEnabled = true;

    this.camera = new THREE.PerspectiveCamera(60, 1, 2, 12000);
    this.scene.fog = new THREE.Fog(SKY_HORIZON, 1400, 4200);
    this.scene.background = SKY_HORIZON;
    this.sky = skyDome();
    this.scene.add(this.sky);

    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x5c8a4a, 1.3);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff3d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -420;
    sc.right = sc.top = 420;
    sc.near = 10;
    sc.far = 2000;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    this.storm = new StormLayer({ hemi, sun: this.sun, sky: this.sky, scene: this.scene });

    this.world = this.buildLevel();
    this.copter = buildCopter();
    this.scene.add(this.copter.root);
    this.wreck = new Wreck(this.scene, this.copter, () => this.game.island);

    // Winch man on his cable, and the props he can hook.
    this.winchMan = buildWinchMan();
    this.winchMan.root.visible = false;
    this.scene.add(this.winchMan.root);
    this.cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1, 6).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ color: 0x2b2d33 }),
    );
    this.cable.visible = false;
    this.scene.add(this.cable);
    this.fire = new FireLayer(this.scene);
    this.plant = new PlantLayer(this.scene);
    this.snow = new SnowLayer(this.scene);
    this.arctic = new ArcticLayer(this.scene);
    this.volcano = new VolcanoLayer(this.scene);
    this.buildPickups();

    // Rotor wash: spray off the water and sand kicked up under the copter.
    const sprayGeo = new THREE.SphereGeometry(1.6, 6, 4);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(sprayGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      m.visible = false;
      this.scene.add(m);
      this.spray.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 1 });
    }

    // Rotor wash on land: a ring of flattened grass, sand or snow that ripples outwards.
    const ringGeo = new THREE.RingGeometry(8, 70, 48, 1);
    // Polar texture coordinates: u around the ring, v outwards.
    const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % 49) / 48, Math.floor(i / 49));
    this.washRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ map: washTexture(), alphaMap: washFade(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.washRing.rotation.x = -Math.PI / 2;
    this.washRing.visible = false;
    this.scene.add(this.washRing);

    // Round blob shadow under the copter, like the original copterShadow sprite.
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(26, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.scene.add(this.blob);

    const featherGeo = new THREE.SphereGeometry(1, 8, 4).scale(1.2, 0.15, 3.2);
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(
        featherGeo,
        new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffffff : 0xc9ced6, transparent: true, depthWrite: false }),
      );
      m.visible = false;
      this.scene.add(m);
      this.feathers.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, life: 1 });
    }
    // Leaves shredded by the rotor: they flutter down like the feathers.
    const leafGeo = new THREE.SphereGeometry(1, 6, 3).scale(1.6, 0.2, 2.6);
    const leafColors = [0x3fa34d, 0x5fae45, 0x2f7f3a, 0x8cc152];
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(leafGeo, new THREE.MeshBasicMaterial({ color: leafColors[i % 4], transparent: true, depthWrite: false }));
      m.visible = false;
      m.userData.leaf = true;
      this.scene.add(m);
      this.feathers.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, life: 1 });
    }


    const sparkGeo = new THREE.SphereGeometry(0.7, 5, 3);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd23f : 0xff8a2a }));
      m.visible = false;
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel: new THREE.Vector3(), age: 0 });
    }

    const smokeMat = new THREE.MeshLambertMaterial({ color: 0x55535a, transparent: true, opacity: 0.6, flatShading: true });
    for (let i = 0; i < 28; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 3), smokeMat.clone());
      s.visible = false;
      this.scene.add(s);
      this.smoke.push(s);
    }
    this.wreck.warmUp(this.renderer, this.camera, this.scene);
  }

  private buildPickups(): void {
    // Free the old models' geometry (their materials are shared and stay).
    const drop = (o: THREE.Object3D) => {
      this.scene.remove(o);
      o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    };
    for (const sv of this.survivors) drop(sv.root);
    for (const r of this.rafts) drop(r);
    this.fire.build(this.game.fires, this.quality === 'high');
    this.plant.build(this.game);
    this.snow.build(this.game);
    this.arctic.build(this.game);
    this.volcano.build(this.game);
    for (const t of this.traffic) {
      drop(t.model.root);
      drop(t.ladder);
    }
    this.rafts = this.game.island.rafts.map((r) => {
      const raft = buildRaft(r.radius);
      raft.position.set(r.x, 0, r.z);
      this.scene.add(raft);
      return raft;
    });
    this.traffic = this.game.island.traffic.map((tr, i) => {
      const model = buildCopter(YELLOW);
      model.hoistTip.set(0, 0, 0);
      if (this.game.level.traffic?.[i]?.kind === 'balloon') {
        // Level 7 weather balloons fly the same route.
        model.body.visible = false;
        model.rotor.visible = false;
        model.root.add(buildWeatherBalloon());
      }
      this.scene.add(model.root);
      const ladder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, -0.5, 0),
        new THREE.MeshLambertMaterial({ color: 0xd8c9a8 }),
      );
      ladder.visible = tr.rider;
      this.scene.add(ladder);
      return { model, ladder, rotor: 0 };
    });
    const looks: [number, number, number][] = [
      [0xffd23f, 0x5a3a22, 0xf2c29a],
      [0x3fb88a, 0x1d1a2b, 0xc98b5e],
      [0xe8262b, 0xe0b04a, 0xf6d2b0],
    ];
    // Rig crews wear orange overalls; the rider under the yellow helicopter is in red.
    const crew: [number, number, number][] = [
      [0xf28c28, 0x5a3a22, 0xf2c29a],
      [0xf28c28, 0x1d1a2b, 0xc98b5e],
      [0xf0b429, 0xe0b04a, 0xf6d2b0],
    ];
    const rig = this.game.level.oilRigStageX !== undefined;
    // Level 8 sailors in navy blue.
    const sailors: [number, number, number][] = [
      [0x1f3f8f, 0x5a3a22, 0xf2c29a],
      [0x27408a, 0x1d1a2b, 0xc98b5e],
      [0x1f3f8f, 0xe0b04a, 0xf6d2b0],
    ];
    const navy = !!this.game.level.sea;
    this.survivors = this.game.survivors.map((s, i) => {
      const [shirt, hair, skin] = s.carrier !== undefined ? looks[2] : (navy ? sailors : rig ? crew : looks)[i % 3];
      const m = buildSurvivor(shirt, hair, skin, navy ? 'sailor' : rig && s.carrier === undefined ? 'rig' : 'islander');
      this.scene.add(m.root);
      return { ...m, homeTime: -1 };
    });
    for (const b of this.pickupBeacons) {
      drop(b.root);
      (b.beam.material as THREE.Material).dispose();
      (b.marker.material as THREE.Material).dispose();
    }
    this.pickupBeacons = this.game.level.goal === 'pickups' ? this.game.pickups.map(() => buildBeacon(BEACON_YELLOW)) : [];
    for (const b of this.pickupBeacons) this.scene.add(b.root);
    for (const p of this.pickups) drop(p);
    this.pickups = this.game.pickups.map((p, i) => {
      const m = p.kind === 'treasure' ? buildChest() : p.kind === 'fuel' ? buildFuelCan() : buildToolbox();
      m.rotation.y = i * 2.3 + 0.7;
      this.scene.add(m);
      return m;
    });
  }

  /**
   * Island, buoys and goal beacons of the current level. Called again when
   * the player picks another level; the old ones are removed and freed.
   */
  private buildLevel(): WorldView {
    const game = this.game;
    const drop = (o: THREE.Object3D) => {
      this.scene.remove(o);
      o.traverse((n) => {
        const m = n as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          // Pad markings and signs are painted per level: free their textures too.
          (mat as THREE.MeshToonMaterial).map?.dispose();
          mat.dispose();
        }
      });
    };
    if (this.world) drop(this.world.group);
    for (const b of this.buoys) drop(b.root);
    for (const b of [...this.buoyBeacons, ...this.padBeacons]) drop(b.root);
    this.buoys = [];
    this.buoyBeacons = [];
    this.padBeacons = [];

    const world = buildWorld(game.island);
    this.scene.add(world.group);
    if (game.level.storm || game.level.night || game.level.volcano) {
      // Storm clouds (grey, heavy and lower), or clouds at night.
      world.sea.setStorm(true);
      world.clouds.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (!mesh.isMesh) return;
        // The cloud material is shared with calm levels: tint a copy.
        const m = (mesh.material as THREE.MeshLambertMaterial).clone();
        const dim = game.level.night ? 0.2 : 0.45;
        m.color.multiplyScalar(dim);
        m.emissive.multiplyScalar(dim);
        mesh.material = m;
      });
      world.clouds.position.y = -60;
    }
    for (let i = 0; i < game.buoys.length; i++) {
      const b = buildBuoy();
      this.scene.add(b.root);
      this.buoys.push(b);
    }
    // Goal beacons: visible from far away, so the next goal is easy to spot.
    for (let i = 0; i < game.buoys.length; i++) {
      const b = buildBeacon(BEACON_YELLOW);
      this.scene.add(b.root);
      this.buoyBeacons.push(b);
    }
    for (const p of game.island.helipads) {
      const b = buildBeacon(p.isBase ? BEACON_BASE : BEACON_YELLOW);
      this.scene.add(b.root);
      this.padBeacons.push(b);
    }
    this.levelId = game.level.id;
    this.storm.setLevel(game);
    this.setReflections();
    return world;
  }

  /** Glossy models mirror the sky, the light and the ground of the level. */
  private setReflections(): void {
    const fog = this.scene.fog as THREE.Fog;
    const hemi = this.storm.l.hemi;
    ENV.uEnvHorizon.value.copy(fog.color);
    ENV.uEnvTop.value.copy(SKY_TOP).multiply((this.sky.material as THREE.MeshBasicMaterial).color);
    ENV.uEnvGround.value.copy(hemi.groundColor).multiplyScalar(0.8);
    const { storm, night, volcano } = this.game.level;
    ENV.uEnvSun.value.copy(this.sun.color).multiplyScalar(storm ? 0.15 : night ? 0.35 : volcano ? 0.6 : 1);
  }

  setGame(game: Game): void {
    const newLevel = game.level.id !== this.levelId;
    this.game = game;
    if (newLevel) {
      this.world = this.buildLevel();
      this.applyDetail();
      this.buildPickups();
    } else {
      // Same level again: the models are still good, only their state starts over.
      for (const sv of this.survivors) sv.homeTime = -1;
    }
    this.camInit = false;
    this.resetGulls();
    this.wreck.reset();
    this.copter.root.visible = true;
  }

  /** The copter is destroyed: it blows up, or (in the sea) breaks up and sinks. */
  destroy(kind: WreckKind): void {
    if (this.wreck.active) return;
    this.wreckHeading = this.lastHeading;
    const c = this.game.copter;
    // Velocity in units per second (the sim moves per 30 Hz tick).
    const vel = new THREE.Vector3(c.vx, c.vy, c.vz).multiplyScalar(TICK_RATE);
    if (kind === 'ditch') vel.y = 0;
    this.wreck.start(kind, vel);
    if (kind === 'explode') {
      this.impact(1);
      if (this.shakeEnabled) this.shakeAmp = Math.max(this.shakeAmp, 16);
    } else if (this.shakeEnabled) this.shakeAmp = Math.max(this.shakeAmp, 6);
  }

  /**
   * A knock: shakes the camera and throws sparks off the copter. `strength`
   * goes from 0 (a nudge) to 1 (a crash).
   */
  impact(strength: number, at?: { x: number; y: number; z: number }): void {
    if (this.shakeEnabled) this.shakeAmp = Math.max(this.shakeAmp, 1.5 + strength * 7);
    const c = this.game.copter;
    const n = Math.round(4 + strength * 14);
    for (let i = 0; i < n; i++) {
      const s = this.sparks[this.sparkIndex++ % this.sparks.length];
      s.mesh.visible = true;
      if (at) s.mesh.position.set(at.x + (Math.random() - 0.5) * 6, at.y + (Math.random() - 0.5) * 4, at.z + (Math.random() - 0.5) * 6);
      else s.mesh.position.set(c.x + (Math.random() - 0.5) * 20, c.y - 8 + Math.random() * 10, c.z + (Math.random() - 0.5) * 20);
      s.vel.set((Math.random() - 0.5) * 90, 30 + Math.random() * 70, (Math.random() - 0.5) * 90);
      s.age = 0;
    }
  }

  private animateSparks(dt: number): void {
    for (const s of this.sparks) {
      if (!s.mesh.visible) continue;
      s.age += dt;
      s.vel.y -= 220 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.setScalar(Math.max(0.1, 1 - s.age * 1.6));
      if (s.age > 0.6) s.mesh.visible = false;
    }
  }

  /**
   * Low: no shadows, 3/4 resolution, no grass, flowers or shells. Medium:
   * smaller shadow map, 1x. High: full.
   */
  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.quality = q;
    void setSurfaceQuality(q);
    // High: ambient occlusion, glow, colour grade and cascaded shadows.
    const fancy = q === 'high' && this.fancyAllowed;
    if (fancy && !this.post) {
      this.post = new PostFx(this.renderer, this.scene, this.camera);
      this.cascades = new Cascades(this.scene, this.camera, this.sun);
      this.post.setSize(this.width, this.height, this.renderer.getPixelRatio());
    } else if (!fancy && this.post) {
      this.post.dispose();
      this.post = null;
      this.cascades?.dispose();
      this.cascades = null;
    }
    this.applyDetail();
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? 0.75 : q === 'medium' ? 1 : Math.min(dpr, 2));
    this.sun.castShadow = q !== 'low';
    const size = q === 'high' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  /** Small scenery on or off, and how far plants keep their full detail. */
  private applyDetail(): void {
    for (const d of this.world.detail) d.visible = this.quality !== 'low';
    for (const lod of this.world.lods) lod.levels[1].distance = LOD_DISTANCE[this.quality];
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 75 : 60;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
    this.cascades?.resize();
  }

  nextCamera(): CameraMode {
    this.cameraMode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.cameraMode) + 1) % CAMERA_MODES.length];
    return this.cameraMode;
  }

  /** Draws one frame, interpolating the copter between two ticks. */
  render(prev: Snapshot, cur: Snapshot, alpha: number, dt: number): void {
    const g = this.game;
    this.time += dt;
    const x = prev.x + (cur.x - prev.x) * alpha;
    const y = prev.y + (cur.y - prev.y) * alpha;
    const z = prev.z + (cur.z - prev.z) * alpha;
    const heading = lerpAngle(prev.heading, cur.heading, alpha);
    const pitch = prev.pitch + (cur.pitch - prev.pitch) * alpha;
    const roll = prev.roll + (cur.roll - prev.roll) * alpha;

    // Copter: heading on the root, tilt on the body (model nose is +x).
    const m = this.copter;
    const c0 = g.copter;
    // Suspension: a touchdown sinks the body onto the skids, then it springs back.
    if (g.tick !== this.lastTick) {
      if (c0.impact > 0) this.suspVel += Math.min(6, 1 + c0.impact * 2.2) * 30;
      this.lastTick = g.tick;
    }
    const rest = c0.contact === 'pad' || c0.contact === 'ground' ? 0.8 : 0;
    const sdt = Math.min(dt, 0.05);
    this.suspVel += (-(this.susp - rest) * 260 - this.suspVel * 14) * sdt;
    this.susp = THREE.MathUtils.clamp(this.susp + this.suspVel * sdt, -0.5, 4.5);
    m.body.position.y = -this.susp;
    m.skids.position.y = this.susp;
    m.root.position.set(x, y, z);
    m.root.rotation.y = -heading;
    m.root.visible = !this.wreck.active;
    this.lastHeading = heading;
    m.body.rotation.set((roll * Math.PI) / 180, 0, (-pitch * Math.PI) / 180);
    const c = g.copter;
    const engineOn = c.fuel > 0 && c.damage < 100 && g.mission !== 'briefing';
    const spin = g.mission === 'briefing' ? 6 : engineOn ? 38 : 4 + 34 * c.rotor;
    this.rotorAngle += spin * dt;
    m.rotor.rotation.y = this.rotorAngle;
    m.tailRotor.rotation.z = this.rotorAngle * 1.7;
    (m.rotorDisc.material as THREE.MeshBasicMaterial).opacity = engineOn ? 0.2 : 0.05 + 0.15 * c.rotor;
    // Anti-collision lights: double strobe and a slow red beacon while the engine runs.
    const ph = this.time % 1.2;
    const strobeOn = engineOn && (ph < 0.05 || (ph > 0.15 && ph < 0.2));
    for (const l of m.navLights.strobe) l.visible = strobeOn;
    m.navLights.beacon.visible = engineOn && this.time % 1 < 0.5;

    // Blob shadow on whatever is below.
    const agl = y - 16 - c.groundY;
    this.blob.visible = !this.wreck.active;
    this.blob.position.set(x, c.groundY + 0.8, z);
    const s = THREE.MathUtils.clamp(1 - agl / 400, 0.3, 1);
    this.blob.scale.setScalar(s);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.32 * s;

    // Smoke: thin grey wisps from 40% damage, then the thick black smoke of
    // Smoke.ls above 70%; at 80% (critical) it pours out of both exhausts,
    // with flames. Timed on the clock rather than on tick multiples, so slow
    // frames still puff.
    const critical = c.damage >= 80 && !this.wreck.active && g.mission !== 'briefing';
    const smokeEvery = critical ? 3 / 30 : c.damage > 70 ? 6 / 30 : 14 / 30;
    if (c.damage > 40 && !this.wreck.active && this.time - this.lastSmokeTime >= smokeEvery) {
      this.lastSmokeTime = this.time;
      const p = this.smoke[this.smokeIndex++ % this.smoke.length];
      p.visible = true;
      if (critical) {
        m.root.updateMatrixWorld(true);
        m.exhaustFire[this.smokeIndex % 2].getWorldPosition(p.position);
        p.position.y += 3;
      } else {
        p.position.set(x - Math.cos(heading) * 20, y + 8, z - Math.sin(heading) * 20);
      }
      p.userData.age = 0;
      p.scale.setScalar(critical ? 0.75 : c.damage > 70 ? 0.6 : 0.4);
      (p.material as THREE.MeshLambertMaterial).color.set(critical ? 0x2c2a30 : c.damage > 70 ? 0x3a3840 : 0x9a98a0);
    }
    for (const f of m.exhaustFire) {
      f.visible = critical;
      if (critical) {
        f.scale.set(0.8 + Math.random() * 0.4, 0.7 + Math.random() * 0.7, 0.8 + Math.random() * 0.4);
        (f.material as THREE.MeshBasicMaterial).color.setHSL(0.06 + Math.random() * 0.06, 1, 0.55);
      }
    }
    // Visible damage: marks past their level, a rattling fin when it is bad.
    for (const d of m.damage) d.mesh.visible = c.damage >= d.from;
    m.fin.rotation.x = c.damage > 60 && engineOn ? Math.sin(this.time * 47) * 0.05 * ((c.damage - 60) / 40) : 0;
    this.animateSparks(dt);
    this.wreck.update(dt);
    for (const p of this.smoke) {
      if (!p.visible) continue;
      p.userData.age += dt;
      p.position.y += dt * 30;
      p.scale.setScalar(0.6 + p.userData.age * 1.6);
      (p.material as THREE.MeshLambertMaterial).opacity = Math.max(0, 0.6 - p.userData.age * 0.4);
      if (p.userData.age > 1.5) p.visible = false;
    }

    // Buoys: bob with the swell and tip over with their sway.
    g.buoys.forEach((b, i) => {
      const v = this.buoys[i];
      v.root.position.set(b.x, g.buoyY(b) - 4, b.z);
      const ang = (b.sway * Math.PI) / 180;
      v.tilt.rotation.set(Math.cos(b.swayAxis) * ang, 0, Math.sin(b.swayAxis) * ang);
      const lit = b.rung || Math.floor(this.time * 2 + i) % 2 === 0;
      (v.lamp.material as THREE.MeshToonMaterial).color.set(b.rung ? 0x5ee27a : lit ? 0xfff2a8 : 0x8a7d4a);
    });

    // Helipad lights: blinking yellow while still to visit, green once visited.
    g.island.helipads.forEach((p, i) => {
      const todo = g.padsToVisit.includes(p.tile);
      const active = p.isBase ? todo && g.baseReady() : todo;
      this.world.pads[i].lights.forEach((l, k) => {
        const on = active ? Math.floor(this.time * 6) % 8 === k : true;
        const color = !todo ? 0x5ee27a : on ? 0xffe066 : p.isBase ? 0xf0642d : 0x8a7d3a;
        (l.material as THREE.MeshToonMaterial).color.set(color);
      });
    });

    this.renderBeacons(x, y, z);
    this.renderWinch(alpha);
    this.renderSurvivors(dt);
    this.renderTraffic(dt);
    this.fire.update(g.fires, g.level.hose ? g.hose : null, { x, y, z }, this.time, dt, g.wind);
    this.plant.update(g, this.man, new THREE.Vector3(x, y, z), this.time, dt);
    this.snow.update(g, new THREE.Vector3(x, y, z), dt);
    this.arctic.update(g, this.time, dt);
    this.volcano.update(g, this.time, dt);
    this.renderWindAndWash(x, y, z, dt, engineOn);

    this.world.clouds.position.x = Math.sin(this.time * (g.level.storm ? 0.2 : 0.02)) * 200;
    this.animateAmbient(dt, alpha, prev, cur);
    this.world.sea.update(this.time, g.tick, g.island.swell);

    if (this.wreck.active) {
      // Circle slowly round the wreck, pulling back a little.
      const f = this.wreck.focus;
      const pull = 1 + 0.45 * Math.min(1, this.wreck.t / 2.5);
      this.updateCamera(f.x, f.y, f.z, this.wreckHeading + this.wreck.t * 0.22, dt, pull);
    } else {
      this.updateCamera(x, y, z, heading, dt);
    }

    // Keep the shadow camera centred on the copter.
    this.sun.position.set(x + 500, y + 900, z + 300);
    this.sun.target.position.set(x, 0, z);
    this.sky.position.copy(this.camera.position);
    SWAY.uCam.value.copy(this.camera.position);
    SWAY.uTarget.value.set(x, y, z);
    this.storm.update(g, this.camera.position, this.time, dt);

    if (this.cascades) this.cascades.update();
    if (this.post) this.post.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** The winch man swinging on his cable, and the pickups (on the ground, floating or hooked). */
  /**
   * Beams over the buoys and pads still to do; the base only once it is the
   * last goal. They fade out as the copter gets close, so they never hide
   * the pad or the buoy during the approach.
   */
  private renderBeacons(cx: number, cy: number, cz: number): void {
    const g = this.game;
    const show = g.mode === 'mission' && (g.mission === 'running' || g.mission === 'briefing');
    const place = (b: Beacon, active: boolean, x: number, y: number, z: number, height: number, phase: number) => {
      b.root.visible = show && active;
      if (!b.root.visible) return;
      b.root.position.set(x, y, z);
      const d = Math.hypot(x - cx, z - cz, (y - cy) * 0.5);
      const near = THREE.MathUtils.smoothstep(d, 60, 260);
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 3 + phase);
      (b.beam.material as THREE.MeshBasicMaterial).opacity = 0.3 * near * pulse;
      b.beam.visible = near > 0.01;
      b.marker.position.y = height + 8 * Math.sin(this.time * 2.5 + phase);
      b.marker.rotation.y = this.time * 1.5;
      (b.marker.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.6 * near;
    };
    g.buoys.forEach((b, i) => place(this.buoyBeacons[i], !b.rung, b.x, g.buoyY(b), b.z, 75, i));
    g.pickups.forEach((p, i) => {
      if (this.pickupBeacons[i]) place(this.pickupBeacons[i], p.state === 'waiting', p.x, p.y, p.z, 60, i + 7);
    });
    g.island.helipads.forEach((p, i) => {
      const todo = g.padsToVisit.includes(p.tile);
      place(this.padBeacons[i], p.isBase ? todo && g.baseReady() : todo, p.x, p.top, p.z, 70, i + 3);
    });
  }

  private renderWinch(alpha: number): void {
    const w = this.game.winch;
    const out = (w.length > 0 || w.lowering) && !this.wreck.active;
    const man = this.winchMan;
    man.root.visible = out;
    this.cable.visible = out;
    const gx = w.px + (w.x - w.px) * alpha;
    const gy = w.py + (w.y - w.py) * alpha;
    const gz = w.pz + (w.z - w.pz) * alpha;
    this.man.set(gx, gy, gz);
    if (out) {
      this.copter.root.updateMatrixWorld(true);
      const hook = this.copter.body.localToWorld(this.copter.hoistTip.clone());
      const dir = hook.clone().sub(new THREE.Vector3(gx, gy, gz));
      const len = dir.length();
      // He hangs from the cable: body along it, upright when standing.
      const up = w.touching === 'ground' || len < 1 ? new THREE.Vector3(0, 1, 0) : dir.normalize();
      man.root.position.set(gx, gy, gz);
      man.root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      man.root.rotateY(this.time * 0.6);
      const hands = new THREE.Vector3(gx, gy, gz).addScaledVector(up, 12);
      const kick = w.touching === 'ground' ? 0 : Math.sin(this.time * 5) * 0.35;
      man.legs[0].rotation.x = kick;
      man.legs[1].rotation.x = -kick;
      const span = hook.clone().sub(hands);
      this.cable.position.copy(hands);
      this.cable.scale.set(1, Math.max(0.01, span.length()), 1);
      this.cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
    }
    this.game.pickups.forEach((p, i) => {
      const m = this.pickups[i];
      m.visible = p.state !== 'delivered' && !(p.state === 'cable' && this.wreck.active);
      if (p.state === 'cable') {
        m.position.set(gx, gy - WINCH.feet - 12, gz);
        m.rotation.z = Math.sin(this.time * 3 + i) * 0.15;
      } else if (p.floating) {
        m.position.set(p.x, this.game.island.swellAt(p.x, p.z) - 2.5 + Math.sin(this.time * 1.6 + i) * 1.2, p.z);
        m.rotation.z = Math.sin(this.time * 1.1 + i) * 0.12;
      } else {
        m.position.set(p.x, p.y, p.z);
      }
    });
  }

  /** Survivors wave until the winch man reaches them, hang on, then walk into Rescue Control. */
  private renderSurvivors(dt: number): void {
    const t = this.time;
    const g = this.game;
    // On the ship they walk to the bridge.
    const hq = g.island.obstacles.find((o) => o.kind === 'hq' || o.kind === 'shipPart');
    this.rafts.forEach((r, k) => {
      r.position.y = g.island.swellAt(r.position.x, r.position.z) + Math.sin(t * 1.6 + k) * 1.2;
      r.rotation.z = Math.sin(t * 1.1 + k) * 0.06;
    });
    g.survivors.forEach((s, i) => {
      const v = this.survivors[i];
      const bob = s.raft ? Math.sin(t * 1.6 + (s.raftIndex ?? i)) * 1.2 : 0;
      v.root.visible = s.state !== 'aboard' && !(s.state === 'cable' && this.wreck.active);
      if (s.state === 'waiting' && s.running) {
        // Running to the copter (remake, Choplifter style).
        const c = g.copter;
        const step = Math.sin(t * 14 + i);
        v.root.position.set(s.x, s.y + Math.abs(step) * 1.5, s.z);
        v.root.rotation.set(0.15, Math.atan2(c.x - s.x, c.z - s.z), 0);
        v.arms[0].rotation.set(step * 0.9, 0, -0.15);
        v.arms[1].rotation.set(-step * 0.9, 0, 0.15);
        v.elbows[0].rotation.set(-1.1, 0, 0);
        v.elbows[1].rotation.set(-1.1, 0, 0);
        v.legs[0].rotation.x = -step * 0.9;
        v.legs[1].rotation.x = step * 0.9;
        v.knees[0].rotation.x = Math.max(0, step) * 1.1;
        v.knees[1].rotation.x = Math.max(0, -step) * 1.1;
      } else if (s.state === 'waiting' && s.carrier !== undefined) {
        // Hanging from the rope ladder under the yellow helicopter, legs kicking.
        v.root.position.set(s.x, s.y, s.z);
        v.root.rotation.set(Math.sin(t * 1.3 + i) * 0.08, g.traffic[s.carrier].heading * -1, Math.sin(t * 1.7) * 0.08);
        v.arms[0].rotation.set(0, 0, -(Math.PI - 0.15));
        v.arms[1].rotation.set(0, 0, Math.PI - 0.15);
        v.elbows[0].rotation.z = 0;
        v.elbows[1].rotation.z = 0;
        const kick = Math.sin(t * 6 + i) * 0.5;
        v.legs[0].rotation.x = kick;
        v.legs[1].rotation.x = -kick;
        v.knees[0].rotation.x = 0.4;
        v.knees[1].rotation.x = 0.4;
      } else if (s.state === 'waiting') {
        // Level 7: buried in a snow lump, only the waving hands show until it is blown away.
        const sunk = s.lump !== undefined ? Math.max(0, s.lump - SNOW_SURVIVOR.lumpMin) * 0.7 : 0;
        v.root.position.set(s.x, s.y + bob - sunk, s.z);
        // Face the copter and wave both arms.
        const c = g.copter;
        v.root.rotation.set(0, Math.atan2(c.x - s.x, c.z - s.z), 0);
        const wave = Math.sin(t * 8 + i);
        v.arms[0].rotation.set(0, 0, -(2.5 + wave * 0.35));
        v.arms[1].rotation.set(0, 0, 2.5 - wave * 0.35);
        v.elbows[0].rotation.z = -0.3 - wave * 0.3;
        v.elbows[1].rotation.z = 0.3 - wave * 0.3;
        for (const l of v.legs) l.rotation.x = 0;
        for (const k of v.knees) k.rotation.x = 0;
        v.root.position.y += Math.max(0, Math.sin(t * 8 + i)) * 0.6;
      } else if (s.state === 'cable') {
        v.root.position.set(this.man.x, this.man.y - WINCH.feet - 15, this.man.z);
        v.root.rotation.set(0, t * 0.6, Math.sin(t * 2) * 0.1);
        v.arms[0].rotation.set(0, 0, -(Math.PI - 0.2));
        v.arms[1].rotation.set(0, 0, Math.PI - 0.2);
        v.elbows[0].rotation.z = 0;
        v.elbows[1].rotation.z = 0;
        const kick = Math.sin(t * 5 + i) * 0.4;
        v.legs[0].rotation.x = kick;
        v.legs[1].rotation.x = -kick;
        v.knees[0].rotation.x = 0.3;
        v.knees[1].rotation.x = 0.3;
      } else if (s.state === 'home') {
        // Survivor.ls #GOTOHQ: walk off the pad towards Rescue Control and fade.
        if (v.homeTime < 0) v.homeTime = 0;
        v.homeTime += dt;
        const tx = hq ? hq.x : s.x + 60;
        const tz = hq ? hq.z : s.z;
        const d = Math.hypot(tx - s.x, tz - s.z) || 1;
        const k = Math.min(1, (v.homeTime * 18 + i * 6) / d);
        const x = s.x + (tx - s.x) * k + (i - 1) * 6;
        const z = s.z + (tz - s.z) * k;
        v.root.position.set(x, g.island.surfaceAt(x, z).height + Math.abs(Math.sin(t * 10)) * 1.2, z);
        v.root.rotation.set(0, Math.atan2(tx - s.x, tz - s.z), 0);
        const step = Math.sin(t * 10);
        v.arms[0].rotation.set(step * 0.6, 0, -0.12);
        v.arms[1].rotation.set(-step * 0.6, 0, 0.12);
        v.elbows[0].rotation.set(-0.3, 0, 0);
        v.elbows[1].rotation.set(-0.3, 0, 0);
        v.legs[0].rotation.x = -step * 0.6;
        v.legs[1].rotation.x = step * 0.6;
        v.knees[0].rotation.x = Math.max(0, step) * 0.6;
        v.knees[1].rotation.x = Math.max(0, -step) * 0.6;
        v.root.visible = v.homeTime < 4;
      }
      if (s.state !== 'home') v.homeTime = -1;
    });
  }

  /** YellowCopter.ls: other helicopters lapping the island; one that was hit spins down and sinks. */
  private renderTraffic(dt: number): void {
    const g = this.game;
    this.traffic.forEach((v, i) => {
      const tr = g.traffic[i];
      const m = v.model;
      m.root.visible = tr.state !== 'sunk';
      m.root.position.set(tr.x, tr.y, tr.z);
      m.root.rotation.y = -tr.heading;
      // Nose down a little in cruise (the original sprite flies at 5 degrees), rolling over once hit.
      m.body.rotation.set((tr.roll * Math.PI) / 180, 0, (-5 * Math.PI) / 180);
      v.rotor += (tr.state === 'fly' ? 38 : 12) * dt;
      m.rotor.rotation.y = v.rotor;
      m.tailRotor.rotation.z = v.rotor * 1.7;
      const ph = (this.time + i * 0.4) % 1.2;
      for (const l of m.navLights.strobe) l.visible = tr.state === 'fly' && (ph < 0.05 || (ph > 0.15 && ph < 0.2));
      m.navLights.beacon.visible = tr.state === 'fly' && (this.time + i * 0.3) % 1 < 0.5;
      // Rope ladder down to the rider, while he still hangs on.
      const rider = g.survivors.find((s) => s.carrier === i && s.state === 'waiting');
      v.ladder.visible = !!rider && tr.state === 'fly';
      if (rider) {
        const top = tr.y - 12;
        const bottom = rider.y + 24;
        v.ladder.position.set(tr.x, top, tr.z);
        v.ladder.scale.set(1, Math.max(1, top - bottom), 1);
      }
    });
  }

  /** Windsock, vegetation sway and the spray or dust kicked up by the rotor. */
  private renderWindAndWash(x: number, y: number, z: number, dt: number, engineOn: boolean): void {
    const g = this.game;
    const wind = g.wind;
    for (const pad of this.world.pads) {
      if (!pad.sock) continue;
      pad.sock.rotation.set(0, -wind.angle + Math.sin(this.time * 3) * 0.08 * wind.strength, 0);
      pad.sock.rotateZ(-(1 - wind.strength) * 1.2 + Math.sin(this.time * 5) * 0.05);
    }
    const c = g.copter;
    const agl = Math.max(0, y - 16 - c.groundY);
    const wash = engineOn ? THREE.MathUtils.clamp(1 - agl / 140, 0, 1) : 0;
    SWAY.uWash.value.set(x, z, wash, this.time);
    SWAY.uWind.value.set(Math.cos(wind.angle) * wind.strength * 2.5, Math.sin(wind.angle) * wind.strength * 2.5, 0);

    // Spray over water, dust over sand, snow powder, ash, or bits of grass.
    const surf = g.island.surfaceAt(x, z);
    const water = surf.type === TileType.Sea || surf.type === TileType.Shallows;
    const theme = g.level.theme;
    const snowy = theme === 'snow';
    const ashy = theme === 'volcanic';
    const onLand = !water && surf.pad < 0;
    const sand = onLand && (surf.height < 9 || snowy || ashy);
    const grassy = onLand && !sand && theme !== 'industrial';
    // The ring lies on the ground, tilted with the slope.
    const ringOn = engineOn && onLand && agl < 120;
    this.washRing.visible = ringOn;
    if (ringOn) {
      const isl = g.island;
      const e = 10;
      const gx = (isl.terrainHeight(x + e, z) - isl.terrainHeight(x - e, z)) / (2 * e);
      const gz = (isl.terrainHeight(x, z + e) - isl.terrainHeight(x, z - e)) / (2 * e);
      const roof = surf.height > isl.terrainHeight(x, z) + 0.5;
      const n = roof ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(-gx, 1, -gz).normalize();
      this.washRing.position.set(x, surf.height + 0.8, z);
      this.washRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      this.washRing.rotateZ(this.time * 2.5);
      const k = 1 - agl / 120;
      this.washRing.scale.setScalar(0.55 + 0.45 * k + 0.04 * Math.sin(this.time * 9));
      const mat = this.washRing.material as THREE.MeshBasicMaterial;
      mat.color.set(snowy ? 0xffffff : ashy ? 0x3a3330 : sand ? 0xf1dfb0 : theme === 'industrial' ? 0x8a8a86 : 0x2f6a2c);
      mat.opacity = (grassy ? 0.35 : 0.5) * k;
      mat.map!.offset.y = -this.time * 1.6;
    }
    if (engineOn && agl < 90 && !(surf.pad >= 0)) {
      {
        const n = Math.ceil((1 - agl / 90) * (water || sand ? 5 : 3));
        for (let k = 0; k < n; k++) {
          const p = this.spray[this.sprayIndex++ % this.spray.length];
          const a = Math.random() * Math.PI * 2;
          const r = 8 + Math.random() * 14;
          p.mesh.visible = true;
          p.mesh.position.set(x + Math.cos(a) * r, surf.height + 1, z + Math.sin(a) * r);
          const out = 60 + Math.random() * 60;
          p.vel.set(Math.cos(a) * out, (water ? 25 : 10) + Math.random() * 25, Math.sin(a) * out);
          p.age = 0;
          p.life = 0.5 + Math.random() * 0.4;
          const mat = p.mesh.material as THREE.MeshBasicMaterial;
          const grassBit = grassy && Math.random() < 0.6;
          mat.color.set(
            water || snowy ? 0xf2fbff : ashy ? 0x4a4442 : grassBit ? (Math.random() < 0.5 ? 0x5fae45 : 0x8cc152) : grassy ? 0xb9a57a : sand ? 0xe8d6a8 : 0xa8a49c,
          );
          mat.opacity = water ? 0.85 : grassBit ? 0.9 : 0.6;
          p.mesh.scale.setScalar(water ? 1 : grassBit ? 0.7 : 1.6);
        }
      }
    }
    for (const p of this.spray) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      p.vel.y -= 80 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - p.age / p.life) * 0.8);
      p.mesh.scale.multiplyScalar(1 + dt * 1.5);
      if (p.age >= p.life) p.mesh.visible = false;
    }
  }

  /** Lighthouse beams, moored boats, sailing boats and seagulls. */
  private animateAmbient(dt: number, alpha: number, prev: Snapshot, cur: Snapshot): void {
    const t = this.time;
    for (const b of this.world.beams) b.rotation.y = t * 0.8;
    this.world.flares.forEach((f, k) => {
      const flick = 0.85 + 0.25 * Math.sin(t * 23 + k) * Math.sin(t * 7.3 + k * 2);
      f.scale.set(1 + 0.1 * Math.sin(t * 17), flick, 1 + 0.1 * Math.cos(t * 13));
    });
    for (const f of this.world.floaters) {
      f.obj.position.y = f.baseY + this.game.island.swellAt(f.obj.position.x, f.obj.position.z) + Math.sin(t * 1.4 + f.phase) * 1.5;
      f.obj.rotation.z = Math.sin(t * 1.1 + f.phase) * 0.04;
    }
    for (const s of this.world.sailboats) {
      const a = s.phase + t * s.speed;
      s.obj.position.set(Math.cos(a) * s.radius, this.game.island.swellAt(Math.cos(a) * s.radius, Math.sin(a) * s.radius) + Math.sin(t * 1.2 + s.phase) * 1.2, Math.sin(a) * s.radius);
      s.obj.rotation.y = -(a + Math.PI / 2);
      s.obj.rotation.x = 0.06 + Math.sin(t * 0.9 + s.phase) * 0.03;
    }
    this.animateGulls(dt, alpha, new THREE.Vector3(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z), this.man.x, this.man.y, this.man.z);
    this.animateFeathers(dt);
  }

  /**
   * Seagulls follow their circle from the sim. One the copter flew into bursts
   * into feathers, drops limp to the sea or the ground and disappears; one the
   * winch man caught flaps on the end of the cable until it is wound in.
   */
  private animateGulls(dt: number, alpha: number, copterVel: THREE.Vector3, manX: number, manY: number, manZ: number): void {
    const t = this.time;
    const g = this.game;
    const simT = (g.tick + alpha) / TICK_RATE;
    this.world.gulls.forEach((v, i) => {
      const s = g.gulls[i];
      if (v.state === 'fly' && s.state === 'fly') {
        const [x, y, z] = g.island.gullAt(i, simT);
        v.root.visible = true;
        v.root.position.set(x, y, z);
        const a = g.island.gulls[i].phase + simT * v.speed;
        // Fly tangent to the circle, banking into the turn.
        v.root.rotation.set(0, -(a + Math.sign(v.speed) * (Math.PI / 2)), 0);
        v.root.rotateX(-Math.sign(v.speed) * 0.35);
        const flap = Math.sin(t * 9 + v.phase * 3) * 0.6 * (Math.sin(t * 0.5 + v.phase) > -0.2 ? 1 : 0.15);
        v.wings[0].rotation.x = flap;
        v.wings[1].rotation.x = -flap;
      } else if (v.state === 'fly' && s.state === 'dead') {
        this.hitGull(v, copterVel);
      } else if (v.state === 'fly' && s.state === 'cable') {
        // Caught: dangling under the winch man, flapping hard (hidden once the copter is wrecked).
        v.root.visible = !this.wreck.active;
        v.root.position.set(manX, manY - WINCH.feet - 4, manZ);
        v.root.rotation.set(0.4, t * 2, Math.sin(t * 7) * 0.3);
        const flap = Math.sin(t * 24) * 0.9;
        v.wings[0].rotation.x = flap;
        v.wings[1].rotation.x = -flap;
      } else if (v.state === 'fly' && s.state === 'aboard') {
        v.state = 'gone';
        v.root.visible = false;
      } else if (v.state === 'hit') {
        v.timer += dt;
        v.vel.y -= 260 * dt;
        v.vel.multiplyScalar(Math.pow(0.6, dt));
        v.root.position.addScaledVector(v.vel, dt);
        v.root.rotation.x += v.spin.x * dt;
        v.root.rotation.z += v.spin.z * dt;
        // Dead: wings hang limp, the body shrinks away as it falls.
        v.wings[0].rotation.x = 1.1;
        v.wings[1].rotation.x = -1.1;
        v.root.scale.setScalar(1.4 * Math.max(0.35, 1 - v.timer * 0.35));
        const ground = Math.max(0, g.island.terrainHeight(v.root.position.x, v.root.position.z));
        if (v.root.position.y < ground + 2 || v.timer > 6) {
          if (ground <= 0.5) this.spawnSplash(v.root.position);
          v.state = 'gone';
          v.timer = 0;
          v.root.visible = false;
        }
      }
    });
  }

  /** Bring every seagull back to life (new attempt at the level). */
  private resetGulls(): void {
    for (const v of this.world.gulls) {
      v.state = 'fly';
      v.timer = 0;
      v.root.visible = true;
      v.root.scale.setScalar(1.4);
    }
  }

  private hitGull(v: Gull, copterVel: THREE.Vector3): void {
    v.state = 'hit';
    v.timer = 0;
    const c = this.game.copter;
    const p = v.root.position;
    const away = new THREE.Vector3(p.x - c.x, 0, p.z - c.z);
    if (away.lengthSq() < 1) away.set(Math.cos(this.time), 0, Math.sin(this.time));
    away.normalize();
    // Thrown out by the rotor, plus the copter's own speed (px/tick to px/s).
    v.vel.copy(away).multiplyScalar(90).addScaledVector(copterVel, 30 * 0.8);
    v.vel.y = 40;
    v.spin.set((Math.random() - 0.5) * 18, 0, (Math.random() - 0.5) * 18);
    for (let i = 0; i < 16; i++) this.spawnFeather(p);
  }

  /** A shower of leaves where the rotor cut into a crown. */
  leaves(x: number, y: number, z: number): void {
    const at = new THREE.Vector3(x, y, z);
    for (let i = 0; i < 10; i++) {
      const f = this.feathers.find((v) => !v.mesh.visible && v.mesh.userData.leaf);
      if (!f) return;
      f.mesh.visible = true;
      f.mesh.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12));
      f.vel.set((Math.random() - 0.5) * 160, 20 + Math.random() * 70, (Math.random() - 0.5) * 160);
      f.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      f.age = 0;
      f.life = 1.6 + Math.random() * 1.4;
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
    }
  }

  private spawnFeather(at: THREE.Vector3): void {
    const f = this.feathers.find((x) => !x.mesh.visible && !x.mesh.userData.leaf);
    if (!f) return;
    f.mesh.visible = true;
    f.mesh.position.copy(at);
    f.vel.set((Math.random() - 0.5) * 140, 40 + Math.random() * 90, (Math.random() - 0.5) * 140);
    f.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
    f.age = 0;
    f.life = 2 + Math.random() * 1.5;
    (f.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
  }

  private spawnSplash(at: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      const f = this.feathers.find((x) => !x.mesh.visible);
      if (!f) return;
      f.mesh.visible = true;
      f.mesh.position.set(at.x, 1, at.z);
      f.vel.set((Math.random() - 0.5) * 60, 50 + Math.random() * 40, (Math.random() - 0.5) * 60);
      f.spin.set(0, Math.random() * 4, 0);
      f.age = 0;
      f.life = 1.2;
    }
  }

  /** Feathers flutter down: drag, gentle gravity and a side-to-side sway. */
  private animateFeathers(dt: number): void {
    for (const f of this.feathers) {
      if (!f.mesh.visible) continue;
      f.age += dt;
      f.vel.multiplyScalar(Math.pow(0.15, dt));
      f.vel.y -= 40 * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.position.x += Math.sin(f.age * 5 + f.spin.x) * 12 * dt;
      f.mesh.rotation.x += f.spin.x * dt;
      f.mesh.rotation.y += f.spin.y * dt;
      f.mesh.rotation.z += f.spin.z * dt;
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - Math.max(0, f.age - f.life * 0.6) / (f.life * 0.4));
      if (f.age > f.life) f.mesh.visible = false;
    }
  }

  /**
   * Shortens the line from the copter to the wanted camera spot at the first
   * hill, building or rock it crosses. Returns true when it did.
   */
  private unblock(x: number, y: number, z: number, want: THREE.Vector3): boolean {
    const isl = this.game.island;
    const dx = want.x - x;
    const dy = want.y - y;
    const dz = want.z - z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1) return false;
    const steps = Math.ceil(len / 8);
    const solids = solidsOf(isl);
    const hit = (px: number, py: number, pz: number): boolean => {
      if (py < isl.terrainHeight(px, pz) + 8) return true;
      for (const o of isl.obstacles) {
        if (sphereVsBox(px, py, pz, 6, o)) return true;
      }
      for (const sd of solids.near(px, pz)) {
        if (!sd.soft && sd.r > 6 && sphereVsSolid(px, py, pz, 4, sd)) return true;
      }
      return false;
    };
    // Skip the first stretch: the copter itself may be sitting on the thing.
    for (let i = 3; i <= steps; i++) {
      const t = i / steps;
      if (hit(x + dx * t, y + dy * t, z + dz * t)) {
        const keep = Math.max(30 / len, (i - 1.5) / steps);
        want.set(x + dx * keep, y + dy * keep, z + dz * keep);
        want.y = Math.max(want.y, isl.terrainHeight(want.x, want.z) + 10);
        return true;
      }
    }
    return false;
  }

  private updateCamera(x: number, y: number, z: number, heading: number, dt: number, pull = 1): void {
    const fx = Math.cos(heading);
    const fz = Math.sin(heading);
    const want = new THREE.Vector3();
    const look = new THREE.Vector3(x + fx * 60, y - 6, z + fz * 60);
    switch (this.cameraMode) {
      case 'chase':
        want.set(x - fx * 185, y + 85, z - fz * 185);
        break;
      case 'high':
        want.set(x - fx * 260, y + 300, z - fz * 260);
        look.set(x + fx * 60, y - 20, z + fz * 60);
        break;
      case 'side':
        // Side view that recalls the original game: the copter seen from its left.
        want.set(x + fz * 260, y + 40, z - fx * 260);
        look.set(x, y, z);
        break;
    }
    if (pull !== 1) {
      // Wreck: look at it, from a little further away.
      look.set(x, y, z);
      want.sub(look).multiplyScalar(pull).add(look);
    }
    const ground = this.game.island.terrainHeight(want.x, want.z);
    want.y = Math.max(want.y, Math.max(ground, 0) + 25);
    // Remake: hills, buildings and rocks between the copter and the camera
    // pull the camera in (foliage is dithered away instead, see SWAY).
    const pulled = this.unblock(x, y + 6, z, want);
    if (!this.camInit) {
      this.camPos.copy(want);
      this.camLook.copy(look);
      this.camInit = true;
    }
    // Pulled in: move fast, so the view is never stuck behind the obstacle.
    const k = 1 - Math.exp(-dt * (pulled ? 14 : 4));
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (this.shakeAmp > 0.05) {
      const a = this.shakeAmp;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
      this.camera.position.z += (Math.random() - 0.5) * a;
      this.camera.rotateZ((Math.random() - 0.5) * a * 0.004);
      this.shakeAmp *= Math.exp(-dt * 9);
    } else this.shakeAmp = 0;
    this.cameraYaw = Math.atan2(this.camLook.z - this.camPos.z, this.camLook.x - this.camPos.x);
  }

  /** Projects a world point to CSS pixels. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const el = this.renderer.domElement;
    return {
      x: ((v.x + 1) / 2) * el.clientWidth,
      y: ((1 - v.y) / 2) * el.clientHeight,
      visible: v.z < 1,
    };
  }

  listener(): { pos: THREE.Vector3; forward: THREE.Vector3 } {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    return { pos: this.camera.position.clone(), forward };
  }
}

/** Concentric streaks for the rotor-wash ring; scrolled along v so they run outwards. */
function washTexture(): THREE.Texture {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // u runs around the ring, v from the inner to the outer edge.
      const u = x / size;
      const v = y / size;
      const streak = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24 + Math.sin(u * 40) * 0.6);
      const ripple = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 3);
      const a = 0.35 + 0.65 * streak * ripple;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Fades the wash ring in from its inner edge and out at its outer edge (fixed, not scrolled). */
function washFade(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 64;
  const ctx = cv.getContext('2d')!;
  for (let y = 0; y < 64; y++) {
    const g = Math.round(Math.pow(Math.sin(Math.PI * (y / 63)), 1.3) * 255);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(0, y, 4, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false;
  return t;
}
