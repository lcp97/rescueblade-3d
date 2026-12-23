import * as THREE from 'three';
import { WINCH } from '../../sim/constants';
import type { Game, GameEvent } from '../../sim/game';
import { ALIENS, AlienScript } from '../../sim/missions/aliens';
import type { Effects } from '../effects';
import { newAlien, type Visitor } from '../animals';
import { buildMotherShip, buildUfo, MotherShip, Ufo } from '../models';
import { pickLook } from '../traits';
import { own } from './view';
import type { Frame, MissionView } from './view';

/** Length of the beam as modelled; it is stretched down to the ground. */
const BEAM = 100;

/** Day 2: the mother ships with their beams, the little UFO with its pilot, and its bolt. */
export class AlienView implements MissionView {
  readonly root = new THREE.Group();
  private readonly ships: { model: MotherShip; beam: THREE.Mesh; pool: THREE.Mesh; glow: { value: number } }[];
  private readonly time = { value: 0 };
  private readonly ufo: Ufo;
  private readonly bolt: THREE.Group;
  /** The alien on the cable, and then looking out of the copter. */
  private readonly caught: Visitor;
  /** The same one, still at the controls. */
  private readonly pilot: Visitor;

  constructor(game: Game, script: AlienScript, private readonly fx: Effects) {
    this.ships = script.ships.map((s) => {
      const model = buildMotherShip();
      this.root.add(model.root);
      const glow = { value: 0.6 };
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(22, ALIENS.beam + 6, BEAM, 40, 1, true).translate(0, -BEAM / 2, 0), beamMaterial(this.time, glow));
      beam.renderOrder = 6;
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(9, 15, BEAM, 24, 1, true).translate(0, -BEAM / 2, 0), beam.material);
      inner.renderOrder = 6;
      beam.add(inner);
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(ALIENS.beam + 26, 40).rotateX(-Math.PI / 2),
        own(new THREE.ShaderMaterial({
          uniforms: { uTime: this.time, uGlow: glow },
          vertexShader: 'varying vec2 vP; void main() { vP = position.xz / 62.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform float uTime; uniform float uGlow; varying vec2 vP;
            void main() {
              float r = length(vP);
              float ring = 0.5 + 0.5 * sin(r * 26.0 + uTime * 7.0);
              gl_FragColor = vec4(vec3(0.45, 1.0, 0.72) * (0.55 + 0.45 * ring), smoothstep(1.0, 0.35, r) * uGlow * 0.6);
              #include <colorspace_fragment>
            }`,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        })),
      );
      pool.renderOrder = 5;
      const floor = Math.max(2, game.island.surfaceAt(s.x, s.z).height + 2);
      pool.position.set(s.x, floor, s.z);
      this.root.add(beam, pool);
      return { model, beam, pool, glow };
    });
    this.ufo = buildUfo();
    const look = pickLook('alien');
    this.pilot = newAlien(look);
    this.pilot.root.position.copy(this.ufo.pilot.root.position);
    this.ufo.root.remove(this.ufo.pilot.root);
    this.ufo.root.add(this.pilot.root);
    this.root.add(this.ufo.root);
    this.caught = newAlien(look);
    this.caught.root.visible = false;
    this.root.add(this.caught.root);
    this.bolt = new THREE.Group();
    const layer = (r: number, l: number, color: number, alpha: number) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14).rotateZ(Math.PI / 2), own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    this.bolt.add(layer(1.8, 22, 0xffffff, 1), layer(3.6, 26, 0xff4a8a, 0.75), layer(6.4, 30, 0xff2a6a, 0.3));
    this.root.add(this.bolt);
  }

  update(f: Frame): void {
    const { game, motion, time, dt } = f;
    const script = game.script as AlienScript;
    this.time.value = time;
    script.ships.forEach((state, k) => {
      const s = motion.of(state);
      const v = this.ships[k];
      v.model.root.position.set(s.x, s.y, s.z);
      v.model.root.rotation.set(Math.sin(time * 0.6 + k) * 0.025, 0, Math.cos(time * 0.5 + k) * 0.025);
      v.model.ring.rotation.y = time * 0.25;
      v.model.lamps.forEach((l, i) => l.color.set(l.userData.color).multiplyScalar(Math.floor(time * 5) % 3 === i ? 1.25 : 0.3));
      v.glow.value += ((state.beaming ? 1 : 0.5) - v.glow.value) * Math.min(1, dt * 5);
      v.model.eye.color.setHex(0x9dffd0).multiplyScalar(0.75 + 0.35 * Math.sin(time * 6) * v.glow.value);
      v.beam.position.set(s.x, s.y - 0.5, s.z);
      v.beam.scale.y = Math.max(0.01, (s.y - v.pool.position.y) / BEAM);
    });

    const u = motion.of(script.ufo);
    const m = this.ufo;
    m.root.visible = u.state !== 'gone';
    if (m.root.visible) {
      const way = Math.atan2(u.vz, u.vx);
      const shake = Math.max(0, 1 - u.shaken / 14);
      m.root.position.set(u.x + Math.sin(time * 70) * shake * 2.5, u.y, u.z + Math.cos(time * 64) * shake * 2.5);
      // It leans into its way; hurt, it wobbles like a plate.
      const wobble = u.state === 'hunt' ? shake * 0.35 : 0.22;
      const lean = (u.tilt * Math.PI) / 180;
      m.root.rotation.set(Math.sin(way) * lean + Math.sin(time * 5) * wobble, 0, -Math.cos(way) * lean + Math.cos(time * 5) * wobble);
      m.ring.rotation.y = time * (u.state === 'hunt' ? 2.4 : 0.7);
      const seated = script.alien === 'seat';
      m.dome.visible = u.state === 'hunt';
      m.shards.visible = u.state !== 'hunt';
      m.cracks.forEach((c, i) => (c.visible = u.state === 'hunt' && u.donks > i));
      const { pilot } = this;
      pilot.root.visible = seated;
      if (seated) {
        const c = game.copter;
        const at = Math.atan2(c.z - u.z, c.x - u.x);
        pilot.root.rotation.y = -at;
        const scared = u.state === 'broken' || u.shaken < 40;
        pilot.head.rotation.set(scared ? Math.sin(time * 22) * 0.12 : Math.sin(time * 1.3) * 0.08, 0, scared ? 0.1 : 0.22 * (c.y > u.y ? 1 : -0.4));
        pilot.bend(scared ? 0.5 : 0.9 + 0.2 * Math.sin(time * 7), 0);
        pilot.live(time);
        pilot.arms.forEach((a, i) => a.rotation.set((i ? -1 : 1) * (scared ? 2.4 + Math.sin(time * 16 + i) * 0.4 : 0.1), 0, scared ? 0 : 0.7 + Math.sin(time * 7 + i * 2) * 0.12));
      }
      m.gun.color.setHex(0x3a1020).lerp(HOT, Math.min(1, u.charge / 100));
      m.bulb.scale.setScalar(1 + u.charge * 0.008 + (u.charge ? Math.random() * 0.12 : 0));
      if (u.charge > 0) this.fx.glow(u.x, u.y - 14, u.z, 10 + u.charge * 0.3, 0xff4a7a, 0.35 + u.charge * 0.005, 0.5);
      if (u.state !== 'hunt') this.fx.trail(u.x, u.y + 8, u.z, 0.42, true, 10, dt);
      if (u.state === 'broken' && Math.random() < dt * 3) this.fx.sparks(u.x, u.y + 9, u.z, 6, 70);
    }

    const b = script.bolt.age <= 1 ? script.bolt : motion.of(script.bolt);
    this.bolt.visible = b.state === 'fly';
    if (this.bolt.visible) {
      this.bolt.position.set(b.x, b.y, b.z);
      this.bolt.quaternion.setFromUnitVectors(X, DIR.set(b.dx, b.dy, b.dz).normalize());
      this.bolt.scale.set(1, 0.85 + 0.3 * Math.random(), 0.85 + 0.3 * Math.random());
      this.fx.glow(b.x, b.y, b.z, 34, 0xff4a8a, 0.5, 0.5);
    }

    const a = this.caught;
    a.root.visible = script.alien === 'cable';
    if (a.root.visible) {
      a.root.position.set(f.man.x, f.man.y - WINCH.feet - 24, f.man.z);
      a.root.rotation.set(0, time * 0.9, Math.sin(time * 2.4) * 0.12);
      a.arms.forEach((arm, i) => arm.rotation.set((i ? -1 : 1) * 2.9, 0, 0));
      a.legs.forEach((leg, i) => (leg.rotation.z = Math.sin(time * 11 + i * Math.PI) * 0.7));
      a.head.rotation.x = Math.sin(time * 9) * 0.1;
      a.bend(0.1 + 0.1 * Math.sin(time * 7), 0.5 + 0.4 * Math.sin(time * 11));
      a.live(time);
    }
  }

  event(e: GameEvent): void {
    if (e.type === 'laser') this.fx.glow(e.x, e.y, e.z, 60, 0xff6a9a, 1.6, 1);
    else if (e.type === 'shotHit') {
      this.fx.glow(e.x, e.y, e.z, 90, e.by === 'laser' ? 0xff4a8a : 0xff9a3a, 2, 1.4);
      this.fx.sparks(e.x, e.y, e.z, 26, 190, undefined, 0xff8ab0);
    } else if (e.type === 'dome') {
      this.fx.sparks(e.x, e.y + 26, e.z, e.broken ? 60 : 10, e.broken ? 170 : 90, undefined, 0xbff8f0);
      if (e.broken) this.fx.glow(e.x, e.y + 20, e.z, 90, 0x9ff0e6, 1.6, 1.4);
    } else if (e.type === 'abducted') this.fx.glow(e.x, e.y - 10, e.z, 110, 0x9dffd0, 1.6, 2);
  }
}

const HOT = new THREE.Color(0xffd0e0);
const X = new THREE.Vector3(1, 0, 0);
const DIR = new THREE.Vector3();

/** Light with rings of brightness climbing it, stronger seen edge on. */
function beamMaterial(time: { value: number }, glow: { value: number }): THREE.ShaderMaterial {
  return own(
    new THREE.ShaderMaterial({
      uniforms: { uTime: time, uGlow: glow },
      vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV; varying float vY;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vH = -position.y / ${BEAM.toFixed(1)};
          vY = w.y;
          vN = normalize(normal);
          vV = cameraPosition - w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `uniform float uTime; uniform float uGlow; varying float vH; varying vec3 vN; varying vec3 vV; varying float vY;
        void main() {
          float side = 1.0 - abs(dot(normalize(vN.xz), normalize(vV.xz)));
          float ring = smoothstep(0.55, 1.0, sin(vY * 0.16 - uTime * 6.0) * 0.5 + 0.5);
          float a = (0.14 + 0.36 * side * side + 0.34 * ring) * (1.0 - 0.45 * vH) * uGlow;
          gl_FragColor = vec4(mix(vec3(0.35, 1.0, 0.7), vec3(0.9, 1.0, 0.95), ring * 0.6), a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
}
