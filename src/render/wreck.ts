import * as THREE from 'three';
import type { Island } from '../sim/island';
import { TileType } from '../sim/level';
import type { CopterModel } from './copter';
import { toon } from './toon';

/**
 * Remake: what is left of the copter when it is destroyed. Not in the
 * original, where the copter sprite simply stopped.
 *
 * - explode (100% damage): flash, fireball, shock wave, the hull breaks in
 *   two behind the cabin, the four blades, the tail rotor and the skids fly
 *   off with burning shards, and the cabin burns where it lands.
 * - ditch (wrecked in the sea): a burst of spray, the turning blades snap on
 *   the water, the copter rolls over and sinks in a stream of bubbles.
 *
 * Built from clones of the live model, so the wreck wears the same livery
 * and damage marks. Purely visual: the simulation never sees it.
 */
export type WreckKind = 'explode' | 'ditch';

const GRAVITY = 320;
/** Where the hull breaks, in body coordinates (just behind the cabin). */
const CUT_X = -24;

type PieceState = 'flying' | 'resting' | 'capsizing' | 'sinking' | 'gone';

interface Piece {
  /** What moves: a pivot at the piece's middle, or the clone itself. */
  obj: THREE.Object3D;
  /** The cloned part (its matrix is the clip plane's frame). */
  inner: THREE.Object3D;
  /** Pivot position in the part's own coordinates. */
  offset: THREE.Vector3;
  vel: THREE.Vector3;
  spinAxis: THREE.Vector3;
  spin: number;
  /** Half height above the surface when it lies there. */
  radius: number;
  state: PieceState;
  bounces: number;
  /** Seconds of fire left once it lies on land (Infinity: burns until restart). */
  burn: number;
  /** Seconds of smoke trail while it flies. */
  trail: number;
  emitT: number;
  plane?: { local: THREE.Plane; world: THREE.Plane };
  age: number;
  /** Ditch: how far it has rolled over. */
  rolled: number;
  scorch: boolean;
}

type PuffKind = 'fire' | 'smoke' | 'trail' | 'steam' | 'dust' | 'spray' | 'bubble' | 'flash';

interface Puff {
  mesh: THREE.Mesh;
  kind: PuffKind;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size0: number;
  size1: number;
  rise: number;
  drag: number;
  gravity: number;
}

const FIRE_RAMP: [number, THREE.Color][] = [
  [0, new THREE.Color(0xfff6c8)],
  [0.12, new THREE.Color(0xffd23f)],
  [0.32, new THREE.Color(0xff8a2a)],
  [0.55, new THREE.Color(0xd8431c)],
  [0.78, new THREE.Color(0x5a3a32)],
  [1, new THREE.Color(0x2e2b2e)],
];

const SMOKE_LIGHT = new THREE.Color(0xa09da3);
const TRAIL_LIGHT = new THREE.Color(0xc4c2c7);

function ramp(t: number, out: THREE.Color): THREE.Color {
  for (let i = 1; i < FIRE_RAMP.length; i++) {
    const [t1, c1] = FIRE_RAMP[i];
    if (t <= t1) {
      const [t0, c0] = FIRE_RAMP[i - 1];
      return out.copy(c0).lerp(c1, (t - t0) / (t1 - t0));
    }
  }
  return out.copy(FIRE_RAMP[FIRE_RAMP.length - 1][1]);
}

/** Copies `visible` from the live model to its clone, child by child. */
function syncVisible(src: THREE.Object3D, dst: THREE.Object3D): void {
  dst.visible = src.visible;
  const n = Math.min(src.children.length, dst.children.length);
  for (let i = 0; i < n; i++) syncVisible(src.children[i], dst.children[i]);
}

/** Clone of `src` without the listed children; returns the clone and the kept source children. */
function stripClone(src: THREE.Object3D, omit: THREE.Object3D[]): { clone: THREE.Object3D; kept: THREE.Object3D[] } {
  const clone = src.clone(false);
  const kept: THREE.Object3D[] = [];
  for (const child of src.children) {
    if (omit.includes(child)) continue;
    clone.add(child.clone(true));
    kept.push(child);
  }
  return { clone, kept };
}

