import * as THREE from 'three';
import type { Game, GameEvent } from '../../sim/game';
import { DIVE, SubmarineScript } from '../../sim/missions/submarine';
import type { Effects } from '../effects';
import { buildAvenger, buildMarlin, buildMiniSub, MiniSub } from '../models';
import { SquidView } from './squid';
import { Undersea } from './undersea';
import { own } from './view';
import type { Frame, MissionView } from './view';

/** Day 4: the reef, the wrecks of Flight 19, the marlins, the squid, and a submarine in place of the copter. */
export class SubmarineView implements MissionView {
  readonly root = new THREE.Group();
  private readonly sea: Undersea;
  private readonly squid: SquidView;
  private readonly marlins: ReturnType<typeof buildMarlin>[];
  private readonly frames: THREE.Group[];
  private sub: MiniSub | null = null;
  /** The livery the submarine was painted after. */
  private worn: object | null = null;
  private readonly beams: THREE.Mesh[] = [];
  private turned = 0;
  private flash = 0;

  constructor(game: Game, script: SubmarineScript, private readonly fx: Effects) {
    const { squid } = script;
    this.sea = new Undersea(game.island, DIVE.surface, fx, [...script.planes.map((p) => ({ x: p.x, z: p.z, r: 62 })), { x: squid.x, z: squid.z, r: 90 }, ...game.pickups.map((p) => ({ x: p.x, z: p.z, r: 16 }))]);
    this.root.add(this.sea.root);
    script.planes.forEach((p, i) => {
      const m = buildAvenger(i + 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = -p.angle;
      this.root.add(m);
    });
    this.frames = script.planes.map(() => {
      const g = viewfinder();
      this.root.add(g);
      return g;
    });
    this.squid = new SquidView(squid, 30);
    this.root.add(this.squid.root);
    this.marlins = script.marlins.map(() => {
      const m = buildMarlin();
      m.root.rotation.order = 'YXZ';
      this.root.add(m.root);
      return m;
    });
  }

  update(f: Frame): void {
    const { game, body, time, dt, motion } = f;
    const script = game.script as SubmarineScript;
    this.sea.update(f);
    this.squid.update(f, script.squid);

    // The submarine wears the colours of the copter it stands in for.
    if (this.worn !== body.livery) {
      if (this.sub) {
        this.root.remove(this.sub.root);
        this.sub.root.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
      }
      const L = body.livery;
      this.sub = buildMiniSub(L.body, L.belly, L.stripe);
      this.worn = L;
      this.beams.length = 0;
      for (const at of this.sub.lamps) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(3, 34, 190, 20, 1, true).translate(0, -95, 0).rotateZ(Math.PI / 2), lampBeam());
        b.position.copy(at);
        b.rotation.z = -0.24;
        b.renderOrder = 7;
        this.sub.root.add(b);
        this.beams.push(b);
      }
      this.root.add(this.sub.root);
    }
    const c = game.copter;
    const sub = this.sub!;
    body.body.visible = body.skids.visible = false;
    const { root } = sub;
    root.position.copy(f.at);
    root.quaternion.copy(body.root.quaternion).multiply(body.body.quaternion);
    const dead = c.damage >= 100;
    if (dead) root.rotateX(Math.sin(time * 1.3) * 0.12 + 0.5);
    else root.rotateX(Math.sin(time * 0.9) * 0.025);
    const engine = !dead && c.fuel > 0 && game.mission !== 'briefing';
    this.turned += (engine ? 9 + Math.hypot(c.vx, c.vz) * 6 : 1) * dt;
    sub.prop.rotation.x = this.turned;
    for (const b of this.beams) b.visible = !dead;
    // Bubbles: from the screw, more when it works hard, and out of every dent.
    const { fx } = this;
    const back = V.set(-37, 0, 0).applyQuaternion(root.quaternion).add(root.position);
    if (engine) for (let k = fx.p.count(9 + Math.hypot(c.vx, c.vz) * 9, dt); k > 0; k--) fx.bubbles(back.x, back.y, back.z, 6, 1, 1.6);
    if (c.damage > 40) for (let k = fx.p.count(dead ? 70 : (c.damage - 30) * 0.5, dt); k > 0; k--) fx.bubbles(f.at.x, f.at.y + 6, f.at.z, 12, 1, dead ? 5 : 3);
    // The man on the cable breathes out now and then.
    if (game.winch.length > 0 && time % 2.6 < 0.5 && Math.random() < dt * 22) fx.bubbles(f.man.x, f.man.y + 14, f.man.z, 2, 1, 2);

