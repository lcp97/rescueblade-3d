import * as THREE from 'three';
import { Game } from '../sim/game';
import { buildBuoy, buildCopter, CopterModel } from './models';
import { buildWorld, WorldView } from './world';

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
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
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

  constructor(canvas: HTMLCanvasElement, private game: Game) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(60, 1, 2, 12000);
    this.scene.fog = new THREE.Fog(SKY_HORIZON, 1400, 4200);
    this.scene.background = SKY_HORIZON;
    this.sky = skyDome();
    this.scene.add(this.sky);

    this.scene.add(new THREE.HemisphereLight(0xdff4ff, 0x5c8a4a, 1.3));
    this.sun = new THREE.DirectionalLight(0xfff3d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -420;
    sc.right = sc.top = 420;
    sc.near = 10;
    sc.far = 2000;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);

    this.world = buildWorld(game.island);
    this.scene.add(this.world.group);
    this.copter = buildCopter();
    this.scene.add(this.copter.root);

    for (let i = 0; i < game.buoys.length; i++) {
      const b = buildBuoy();
      this.scene.add(b.root);
      this.buoys.push(b);
    }

    // Round blob shadow under the copter, like the original copterShadow sprite.
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(26, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.scene.add(this.blob);

    const smokeMat = new THREE.MeshLambertMaterial({ color: 0x55535a, transparent: true, opacity: 0.6, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 0), smokeMat.clone());
      s.visible = false;
      this.scene.add(s);
      this.smoke.push(s);
    }
  }

  setGame(game: Game): void {
    this.game = game;
    this.camInit = false;
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 75 : 60;
    this.camera.updateProjectionMatrix();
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
    m.root.position.set(x, y, z);
    m.root.rotation.y = -heading;
    m.body.rotation.set((roll * Math.PI) / 180, 0, (-pitch * Math.PI) / 180);
    const c = g.copter;
    const engineOn = c.fuel > 0 && c.damage < 100 && g.mission !== 'briefing';
    const spin = engineOn ? 38 : g.mission === 'briefing' ? 6 : 10;
    this.rotorAngle += spin * dt;
    m.rotor.rotation.y = this.rotorAngle;
    m.tailRotor.rotation.z = this.rotorAngle * 1.7;
    (m.rotorDisc.material as THREE.MeshBasicMaterial).opacity = engineOn ? 0.2 : 0.05;

    // Blob shadow on whatever is below.
    const agl = y - 16 - c.groundY;
    this.blob.position.set(x, c.groundY + 0.8, z);
    const s = THREE.MathUtils.clamp(1 - agl / 400, 0.3, 1);
    this.blob.scale.setScalar(s);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.32 * s;

    // Smoke above 70% damage (Smoke.ls).
    if (c.damage > 70 && Math.floor(this.time * 30) % 6 === 0) {
      const p = this.smoke[this.smokeIndex++ % this.smoke.length];
      p.visible = true;
      p.position.set(x - Math.cos(heading) * 20, y + 8, z - Math.sin(heading) * 20);
      p.userData.age = 0;
      p.scale.setScalar(0.6);
    }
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
      const active = p.isBase ? todo && g.padsToVisit.length === 1 : todo;
      this.world.pads[i].lights.forEach((l, k) => {
        const on = active ? Math.floor(this.time * 6) % 8 === k : true;
        const color = !todo ? 0x5ee27a : on ? 0xffe066 : p.isBase ? 0xf0642d : 0x8a7d3a;
        (l.material as THREE.MeshToonMaterial).color.set(color);
      });
    });

    this.world.clouds.position.x = Math.sin(this.time * 0.02) * 200;
    this.animateAmbient();
    this.world.sea.update(this.time);

    this.updateCamera(x, y, z, heading, dt);

    // Keep the shadow camera centred on the copter.
    this.sun.position.set(x + 500, y + 900, z + 300);
    this.sun.target.position.set(x, 0, z);
    this.sky.position.copy(this.camera.position);

    this.renderer.render(this.scene, this.camera);
  }

  /** Lighthouse beams, moored boats, sailing boats and seagulls. */
  private animateAmbient(): void {
    const t = this.time;
    for (const b of this.world.beams) b.rotation.y = t * 0.8;
    for (const f of this.world.floaters) {
      f.obj.position.y = f.baseY + Math.sin(t * 1.4 + f.phase) * 1.5;
      f.obj.rotation.z = Math.sin(t * 1.1 + f.phase) * 0.04;
    }
    for (const s of this.world.sailboats) {
      const a = s.phase + t * s.speed;
      s.obj.position.set(Math.cos(a) * s.radius, Math.sin(t * 1.2 + s.phase) * 1.2, Math.sin(a) * s.radius);
      s.obj.rotation.y = -(a + Math.PI / 2);
      s.obj.rotation.x = 0.06 + Math.sin(t * 0.9 + s.phase) * 0.03;
    }
    for (const g of this.world.gulls) {
      const a = g.phase + t * g.speed;
      g.root.position.set(g.cx + Math.cos(a) * g.radius, g.y + Math.sin(t * 0.7 + g.phase) * 12, g.cz + Math.sin(a) * g.radius);
      // Fly tangent to the circle, banking into the turn.
      g.root.rotation.set(0, -(a + Math.sign(g.speed) * (Math.PI / 2)), 0);
      g.root.rotateX(-Math.sign(g.speed) * 0.35);
      const flap = Math.sin(t * 9 + g.phase * 3) * 0.6 * (Math.sin(t * 0.5 + g.phase) > -0.2 ? 1 : 0.15);
      g.wings[0].rotation.x = flap;
      g.wings[1].rotation.x = -flap;
    }
  }

  private updateCamera(x: number, y: number, z: number, heading: number, dt: number): void {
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
    const ground = this.game.island.terrainHeight(want.x, want.z);
    want.y = Math.max(want.y, Math.max(ground, 0) + 25);
    if (!this.camInit) {
      this.camPos.copy(want);
      this.camLook.copy(look);
      this.camInit = true;
    }
    const k = 1 - Math.exp(-dt * 4);
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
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
