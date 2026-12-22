import * as THREE from 'three';

/**
 * Rain, snow and ash. The drops live on the GPU: a box of them fills the air
 * around the camera and wraps round as it moves, so they hang in the world
 * (fly fast and the rain comes at you) and cost no work per drop.
 */
export type WeatherKind = 'rain' | 'snow' | 'ash';

interface Look {
  box: number;
  count: number;
  /** Fall and sideways speed, half width and length, colour, opacity, and how much they flutter. */
  fall: number;
  drift: number;
  width: number;
  length: number;
  color: number;
  alpha: number;
  sway: number;
}

const LOOKS: Record<WeatherKind, Look> = {
  rain: { box: 620, count: 5200, fall: 760, drift: 90, width: 0.42, length: 26, color: 0xc9dcea, alpha: 0.5, sway: 0 },
  snow: { box: 560, count: 1500, fall: 34, drift: 16, width: 1.05, length: 0, color: 0xffffff, alpha: 0.85, sway: 9 },
  ash: { box: 640, count: 1100, fall: 26, drift: 18, width: 0.62, length: 0, color: 0x2a2220, alpha: 0.85, sway: 12 },
};
const SHARE = { low: 0.35, medium: 0.65, high: 1 };

const VERTEX = /* glsl */ `
  attribute vec4 seed;
  uniform vec3 uCam;
  uniform vec3 uShift;
  uniform vec3 uVel;
  uniform vec4 uLook;
  uniform float uSway;
  uniform float uTime;
  uniform float uPixel;
  varying vec2 vQ;
  varying float vA;
  void main() {
    float box = uLook.x;
    vec3 p = seed.xyz * box + uShift * (0.8 + 0.4 * seed.w);
    p += uSway * vec3(sin(uTime * (0.7 + seed.w) + seed.x * 40.0), 0.0, cos(uTime * (0.6 + seed.w) + seed.z * 40.0));
    p = mod(p - uCam + box * 0.5, box) - box * 0.5;
    float d = length(p);
    vec4 mv = viewMatrix * vec4(p + uCam, 1.0);
    float w = uLook.y * (0.7 + 0.6 * seed.w);
    float thin = max(1.0, -mv.z * uPixel * 0.55 / w);
    w *= thin;
    vec2 q = position.xy;
    if (uLook.z > 0.0) {
      vec3 v = (viewMatrix * vec4(uVel, 0.0)).xyz;
      vec3 along = normalize(v);
      vec3 side = cross(along, normalize(mv.xyz));
      side /= max(length(side), 1e-3);
      mv.xyz += side * q.x * w + along * q.y * uLook.z * (0.7 + 0.6 * seed.w);
    } else mv.xy += q * w;
    vQ = q;
    // Drops too fine for a pixel are drawn a pixel wide and fainter.
    vA = uLook.w / thin * smoothstep(box * 0.5, box * 0.36, d) * smoothstep(30.0, 100.0, d);
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStreak;
  varying vec2 vQ;
  varying float vA;
  void main() {
    float a = uStreak > 0.0 ? (1.0 - abs(vQ.x)) * smoothstep(1.0, 0.5, vQ.y) * smoothstep(-1.0, 0.6, vQ.y) : smoothstep(1.0, 0.35, length(vQ));
    a *= vA;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }`;

export class Weather {
  private readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly shift = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private kind: WeatherKind | null = null;
  private share = 1;
  private time = 0;

  constructor(scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    const n = Math.max(...Object.values(LOOKS).map((l) => l.count));
    this.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => Math.random()), 4));
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uShift: { value: this.shift },
        uVel: { value: new THREE.Vector3() },
        uLook: { value: new THREE.Vector4() },
        uSway: { value: 0 },
        uTime: { value: 0 },
        uPixel: { value: 0.0015 },
        uColor: { value: new THREE.Color() },
        uStreak: { value: 0 },
      },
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
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  set(kind: WeatherKind | null): void {
    this.kind = kind;
    this.mesh.visible = !!kind;
    if (!kind) return;
    const l = LOOKS[kind];
    const u = this.material.uniforms;
    (u.uLook.value as THREE.Vector4).set(l.box, l.width, l.length / 2, l.alpha);
    u.uSway.value = l.sway;
    u.uStreak.value = l.length > 0 ? 1 : 0;
    this.color.set(l.color);
    this.geometry.instanceCount = Math.round(l.count * this.share);
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.share = SHARE[q];
    this.set(this.kind);
  }

  /** `light`: how bright the air is, 1 in daylight. */
  update(cam: THREE.Vector3, wind: { x: number; z: number }, light: number, dt: number): void {
    if (!this.kind) return;
    const l = LOOKS[this.kind];
    const u = this.material.uniforms;
    const v = (u.uVel.value as THREE.Vector3).set(l.drift + wind.x * 1500, -l.fall, wind.z * 1500);
    this.time += dt;
    u.uTime.value = this.time;
    // Never wrapped: at these speeds it stays exact for hours.
    this.shift.addScaledVector(v, dt);
    (u.uCam.value as THREE.Vector3).copy(cam);
    (u.uColor.value as THREE.Color).copy(this.color).multiplyScalar(light);
  }
}