    script.marlins.forEach((state, i) => {
      const m = motion.of(state);
      const v = this.marlins[i];
      v.root.position.set(m.x, m.y, m.z);
      const fast = state.mode === 'chase' ? 2.4 : state.mode === 'sulk' ? 1.6 : 1;
      const beat = Math.sin(time * 7 * fast + i * 2);
      v.root.rotation.set(0, -m.heading - beat * 0.05, m.pitch);
      v.tail.rotation.y = beat * 0.24;
      v.fin.rotation.y = Math.sin(time * 7 * fast + i * 2 - 0.9) * 0.45;
      if (state.mode === 'chase' && Math.random() < dt * 20) fx.bubbles(m.x, m.y, m.z, 4, 1, 1.4);
    });

    // A viewfinder over the planes that still have to be photographed, closing in with the distance.
    const down = game.winch.length > DIVE.cable - 15;
    script.planes.forEach((p, i) => {
      const g = this.frames[i];
      const d = Math.hypot(p.x - f.man.x, p.y + 12 - f.man.y, p.z - f.man.z);
      g.visible = down && !p.done && d < DIVE.reach * 1.25;
      if (!g.visible) return;
      g.position.set(p.x, p.y + 16, p.z);
      g.quaternion.copy(f.camera.quaternion);
      g.scale.setScalar(44 + 34 * Math.min(1.2, Math.max(0, (d - DIVE.good) / (DIVE.reach - DIVE.good))));
      const mat = (g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.color.set(d < DIVE.good ? 0x7dff9a : 0xffffff);
      mat.opacity = 0.65 + 0.3 * Math.sin(time * 6);
    });
    // The flash of the camera.
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.flash > 0) fx.glow(f.man.x, f.man.y + 4, f.man.z, 170 * this.flash, 0xffffff, this.flash * 1.6, 0.5);
  }

  event(e: GameEvent): void {
    const { fx } = this;
    if (e.type === 'photo') {
      this.flash = 1;
      fx.glow(e.x, e.y + 4, e.z, 260, 0xffffff, 2, 1);
    } else if (e.type === 'marlin' && e.what === 'bite') for (let k = 0; k < 22; k++) fx.bubbles(e.x, e.y, e.z, 9, 1, 3);
    else if (e.type === 'squid' && e.what === 'free') for (let k = 0; k < 18; k++) fx.bubbles(e.x, e.y, e.z, 10, 1, 3);
  }
}

const V = new THREE.Vector3();

/** Corners of a picture, one unit from the middle. */
function viewfinder(): THREE.Group {
  const g = new THREE.Group();
  const s: number[] = [];
  const bar = (x0: number, y0: number, x1: number, y1: number) => s.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
  for (const sx of [-1, 1]) for (const sy of [-0.7, 0.7]) {
    const inX = sx - Math.sign(sx) * 0.36;
    const inY = sy - Math.sign(sy) * 0.3;
    bar(Math.min(sx, inX), sy - 0.025, Math.max(sx, inX), sy + 0.025);
    bar(sx - 0.025, Math.min(sy, inY), sx + 0.025, Math.max(sy, inY));
  }
  bar(-0.12, -0.012, 0.12, 0.012);
  bar(-0.012, -0.12, 0.012, 0.12);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
  const m = new THREE.Mesh(geo, own(new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, fog: false })));
  m.renderOrder = 19;
  g.add(m);
  g.visible = false;
  return g;
}

function lampBeam(): THREE.ShaderMaterial {
  return own(
    new THREE.ShaderMaterial({
      vertexShader: 'varying float vL; varying vec3 vN; varying vec3 vV; void main() { vL = position.x / 190.0; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying float vL; varying vec3 vN; varying vec3 vV;
        void main() {
          // At the rim antialiasing reads vL a little past 1, and pow() of a negative number is not a number.
          float face = abs(dot(normalize(vN), normalize(vV)));
          gl_FragColor = vec4(vec3(1.0, 0.96, 0.78), face * face * 0.15 * pow(max(0.0, 1.0 - vL), 1.8));
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
}
