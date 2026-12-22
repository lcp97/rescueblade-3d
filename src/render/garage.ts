import * as THREE from 'three';
import { buildCopter, CopterModel } from './copter';
import { ball } from './kit';
import { liveryOf } from './liveries';
import { buildHose, buildMechanic, buildWorkshop, Mechanic, WorkshopModel } from './models/workshop';
import { ENV, ModelMaterial } from './toon';

/** Seconds the mechanic takes to paint the helicopter from nose to tail. */
const PAINT_TIME = 1.25;
/** The coat of paint moves along the helicopter from here to there (its own x). */
const NOSE = 40;
const TAIL = -78;
/** Where the mechanic stands: at the tail boom, out of the way of the nose. */
const POST = new THREE.Vector3(-41, 0, 50);
/** The helicopter's resting angle on the turntable: nose to the right, towards the camera. */
const REST = -0.62;
const PUFFS = 90;

/** A helicopter in the garage with materials of its own, cut by a plane that moves along it. */
interface Coat {
  id: string;
  model: CopterModel;
  plane: THREE.Plane;
  materials: THREE.Material[];
}

interface Puff {
  at: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  age: number;
  life: number;
}

type Mood = 'idle' | 'paint' | 'cheer' | 'shrug';

/** The colours of the paint on the trolley: those of the skin. */
const palette = (m: CopterModel) => [m.livery.body, m.livery.belly, m.livery.stripe, m.livery.accent, m.livery.trim];

/**
 * The workshop, a world of its own next to the level: a hangar with the
 * helicopter on a turntable and the mechanic who paints it. It draws straight
 * to the canvas; the level stands still behind it.
 */
