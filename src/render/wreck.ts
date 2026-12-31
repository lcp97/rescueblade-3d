import * as THREE from 'three';
import type { Island } from '../sim/island';
import { TileType } from '../sim/level';
import { airframe } from './airframe';
import type { CopterModel } from './copter';
import type { Effects, Surface } from './effects';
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
  plane?: { local: THREE.Plane; world: THREE.Plane };
  age: number;
  /** Ditch: how far it has rolled over. */
  rolled: number;
  scorch: boolean;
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

/** Jagged, charred discs that close the hull and the engine cowling where they broke. */
function breakCap(): THREE.Mesh {
  const { hull, cowl } = airframe();
  const pos: number[] = [];
  const idx: number[] = [];
  for (const part of [hull, cowl]) {
    const n = 28;
    const rim = Array.from({ length: n }, (_, i) => part.point(CUT_X, (i / n) * 2 - 1));
    const mid = new THREE.Vector3();
    for (const p of rim) mid.addScaledVector(p, 1 / n);
    const at = pos.length / 3;
    pos.push(0, mid.y, 0);
    rim.forEach((p, i) => {
      p.sub(mid).multiplyScalar(i % 2 ? 0.8 : 0.97).add(mid);
      pos.push(0, p.y, p.z);
      idx.push(at, at + 1 + i, at + 1 + ((i + 1) % n));
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x241f1e, side: THREE.DoubleSide }));
}

export class Wreck {
  active = false;
  kind: WreckKind = 'explode';
  /** Seconds since the copter was destroyed. */
  t = 0;
  /** What the camera should look at. */
  readonly focus = new THREE.Vector3();

  private root = new THREE.Group();
  private cabin!: Piece;
  private tail!: Piece;
  private whole!: Piece;
  private arms: Piece[] = [];
  private tailRotor!: Piece;
  private skids!: Piece;
  private shards: Piece[] = [];
  private pieces: Piece[] = [];
  private sources: { cabin: THREE.Object3D[]; tail: THREE.Object3D[]; whole: THREE.Object3D[] } = { cabin: [], tail: [], whole: [] };
  private scorch: THREE.Mesh;
  private light = new THREE.PointLight(0xffa040, 0, 700, 0);
  private center = new THREE.Vector3();
  private bursts: { at: number; done: boolean }[] = [];
  private bladesBroken = false;
  private m4 = new THREE.Matrix4();
  private m4b = new THREE.Matrix4();
  private model!: CopterModel;
  /** Materials and caps made for the pieces of this model alone. */
  private own: { dispose(): void }[] = [];

  constructor(
    scene: THREE.Scene,
    model: CopterModel,
    private island: () => Island,
    private readonly fx: Effects,
    /** What the ground of the level is made of, there. */
    private readonly surface: (x: number, z: number) => Surface,
  ) {
    scene.add(this.root);
    // Always in the scene (at zero) so the flash never changes the light count and recompiles shaders.
    scene.add(this.light);

    // Shards of hull, glass and metal.
    // Bent panels and strips, so they read as bits of copter and not as stones.
    const plate = new THREE.BoxGeometry(5, 0.7, 3.4);
    const pos = plate.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (pos.getX(i) * pos.getX(i)) * 0.06);
    plate.computeVertexNormals();
    const geos = [plate, new THREE.BoxGeometry(7, 0.6, 1.4), new THREE.BoxGeometry(3.2, 0.5, 3.2), new THREE.CylinderGeometry(0.6, 0.6, 7, 6)];
    for (let i = 0; i < 30; i++) {
      const mesh = new THREE.Mesh(geos[i % geos.length], toon(0xffffff));
      mesh.castShadow = true;
      this.shards.push(this.piece(mesh, 1.2));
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
    this.setModel(model);
  }

