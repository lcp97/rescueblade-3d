import * as THREE from 'three';
import type { Gale } from '../sim/gale';
import type { Effects, Surface } from './effects';

/**
 * The strong wind at the end of the map (sim/gale.ts), made visible: drawn
 * lines of wind that rush past and curl over, spray torn off the sea, bits
 * flying by, and a copter that is thrown about in the gusts.
 */

const { sin, cos, min, max, random, PI } = Math;
/** -1 .. 1 */
const r1 = () => random() * 2 - 1;

/** How the copter is thrown about, on top of how it flies: degrees, and px across, up and along. */
export interface Dance {
  pitch: number;
  roll: number;
  yaw: number;
  side: number;
  up: number;
  ahead: number;
}

/**
 * The gusts lean the copter over to where they blow, and it rocks, bucks and
 * weathercocks around that. `t` in seconds; purely visual.
 */
export function dance(g: Gale, heading: number, t: number): Dance {
  const k = g.strength * (0.3 + 0.7 * g.gust);
  const ahead = g.x * cos(heading) + g.z * sin(heading);
  const side = g.z * cos(heading) - g.x * sin(heading);
  const rock = 0.55 * sin(t * 5.1) + 0.3 * sin(t * 8.3 + 1.3) + 0.15 * sin(t * 13.7 + 0.4);
  const buck = 0.55 * sin(t * 4.3 + 2.1) + 0.3 * sin(t * 7.1 + 0.6) + 0.15 * sin(t * 12.1 + 2.9);
  const swing = 0.6 * sin(t * 2.9 + 0.8) + 0.4 * sin(t * 6.7 + 2.4);
  return {
    pitch: k * (9 * ahead + 12 * buck),
    roll: k * (9 * side + 20 * rock),
    yaw: k * 9 * swing,
    side: k * (3 * side + 5 * swing),
    up: k * 8 * (0.6 * sin(t * 3.7 + 1) + 0.4 * sin(t * 7.7)),
    ahead: k * (3 * ahead + 3 * buck),
  };
}

// --- Lines of wind ----------------------------------------------------------

const LINES = { low: 16, medium: 26, high: 38 };
const STEPS = 96;
/** Numbers per line, and what they are for. */
const N = 12;

const VERTEX = /* glsl */ `
  attribute vec4 iFrom;
  attribute vec4 iFlow;
  attribute vec4 iLook;
  uniform float uPixel;
  varying float vA;
  varying float vV;
  // Where the line runs, s px from its start: gently up and down, and round a loop at s0.
  vec3 path(float s) {
    float s0 = iLook.y;
    float R = iLook.z;
    float a = R > 0.0 ? clamp((s - s0) / R, 0.0, 6.2831853) : 0.0;
    float along = R > 0.0 ? min(s, s0) + R * sin(a) + max(0.0, s - s0 - R * 6.2831853) : s;
    vec3 dir = vec3(iFlow.x, 0.0, iFlow.y);
    vec3 side = vec3(-iFlow.y, 0.0, iFlow.x);
    // The loop leans over, so it is round from behind the copter too, and drifts so it does not run into itself.
    float lean = 1.25 * sin(iFrom.w * 7.0);
    vec3 rise = vec3(0.0, cos(lean), 0.0) + side * sin(lean);
    return iFrom.xyz + dir * along + rise * R * (1.0 - cos(a))
      + side * (9.0 * sin(along * 0.013 + iFrom.w * 5.0) + R * 0.1 * a)
      + vec3(0.0, 6.0 * sin(along * 0.017 + iFrom.w * 9.0), 0.0);
  }
  void main() {
    float u = position.x;
    float age = iFlow.w;
    // The stretch being drawn runs along the line: its head first, its tail after.
    float head = min(1.0, age * 1.75);
    float tail = max(0.0, age * 1.75 - 0.75);
    float s = mix(tail, head, u) * iFlow.z;
    vec3 p = path(s);
    vec3 q = path(s + 1.5);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vec3 t = (viewMatrix * vec4(q - p, 0.0)).xyz;
    vec3 across = cross(normalize(t), normalize(mv.xyz));
    across /= max(length(across), 0.05);
    float w = iLook.x * pow(sin(3.14159265 * min(0.999, u * 0.97 + 0.015)), 0.7);
    // Never thinner than a pixel: fainter instead.
    float thin = max(1.0, -mv.z * uPixel * 0.7 / max(w, 0.02));
    mv.xyz += across * position.y * w * thin;
    vV = position.y;
    vA = iLook.w * smoothstep(0.0, 0.35, u) * smoothstep(1.0, 0.85, u) * smoothstep(0.0, 0.12, age) * smoothstep(1.0, 0.8, age) / thin;
    // Clear of the lens.
    vA *= smoothstep(40.0, 110.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  varying float vV;
  void main() {
    float a = vA * smoothstep(1.0, 0.35, abs(vV));
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }`;