/** A jagged, charred disc that closes the hull where it broke. */
function breakCap(): THREE.Mesh {
  const shape = new THREE.Shape();
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 2 ? 0.78 : 1;
    const y = 7.4 + Math.sin(a) * 4.8 * r;
    const z = Math.cos(a) * 7 * r;
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  const geo = new THREE.ShapeGeometry(shape).rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x241f1e, side: THREE.DoubleSide }));
  return m;
}

export class Wreck {
  active = false;
  kind: WreckKind = 'explode';
  /** Seconds since the copter was destroyed. */
  t = 0;
  /** What the camera should look at. */
  readonly focus = new THREE.Vector3();

  private root = new THREE.Group();
  private cabin: Piece;
  private tail: Piece;
  private whole: Piece;
  private arms: Piece[] = [];
  private tailRotor: Piece;
  private skids: Piece;
  private shards: Piece[] = [];
  private pieces: Piece[] = [];
  private sources: { cabin: THREE.Object3D[]; tail: THREE.Object3D[]; whole: THREE.Object3D[] } = { cabin: [], tail: [], whole: [] };
  private basic: Puff[] = [];
  private lambert: Puff[] = [];
  private basicIndex = 0;
  private lambertIndex = 0;
  private rings: { mesh: THREE.Mesh; age: number; life: number; size: number }[] = [];
  private scorch: THREE.Mesh;
  private light = new THREE.PointLight(0xffa040, 0, 700, 0);
  private center = new THREE.Vector3();
  private bursts: { at: number; done: boolean }[] = [];
  private bladesBroken = false;
  private tmp = new THREE.Vector3();
  private col = new THREE.Color();
  private m4 = new THREE.Matrix4();
  private m4b = new THREE.Matrix4();

  constructor(
    scene: THREE.Scene,
    private model: CopterModel,
    private island: () => Island,
  ) {
    scene.add(this.root);
    // Always in the scene (at zero) so the flash never changes the light count and recompiles shaders.
    scene.add(this.light);

    const m = model;
    const loose = [m.rotor, m.rotorDisc, m.tailRotor, m.skids, m.crew, ...m.exhaustFire];
    const hub = m.rotor.clone(false);
    for (const child of m.rotor.children) if (child.children.length === 0) hub.add(child.clone(true));

    const cabin = stripClone(m.body, loose);
    this.sources.cabin = cabin.kept;
    const cabinHub = hub.clone(true);
    this.cabin = this.piece(cabin.clone, 12);
    this.clip(this.cabin, new THREE.Plane(new THREE.Vector3(1, 0, 0), -CUT_X));
    cabin.clone.add(cabinHub);
    const capA = breakCap();
    capA.position.x = CUT_X + 0.1;
    cabin.clone.add(capA);

    const tail = stripClone(m.body, loose);
    this.sources.tail = tail.kept;
    this.tail = this.piece(tail.clone, 6, new THREE.Vector3(-43, 10, 0));
    this.clip(this.tail, new THREE.Plane(new THREE.Vector3(-1, 0, 0), CUT_X));
    const capB = breakCap();
    capB.position.x = CUT_X - 0.1;
    tail.clone.add(capB);

    // Ditching keeps the hull, the tail rotor and the skids in one piece.
    const whole = stripClone(m.body, [m.rotor, m.rotorDisc, m.crew, ...m.exhaustFire]);
    this.sources.whole = whole.kept;
    whole.clone.add(hub.clone(true));
    this.whole = this.piece(whole.clone, 10);

    for (const arm of m.rotor.children.filter((c) => c.children.length > 0)) {
      this.arms.push(this.piece(arm.clone(true), 1.5, new THREE.Vector3(25, 0, 0)));
    }
    this.tailRotor = this.piece(m.tailRotor.clone(true), 3);
    this.skids = this.piece(m.skids.clone(true), 3, new THREE.Vector3(-3, -13, 0));

    // Shards of hull, glass and metal.
    // Bent panels and strips, so they read as bits of copter and not as stones.
    const plate = new THREE.BoxGeometry(5, 0.7, 3.4);
    const pos = plate.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (pos.getX(i) * pos.getX(i)) * 0.06);
    plate.computeVertexNormals();
    const geos = [plate, new THREE.BoxGeometry(7, 0.6, 1.4), new THREE.BoxGeometry(3.2, 0.5, 3.2), new THREE.CylinderGeometry(0.6, 0.6, 7, 6)];
    const colors = [0xf0642d, 0xf7f3ea, 0xc84a1e, 0xb9bec7, 0xf0642d, 0x7fc6e6, 0xf7f3ea, 0x33363f];
    for (let i = 0; i < 30; i++) {
      const mesh = new THREE.Mesh(geos[i % geos.length], toon(colors[i % colors.length]));
      mesh.castShadow = true;
      this.shards.push(this.piece(mesh, 1.2));
    }

