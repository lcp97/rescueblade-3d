import * as THREE from 'three';
import { Game, GameEvent } from '../sim/game';
import { galeAt } from '../sim/gale';
import { solidsOf, sphereVsBox, sphereVsSolid } from '../sim/collide';
import { buildBuoy, buildChest, buildCoconutSack, buildFuelCan, buildRaft, buildSurvivor, buildToolbox, buildWeatherBalloon, buildWinchMan } from './models';
import { buildCopter, CopterModel, YELLOW } from './copter';
import { Sky } from './sky';
import { setSurfaceQuality } from './surfaces';
import { ENV } from './toon';
import { TileType } from '../sim/level';
import { DIVE } from '../sim/missions/submarine';
import { FigureName, hold, isFigure, loadFigures, release } from './figure';
import { CABLE, Person, whoWaits } from './people';
import { SNOW_SURVIVOR, SURVIVOR, TICK_RATE, WINCH } from '../sim/constants';
import { Effects, Surface } from './effects';
import { dance, GaleLayer } from './gale';
import { buildAimRing, FireLayer } from './fire';
import { SUN } from './daylight';
import { Searchlight } from './searchlight';
import { copyMoving, lerpAngle, Motion, Moving } from './motion';
import { Particles } from './particles';
import { StormLayer } from './storm';
import { PlantLayer } from './plant';
import { SnowLayer } from './snow';
import { ArcticLayer } from './arctic';
import { VolcanoLayer } from './volcano';
import { themeAt } from '../sim/archipelago';
import { buildWorld, Gull, setReach, showIsles, SWAY, WorldView } from './world';
import { Garage } from './garage';
import { liveryOf } from './liveries';
import { Wreck, WreckKind } from './wreck';
import { Cascades, PostFx } from './post';
import { BEACON_BASE, BEACON_YELLOW, Beacon, buildBeacon, placeBeacon } from './beacon';
import { MissionLayer } from './missions/layer';

export type CameraMode = 'chase' | 'cabin' | 'high' | 'side';
const CAMERA_MODES: CameraMode[] = ['chase', 'cabin', 'high', 'side'];

/** Field of view in degrees, on a wide and on an upright screen, and what full speed adds. */
const FOV = { wide: 60, tall: 75, speed: 9, fast: [4, 13] } as const;
/** The pilot's eyes, and the winch operator's at the open door, in body coordinates. */
const EYES = new THREE.Vector3(11.4, 7, 4.8);
const DOOR = new THREE.Vector3(-3, 12, 25);
/** The view from the submarine, which has no cabin to look out of. */
const BOW = new THREE.Vector3(26, 2, 0);
const UP = new THREE.Vector3(0, 1, 0);

export interface Snapshot {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  /** Everything else that moves. */
  moving: Moving;
}

export function snapshot(g: Game): Snapshot {
  const c = g.copter;
  return { x: c.x, y: c.y, z: c.z, heading: c.heading, pitch: c.pitch, roll: c.roll, moving: copyMoving(g) };
}