export interface GaleScene {
  gale: Gale;
  /** Where the copter is drawn. */
  at: THREE.Vector3;
  camera: THREE.Camera;
  /** Height of the sea or the ground at a point. */
  floor: (x: number, z: number) => number;
  kind: Surface;
  /** How bright the air is, 1 in daylight. */
  light: number;
}

export class GaleLayer {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly data = new Float32Array(LINES.high * N);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, N);
  /** Seconds each line lasts; 0 is a free place. */
  private readonly life = new Float32Array(LINES.high);
  private count = LINES.high;

  constructor(scene: THREE.Scene, private readonly fx: Effects) {
    const strip = new Float32Array((STEPS + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      strip.set([i / STEPS, -1, 0, i / STEPS, 1, 0], i * 6);
      if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(strip, 3));
    this.geometry.setIndex(index);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['iFrom', 'iFlow', 'iLook'].forEach((name, i) => this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uPixel: { value: 0.0015 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.noOutline = true;
    scene.add(this.mesh);
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.count = LINES[q];
    this.life.fill(0, this.count);
  }

  /** Gone at once: a new level or a new attempt. */
  clear(): void {
    this.life.fill(0);
    this.geometry.instanceCount = 0;
  }

  update(s: GaleScene, dt: number): void {
    const { gale } = s;
    // Lines age, and new ones start: a few in a lull, a flock in a gust.
    let start = dt * this.count * gale.strength * (0.25 + 1.3 * gale.gust);
    let live = 0;
    for (let i = 0; i < this.count; i++) {
      const k = i * N;
      if (this.life[i] > 0) {
        this.data[k + 7] += dt / this.life[i];
        if (this.data[k + 7] >= 1) this.life[i] = 0;
      } else if (start > 0 && (start >= 1 || random() < start)) {
        start--;
        this.begin(i, s);
      }
      // A free place is drawn with no opacity at all.
      if (this.life[i] <= 0) this.data[k + 7] = 1;
      else live = i + 1;
    }
    this.geometry.instanceCount = live;
    if (live) {
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, live * N);
      this.buffer.needsUpdate = true;
      (this.material.uniforms.uColor.value as THREE.Color).setRGB(0.95, 0.985, 1).multiplyScalar(s.light);
    }
    if (gale.strength > 0.02 && dt > 0) this.fx.gale(s.kind, gale, s.at, s.camera.position, s.floor, dt);
  }

  /** A new line, upwind of a spot around the copter or between it and the camera. */
  private begin(i: number, s: GaleScene): void {
    const { gale, at } = s;
    const cam = s.camera.position;
    const near = random() * 1.9 - 0.25;
    const long = 380 + random() * 320;
    const x = at.x + (cam.x - at.x) * near * 0.5 + r1() * 230 - gale.x * long * (0.4 + 0.3 * random());
    const z = at.z + (cam.z - at.z) * near * 0.5 + r1() * 230 - gale.z * long * (0.4 + 0.3 * random());
    const y = max(s.floor(at.x, at.z) + 9 + random() * 16, at.y + r1() * 85);
    // One in three curls over; the loop adds to the length of the line.
    const loop = random() < 0.36 ? 12 + random() * 14 : 0;
    const turn = r1() * 0.09;
    this.data.set(
      [
        x, y, z, random() * 10,
        gale.x * cos(turn) - gale.z * sin(turn), gale.z * cos(turn) + gale.x * sin(turn), long + loop * 2 * PI, 0,
        0.75 + random() * 0.8, long * (0.35 + 0.35 * random()), loop, (0.42 + 0.4 * random()) * min(1, 0.35 + gale.strength),
      ],
      i * N,
    );
    this.life[i] = (long + loop * 2 * PI) / (420 + 260 * gale.gust);
  }
}
