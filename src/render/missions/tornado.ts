import * as THREE from 'three';
import type { GameEvent } from '../../sim/game';
import { DEBRIS_SIZE, DebrisKind, TORNADO, TornadoScript } from '../../sim/missions/tornado';
import type { Effects } from '../effects';
import { STYLES } from '../effects';
import { buildBoat, buildCow, buildCrate, buildLounger, buildPalm, buildSign, buildSurfboard, buildTable, buildUmbrella } from '../models';
import { own } from './view';
import type { Frame, MissionView } from './view';

const T = TORNADO;
/** The funnel goes on up into the clouds past the height where the simulation stops widening it. */
const HIGH = 780;

/** Streaks torn along a surface that turns; x goes once round. */
const STREAKS = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float wrapped(vec2 p, float n) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    // Whole numbers from 0 to n - 1, however mod() would round.
    float x0 = floor(i.x - n * floor((i.x + 0.5) / n) + 0.5);
    float x1 = x0 + 1.0 > n - 0.5 ? 0.0 : x0 + 1.0;
    return mix(mix(h21(vec2(x0, i.y)), h21(vec2(x1, i.y)), f.x), mix(h21(vec2(x0, i.y + 1.0)), h21(vec2(x1, i.y + 1.0)), f.x), f.y);
  }
  float streaks(float turn, float y, float n) {
    return wrapped(vec2(turn * n, y), n) * 0.55 + wrapped(vec2(turn * n * 2.0 + 3.0, y * 2.3 + 7.0), n * 2.0) * 0.3 + wrapped(vec2(turn * n * 5.0, y * 4.1), n * 5.0) * 0.15;
  }`;

const FUNNEL_VERTEX = /* glsl */ `
  #include <fog_pars_vertex>
  uniform vec3 uEye;
  uniform float uTime;
  uniform float uWide;
  varying vec2 vAt;
  varying float vHigh;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float y = position.y;
    float k = clamp(y / ${T.top.toFixed(1)}, 0.0, 1.0);
    float w = ${T.foot.toFixed(1)} + ${(T.wide - T.foot).toFixed(1)} * pow(k, 1.5);
    // Past the top it opens out into the clouds.
    float over = max(0.0, y - ${T.top.toFixed(1)});
    w += over * over * 0.0042;
    // Round the way the wind blows, with the faces looking out.
    float a = -position.x;
    float lump = sin(a * 3.0 - uTime * 3.4 + y * 0.03) * 0.05 + sin(a * 2.0 - uTime * 2.1 + y * 0.011) * 0.07;
    w *= uWide * (1.0 + lump);
    // As in the simulation: TornadoScript.axisAt().
    float lean = min(1.2, max(0.0, y / ${T.top.toFixed(1)}));
    vec2 axis = uEye.xz + lean * 60.0 * vec2(cos(uTime * 0.7 + lean * 3.4), sin(uTime * 0.55 + lean * 3.1));
    vec3 p = vec3(axis.x + cos(a) * w, uEye.y + y, axis.y + sin(a) * w);
    vN = vec3(cos(a), 0.0, sin(a));
    vAt = vec2(position.x / 6.2831853, y);
    vHigh = y / ${HIGH.toFixed(1)};
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    vView = cameraPosition - p;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FUNNEL_FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uSpeed;
  uniform float uAlpha;
  varying vec2 vAt;
  varying float vHigh;
  varying vec3 vN;
  varying vec3 vView;
  ${STREAKS}
  void main() {
    // Faster at the foot; the streaks climb as they go round.
    float turn = vAt.x + uTime * uSpeed + vAt.y * 0.0022;
    float s = streaks(turn, vAt.y * 0.016 - uTime * 0.35, 5.0);
    float rim = abs(dot(normalize(vN), normalize(vec3(vView.x, 0.0, vView.z))));
    vec3 dust = mix(vec3(0.44, 0.34, 0.23), vec3(0.36, 0.38, 0.39), smoothstep(0.02, 0.4, vHigh));
    vec3 col = mix(dust * 0.3, dust * 1.5, smoothstep(0.28, 0.72, s));
    col = pow(col, vec3(1.5));
    // Light from the side of the sun, and darker towards the edges.
    col *= 0.74 + 0.36 * dot(vN, normalize(vec3(500.0, 0.0, 300.0)));
    float a = smoothstep(0.2, 0.58, s + 0.24 * rim);
    a *= smoothstep(0.0, 0.4, rim) * (1.0 - smoothstep(0.72, 1.0, vHigh)) * smoothstep(-0.01, 0.03, vHigh);
    gl_FragColor = vec4(col, a * uAlpha);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vP;
  ${STREAKS}
  void main() {
    float r = length(vP);
    float turn = atan(vP.y, vP.x) / 6.2831853;
    // Arms of cloud drawn into the middle.
    float s = streaks(turn + uTime * 0.02 / (0.25 + r) + log(r + 0.05) * 0.42, r * 5.0 - uTime * 0.12, 6.0);
    vec3 col = mix(vec3(0.13, 0.15, 0.16), vec3(0.48, 0.51, 0.5), smoothstep(0.25, 0.8, s));
    col *= 0.55 + 0.6 * r;
    gl_FragColor = vec4(col, smoothstep(1.0, 0.45, r) * smoothstep(0.08, 0.5, s + 0.35 * (1.0 - r)) * 0.96);
    #include <colorspace_fragment>
  }`;

/** The funnel, the cloud it hangs from, and everything it has picked up. */
export class TornadoView implements MissionView {
  readonly root = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly eye = { value: new THREE.Vector3() };
  private readonly cloud: THREE.Mesh;
  private readonly debris: { obj: THREE.Object3D; legs: THREE.Group[] }[];

  constructor(script: TornadoScript, private readonly fx: Effects) {
    // Angle in x and height in y: the shader does the rest.
    const shell = new THREE.PlaneGeometry(Math.PI * 2, HIGH, 56, 44).translate(Math.PI, HIGH / 2, 0);
    const layer = (wide: number, speed: number, alpha: number, order: number) => {
      const mat = own(
        new THREE.ShaderMaterial({
          uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uEye: this.eye, uTime: this.time, uWide: { value: wide }, uSpeed: { value: speed }, uAlpha: { value: alpha } },
          vertexShader: FUNNEL_VERTEX,
          fragmentShader: FUNNEL_FRAGMENT,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          // The far wall first, then the near one.
          forceSinglePass: false,
          fog: true,
        }),
      );
      const m = new THREE.Mesh(order === 4 ? shell : shell.clone(), mat);
      m.frustumCulled = false;
      m.renderOrder = order;
      this.root.add(m);
    };
    layer(0.62, 0.62, 0.95, 4);
    layer(1, 0.4, 0.72, 5);
    layer(1.24, 0.25, 0.3, 6);
    this.cloud = new THREE.Mesh(
      new THREE.CircleGeometry(1500, 64).rotateX(Math.PI / 2),
      own(
        new THREE.ShaderMaterial({
          uniforms: { uTime: this.time },
          vertexShader: 'varying vec2 vP; void main() { vP = position.xz / 1500.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: CLOUD_FRAGMENT,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
    );
    this.cloud.renderOrder = 3;
    this.cloud.position.y = HIGH * 0.86;
    this.root.add(this.cloud);

    let k = 0;
    this.debris = script.debris.map((d) => {
      const obj = new THREE.Group();
      const [model, legs] = build(d.kind, k++);
      obj.add(model);
      // The pivot of the turning is the middle of the thing, at the size the simulation gives it.
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.position.sub(box.getCenter(new THREE.Vector3()));
      obj.scale.setScalar((DEBRIS_SIZE[d.kind] * 2.25) / Math.max(size.x, size.y, size.z));
      obj.rotation.order = 'YXZ';
      this.root.add(obj);
      return { obj, legs };
    });
  }

  update(f: Frame): void {
    const script = f.game.script as TornadoScript;
    const eye = f.motion.of(script.eye);
    this.time.value = f.tick / 30;
    this.eye.value.set(eye.x, eye.y, eye.z);
    this.cloud.position.x = eye.x;
    this.cloud.position.z = eye.z;
    script.debris.forEach((state, i) => {
      const d = f.motion.of(state);
      const { obj, legs } = this.debris[i];
      const rad = Math.PI / 180;
      obj.position.set(d.x, d.y, d.z);
      obj.rotation.set(Math.sin(d.roll * rad) * 0.9, -d.angle * rad, d.roll * rad);
      if (d.kind === 'cow') {
        // She keeps her feet down, more or less, and her legs going.
        obj.rotation.set(Math.sin(f.time * 1.7) * 0.4, -d.phase - Math.PI / 2, Math.sin(f.time * 2.3) * 0.35);
        legs.forEach((l, k) => (l.rotation.z = Math.sin(f.time * 9 + k * 1.9) * 0.8));
      }
    });
    // Dust and sand thrown up at the foot.
    const { fx } = this;
    for (let k = fx.p.count(34, f.dt); k > 0; k--) {
      const a = Math.random() * 6.283;
      const r = 24 + Math.random() * 46;
      const v = 120 + Math.random() * 70;
      fx.p.emit(STYLES.SMOKE, eye.x + Math.cos(a) * r, eye.y + 4 + Math.random() * 12, eye.z + Math.sin(a) * r, -Math.sin(a) * v, 24 + Math.random() * 50, Math.cos(a) * v, { color: 0xb69a6c, size: 0.8, life: 0.4, alpha: 0.75, under: 0 });
    }
    if (Math.random() < f.dt * 14) {
      const a = Math.random() * 6.283;
      const [ax, az] = script.axisAt(90, f.tick);
      fx.leaves(ax + Math.cos(a) * 90, eye.y + 40 + Math.random() * 90, az + Math.sin(a) * 90, eye.y);
    }
  }

  event(e: GameEvent): void {
    if (e.type !== 'debrisHit') return;
    this.fx.sparks(e.x, e.y, e.z, 14, 120);
    this.fx.leaves(e.x, e.y, e.z, 0);
  }
}

function build(kind: DebrisKind, i: number): [THREE.Object3D, THREE.Group[]] {
  switch (kind) {
    case 'umbrella':
      return [buildUmbrella(i % 2 ? 0xe8262b : 0x2f6fd0), []];
    case 'lounger':
      return [buildLounger(), []];
    case 'crate':
      return [buildCrate(16), []];
    case 'palm':
      return [buildPalm(i + 1), []];
    case 'table':
      return [buildTable(), []];
    case 'surfboard':
      return [buildSurfboard(), []];
    case 'sign':
      return [buildSign(), []];
    case 'boat':
      return [buildBoat(0xd8462b), []];
    case 'cow': {
      const cow = buildCow();
      return [cow.root, cow.legs];
    }
  }
}