export class Garage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 4, 1200);
  /** The part of the screen the page leaves free, as shares of its width and height. */
  free = { x: 0, y: 0, w: 1, h: 1 };

  private readonly room: WorkshopModel;
  private readonly mechanic: Mechanic;
  private readonly sun: THREE.DirectionalLight;
  private coat: Coat;
  /** The last skin, while the new one is being sprayed over it. */
  private under: Coat | null = null;
  private wet = 0;
  private wanted = false;
  private readonly puffs: Puff[] = [];
  private readonly cloud: THREE.InstancedMesh;
  private mood: Mood = 'idle';
  private moodTime = 0;
  private time = 0;
  /** Turntable: how far the player turned it, and how fast it still turns. */
  private turn = 0;
  private spinning = 0;
  private held = false;
  private eye = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private settled = false;
  /** Our own copies of the shared materials: the level's carry its shadow cascades. */
  private readonly copies = new Map<THREE.Material, THREE.Material>();
  private readonly env = { top: new THREE.Color(0xa8c4dc), horizon: new THREE.Color(0xf4ead2), ground: new THREE.Color(0x59606c), sun: new THREE.Color(0xfff0cf) };

  constructor(skin: string) {
    this.scene.background = new THREE.Color(0x1a2438);
    this.scene.add(new THREE.HemisphereLight(0xeaf3ff, 0x8a7a68, 1.55));
    this.sun = new THREE.DirectionalLight(0xfff0d0, 2.1);
    this.sun.position.set(-90, 190, 150);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -190;
    c.right = 150;
    c.top = 150;
    c.bottom = -130;
    c.near = 20;
    c.far = 480;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.5;
    this.scene.add(this.sun);

    this.room = buildWorkshop();
    this.scene.add(this.room.root);
    this.mechanic = buildMechanic(this.room.tins[0]);
    this.mechanic.root.position.copy(POST);
    this.mechanic.root.scale.setScalar(1.18);
    this.scene.add(this.mechanic.root, buildHose([-54, 14, -50], [POST.x, 0, POST.z]));
    // Lamps, trusses and the roof hang between the sun and the floor: they cast nothing.
    this.scene.traverse((o) => this.adopt(o));

    this.cloud = new THREE.InstancedMesh(ball(1, 10, 7), new ModelMaterial({ color: 0xffffff }), PUFFS);
    this.cloud.frustumCulled = false;
    this.cloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < PUFFS; i++) {
      this.cloud.setColorAt(i, new THREE.Color(0xffffff));
      this.puffs.push({ at: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0, age: 1, life: 1 });
    }
    this.scene.add(this.cloud);

    this.coat = this.dress(skin);
    this.fillTins();
  }

  get skin(): string {
    return this.coat.id;
  }

  /** Puts a shared material's copy on a mesh of the room. */
  private adopt(o: THREE.Object3D): void {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const src = o.material as THREE.Material;
    // The tins change colour through the material they were given.
    if (src.userData.dynamic) return;
    let m = this.copies.get(src);
    if (!m) this.copies.set(src, (m = src.clone()));
    o.material = m;
  }

  /** A helicopter in a skin, standing on the turntable. */
  private dress(id: string): Coat {
    const model = buildCopter(liveryOf(id));
    const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e5);
    const copies = new Map<THREE.Material, THREE.Material>();
    model.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const src = o.material as THREE.Material;
      let m = copies.get(src);
      if (!m) {
        copies.set(src, (m = src.clone()));
        m.clippingPlanes = [plane];
      }
      o.material = m;
    });
    model.root.position.y = this.room.deck + 16;
    // Parked: engine off, lights off, blades still and in one piece.
    model.rotorDisc.visible = false;
    model.rotor.rotation.y = 0.5;
    model.navLights.beacon.visible = false;
    for (const l of model.navLights.strobe) l.visible = false;
    for (const d of model.damage) d.mesh.visible = false;
    this.room.turntable.add(model.root);
    return { id, model, plane, materials: [...copies.values()] };
  }

  private scrap(c: Coat): void {
    this.room.turntable.remove(c.model.root);
    for (const m of c.materials) m.dispose();
    c.model.dispose();
  }

  private fillTins(): void {
    palette(this.coat.model).forEach((c, i) => this.room.tins[i].color.set(c));
  }

  /**
   * Another skin on the turntable: sprayed on from nose to tail, or simply
   * there. `mine` says whether the player may keep it on.
   */
  paint(id: string, spray: boolean, mine = true): void {
    if (this.under) {
      this.scrap(this.under);
      this.under = null;
    }
    this.wanted = mine;
    if (id !== this.coat.id) {
      const old = this.coat;
      this.coat = this.dress(id);
      this.fillTins();
      if (spray) {
        this.under = old;
        this.wet = 0;
        this.feel('paint');
        return;
      }
      this.scrap(old);
    }
    this.coat.plane.set(new THREE.Vector3(1, 0, 0), 1e5);
    if (spray) this.feel(mine ? 'cheer' : 'shrug');
    else this.feel('idle');
  }

  private feel(mood: Mood): void {
    this.mood = mood;
    this.moodTime = 0;
  }

  /** The page opened: the camera starts in place, and the turntable at rest. */
  enter(): void {
    this.settled = false;
    this.turn = this.spinning = 0;
    this.time = 0;
    for (const p of this.puffs) p.age = p.life;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 50 : 36;
    this.camera.updateProjectionMatrix();
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.sun.castShadow = q !== 'low';
  }

  /** The player drags the helicopter round; let go, it slows down and drifts back into its swing. */
  drag(radians: number): void {
    this.held = true;
    this.turn += radians;
    this.spinning = radians * 60;
  }

  release(): void {
    this.held = false;
  }

  update(dt: number): void {
    this.time += dt;
    const { room } = this;
    room.fan.rotation.y += dt * 1.6;
    const now = new Date();
    room.hands[1].rotation.z = -((now.getMinutes() + now.getSeconds() / 60) / 60) * Math.PI * 2;
    room.hands[0].rotation.z = -(((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2;

    if (!this.held) {
      this.turn += this.spinning * dt;
      this.spinning *= Math.exp(-dt * 2.2);
      if (Math.abs(this.spinning) < 0.05) {
        // Back to the nearest full turn, slowly.
        const home = Math.round(this.turn / (Math.PI * 2)) * Math.PI * 2;
        this.turn += (home - this.turn) * (1 - Math.exp(-dt * 0.35));
      }
    }
    room.turntable.rotation.y = REST + this.turn + 0.3 * Math.sin(this.time * 0.4);

    this.updateCoat(dt);
    this.updatePuffs(dt);
    this.animate(dt);
    this.updateCamera(dt);
  }

  private updateCoat(dt: number): void {
    if (!this.under) return;
    this.wet += dt / PAINT_TIME;
    const t = Math.min(1, this.wet);
    const x = NOSE + (TAIL - NOSE) * t;
    const { root } = this.coat.model;
    root.updateWorldMatrix(true, false);
    // The new skin ahead of the coat, the old one behind it.
    this.coat.plane.set(new THREE.Vector3(1, 0, 0), -x).applyMatrix4(root.matrixWorld);
    this.under.plane.set(new THREE.Vector3(-1, 0, 0), x).applyMatrix4(root.matrixWorld);
    // Paint in the air along the edge, round the hull.
    const L = this.coat.model.livery;
    const boom = x < -22;
    for (let i = 0; i < Math.ceil(dt * 75); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = boom ? 5 : 11;
      const at = new THREE.Vector3(x + (Math.random() - 0.5) * 4, (boom ? 8 : 4) + Math.cos(a) * r * 1.1, Math.sin(a) * r).applyMatrix4(root.matrixWorld);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 16, 6 + Math.random() * 12, (Math.random() - 0.5) * 16);
      this.puff(at, vel, (boom ? 2 : 3) + Math.random() * 2.6, 0.35 + Math.random() * 0.4, Math.random() < 0.6 ? L.body : Math.random() < 0.5 ? L.belly : L.accent);
    }
    if (t >= 1) {
      this.scrap(this.under);
      this.under = null;
      this.coat.plane.set(new THREE.Vector3(1, 0, 0), 1e5);
      this.feel(this.wanted ? 'cheer' : 'shrug');
    }
  }

  private puff(at: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, color: number): void {
    const i = this.puffs.findIndex((p) => p.age >= p.life);
    if (i < 0) return;
    const p = this.puffs[i];
    p.at.copy(at);
    p.vel.copy(vel);
    p.size = size;
    p.age = 0;
    p.life = life;
    this.cloud.setColorAt(i, new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.15));
    this.cloud.instanceColor!.needsUpdate = true;
  }

  private updatePuffs(dt: number): void {
    const m = new THREE.Matrix4();
    let any = false;
    this.puffs.forEach((p, i) => {
      p.age += dt;
      const t = p.age / p.life;
      if (t < 1) {
        any = true;
        p.at.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(Math.exp(-dt * 2));
      }
      // Swells fast, then shrinks away.
      const s = t >= 1 ? 0 : p.size * Math.min(1, t * 6) * (1 - t * t);
      m.makeScale(s, s, s).setPosition(p.at);
      this.cloud.setMatrixAt(i, m);
    });
    this.cloud.visible = any;
    this.cloud.instanceMatrix.needsUpdate = true;
  }

  /** The mechanic: tinkers and looks up at times, sprays, and has an opinion on the result. */
  private animate(dt: number): void {
    const p = this.mechanic;
    const t = this.time;
    this.moodTime += dt;
    if (this.mood === 'cheer' && this.moodTime > 1.7) this.feel('idle');
    if (this.mood === 'shrug' && this.moodTime > 2) this.feel('idle');
    const k = 1 - Math.exp(-dt * 10);
    const to = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.y += (y - o.rotation.y) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    const [armL, armR] = p.arms;
    const [elbowL, elbowR] = p.elbows;
    const [legL, legR] = p.legs;
    const [kneeL, kneeR] = p.knees;
    p.gun.visible = this.mood === 'paint';
    p.spanner.visible = !p.gun.visible;
    let face = 0.35;
    let hop = 0;
    let bend = 0;
    if (this.mood === 'paint') {
      // Follows the edge of the coat with the gun, from nose to tail.
      const x = NOSE + (TAIL - NOSE) * Math.min(1, this.wet);
      const edge = new THREE.Vector3(x, 6, 0).applyMatrix4(this.coat.model.root.matrixWorld).sub(p.root.position);
      face = Math.atan2(edge.x, edge.z);
      const sway = Math.sin(t * 16) * 0.16;
      to(armR, -1.55 + sway, 0, 0.1);
      to(elbowR, -0.12, 0, 0);
      to(armL, -0.5, 0, -0.5);
      to(elbowL, -1.3, 0, 0);
      to(legL, -0.22, 0, 0);
      to(legR, 0.24, 0, 0);
      to(kneeL, 0.25, 0, 0);
      to(kneeR, 0.1, 0, 0);
      to(p.head, -0.12, 0, 0);
      if (this.under) {
        const at = p.gun.localToWorld(p.nozzle.clone());
        const L = this.coat.model.livery;
        const dir = edge.clone().add(p.root.position).sub(at).normalize().multiplyScalar(95).add(new THREE.Vector3((Math.random() - 0.5) * 22, 8, (Math.random() - 0.5) * 22));
        this.puff(at, dir, 1 + Math.random() * 1.3, 0.36, L.body);
      }
    } else if (this.mood === 'cheer') {
      // Both arms up and a little jump.
      const j = Math.abs(Math.sin(this.moodTime * 6.5));
      hop = this.moodTime < 1.45 ? j * 3.2 : 0;
      to(armL, 0, 0, -2.7 + Math.sin(t * 13) * 0.2);
      to(armR, 0, 0, 2.7 - Math.sin(t * 13) * 0.2);
      to(elbowL, -0.2, 0, 0);
      to(elbowR, -0.2, 0, 0);
      to(legL, 0, 0, -0.14 * j);
      to(legR, 0, 0, 0.14 * j);
      to(kneeL, 0.7 * j, 0, 0);
      to(kneeR, 0.7 * j, 0, 0);
      to(p.head, -0.15, 0, Math.sin(t * 9) * 0.1);
    } else if (this.mood === 'shrug') {
      // Hands out, head shaking: not found yet.
      to(armL, -0.35, 0, -0.75);
      to(armR, -0.35, 0, 0.75);
      to(elbowL, -1.35, 0, -0.5);
      to(elbowR, -1.35, 0, 0.5);
      to(legL, 0, 0, 0);
      to(legR, 0, 0, 0);
      to(kneeL, 0, 0, 0);
      to(kneeR, 0, 0, 0);
      to(p.head, 0.05, Math.sin(this.moodTime * 7) * 0.45, 0.1);
    } else {
      // Nine seconds of work on the tail boom, then a look at the player and a wave.
      const beat = t % 12;
      if (beat < 8.6) {
        face = 1.75;
        const pull = Math.sin(t * 4.2);
        to(armR, -2.3 + pull * 0.22, 0, 0.12);
        to(elbowR, -0.45 - pull * 0.25, 0, 0);
        to(armL, -2.15, 0, -0.2);
        to(elbowL, -0.35, 0, 0);
        to(p.head, -0.42, pull * 0.05, 0);
        to(legL, -0.12, 0, 0);
        to(legR, 0.12, 0, 0);
        bend = 0.04 * pull;
      } else {
        const wave = beat > 9.2 && beat < 11.2;
        to(armL, 0, 0, wave ? -2.5 + Math.sin(t * 9) * 0.25 : -0.12);
        to(elbowL, 0, 0, wave ? -0.3 + Math.sin(t * 9) * 0.3 : 0);
        to(armR, 0, 0, 0.35);
        to(elbowR, -1.3, -0.8, 0);
        to(p.head, 0, 0, wave ? 0.12 : 0);
        to(legL, 0, 0, 0);
        to(legR, 0, 0, 0);
      }
      to(kneeL, 0.04, 0, 0);
      to(kneeR, 0.04, 0, 0);
    }
    const r = p.root;
    let turn = face - r.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    r.rotation.y += turn * (1 - Math.exp(-dt * 8));
    r.rotation.x += (bend - r.rotation.x) * k;
    r.position.y = hop;
    // Breathing.
    r.scale.y = 1.18 * (1 + 0.006 * Math.sin(t * 2.4));

    // The gull looks round, and shifts when there is a noise.
    const { gull } = this.room;
    gull.root.rotation.y = -0.9 + 0.5 * Math.sin(t * 0.7) * Math.sin(t * 0.23);
    const flap = this.mood === 'paint' ? 0.5 * Math.abs(Math.sin(t * 15)) : 0;
    gull.wings.forEach((g, i) => (g.rotation.x = (i ? -1 : 1) * (1.2 - flap)));
  }

  private updateCamera(dt: number): void {
    const { camera: cam, free } = this;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // Room for the helicopter and the mechanic: about 136 px across and 78 px in height.
    const dist = THREE.MathUtils.clamp(Math.max(68 / (tan * cam.aspect * free.w), 40 / (tan * free.h)), 130, 460);
    const sway = 0.07 * Math.sin(this.time * 0.23);
    const mid = new THREE.Vector3(-3, 24, 6);
    const eye = new THREE.Vector3(mid.x + Math.sin(sway) * dist, mid.y + dist * 0.12, mid.z + Math.cos(sway) * dist);
    // Aim beside the helicopter, so that it stands in the middle of the free part.
    const ahead = mid.clone().sub(eye);
    const right = new THREE.Vector3().crossVectors(ahead, cam.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, ahead).normalize();
    const aim = mid
      .clone()
      .addScaledVector(right, -(free.x + free.w / 2 - 0.5) * 2 * tan * cam.aspect * dist)
      .addScaledVector(up, (free.y + free.h / 2 - 0.5) * 2 * tan * dist);
    const k = this.settled ? 1 - Math.exp(-dt * 6) : 1;
    this.settled = true;
    this.eye.lerp(eye, k);
    this.aim.lerp(aim, k);
    cam.position.copy(this.eye);
    cam.lookAt(this.aim);
  }

  /** Glossy surfaces mirror the hall here, not the level's sky. */
  private indoors<T>(draw: () => T): T {
    const { uEnvTop, uEnvHorizon, uEnvGround, uEnvSun } = ENV;
    const list = [uEnvTop, uEnvHorizon, uEnvGround, uEnvSun];
    const old = list.map((u) => u.value.clone());
    [this.env.top, this.env.horizon, this.env.ground, this.env.sun].forEach((c, i) => list[i].value.copy(c));
    try {
      return draw();
    } finally {
      list.forEach((u, i) => u.value.copy(old[i]));
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.indoors(() => renderer.render(this.scene, this.camera));
  }

  /** Compiles its shaders ahead of the first picture. */
  compile(renderer: THREE.WebGLRenderer): Promise<unknown> {
    return renderer.compileAsync(this.scene, this.camera);
  }
}