/** The one of a few places that is closest to a point. */
function nearestTo<T extends { x: number; z: number }>(list: readonly T[], at: { x: number; z: number }): T | undefined {
  let best: T | undefined;
  let least = Infinity;
  for (const o of list) {
    const d = Math.hypot(o.x - at.x, o.z - at.z);
    if (d < least) [best, least] = [o, d];
  }
  return best;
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
  /** The cabin doors: how far they are open (0..1) and for how many seconds more they stay so. */
  private readonly doors = ([1, -1] as const).map((side) => ({ side, open: 0, hold: 0 }));
  private buoys: { root: THREE.Group; tilt: THREE.Group; lamp: THREE.Mesh }[] = [];
  private sun: THREE.DirectionalLight;
  private blob: THREE.Mesh;
  private readonly particles: Particles;
  private readonly fx: Effects;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  /** The camera jumped this frame instead of gliding. */
  private cut = false;
  /** Seconds into the shot round the copter before or after a mission; 0 while playing. */
  private shot = 0;
  /** How far the view leans out of the door, 0..1. */
  private lean = 0;
  /** How much of the widening with speed is in the view, 0..1. */
  private rush = 0;
  /** Where the winch man would come down, for the view from the cabin. */
  private readonly reticle = buildAimRing();
  private readonly searchlight = new Searchlight(this.scene);
  /** The part of the screen a page leaves free, as shares of its width and height: shots keep the copter there. */
  free = { x: 0, y: 0, w: 1, h: 1 };
  /** Slow shots round the copter before and after a mission (options). */
  shotsEnabled = true;
  private rotorAngle = 0;
  private time = 0;
  private readonly sky = new Sky();
  private winchMan: { root: THREE.Group; legs: THREE.Object3D[] };
  private cable: THREE.Mesh;
  private pickups: THREE.Group[] = [];
  private survivors: (Person & { homeTime: number; look: FigureName })[] = [];
  /** Survivors of earlier levels, by their looks: people take long to model. */
  private people = new Map<FigureName, Person[]>();
  private readonly grip = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private rafts: THREE.Group[] = [];
  /** YellowCopter.ls aircraft, with the rope ladder their rider hangs from. */
  private traffic: { model: CopterModel; ladder: THREE.Mesh; rotor: number }[] = [];
  private man = new THREE.Vector3();
  /** Suspension: how far the body has sunk onto the skids, and how fast. */
  private susp = 0;
  private suspVel = 0;
  private lastTick = -1;
  private lastDip = -1;
  private shakeAmp = 0;
  /** How hard the gale blows on the copter right now, 0..1, and how much it is thrown about by it. */
  private gust = 0;
  private danced = 0;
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
  /** Pixels per CSS pixel at this quality, and the share of them drawn (see governor.ts). */
  private ratio = 1;
  private scale = 1;
  private padBeacons: Beacon[] = [];
  private wreck: Wreck;
  /** Where things are between the last two ticks. */
  private readonly motion = new Motion();
  private fire: FireLayer;
  private storm: StormLayer;
  private gale: GaleLayer;
  private plant: PlantLayer;
  private snow: SnowLayer;
  private arctic: ArcticLayer;
  private volcano: VolcanoLayer;
  private mission: MissionLayer;
  /** Camera heading when the copter was destroyed; the camera then circles the wreck. */
  private wreckHeading = 0;
  private lastHeading = 0;
  /** Copters in earlier skins, freed once a frame was drawn with the new one, so its shaders are found ready. */
  private retired: CopterModel[] = [];
  /** The workshop, built the first time it is opened. */
  private hangar: Garage | null = null;
  /** The workshop while it is on the screen, instead of the level. */
  garage: Garage | null = null;

  constructor(canvas: HTMLCanvasElement, private game: Game, skin: string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // The wreck's broken hull is cut with clipping planes.
    this.renderer.localClippingEnabled = true;

    this.camera = new THREE.PerspectiveCamera(60, 1, 2, 12000);
    // The sky sets its colour and reach for each level.
    this.scene.fog = new THREE.Fog(0xffffff);
    this.scene.add(this.sky.mesh);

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
    this.particles = new Particles(this.scene, { sun: this.sun, hemi });
    this.fx = new Effects(this.particles);
    this.gale = new GaleLayer(this.scene, this.fx);
    this.storm = new StormLayer({ hemi, sun: this.sun, sky: this.sky, scene: this.scene }, this.fx);

    this.scene.add(this.reticle.root);
    this.world = this.buildLevel();
    this.copter = buildCopter(liveryOf(skin));
    this.scene.add(this.copter.root);
    this.wreck = new Wreck(this.scene, this.copter, () => this.game.island, this.fx, (x, z) => this.surfaceKind(x, z));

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
    this.fire = new FireLayer(this.scene, this.fx);
    this.plant = new PlantLayer(this.scene, this.fx);
    this.snow = new SnowLayer(this.scene, this.fx);
    this.arctic = new ArcticLayer(this.scene, this.fx);
    this.volcano = new VolcanoLayer(this.scene, this.fx);
    this.mission = new MissionLayer(this.scene, this.fx);
    this.buildPickups();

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

    this.wreck.reset();
  }

  /** Paints the copter in another skin (see sim/skins.ts). */
  setSkin(id: string): void {
    const livery = liveryOf(id);
    if (livery.name === this.copter.livery.name) return;
    const old = this.copter;
    this.scene.remove(old.root);
    this.retired.push(old);
    this.copter = buildCopter(livery);
    this.scene.add(this.copter.root);
    this.wreck.setModel(this.copter);
    this.cascades?.scan();
  }

  /** Shows the workshop instead of the level, with the helicopter in this skin. */
  openGarage(skin: string): void {
    if (!this.hangar) {
      this.hangar = new Garage(skin);
      this.hangar.resize(this.width / this.height);
    }
    this.hangar.setQuality(this.quality);
    this.hangar.paint(skin, false);
    this.hangar.enter();
    this.garage = this.hangar;
  }

  closeGarage(): void {
    this.garage = null;
    // The level's camera starts in place too.
    this.camInit = false;
  }

  private buildPickups(): void {
    // Free the old models' geometry (their materials are shared and stay).
    const drop = (o: THREE.Object3D) => {
      this.scene.remove(o);
      release(o);
    };
    for (const sv of this.survivors) {
      drop(sv.root);
      this.people.get(sv.look)!.push(sv);
    }
    for (const r of this.rafts) drop(r);
    this.fire.build(this.game.fires);
    this.plant.build(this.game);
    this.snow.build(this.game);
    this.arctic.build(this.game);
    this.volcano.build(this.game);
    this.mission.build(this.game);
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
    this.survivors = whoWaits(this.game.level, this.game.survivors).map(({ look, role }) => {
      if (!this.people.has(look)) this.people.set(look, []);
      const m = this.people.get(look)!.pop() ?? buildSurvivor(look, role);
      this.scene.add(m.root);
      return Object.assign(m, { look, homeTime: -1 });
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
      const m = p.kind === 'treasure' ? buildChest() : p.kind === 'fuel' ? buildFuelCan() : p.kind === 'coconuts' ? buildCoconutSack() : buildToolbox();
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
        if (n instanceof THREE.SkinnedMesh) n.skeleton.dispose();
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
    this.searchlight.setLevel(!!(game.level.storm || game.level.night || game.level.volcano));
    if (game.level.storm || game.level.night || game.level.volcano || game.level.script === 'tornado') {
      // A darker sea, and lower clouds in the colours of those on the horizon.
      world.sea.setStorm(true);
      world.clouds.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (!mesh.isMesh) return;
        // The cloud material is shared with calm levels: tint a copy.
        const m = (mesh.material as THREE.MeshLambertMaterial).clone();
        m.color.copy(this.sky.cloudLight).multiplyScalar(0.7);
        m.emissive.copy(this.sky.cloudShade);
        mesh.material = m;
      });
      world.clouds.position.y = -60;
    }
    this.setReflections();
    return world;
  }

  /** Glossy models mirror the sky, the light and the ground of the level. */
  private setReflections(): void {
    const hemi = this.storm.l.hemi;
    ENV.uEnvHorizon.value.copy(this.sky.haze);
    ENV.uEnvTop.value.copy(this.sky.top);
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
    this.particles.clear();
    this.gale.clear();
    this.resetGulls();
    this.wreck.reset();
    this.copter.root.visible = this.copter.body.visible = this.copter.skids.visible = true;
    for (const d of this.doors) d.open = d.hold = 0;
  }

  /** Something happened that only the missions beside the nine levels have. */
  missionEvent(e: GameEvent): void {
    this.mission.event(e, this.game);
  }

  /** The copter is destroyed: it blows up, or (in the sea) breaks up and sinks. */
  destroy(kind: WreckKind): void {
    if (this.wreck.active) return;
    this.wreckHeading = this.lastHeading;
    const c = this.game.copter;
    if (this.game.level.underwater) {
      // The submarine springs a leak and settles on the sea bed.
      this.impact(1);
      this.fx.bubbles(c.x, c.y, c.z, 26, 60, 5);
      return;
    }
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
    const p = at ?? { x: c.x, y: c.y - 6, z: c.z };
    this.fx.sparks(p.x, p.y, p.z, 5 + strength * 20, 70 + strength * 60, this.game.island.surfaceAt(p.x, p.z).height);
    if (strength > 0.4) this.fx.trail(p.x, p.y, p.z, 0.3, false, 40, 0.1);
  }

  /** Something falls into the sea; `size` 1 is a person. */
  splash(x: number, z: number, size = 1): void {
    this.fx.splash(x, this.game.island.swellAt(x, z), z, size);
  }

  /** The copter's skids are in the water: a splash as they go in, not at every tick. */
  dip(): void {
    if (this.time - this.lastDip < 0.7) return;
    this.lastDip = this.time;
    this.splash(this.game.copter.x, this.game.copter.z, 1.6);
  }

  /** What the ground or the sea is made of at a point, for the dust it gives. */
  private surfaceKind(x: number, z: number): Surface {
    const g = this.game;
    const s = g.island.surfaceAt(x, z);
    if (s.type === TileType.Sea || s.type === TileType.Shallows) return 'water';
    if (s.pad >= 0) return 'paved';
    const theme = themeAt(g.island, x, z);
    if (theme === 'snow') return 'snow';
    if (theme === 'volcanic') return 'ash';
    if (s.height < 9) return 'sand';
    // Roofs and the yards of the power plant.
    return theme === 'industrial' || s.height > g.island.terrainHeight(x, z) + 3 ? 'paved' : 'grass';
  }

  /**
   * Low: no shadows, 3/4 resolution, no grass, flowers or shells. Medium:
   * smaller shadow map, 1x. High: full.
   */
  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.quality = q;
    void setSurfaceQuality(q);
    this.particles.setQuality(q);
    this.storm.setQuality(q);
    this.fire.setQuality(q);
    this.gale.setQuality(q);
    // High: ambient occlusion, glow, colour grade and cascaded shadows.
    const fancy = q === 'high' && this.fancyAllowed;
    if (fancy && !this.post) {
      this.post = new PostFx(this.renderer, this.scene, this.camera);
      this.cascades = new Cascades(this.scene, this.camera, this.sun);
      this.cascades.resize(this.fov + FOV.speed);
    } else if (!fancy && this.post) {
      this.post.dispose();
      this.post = null;
      this.cascades?.dispose();
      this.cascades = null;
    }
    this.applyDetail();
    const dpr = window.devicePixelRatio || 1;
    this.ratio = q === 'low' ? 0.75 : q === 'medium' ? 1 : Math.min(dpr, 2);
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
    setReach(this.world, this.quality);
    this.world.sea.setMarked(!!this.post);
  }

  /**
   * Draws the scene at a share of its full size per side, to go faster. High
   * quality keeps the canvas as it is and only draws the scene smaller.
   */
  setScale(scale: number): void {
    this.scale = scale;
    this.applySize();
  }

  /** How small the scene can be drawn at this quality and still look right. */
  get smallest(): number {
    return Math.max(0.5, (this.quality === 'low' ? 0.5 : 0.72) / this.ratio);
  }

  private applySize(): void {
    const ratio = this.ratio * (this.post ? 1 : this.scale);
    const w = Math.floor(this.width * ratio);
    const h = Math.floor(this.height * ratio);
    const canvas = this.renderer.domElement;
    if (canvas.width !== w || canvas.height !== h) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(this.width, this.height, false);
    }
    this.post?.setSize(Math.round(w * this.scale), Math.round(h * this.scale), this.scale, this.ratio * this.scale >= 1.5);
  }

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.applySize();
    this.camera.aspect = w / h;
    this.widen(0);
    this.hangar?.resize(w / h);
    this.cascades?.resize(this.fov + FOV.speed);
  }

  /** The field of view standing still. */
  private get fov(): number {
    return this.camera.aspect < 1 ? FOV.tall : FOV.wide;
  }

  /** The view opens up a little with speed. */
  private widen(dt: number): void {
    const c = this.game.copter;
    const fast = this.shot ? 0 : THREE.MathUtils.smoothstep(Math.hypot(c.vx, c.vy, c.vz), FOV.fast[0], FOV.fast[1]);
    this.rush += (fast - this.rush) * (1 - Math.exp(-dt * 1.6));
    const fov = this.fov + FOV.speed * this.rush;
    if (Math.abs(fov - this.camera.fov) < 0.01 && dt > 0) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** The camera sits in the cabin, or leans out of its door. */
  get inside(): boolean {
    return this.cameraMode === 'cabin' && !this.shot && !this.wreck.active && !this.garage;
  }

  /** Switches the searchlight, where it is dark enough for one. Null: it is not. */
  toggleSearchlight(): boolean | null {
    if (!this.searchlight.dark) return null;
    return (this.searchlight.on = !this.searchlight.on);
  }

  nextCamera(): CameraMode {
    const wasIn = this.cameraMode === 'cabin';
    this.cameraMode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.cameraMode) + 1) % CAMERA_MODES.length];
    // Through the wall of the cabin: a cut, not a glide.
    if (wasIn || this.cameraMode === 'cabin') this.camInit = false;
    return this.cameraMode;
  }

  /**
   * Compiles every shader the level can need, side by side and without holding
   * the page up, and resolves when the scene can be drawn (or after a while
   * anyway). Without it each one would be waited for in turn when first seen.
   */
  async ready(): Promise<void> {
    if (this.garage) {
      await Promise.race([this.garage.compile(this.renderer), new Promise((r) => setTimeout(r, 8000))]);
      return;
    }
    // Everybody who appears in this level.
    const people: FigureName[] = ['pilot', 'winchman', ...whoWaits(this.game.level, this.game.survivors).map((w) => w.look)];
    if (this.game.bergEnemies.length) people.push('soldier');
    await loadFigures(people);
    this.cascades?.scan();
    const old = this.renderer.getRenderTarget();
    // Shaders differ between the canvas and the buffer of the effects.
    this.renderer.setRenderTarget(this.post?.sceneTarget ?? null);
    const done = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(old);
    await Promise.race([done, new Promise((r) => setTimeout(r, 8000))]);
  }

  /** Draws one frame, interpolating everything that moves between two ticks. */
  render(prev: Snapshot, cur: Snapshot, alpha: number, dt: number): void {
    if (this.garage) {
      this.garage.update(dt);
      this.garage.render(this.renderer);
      return;
    }
    const g = this.game;
    /** In the submarine: bubbles instead of smoke (see missions/submarine.ts). */
    const deep = !!g.level.underwater;
    this.time += dt;
    const { motion } = this;
    motion.set(prev.moving, alpha);
    const swellTick = g.tick - motion.lag;
    this.fx.begin(this.camera, g.wind);
    // The strong wind at the end of the map, where and when this frame is drawn.
    const galeTick = g.tick - motion.lag;
    const gale = galeAt(g.island, prev.x + (cur.x - prev.x) * alpha, prev.z + (cur.z - prev.z) * alpha, galeTick);
    this.gust = gale.strength * (0.3 + 0.7 * gale.gust);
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
    // Thrown about by the gale, in the air only.
    const flying = c0.contact === 'none' && c0.damage < 100;
    this.danced += ((flying ? 1 : 0) - this.danced) * (1 - Math.exp(-dt * 6));
    const d = dance(gale, heading, galeTick / TICK_RATE);
    const w = this.danced;
    m.root.position.x += (Math.cos(heading) * d.ahead - Math.sin(heading) * d.side) * w;
    m.root.position.y += d.up * w;
    m.root.position.z += (Math.sin(heading) * d.ahead + Math.cos(heading) * d.side) * w;
    m.root.rotation.y -= THREE.MathUtils.degToRad(d.yaw * w);
    m.root.visible = !this.wreck.active;
    this.lastHeading = heading;
    m.body.rotation.set(THREE.MathUtils.degToRad(roll + d.roll * w), 0, THREE.MathUtils.degToRad(-pitch - d.pitch * w));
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

    this.moveDoors(dt);

    // Blob shadow on whatever is below.
    const { groundY } = motion.of(c);
    const agl = y - 16 - groundY;
    this.blob.visible = !this.wreck.active;
    this.blob.position.set(x, groundY + 0.8, z);
    const s = THREE.MathUtils.clamp(1 - agl / 400, 0.3, 1);
    this.blob.scale.setScalar(s);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.32 * s;

    // Smoke: thin grey wisps from 40% damage, then the thick black smoke of
    // Smoke.ls above 70%; at 80% (critical) it pours out of both exhausts,
    // with flames.
    if (c.damage > 40 && !this.wreck.active && !deep) {
      const critical = c.damage >= 80 && !deep && g.mission !== 'briefing';
      m.root.updateMatrixWorld(true);
      const back = new THREE.Vector3(-1, 0.15, 0).transformDirection(m.body.matrixWorld);
      // Half the copter's own speed: the air drags the smoke behind.
      const vx = c.vx * TICK_RATE * 0.35 + gale.x * this.gust * 260;
      const vz = c.vz * TICK_RATE * 0.35 + gale.z * this.gust * 260;
      m.exhausts.forEach((e, i) => {
        if (!critical && i > 0) return;
        const at = e.getWorldPosition(new THREE.Vector3());
        if (critical) this.fx.engineFire(at.x, at.y, at.z, back.x, back.y, back.z, dt);
        this.fx.trail(at.x + back.x * 5, at.y + 3, at.z + back.z * 5, critical ? 0.55 : c.damage > 70 ? 0.48 : 0.3, c.damage > 70, critical ? 13 : c.damage > 70 ? 12 : 7, dt, vx + back.x * 14, vz + back.z * 14);
      });
    }
    // Visible damage: marks past their level, a rattling fin when it is bad.
    for (const d of m.damage) d.mesh.visible = c.damage >= d.from;
    m.fin.rotation.x = c.damage > 60 && engineOn ? Math.sin(this.time * 47) * 0.05 * ((c.damage - 60) / 40) : 0;
    this.wreck.update(dt);
    // Buoys: bob with the swell and tip over with their sway.
    g.buoys.forEach((state, i) => {
      const b = motion.of(state);
      const v = this.buoys[i];
      v.root.position.set(b.x, g.buoyY(state, motion.lag) - 4, b.z);
      const ang = (b.sway * Math.PI) / 180;
      v.tilt.rotation.set(Math.cos(b.swayAxis) * ang, 0, Math.sin(b.swayAxis) * ang);
      const lit = b.rung || Math.floor(this.time * 2 + i) % 2 === 0;
      (v.lamp.material as THREE.MeshToonMaterial).color.set(b.rung ? 0x5ee27a : lit ? 0xfff2a8 : 0x8a7d4a);
    });

    // Helipad lights: blinking yellow while still to visit, green once visited.
    g.island.helipads.forEach((p, i) => {
      const active = g.padWanted(p);
      const todo = active || g.padsToVisit.includes(p.tile);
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
    this.fire.update(g.fires, g.level.hose ? g.hose : null, { x, y, z }, g.island, (...a) => g.hoseAim(...a), motion, this.time, dt);
    this.plant.update(g, this.man, new THREE.Vector3(x, y, z), motion, this.time, dt);
    this.snow.update(g, new THREE.Vector3(x, y, z), motion, dt);
    this.arctic.update(g, motion, this.time, dt);
    this.volcano.update(this.camera.position, this.time, dt);
    this.mission.update({ game: g, motion, at: m.root.position, body: m, man: this.man, camera: this.camera, time: this.time, dt, tick: swellTick });
    this.renderWindAndWash(x, y, z, dt, engineOn);

    this.world.clouds.position.x = Math.sin(this.time * (g.level.storm ? 0.2 : 0.02)) * 200;
    this.animateAmbient(dt, alpha, prev, cur);
    this.world.sea.update(this.time, swellTick, g.island.swell);

    if (this.wreck.active) {
      // Circle slowly round the wreck, pulling back a little.
      const f = this.wreck.focus;
      const pull = 1 + 0.45 * Math.min(1, this.wreck.t / 2.5);
      this.updateCamera(f.x, f.y, f.z, this.wreckHeading + this.wreck.t * 0.22, dt, pull);
    } else {
      this.shoot(dt);
      if (this.inside) this.cabinCamera(heading, dt);
      else this.updateCamera(x, y, z, heading, dt);
    }
    this.widen(dt);
    this.showCabin();
    this.aimSearchlight(x, y, z, heading, dt);
    this.world.sea.follow(this.camera.position.x, this.camera.position.z);
    showIsles(this.world, this.camera.position);

    // Keep the shadow camera centred on the copter.
    this.sun.target.position.set(x, y, z);
    this.sun.position.copy(SUN).multiplyScalar(1000).add(this.sun.target.position);
    this.sky.update(this.time);
    SWAY.uCam.value.copy(this.camera.position);
    SWAY.uTarget.value.set(x, y, z);
    // Rain, snow and ash are driven by the gale too: 1500 px a second for each px/tick² of wind.
    this.storm.update(g, this.camera, motion, this.time, dt, { x: g.wind.x + gale.x * this.gust * 0.28, z: g.wind.z + gale.z * this.gust * 0.28 });
    const { hemi } = this.storm.l;
    this.gale.update(
      {
        gale,
        at: m.root.position,
        camera: this.camera,
        floor: (px, pz) => Math.max(g.island.swellAt(px, pz, swellTick), g.island.terrainHeight(px, pz)),
        kind: themeAt(g.island, x, z) === 'snow' || deep ? 'snow' : themeAt(g.island, x, z) === 'volcanic' ? 'ash' : 'water',
        light: THREE.MathUtils.clamp(0.25 + (hemi.intensity + this.sun.intensity) * 0.25, 0.4, 1),
      },
      dt,
    );
    this.particles.update(dt, this.camera);

    this.cascades?.update(this.cut);
    this.cut = false;
    if (this.post) this.post.render();
    else this.renderer.render(this.scene, this.camera);
    for (const old of this.retired) old.dispose();
    this.retired.length = 0;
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
      if (show && active) placeBeacon(b, x, y, z, height, { x: cx, y: cy, z: cz }, this.time, phase);
      else b.root.visible = false;
    };
    g.buoys.forEach((state, i) => {
      const b = this.motion.of(state);
      place(this.buoyBeacons[i], !b.rung, b.x, g.buoyY(state, this.motion.lag), b.z, 75, i);
    });
    g.pickups.forEach((state, i) => {
      const p = this.motion.of(state);
      if (this.pickupBeacons[i]) place(this.pickupBeacons[i], p.state === 'waiting', p.x, p.y, p.z, 60, i + 7);
    });
    g.island.helipads.forEach((p, i) => {
      place(this.padBeacons[i], g.padWanted(p), p.x, p.top, p.z, 70, i + 3);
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
    this.game.pickups.forEach((state, i) => {
      const p = this.motion.of(state);
      const m = this.pickups[i];
      m.visible = p.state !== 'delivered' && !(p.state === 'cable' && this.wreck.active);
      if (p.state === 'cable') {
        m.position.set(gx, gy - WINCH.feet - 12, gz);
        m.rotation.z = Math.sin(this.time * 3 + i) * 0.15;
      } else if (p.floating) {
        m.position.set(p.x, this.game.island.swellAt(p.x, p.z, this.game.tick - this.motion.lag) - 2.5 + Math.sin(this.time * 1.6 + i) * 1.2, p.z);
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
    const { motion } = this;
    const swellTick = g.tick - motion.lag;
    // On the ship they walk to the bridge.
    const doors = g.island.obstacles.filter((o) => o.kind === 'hq' || o.kind === 'shipPart');
    this.rafts.forEach((r, k) => {
      r.position.x = g.island.rafts[k].x;
      r.position.z = g.island.rafts[k].z;
      r.position.y = g.island.swellAt(r.position.x, r.position.z, swellTick) + Math.sin(t * 1.6 + k) * 1.2;
      r.rotation.z = Math.sin(t * 1.1 + k) * 0.06;
    });
    g.survivors.forEach((state, i) => {
      const s = motion.of(state);
      const v = this.survivors[i];
      const bob = s.raft ? Math.sin(t * 1.6 + (s.raftIndex ?? i)) * 1.2 : 0;
      v.root.visible = s.state !== 'aboard' && s.state !== 'idle' && !(s.state === 'cable' && this.wreck.active);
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
        v.root.position.set(s.x, s.y + 17 - v.reach, s.z);
        v.root.rotation.set(Math.sin(t * 1.3 + i) * 0.08, motion.of(g.traffic[s.carrier]).heading * -1, Math.sin(t * 1.7) * 0.08);
        v.arms[0].rotation.set(0, 0, -(Math.PI - 0.15));
        v.arms[1].rotation.set(0, 0, Math.PI - 0.15);
        v.elbows[0].rotation.set(0, 0, 0);
        v.elbows[1].rotation.set(0, 0, 0);
        const kick = Math.sin(t * 6 + i) * 0.5;
        v.legs[0].rotation.x = kick;
        v.legs[1].rotation.x = -kick;
        v.knees[0].rotation.x = 0.4;
        v.knees[1].rotation.x = 0.4;
        this.hangOn(v, CABLE, 0);
      } else if (s.state === 'held' || (s.state === 'waiting' && s.air)) {
        // Off the ground: going round in the tornado, rising in a beam, or in the arms of the squid.
        const tumbling = s.state === 'waiting' && s.seat === undefined;
        const spin = tumbling ? t * 0.8 + i * 2 : 0;
        v.root.position.set(s.x, s.y + (tumbling ? 0 : 4), s.z);
        v.root.rotation.set(tumbling ? Math.sin(spin) * 0.7 : Math.sin(t * 1.3 + i) * 0.12, tumbling ? spin * 0.7 : t * 0.5 + i, tumbling ? Math.cos(spin * 0.8) * 0.6 : Math.sin(t * 1.7 + i) * 0.16);
        const flap = Math.sin(t * 9 + i * 1.7);
        const kick = Math.sin(t * 7 + i) * 0.7;
        v.arms[0].rotation.set(0, 0, -(1.9 + flap * 0.6));
        v.arms[1].rotation.set(0, 0, 1.9 - flap * 0.6);
        v.elbows[0].rotation.set(0, 0, -0.5);
        v.elbows[1].rotation.set(0, 0, 0.5);
        v.legs[0].rotation.x = kick;
        v.legs[1].rotation.x = -kick;
        v.knees[0].rotation.x = 0.5 + kick * 0.4;
        v.knees[1].rotation.x = 0.5 - kick * 0.4;
      } else if (s.state === 'waiting') {
        // Level 7: buried in a snow lump, only the waving hands show until it is blown away.
        const sunk = s.lump !== undefined ? Math.max(0, s.lump - SNOW_SURVIVOR.lumpMin) * 0.7 : 0;
        v.root.position.set(s.x, s.y + bob - sunk + (sunk > 0 ? 17 - v.reach : 0), s.z);
        // Face the copter and wave both arms.
        const c = g.copter;
        v.root.rotation.set(0, Math.atan2(c.x - s.x, c.z - s.z), 0);
        const wave = Math.sin(t * 8 + i);
        v.arms[0].rotation.set(0, 0, -(2.5 + wave * 0.35));
        v.arms[1].rotation.set(0, 0, 2.5 - wave * 0.35);
        v.elbows[0].rotation.set(0, 0, -0.3 - wave * 0.3);
        v.elbows[1].rotation.set(0, 0, 0.3 - wave * 0.3);
        for (const l of v.legs) l.rotation.x = 0;
        for (const k of v.knees) k.rotation.x = 0;
        v.root.position.y += Math.max(0, Math.sin(t * 8 + i)) * 0.6;
      } else if (s.state === 'cable') {
        v.root.position.set(this.man.x, this.man.y - WINCH.feet + 2 - v.reach, this.man.z);
        v.root.rotation.set(0, t * 0.6, Math.sin(t * 2) * 0.1);
        v.arms[0].rotation.set(0, 0, -(Math.PI - 0.2));
        v.arms[1].rotation.set(0, 0, Math.PI - 0.2);
        v.elbows[0].rotation.set(0, 0, 0);
        v.elbows[1].rotation.set(0, 0, 0);
        const kick = Math.sin(t * 5 + i) * 0.4;
        v.legs[0].rotation.x = kick;
        v.legs[1].rotation.x = -kick;
        v.knees[0].rotation.x = 0.3;
        v.knees[1].rotation.x = 0.3;
        // By the ankles of the winch man, who himself hangs a little behind the cable.
        this.hangOn(v, 2, 0.85);
        v.root.translateZ(-CABLE);
      } else if (s.state === 'home') {
        // Survivor.ls #GOTOHQ: walk off the pad towards Rescue Control and fade.
        if (v.homeTime < 0) v.homeTime = 0;
        v.homeTime += dt;
        const hq = nearestTo(doors, s);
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

  /** Both hands before the face, on something `ahead` of the middle: on one rope, or `apart` to each side. */
  private hangOn(p: Person, ahead: number, apart: number): void {
    if (!isFigure(p)) return;
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      hold(p, i, this.grip.set(s * apart, p.reach - (apart ? 1.2 : 1 + i * 1.1), ahead), this.pole.set(s, -0.5, 0));
    }
    p.root.translateZ(-ahead);
  }

  /** YellowCopter.ls: other helicopters lapping the island; one that was hit spins down and sinks. */
  private renderTraffic(dt: number): void {
    const g = this.game;
    this.traffic.forEach((v, i) => {
      const tr = this.motion.of(g.traffic[i]);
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
        const bottom = this.motion.of(rider).y + 14;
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
    const theme = themeAt(g.island, x, z);
    const snowy = theme === 'snow';
    const ashy = theme === 'volcanic';
    const onLand = !water && surf.pad < 0;
    const sand = onLand && (surf.height < 9 || snowy || ashy);
    const grassy = onLand && !sand && theme !== 'industrial';
    // The ring lies on the ground, tilted with the slope.
    const ringOn = engineOn && onLand && agl < 120 && !g.level.underwater;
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
    if (engineOn && !this.wreck.active && agl < 100 && surf.pad < 0) this.fx.wash(this.surfaceKind(x, z), x, surf.height, z, 1 - agl / 100, dt);
  }

  /** Lighthouse beams, moored boats, sailing boats and seagulls. */
  private animateAmbient(dt: number, alpha: number, prev: Snapshot, cur: Snapshot): void {
    const t = this.time;
    const swellTick = this.game.tick - this.motion.lag;
    for (const b of this.world.beams) b.rotation.y = t * 0.8;
    for (const f of this.world.flares) {
      const p = f.getWorldPosition(new THREE.Vector3());
      this.fx.fire(p.x, p.y - 4, p.z, 26, 7, dt, 0.5);
    }
    for (const f of this.world.floaters) {
      f.obj.position.y = f.baseY + this.game.island.swellAt(f.obj.position.x, f.obj.position.z, swellTick) + Math.sin(t * 1.4 + f.phase) * 1.5;
      f.obj.rotation.z = Math.sin(t * 1.1 + f.phase) * 0.04;
    }
    for (const s of this.world.sailboats) {
      const a = s.phase + t * s.speed;
      const x = s.x + Math.cos(a) * s.radius;
      const z = s.z + Math.sin(a) * s.radius;
      s.obj.position.set(x, this.game.island.swellAt(x, z, swellTick) + Math.sin(t * 1.2 + s.phase) * 1.2, z);
      s.obj.rotation.y = -(a + Math.PI / 2);
      s.obj.rotation.x = 0.06 + Math.sin(t * 0.9 + s.phase) * 0.03;
    }
    this.animateGulls(dt, alpha, new THREE.Vector3(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z), this.man.x, this.man.y, this.man.z);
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
        // The hand follows the arm a little late; in between it glides.
        const beat = t * 9 + v.phase * 3;
        const hard = Math.sin(t * 0.5 + v.phase) > -0.2 ? 1 : 0.15;
        v.bird.flap(Math.sin(beat) * 0.6 * hard, Math.sin(beat - 1.1) * 0.5 * hard);
        v.bird.glide(t + v.phase * 5, Math.sign(v.speed));
      } else if (v.state === 'fly' && s.state === 'dead') {
        this.hitGull(v, copterVel);
      } else if (v.state === 'fly' && s.state === 'cable') {
        // Caught: dangling under the winch man, flapping hard (hidden once the copter is wrecked).
        v.root.visible = !this.wreck.active;
        v.root.position.set(manX, manY - WINCH.feet - 4, manZ);
        v.root.rotation.set(0.4, t * 2, Math.sin(t * 7) * 0.3);
        v.bird.flap(Math.sin(t * 24) * 0.9, Math.sin(t * 24 - 0.9) * 0.7);
        v.bird.dangle(t);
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
        v.bird.limp();
        v.root.scale.setScalar(1.4 * Math.max(0.35, 1 - v.timer * 0.35));
        const ground = Math.max(0, g.island.terrainHeight(v.root.position.x, v.root.position.z));
        if (v.root.position.y < ground + 2 || v.timer > 6) {
          if (ground <= 0.5) this.splash(v.root.position.x, v.root.position.z, 0.6);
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
    this.fx.feathers(p.x, p.y, p.z);
  }

  /** A shower of leaves where the rotor cut into a crown. */
  leaves(x: number, y: number, z: number): void {
    this.fx.leaves(x, y, z, this.game.island.terrainHeight(x, z) + 1);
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

  /** Starts and ends the slow shot round the copter while a mission is announced or done. */
  private shoot(dt: number): void {
    const { mission, mode } = this.game;
    const on = this.shotsEnabled && mode === 'mission' && (mission === 'briefing' || mission === 'complete');
    if (on) this.shot += Math.max(dt, 1e-4);
    else if (this.shot) {
      this.shot = 0;
      // Glides back behind the copter, but jumps into the cabin.
      if (this.cameraMode === 'cabin') this.camInit = false;
    }
  }

  /** From the pilot's seat; from the open door, looking down the cable, while the winch is out. */
  private cabinCamera(heading: number, dt: number): void {
    const g = this.game;
    const { body, root } = this.copter;
    root.updateMatrixWorld(true);
    const sub = !!g.level.underwater;
    const out = !sub && (g.winch.length > 0 || g.winch.lowering);
    if (!this.camInit) {
      this.cut = this.camInit = true;
      this.lean = out ? 1 : 0;
    }
    this.lean += ((out ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * 5));
    const k = THREE.MathUtils.smoothstep(this.lean, 0.02, 0.98);

    // The head gives way to some of the tilt, so the horizon rocks less than the cabin.
    const level = new THREE.Quaternion().setFromAxisAngle(UP, -heading);
    const tilted = body.getWorldQuaternion(new THREE.Quaternion());
    const head = level.clone().slerp(tilted, sub ? 1 : 0.65);
    const ahead = new THREE.Vector3(1, g.hose.spraying ? -0.42 : -0.2, 0).applyQuaternion(head);
    const top = UP.clone().applyQuaternion(head);
    const eye = body.localToWorld((sub ? BOW : EYES).clone());
    if (k > 0) {
      // Out through the door sideways first, never through the seats.
      const door = body.localToWorld(DOOR.clone());
      eye.lerp(door, k);
      const down = this.man.clone().sub(door).setY(Math.min(-60, this.man.y - door.y)).normalize();
      ahead.lerp(down, k).normalize();
      // Ahead of the copter stays up on the screen, so the controls feel the same.
      top.lerp(new THREE.Vector3(1, 0.4, 0).applyQuaternion(level), k).normalize();
    }
    this.camPos.copy(eye);
    this.camLook.copy(eye).addScaledVector(ahead, 100);
    this.camera.position.copy(eye);
    this.camera.up.copy(top);
    this.camera.lookAt(this.camLook);
    this.camera.up.copy(UP);
    if (this.shakeAmp > 0.05) {
      const a = this.shakeAmp;
      this.camera.rotateX((Math.random() - 0.5) * a * 0.006);
      this.camera.rotateZ((Math.random() - 0.5) * a * 0.006);
      this.shakeAmp *= Math.exp(-dt * 9);
    } else this.shakeAmp = 0;
    this.cameraYaw = heading;
  }

  /** The cabin doors: open on the winch side while the winch is out, and on the ground for whoever gets in or out. */
  private moveDoors(dt: number): void {
    const g = this.game;
    const c = g.copter;
    const winch = !g.level.underwater && (g.winch.length > 0 || g.winch.lowering);
    const landed = c.contact === 'ground' || c.contact === 'pad';
    const leaving = landed && c.pad >= 0 && g.island.helipads[c.pad].isBase && g.survivors.some((s) => s.state === 'aboard');
    // Which side of the copter somebody comes running from.
    const from = (side: number) => landed && g.survivors.some((s) => s.running && ((s.z - c.z) * Math.cos(c.heading) - (s.x - c.x) * Math.sin(c.heading)) * side > 0);
    for (const d of this.doors) {
      if ((d.side > 0 && winch) || leaving || from(d.side)) d.hold = 0.9;
      else d.hold -= dt;
      d.open = THREE.MathUtils.clamp(d.open + (d.hold > 0 ? dt / 0.7 : -dt / 0.9), 0, 1);
      this.copter.slideDoor(d.side, d.open);
    }
  }

  /** What is seen only from the cabin, or would be in the way there. */
  private showCabin(): void {
    const g = this.game;
    const { inside } = this;
    // The pilot whose eyes we look through; the other one keeps his seat.
    this.copter.crew.children.forEach((p, i) => (p.visible = !inside || i > 0));
    for (const o of this.copter.outline) o.visible = !inside;
    const w = g.winch;
    const show = inside && !g.level.underwater && (w.length > 0 || w.lowering) && !w.item;
    this.reticle.root.visible = show;
    if (!show) return;
    const { x, z } = this.man;
    const s = g.island.surfaceAt(x, z);
    const y = Math.max(s.height, g.island.swellAt(x, z, g.tick - this.motion.lag));
    // Green once the winch man would come down within reach of somebody or something.
    const near = (o: { x: number; z: number }, r: number) => Math.hypot(o.x - x, o.z - z) <= r;
    const good = g.survivors.some((o) => o.state === 'waiting' && near(o, o.air ? SURVIVOR.airRadius : SURVIVOR.grabRadius)) || g.pickups.some((o) => o.state === 'waiting' && near(o, WINCH.grabRadius));
    this.reticle.root.position.set(x, y + 2, z);
    this.reticle.color.color.set(good ? 0x4dff7c : 0xffffff);
  }

  /** The beam rests on the winch man, on somebody waiting ahead, or on the ground: far enough ahead to be seen past the copter. */
  private aimSearchlight(x: number, y: number, z: number, heading: number, dt: number): void {
    if (!this.searchlight.dark) return;
    const g = this.game;
    const target = new THREE.Vector3();
    const ahead = (o: { x: number; z: number }) => (o.x - x) * Math.cos(heading) + (o.z - z) * Math.sin(heading);
    let who: { x: number; y: number; z: number } | null = null;
    let best = 420;
    for (const s of g.survivors) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (s.state !== 'waiting' || d >= best || (d > 60 && ahead(s) < d * 0.35)) continue;
      best = d;
      who = s;
    }
    if (g.winch.length > 0) target.copy(this.man);
    else if (who) target.set(who.x, who.y, who.z);
    else {
      const speed = Math.hypot(g.copter.vx, g.copter.vz);
      const reach = Math.min(560, 140 + speed * 10 + Math.max(0, y - g.copter.groundY) * 1.9);
      target.set(x + Math.cos(heading) * reach, 0, z + Math.sin(heading) * reach);
      target.y = Math.max(0, g.island.surfaceAt(target.x, target.z).height);
    }
    this.searchlight.update(this.copter.body, target, !this.wreck.active && g.copter.damage < 100, dt, (px, pz) => (g.island.terrainHeight(px, pz) < -2 ? g.island.swellAt(px, pz, g.tick - this.motion.lag) : null));
  }

  private updateCamera(x: number, y: number, z: number, heading: number, dt: number, pull = 1): void {
    const fx = Math.cos(heading);
    const fz = Math.sin(heading);
    const want = new THREE.Vector3();
    const look = new THREE.Vector3(x + fx * 60, y - 6, z + fz * 60);
    switch (this.cameraMode) {
      case 'chase':
        want.set(x - fx * 185, y + 85, z - fz * 185);
        // Remake: over the shoulder while spraying, or the copter would hide the fire and the jet.
        if (this.game.hose.spraying && !this.game.hose.nuts && pull === 1) {
          want.set(x - fx * 180 - fz * 105, y + 125, z - fz * 180 + fx * 105);
          look.set(x + fx * 100 - fz * 35, y - 60, z + fz * 100 + fx * 35);
        }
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
    if (this.shot && pull === 1) {
      // Once round in most of a minute, rising after a mission is done.
      const done = this.game.mission === 'complete';
      const a = heading + (done ? 2.6 : 0.7) + this.shot * 0.13;
      const r = 150 + (done ? Math.min(70, this.shot * 7) : 0);
      want.set(x + Math.cos(a) * r, y + 38 + (done ? Math.min(60, this.shot * 6) : 0), z + Math.sin(a) * r);
      look.set(x, y, z);
      // Aim beside the copter, so that it stands in the middle of what the page leaves free.
      const { free } = this;
      const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * r;
      const right = (free.x + free.w / 2 - 0.5) * 2 * tan * this.camera.aspect;
      look.x += Math.sin(a) * -right;
      look.z += Math.cos(a) * right;
      look.y += (free.y + free.h / 2 - 0.5) * 2 * tan;
    }
    if (pull !== 1) {
      // Wreck: look at it, from a little further away.
      look.set(x, y, z);
      want.sub(look).multiplyScalar(pull).add(look);
    }
    const ground = this.game.island.terrainHeight(want.x, want.z);
    want.y = Math.max(want.y, Math.max(ground, 0) + 25);
    if (this.game.level.underwater) want.y = Math.min(want.y, DIVE.surface - 14);
    // Remake: hills, buildings and rocks between the copter and the camera
    // pull the camera in (foliage is dithered away instead, see SWAY).
    const pulled = this.unblock(x, y + 6, z, want);
    if (!this.camInit) {
      this.cut = true;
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
    if (this.shakeEnabled && this.gust > 0.01) {
      // The gale rocks the camera as well, more gently than the copter.
      const t = this.time;
      const a = this.gust;
      this.camera.position.y += a * 2.5 * Math.sin(t * 4.1);
      this.camera.rotateZ(a * (0.016 * Math.sin(t * 2.3) + 0.007 * Math.sin(t * 6.1 + 1)));
      this.camera.rotateX(a * 0.005 * Math.sin(t * 5.3 + 2));
    }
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