    const puffGeo = new THREE.IcosahedronGeometry(1, 3);
    for (let i = 0; i < 170; i++) {
      const mesh = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      mesh.visible = false;
      this.root.add(mesh);
      this.basic.push({ mesh, kind: 'fire', vel: new THREE.Vector3(), age: 0, life: 1, size0: 1, size1: 1, rise: 0, drag: 0, gravity: 0 });
    }
    for (let i = 0; i < 150; i++) {
      const mesh = new THREE.Mesh(
        puffGeo,
        new THREE.MeshLambertMaterial({ color: 0x2e2b2e, transparent: true, depthWrite: false, flatShading: true }),
      );
      mesh.visible = false;
      this.root.add(mesh);
      this.lambert.push({ mesh, kind: 'smoke', vel: new THREE.Vector3(), age: 0, life: 1, size0: 1, size1: 1, rise: 0, drag: 0, gravity: 0 });
    }
    const ringGeo = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      mesh.visible = false;
      this.root.add(mesh);
      this.rings.push({ mesh, age: 0, life: 1, size: 1 });
    }
    this.scorch = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x171413,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.scorch.visible = false;
    this.root.add(this.scorch);
    this.reset();
  }

  private piece(inner: THREE.Object3D, radius: number, offset = new THREE.Vector3()): Piece {
    let obj = inner;
    if (offset.lengthSq() > 0) {
      obj = new THREE.Group();
      inner.position.copy(offset).negate();
      inner.quaternion.identity();
      inner.scale.set(1, 1, 1);
      obj.add(inner);
    }
    obj.visible = false;
    this.root.add(obj);
    const p: Piece = {
      obj,
      inner,
      offset,
      vel: new THREE.Vector3(),
      spinAxis: new THREE.Vector3(0, 1, 0),
      spin: 0,
      radius,
      state: 'gone',
      bounces: 0,
      burn: 0,
      trail: 0,
      emitT: 0,
      age: 0,
      rolled: 0,
      scorch: false,
    };
    this.pieces.push(p);
    return p;
  }

  /** Gives a piece its own materials, clipped by a plane that moves with it. */
  private clip(p: Piece, local: THREE.Plane): void {
    const world = local.clone();
    p.plane = { local, world };
    const copies = new Map<THREE.Material, THREE.Material>();
    p.inner.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const src = o.material as THREE.Material;
      let mat = copies.get(src);
      if (!mat) {
        mat = src.clone();
        mat.clippingPlanes = [world];
        copies.set(src, mat);
      }
      o.material = mat;
    });
  }

  /** Compiles the wreck's materials ahead of time, so the explosion does not stutter. */
  warmUp(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    for (const p of this.pieces) p.obj.visible = true;
    for (const p of [...this.basic.slice(0, 1), ...this.lambert.slice(0, 1)]) p.mesh.visible = true;
    try {
      renderer.compile(this.root, camera, scene);
    } catch {
      // Only an optimisation.
    }
    this.reset();
  }

  reset(): void {
    this.active = false;
    this.t = 0;
    for (const p of this.pieces) {
      p.obj.visible = false;
      p.state = 'gone';
    }
    for (const p of [...this.basic, ...this.lambert]) {
      p.mesh.visible = false;
      p.age = 0;
    }
    for (const r of this.rings) r.mesh.visible = false;
    this.scorch.visible = false;
    this.light.intensity = 0;
    this.bursts = [];
    this.bladesBroken = false;
  }

  /**
   * Breaks up the copter where the model stands now. `vel` is the copter's
   * velocity in units per second.
   */
  start(kind: WreckKind, vel: THREE.Vector3): void {
    this.reset();
    this.active = true;
    this.kind = kind;
    const m = this.model;
    m.root.updateMatrixWorld(true);
    m.body.getWorldPosition(this.center);
    this.focus.copy(this.center);
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(1, 0, 0).transformDirection(m.body.matrixWorld);
    const rnd = () => (Math.random() - 0.5) * 2;

    const place = (p: Piece, from: THREE.Object3D, sources?: THREE.Object3D[]) => {
      this.m4.copy(from.matrixWorld).multiply(this.m4b.makeTranslation(p.offset));
      this.m4.decompose(p.obj.position, p.obj.quaternion, p.obj.scale);
      if (sources) {
        sources.forEach((s, i) => syncVisible(s, p.inner.children[i]));
      } else syncVisible(from, p.inner);
      p.inner.visible = true;
      p.obj.visible = true;
      p.state = 'flying';
      p.age = 0;
      p.emitT = 0;
      p.burn = 0;
      p.trail = 0;
      p.rolled = 0;
      p.scorch = false;
      p.bounces = 2;
      p.vel.copy(vel);
    };
    const armVel = (p: Piece, out: number, around: number, lift: number) => {
      const radial = new THREE.Vector3(1, 0, 0).applyQuaternion(p.obj.quaternion);
      radial.y = 0;
      radial.normalize();
      const tangent = new THREE.Vector3().crossVectors(up, radial);
      p.vel.addScaledVector(radial, out).addScaledVector(tangent, around).addScaledVector(up, lift);
      p.spinAxis.set(rnd() * 0.25, 1, rnd() * 0.25).normalize();
      p.spin = 14 + Math.random() * 6;
    };

    if (kind === 'explode') {
      place(this.cabin, m.body, this.sources.cabin);
      this.cabin.vel.add(new THREE.Vector3(rnd() * 25, 70, rnd() * 25));
      this.cabin.spinAxis.set(rnd(), 0.3, rnd()).normalize();
      this.cabin.spin = 1.4;
      this.cabin.burn = Infinity;
      this.cabin.trail = 3;
      place(this.tail, m.body, this.sources.tail);
      this.tail.vel.addScaledVector(fwd, -90).add(new THREE.Vector3(rnd() * 40, 110, rnd() * 40));
      this.tail.spinAxis.set(rnd() * 0.4, 1, rnd() * 0.4).normalize();
      this.tail.spin = 5 * (Math.random() < 0.5 ? -1 : 1);
      this.tail.burn = 4;
      this.tail.trail = 2;
      m.rotor.children
        .filter((c) => c.children.length > 0)
        .forEach((arm, i) => {
          const p = this.arms[i];
          place(p, arm);
          armVel(p, 170 + Math.random() * 60, 110, 120 + Math.random() * 80);
        });
      place(this.tailRotor, m.tailRotor);
      this.tailRotor.vel.add(new THREE.Vector3(rnd() * 150, 150, rnd() * 150));
      this.tailRotor.spinAxis.set(rnd(), rnd(), rnd()).normalize();
      this.tailRotor.spin = 12;
      place(this.skids, m.skids);
      this.skids.vel.add(new THREE.Vector3(rnd() * 60, 30, rnd() * 60));
      this.skids.spinAxis.set(rnd(), 0.2, rnd()).normalize();
      this.skids.spin = 3;
      for (const s of this.shards) {
        s.obj.visible = true;
        s.state = 'flying';
        s.age = 0;
        s.emitT = 0;
        s.bounces = 1;
        s.scorch = false;
        s.obj.position.copy(this.center).add(new THREE.Vector3(rnd() * 10, rnd() * 6 + 4, rnd() * 10));
        const dir = new THREE.Vector3(rnd(), Math.random() * 1.2 + 0.1, rnd()).normalize();
        s.vel.copy(vel).addScaledVector(dir, 110 + Math.random() * 200);
        s.spinAxis.set(rnd(), rnd(), rnd()).normalize();
        s.spin = 8 + Math.random() * 10;
        s.burn = 0;
        s.trail = Math.random() < 0.25 ? 1.2 : 0;
      }

      // Flash, fireball and shock wave.
      this.flash(this.center);
      this.fireball(this.center, 16, 1);
      this.bursts = [
        { at: 0.16, done: false },
        { at: 0.38, done: false },
      ];
      const ground = this.island().surfaceAt(this.center.x, this.center.z).height;
      const nearGround = this.center.y - ground < 60;
      this.ring(nearGround ? new THREE.Vector3(this.center.x, ground + 1.5, this.center.z) : this.center, 0xffc46a, 260, 0.7);
      if (nearGround) this.ring(new THREE.Vector3(this.center.x, ground + 1, this.center.z), 0xd9c7a8, 170, 1.1);
    } else {
      place(this.whole, m.body, this.sources.whole);
      this.whole.state = 'capsizing';
      this.whole.vel.multiplyScalar(0.3);
      this.whole.vel.y = 0;
      this.whole.spinAxis.copy(fwd);
      this.bladesBroken = false;
      m.rotor.children
        .filter((c) => c.children.length > 0)
        .forEach((arm, i) => {
          const p = this.arms[i];
          place(p, arm);
          // Held where they are until they snap.
          p.state = 'gone';
        });
      this.splash(this.center, 64, 1.4);
      this.ring(new THREE.Vector3(this.center.x, 0.8, this.center.z), 0xffffff, 150, 1.2);
      for (let i = 0; i < 6; i++) this.steam(this.tmp.copy(this.center).add(new THREE.Vector3(rnd() * 8, 12, rnd() * 8)));
    }
  }

  update(dt: number): void {
    if (!this.active) return;
    // Small steps, so slow frames do not turn the explosion into slow motion.
    let left = Math.min(dt, 0.25);
    while (left > 1e-4) {
      const step = Math.min(left, 1 / 30);
      left -= step;
      this.advance(step);
    }
  }

  private advance(dt: number): void {
    this.t += dt;
    const island = this.island();

    // The flash.
    this.light.intensity = this.kind === 'explode' ? 4 * Math.max(0, 1 - this.t / 0.6) ** 1.5 : 0;

    for (const b of this.bursts) {
      if (!b.done && this.t >= b.at) {
        b.done = true;
        const at = this.tmp.copy(this.center).add(new THREE.Vector3((Math.random() - 0.5) * 30, Math.random() * 14, (Math.random() - 0.5) * 30));
        this.fireball(at, 7, 0.65);
      }
    }

    if (this.kind === 'ditch' && !this.bladesBroken && this.t > 0.22) {
      // The turning blades dig into the water and snap.
      this.bladesBroken = true;
      const m = this.model;
      this.whole.obj.updateMatrixWorld(true);
      m.rotor.children
        .filter((c) => c.children.length > 0)
        .forEach((_arm, i) => {
          const p = this.arms[i];
          p.obj.visible = true;
          p.state = 'flying';
          p.bounces = 0;
          p.vel.set(0, 0, 0);
          const radial = new THREE.Vector3(1, 0, 0).applyQuaternion(p.obj.quaternion);
          radial.y = 0;
          radial.normalize();
          const tangent = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), radial);
          p.vel.addScaledVector(radial, 90 + Math.random() * 60).addScaledVector(tangent, 150).add(new THREE.Vector3(0, 80 + Math.random() * 70, 0));
          p.spinAxis.set((Math.random() - 0.5) * 0.5, 1, (Math.random() - 0.5) * 0.5).normalize();
          p.spin = 16;
          this.splash(p.obj.position.clone().setY(0), 8, 0.6);
        });
    }

    for (const p of this.pieces) this.stepPiece(p, dt, island);

    // Camera target: the burning cabin, or the sinking hull.
    const lead = this.kind === 'explode' ? this.cabin : this.whole;
    this.focus.lerp(lead.obj.position, 1 - Math.exp(-dt * 6));

    this.stepPuffs(dt);
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const k = r.age / r.life;
      const e = 1 - (1 - Math.min(1, k)) ** 3;
      r.mesh.scale.setScalar(10 + r.size * e);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
      if (k >= 1) r.mesh.visible = false;
    }
    if (this.scorch.visible) this.scorch.scale.setScalar(Math.min(34, this.scorch.scale.x + dt * 120));
  }

  private stepPiece(p: Piece, dt: number, island: Island): void {
    if (p.state === 'gone') return;
    const o = p.obj;
    p.age += dt;
    if (p.plane) {
      o.updateMatrixWorld(true);
      p.plane.world.copy(p.plane.local).applyMatrix4(p.inner.matrixWorld);
    }
    const surf = island.surfaceAt(o.position.x, o.position.z);
    const water = surf.type === TileType.Sea || surf.type === TileType.Shallows;

    if (p.state === 'capsizing') {
      // Rolls onto its side and settles low in the water.
      const roll = Math.min(1.95, p.rolled + dt * 1.6);
      o.rotateOnWorldAxis(p.spinAxis, roll - p.rolled);
      p.rolled = roll;
      o.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-dt * 1.5));
      o.position.y += (-3 - o.position.y) * (1 - Math.exp(-dt * 2));
      if (Math.random() < dt * 14) this.bubble(o.position);
      if (p.rolled >= 1.95 && p.age > 1.6) {
        p.state = 'sinking';
        p.vel.set(p.vel.x, -4, p.vel.z);
      }
      return;
    }

    if (p.state === 'flying') {
      p.vel.y -= GRAVITY * dt;
      p.vel.multiplyScalar(Math.exp(-dt * 0.25));
      o.position.addScaledVector(p.vel, dt);
      o.rotateOnWorldAxis(p.spinAxis, p.spin * dt);
      if (p.trail > 0 && p.age < p.trail) {
        p.emitT -= dt;
        if (p.emitT <= 0) {
          p.emitT = p.radius > 4 ? 0.06 : 0.09;
          this.smokeTrail(o.position, p.radius > 4);
        }
      }
      if (water) {
        if (o.position.y <= p.radius * 0.3) {
          this.splash(new THREE.Vector3(o.position.x, 0, o.position.z), p.radius > 4 ? 22 : 5, p.radius > 4 ? 1 : 0.45);
          if (p.radius > 4) this.ring(new THREE.Vector3(o.position.x, 0.8, o.position.z), 0xffffff, 60 + p.radius * 6, 0.9);
          p.state = 'sinking';
          p.vel.multiplyScalar(0.2);
          p.vel.y = Math.min(p.vel.y, -6);
          p.burn = 0;
          if (p.radius > 4) for (let i = 0; i < 4; i++) this.steam(o.position);
        }
      } else if (o.position.y - p.radius <= surf.height) {
        o.position.y = surf.height + p.radius;
        if (p.bounces > 0 && p.vel.y < -50) {
          p.bounces--;
          p.vel.y = -p.vel.y * 0.3;
          p.vel.x *= 0.5;
          p.vel.z *= 0.5;
          p.spin *= 0.5;
          this.dust(o.position, p.radius > 4 ? 6 : 2);
        } else {
          p.state = 'resting';
          p.vel.set(0, 0, 0);
          this.dust(o.position, p.radius > 4 ? 8 : 2);
          if (p === this.cabin && !this.scorch.visible) {
            this.scorch.visible = true;
            this.scorch.position.set(o.position.x, surf.height + 0.6, o.position.z);
            this.scorch.scale.setScalar(4);
          }
        }
      }
      return;
    }

    if (p.state === 'sinking') {
      p.vel.x *= Math.exp(-dt * 2);
      p.vel.z *= Math.exp(-dt * 2);
      p.vel.y += (-14 - p.vel.y) * (1 - Math.exp(-dt * 1.5));
      o.position.addScaledVector(p.vel, dt);
      o.rotateOnWorldAxis(p.spinAxis, p.spin * 0.08 * dt);
      const bed = Math.max(island.terrainHeight(o.position.x, o.position.z), -90);
      if (o.position.y > -45 && Math.random() < dt * (p.radius > 4 ? 16 : 4)) this.bubble(o.position);
      if (o.position.y < bed + p.radius * 0.5) {
        o.position.y = bed + p.radius * 0.5;
        p.state = 'resting';
      }
      return;
    }

    // Resting on land: burns.
    if (p.state === 'resting' && p.burn > 0 && !water) {
      p.burn -= dt;
      p.emitT -= dt;
      if (p.emitT <= 0) {
        p.emitT = p.radius > 8 ? 0.04 : 0.08;
        const r = p.radius * 0.8;
        const at = this.tmp.copy(o.position).add(new THREE.Vector3((Math.random() - 0.5) * r * 2, Math.random() * r * 0.6, (Math.random() - 0.5) * r * 2));
        this.flame(at, p.radius > 8 ? 1 : 0.6);
        if (Math.random() < (p.radius > 8 ? 0.45 : 0.3)) this.smokeColumn(at, p.radius > 8 ? 1 : 0.6);
      }
    }
  }

  // ---- particles -------------------------------------------------------

  private takeBasic(): Puff {
    const p = this.basic[this.basicIndex++ % this.basic.length];
    p.mesh.visible = true;
    p.age = 0;
    return p;
  }

  private takeLambert(): Puff {
    const p = this.lambert[this.lambertIndex++ % this.lambert.length];
    p.mesh.visible = true;
    p.age = 0;
    return p;
  }

  private flash(at: THREE.Vector3): void {
    const f = this.takeBasic();
    f.kind = 'flash';
    f.mesh.position.copy(at);
    f.vel.set(0, 0, 0);
    f.life = 0.32;
    f.size0 = 6;
    f.size1 = 46;
    f.rise = 0;
    f.drag = 0;
    f.gravity = 0;
    this.light.position.copy(at).add(new THREE.Vector3(0, 20, 0));
  }

  private fireball(at: THREE.Vector3, n: number, scale: number): void {
    for (let i = 0; i < n; i++) {
      const f = this.takeBasic();
      f.kind = 'fire';
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 - 0.15, Math.random() - 0.5).normalize();
      f.mesh.position.copy(at).addScaledVector(dir, 4 * Math.random());
      f.vel.copy(dir).multiplyScalar((60 + Math.random() * 110) * scale);
      f.life = (1.1 + Math.random() * 0.6) * (0.7 + 0.3 * scale);
      f.size0 = 6 * scale;
      f.size1 = (20 + Math.random() * 12) * scale;
      f.rise = 28;
      f.drag = 3.2;
      f.gravity = 0;
      f.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    }
    // Smoke left behind by the fireball.
    for (let i = 0; i < Math.round(n * 0.6); i++) {
      const s = this.takeLambert();
      s.kind = 'smoke';
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
      s.mesh.position.copy(at).addScaledVector(dir, 8);
      s.vel.copy(dir).multiplyScalar(40 * scale);
      s.age = -0.35 - Math.random() * 0.3;
      s.life = 3 + Math.random() * 1.5;
      s.size0 = 12 * scale;
      s.size1 = 38 * scale;
      s.rise = 22;
      s.drag = 1.5;
      s.gravity = 0;
      s.mesh.visible = false;
    }
  }

  private flame(at: THREE.Vector3, scale: number): void {
    const f = this.takeBasic();
    f.kind = 'fire';
    f.mesh.position.copy(at);
    f.vel.set((Math.random() - 0.5) * 10, 30 + Math.random() * 25, (Math.random() - 0.5) * 10);
    f.life = 0.5 + Math.random() * 0.35;
    f.size0 = 3.5 * scale;
    f.size1 = 8 * scale;
    f.rise = 20;
    f.drag = 0.5;
    f.gravity = 0;
  }

  private smokeColumn(at: THREE.Vector3, scale: number): void {
    const s = this.takeLambert();
    s.kind = 'smoke';
    s.mesh.position.copy(at).y += 10 * scale;
    s.mesh.position.x += (Math.random() - 0.5) * 8;
    s.mesh.position.z += (Math.random() - 0.5) * 8;
    s.vel.set(10 + (Math.random() - 0.5) * 16, 32 + Math.random() * 18, 5 + (Math.random() - 0.5) * 16);
    s.life = 2.6 + Math.random() * 1.2;
    s.size0 = (4 + Math.random() * 3) * scale;
    s.size1 = (22 + Math.random() * 14) * scale;
    s.rise = 0;
    s.drag = 0.1;
    s.gravity = 0;
  }

  private smokeTrail(at: THREE.Vector3, big: boolean): void {
    const s = this.takeLambert();
    s.kind = 'trail';
    s.mesh.position.copy(at);
    s.vel.set(0, 10, 0);
    s.life = big ? 1.4 : 0.7;
    s.size0 = big ? 4 : 2;
    s.size1 = big ? 12 : 6;
    s.rise = 6;
    s.drag = 1;
    s.gravity = 0;
  }

  private steam(at: THREE.Vector3): void {
    const s = this.takeLambert();
    s.kind = 'steam';
    s.mesh.position.copy(at);
    s.vel.set((Math.random() - 0.5) * 20, 26 + Math.random() * 16, (Math.random() - 0.5) * 20);
    s.life = 1.3 + Math.random() * 0.6;
    s.size0 = 4;
    s.size1 = 13;
    s.rise = 0;
    s.drag = 1.2;
    s.gravity = 0;
  }

  private dust(at: THREE.Vector3, n: number): void {
    for (let i = 0; i < n; i++) {
      const s = this.takeLambert();
      s.kind = 'dust';
      s.mesh.position.copy(at);
      const a = Math.random() * Math.PI * 2;
      s.vel.set(Math.cos(a) * 45, 12 + Math.random() * 12, Math.sin(a) * 45);
      s.life = 0.9 + Math.random() * 0.5;
      s.size0 = 3;
      s.size1 = n > 4 ? 14 : 7;
      s.rise = 0;
      s.drag = 2.5;
      s.gravity = 0;
    }
  }

  private splash(at: THREE.Vector3, n: number, scale: number): void {
    for (let i = 0; i < n; i++) {
      const s = this.takeBasic();
      s.kind = 'spray';
      const a = Math.random() * Math.PI * 2;
      const out = (20 + Math.random() * 45) * scale;
      s.mesh.position.set(at.x + Math.cos(a) * 8 * scale, 1, at.z + Math.sin(a) * 8 * scale);
      s.vel.set(Math.cos(a) * out, (60 + Math.random() * 90) * scale, Math.sin(a) * out);
      s.life = 0.8 + Math.random() * 0.5;
      s.size0 = 4 * scale + 1;
      s.size1 = 2 * scale + 0.8;
      s.rise = 0;
      s.drag = 0.4;
      s.gravity = GRAVITY;
    }
  }

  private bubble(at: THREE.Vector3): void {
    const b = this.takeBasic();
    b.kind = 'bubble';
    b.mesh.position.set(at.x + (Math.random() - 0.5) * 16, 0.6, at.z + (Math.random() - 0.5) * 16);
    b.vel.set(0, 0, 0);
    b.life = 0.6 + Math.random() * 0.4;
    b.size0 = 1.2 + Math.random() * 1.6;
    b.size1 = b.size0 * 1.6;
    b.rise = 0;
    b.drag = 0;
    b.gravity = 0;
  }

  private ring(at: THREE.Vector3, color: number, size: number, life: number): void {
    const r = this.rings.find((x) => !x.mesh.visible) ?? this.rings[0];
    r.mesh.visible = true;
    r.mesh.position.copy(at);
    r.age = 0;
    r.life = life;
    r.size = size;
    r.mesh.scale.setScalar(10);
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
  }

  private stepPuffs(dt: number): void {
    for (const p of this.basic) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.multiplyScalar(Math.exp(-dt * p.drag));
      p.vel.y += (p.rise - p.gravity) * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      const grow = 1 - (1 - k) ** 2;
      p.mesh.scale.setScalar(p.size0 + (p.size1 - p.size0) * grow);
      switch (p.kind) {
        case 'flash':
          mat.color.set(0xfff6d0);
          mat.opacity = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7;
          break;
        case 'fire':
          ramp(k, mat.color);
          mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
          p.mesh.rotation.y += dt * 2;
          break;
        case 'spray':
          mat.color.set(0xf4fbff);
          mat.opacity = 0.95 * (1 - k * k);
          if (p.mesh.position.y < 0) p.mesh.visible = false;
          break;
        case 'bubble':
          mat.color.set(0xe8f8ff);
          mat.opacity = 0.75 * (1 - k);
          break;
        default:
          break;
      }
    }
    for (const p of this.lambert) {
      if (!p.mesh.visible && p.age >= 0) continue;
      p.age += dt;
      if (p.age < 0) continue;
      p.mesh.visible = true;
      const k = p.age / p.life;
      if (k >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.multiplyScalar(Math.exp(-dt * p.drag));
      p.vel.y += p.rise * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(p.size0 + (p.size1 - p.size0) * Math.sqrt(k));
      p.mesh.rotation.x += dt * 0.4;
      const mat = p.mesh.material as THREE.MeshLambertMaterial;
      if (p.kind === 'smoke') {
        mat.color.copy(this.col.set(0x433f43)).lerp(SMOKE_LIGHT, Math.sqrt(k));
        mat.opacity = 0.8 * (1 - k) ** 1.3;
      } else if (p.kind === 'trail') {
        mat.color.copy(this.col.set(0x6e6a70)).lerp(TRAIL_LIGHT, k);
        mat.opacity = 0.55 * (1 - k);
      } else if (p.kind === 'steam') {
        mat.color.set(0xf2f4f6);
        mat.opacity = 0.5 * (1 - k);
      } else if (p.kind === 'dust') {
        mat.color.set(0xc9b48f);
        mat.opacity = 0.6 * (1 - k);
      }
    }
  }
}