  /** Breaks up this copter from now on: the pieces wear its livery. */
  setModel(model: CopterModel): void {
    const old = this.pieces.filter((p) => !this.shards.includes(p));
    for (const p of old) this.root.remove(p.obj);
    for (const o of this.own) o.dispose();
    this.own = [];
    this.arms = [];
    this.pieces = [...this.shards];
    this.model = model;

    const m = model;
    const loose = [m.rotor, m.rotorDisc, m.tailRotor, m.skids, m.crew, ...m.exhausts];
    const hub = m.rotor.clone(false);
    for (const child of m.rotor.children) if (child.children.length === 0) hub.add(child.clone(true));

    const cabin = stripClone(m.body, loose);
    this.sources.cabin = cabin.kept;
    const cabinHub = hub.clone(true);
    this.cabin = this.piece(cabin.clone, 12);
    this.clip(this.cabin, new THREE.Plane(new THREE.Vector3(1, 0, 0), -CUT_X));
    cabin.clone.add(cabinHub);
    const capA = breakCap();
    this.own.push(capA.geometry, capA.material as THREE.Material);
    capA.position.x = CUT_X + 0.1;
    cabin.clone.add(capA);

    const tail = stripClone(m.body, loose);
    this.sources.tail = tail.kept;
    this.tail = this.piece(tail.clone, 6, new THREE.Vector3(-43, 10, 0));
    this.clip(this.tail, new THREE.Plane(new THREE.Vector3(-1, 0, 0), CUT_X));
    const capB = breakCap();
    this.own.push(capB.geometry, capB.material as THREE.Material);
    capB.position.x = CUT_X - 0.1;
    tail.clone.add(capB);

    // Ditching keeps the hull, the tail rotor and the skids in one piece.
    const whole = stripClone(m.body, [m.rotor, m.rotorDisc, m.crew, ...m.exhausts]);
    this.sources.whole = whole.kept;
    whole.clone.add(hub.clone(true));
    this.whole = this.piece(whole.clone, 10);

    for (const arm of m.rotor.children.filter((c) => c.children.length > 0)) {
      this.arms.push(this.piece(arm.clone(true), 1.5, new THREE.Vector3(25, 0, 0)));
    }
    this.tailRotor = this.piece(m.tailRotor.clone(true), 3);
    this.skids = this.piece(m.skids.clone(true), 3, new THREE.Vector3(-3, -13, 0));

    const L = model.livery;
    const colors = [L.body, L.belly, L.trim, L.metal, L.body, 0x7fc6e6, L.belly, L.dark];
    this.shards.forEach((s, i) => ((s.obj as THREE.Mesh).material = toon(colors[i % colors.length])));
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
        this.own.push(mat);
      }
      o.material = mat;
    });
  }

  reset(): void {
    this.active = false;
    this.t = 0;
    for (const p of this.pieces) {
      p.obj.visible = false;
      p.state = 'gone';
    }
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
      const c = this.center;
      const ground = this.island().surfaceAt(c.x, c.z).height;
      this.light.position.copy(c).y += 20;
      this.fx.explosion(c.x, c.y, c.z, 1.15, c.y - ground < 60 ? { y: ground, kind: this.surface(c.x, c.z) } : null);
      this.bursts = [
        { at: 0.16, done: false },
        { at: 0.38, done: false },
      ];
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
      const c = this.center;
      this.fx.splash(c.x, 0, c.z, 4.5);
      this.fx.steam(c.x, 12, c.z, 9, 1.3);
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
    for (const p of this.pieces) this.burn(p, dt);
  }

  private advance(dt: number): void {
    this.t += dt;
    const island = this.island();

    // The flash.
    this.light.intensity = this.kind === 'explode' ? 4 * Math.max(0, 1 - this.t / 0.6) ** 1.5 : 0;

    for (const b of this.bursts) {
      if (!b.done && this.t >= b.at) {
        b.done = true;
        const c = this.center;
        this.fx.fireball(c.x + (Math.random() - 0.5) * 30, c.y + Math.random() * 14, c.z + (Math.random() - 0.5) * 30, 0.75);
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
          this.fx.splash(p.obj.position.x, 0, p.obj.position.z, 1.3);
        });
    }

    for (const p of this.pieces) this.stepPiece(p, dt, island);

    // Camera target: the burning cabin, or the sinking hull.
    const lead = this.kind === 'explode' ? this.cabin : this.whole;
    this.focus.lerp(lead.obj.position, 1 - Math.exp(-dt * 6));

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
      if (Math.random() < dt * 24) this.fx.bubble(o.position.x, o.position.z, 14);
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
        const big = p.radius > 4;
        this.fx.trail(o.position.x, o.position.y, o.position.z, big ? 0.42 : 0.2, true, big ? 26 : 16, dt);
      }
      if (water) {
        if (o.position.y <= p.radius * 0.3) {
          this.fx.splash(o.position.x, 0, o.position.z, p.radius > 4 ? 2.4 : 0.6);
          p.state = 'sinking';
          p.vel.multiplyScalar(0.2);
          p.vel.y = Math.min(p.vel.y, -6);
          p.burn = 0;
          if (p.radius > 4) this.fx.steam(o.position.x, 4, o.position.z, 6, 1.1);
        }
      } else if (o.position.y - p.radius <= surf.height) {
        o.position.y = surf.height + p.radius;
        if (p.bounces > 0 && p.vel.y < -50) {
          p.bounces--;
          p.vel.y = -p.vel.y * 0.3;
          p.vel.x *= 0.5;
          p.vel.z *= 0.5;
          p.spin *= 0.5;
          this.dust(o.position, surf.height, p.radius > 4 ? 1.1 : 0.4);
        } else {
          p.state = 'resting';
          p.vel.set(0, 0, 0);
          this.dust(o.position, surf.height, p.radius > 4 ? 1.4 : 0.4);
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
      if (o.position.y > -45 && Math.random() < dt * (p.radius > 4 ? 26 : 5)) this.fx.bubble(o.position.x, o.position.z, p.radius > 4 ? 12 : 3);
      if (o.position.y < bed + p.radius * 0.5) {
        o.position.y = bed + p.radius * 0.5;
        p.state = 'resting';
      }
      return;
    }

    // Resting on land: burns.
    if (p.state === 'resting' && p.burn > 0 && !water) p.burn -= dt;
  }

  /** The flames of one piece. They last a frame, so this runs once a frame, however many steps it took. */
  private burn(p: Piece, dt: number): void {
    const at = p.obj.position;
    if (p.state === 'flying' && p.radius > 4 && p.trail > 0 && p.age < p.trail) this.fx.engineFire(at.x, at.y, at.z, 0, 0, 0, dt);
    if (p.state !== 'resting' || p.burn <= 0) return;
    const surf = this.island().surfaceAt(at.x, at.z);
    if (surf.type === TileType.Sea || surf.type === TileType.Shallows) return;
    // The cabin burns on; the tail burns out.
    const big = p.radius > 8;
    const h = (big ? 46 : 24) * Math.min(1, p.age * 0.8, 0.3 + p.burn * 0.5);
    this.fx.fire(at.x, surf.height + p.radius * 0.5, at.z, h, big ? 15 : 8, dt, big ? 1.1 : 0.7);
  }

  private dust(at: THREE.Vector3, ground: number, size: number): void {
    this.fx.thud(this.surface(at.x, at.z), at.x, ground, at.z, size);
  }
}
