import * as THREE from 'three';
import { packTiles } from './surfaces';

/**
 * Every particle of the game: smoke, flames, spray, dust, sparks, foam...
 *
 * They all sit in one pool and draw in one call, as quads instanced on the GPU
 * and sorted far to near. The sprites come from one painted atlas
 * (scripts/make-particles.py) that holds shape and relief but no colour:
 *
 * - a puff is lit by the sun and the sky through its relief, so smoke is dark
 *   at night, and a lightning flash lights it up;
 * - a flame takes its colours from how hot each of its points is, and cools
 *   from pale yellow to dark red as it ages;
 * - an ageing particle is eaten away from its thin parts, so it breaks up
 *   into shreds instead of fading like a pane of glass.
 *
 * A burning flame is not made of sprites: it is one quad per tongue, shown for
 * one frame at a time, with a flame drawn in it by rising, swirling noise. So it
 * stays one body of fire that licks, splits and tears off at the top, and it
 * still sorts among the smoke around it.
 *
 * A `Style` describes a kind of particle over its whole life (effects.ts has
 * the list); emit() only says where one starts and how fast it moves.
 */

/** Sprites in the atlas, four to a row from the top. */
export const SPRITE = { puff: 0, glow: 6, blast: 7, spatter: 8, drop: 9, streak: 10, ring: 11, foam: 12, wisp: 13, leaf: 14, feather: 15 } as const;

export interface Style {
  /** First sprite, and how many variants follow it. */
  sprite: number;
  variants?: number;
  /** Seconds it lives, from .. to. */
  life: [number, number];
  /** Half width at the start and at the end, in stage pixels. */
  size: [number, number];
  /** Fast growth at first (1 = even). */
  growth?: number;
  /** Height over width. */
  tall?: number;
  /** Colours it goes through, evenly spaced. */
  color: number[];
  /** Opacity at its best, and the shares of its life spent fading in and out. */
  alpha: number;
  fadeIn?: number;
  fadeOut?: number;
  /** How far it is eaten away at the start and at the end (0 whole, 1 gone), and how soft the eaten edge is. */
  erode?: [number, number];
  soft?: number;
  /** 0 covers what is behind it, 1 only adds light. */
  add?: number;
  /** Share of the light that falls on it (0: shines by itself). */
  lit?: number;
  /** Heat of a flame at the start and at the end; 0 is no flame. */
  heat?: [number, number];
  /** Glow of a fire below on the underside of its smoke; dies down as it rises. */
  under?: number;
  /** Per second: pull down (negative: it rises) and drag. */
  gravity?: number;
  drag?: number;
  /** Drag on the way up and down, where it differs from the drag along the ground. */
  dragUp?: number;
  /** Share of the wind it takes on. */
  wind?: number;
  /** Turns per second at most, either way. */
  spin?: number;
  /** Sprite starts at any angle (default), or upright. */
  upright?: boolean;
  /** Drawn out along its flight: seconds of travel added to its length. */
  stretch?: number;
  /** Lies flat on the ground or the water. */
  flat?: boolean;
  /** What happens at the floor given to emit(): it stops there, bounces with this share of its speed, or (default) goes. */
  floor?: 'stop' | number;
  /** A flame drawn by the shader, see flame(). */
  flame?: boolean;
  /** Leaves and feathers: they turn over and sway as they fall. */
  flutter?: boolean;
}

export interface EmitOptions {
  /** Factors on the style's size, life and opacity. */
  size?: number;
  life?: number;
  alpha?: number;
  /** Overrides the colours of the style. */
  color?: number;
  /** Seconds before it appears. */
  delay?: number;
  /** Height of the ground or water below, for styles that meet it. */
  floor?: number;
  /** Fixed angle of the sprite. */
  angle?: number;
  /** Factor on the glow of the fire below. */
  under?: number;
}

/** Numbers kept per particle, and where they are. */
const F = 20;
const PX = 0, PY = 1, PZ = 2, VX = 3, VY = 4, VZ = 5, AGE = 6, LIFE = 7, SIZE = 8, ANGLE = 9, SPIN = 10, ALPHA = 11, FLOOR = 12, SPRITE_NO = 13, CR = 14, CG = 15, CB = 16, UNDER = 17, SEED = 18;

/** Numbers sent to the GPU per particle. */
const G = 20;
const FLAME: Style = { sprite: 0, life: [1, 1], size: [1, 1], color: [0xffffff], alpha: 1, fadeIn: 0, fadeOut: 0, add: 0.22, stretch: 1, flame: true };
const CAPACITY = { low: 900, medium: 1800, high: 3200 };
const DENSITY = { low: 0.45, medium: 0.75, high: 1 };
const BUCKETS = 2048;

/** Two layers of soft noise that tile, for the flames to move through. */
function noise(): THREE.DataTexture {
  const N = 128;
  const px = new Uint8Array(N * N * 4);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 2; c++) {
    const sum = new Float32Array(N * N);
    for (let cells = 8, gain = 1; cells <= 32; cells *= 2, gain *= c ? 0.5 : 0.35) {
      const grid = Float32Array.from({ length: cells * cells }, rnd);
      const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const gx = (x * cells) / N;
          const gy = (y * cells) / N;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          const fx = (gx - ix) ** 2 * (3 - 2 * (gx - ix));
          const fy = (gy - iy) ** 2 * (3 - 2 * (gy - iy));
          const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
          const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
          sum[y * N + x] += (a + (b - a) * fy) * gain;
        }
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of sum) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    sum.forEach((v, i) => (px[i * 4 + c] = ((v - lo) / (hi - lo)) * 255));
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const tmp = new THREE.Color();
const ramps = new WeakMap<Style, Float32Array>();
/** The colours of a style, in linear light. */
function rampOf(s: Style): Float32Array {
  let r = ramps.get(s);
  if (!r) {
    r = new Float32Array(s.color.flatMap((c) => tmp.set(c).toArray()));
    ramps.set(s, r);
  }
  return r;
}

const VERTEX = /* glsl */ `
  attribute vec4 iPlace;
  attribute vec4 iTint;
  attribute vec4 iShape;
  attribute vec4 iMode;
  attribute vec4 iAxis;
  uniform float uTime;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec4 vTint;
  varying vec4 vMode;
  varying vec3 vErode;
  varying vec3 vX;
  varying vec3 vY;
  varying float vFogDepth;
  void main() {
    vec4 mv = viewMatrix * vec4(iPlace.xyz, 1.0);
    vec2 q = position.xy;
    float size = iPlace.w;
    vec3 right = vec3(1.0, 0.0, 0.0);
    vec3 up = vec3(0.0, 1.0, 0.0);
    float tall = iShape.z;
    if (iAxis.w > 0.5) {
      // Along its flight, as the camera sees it; never shorter than it is wide.
      vec3 d = (viewMatrix * vec4(iAxis.xyz, 0.0)).xyz;
      vec3 side = cross(d, normalize(mv.xyz));
      float across = length(side);
      if (across > 1e-3) {
        right = side / across;
        up = normalize(cross(normalize(mv.xyz), right));
        up *= sign(dot(up, d) + 1e-6);
      }
      tall *= 1.0 + across / size;
    } else {
      float c = cos(iShape.x);
      float s = sin(iShape.x);
      if (iAxis.w < -0.5) {
        right = (viewMatrix * vec4(c, 0.0, s, 0.0)).xyz;
        up = (viewMatrix * vec4(s, 0.0, -c, 0.0)).xyz;
      } else {
        right = vec3(c, s, 0.0);
        up = vec3(-s, c, 0.0);
      }
    }
    mv.xyz += (right * q.x + up * q.y * tall) * size;
    vX = right;
    vY = up;
    gl_Position = projectionMatrix * mv;
    // Depth as if it stood a little closer, so round puffs do not end in a hard line where they meet the
    // ground, and ripples lie over the waves.
    vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + (iAxis.w < -0.5 ? 8.0 : size * 0.6), -3.0), 1.0);
    gl_Position.z = near.z / near.w * gl_Position.w;
    vFogDepth = -mv.z;
    vTint = iTint;
    // Do not fill the screen when the camera flies through a puff.
    vTint.a *= smoothstep(0.35, 1.5, -mv.z / max(size, 12.0));
    vMode = iMode;
    float sprite = floor(iShape.y);
    vCell = vec2(mod(sprite, 4.0), 3.0 - floor(sprite / 4.0));
    vUv = q * 0.5 + 0.5;
    vErode = vec3(iShape.w, fract(iShape.y), iShape.x * 3.0 + uTime);
    // A flame needs its height over its width, and a place of its own in the noise.
    if (iMode.w < 0.0) vErode = vec3(iShape.w, tall, iShape.x);
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform vec3 uUp;
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec4 vTint;
  varying vec4 vMode;
  varying vec3 vErode;
  varying vec3 vX;
  varying vec3 vY;
  varying float vFogDepth;

  /** From soot red to pale yellow; over 1 where it is hottest, so it blooms. */
  vec3 fire(float h) {
    vec3 c = mix(vec3(0.16, 0.012, 0.004), vec3(0.85, 0.075, 0.008), smoothstep(0.02, 0.26, h));
    c = mix(c, vec3(1.0, 0.27, 0.018), smoothstep(0.2, 0.46, h));
    c = mix(c, vec3(1.15, 0.62, 0.09), smoothstep(0.42, 0.68, h));
    return mix(c, vec3(1.5, 1.25, 0.6), smoothstep(0.66, 0.95, h));
  }

  /** How deep inside the flame a point is: 0 at its edge, 1 in its heart. p: across, and up from the foot, in half widths. */
  float flame(vec2 p, float v, float seed) {
    float t = uTime + seed * 9.0;
    vec2 at = vec2(seed * 0.618, seed * 0.37);
    // It sways slowly as a whole, and swirls faster the higher it gets.
    float slow = texture2D(uNoise, p * vec2(0.04, 0.05) + at - vec2(0.0, t * 0.2)).r - 0.5;
    float quick = texture2D(uNoise, p * vec2(0.2, 0.13) + at.yx - vec2(0.0, t * 0.62)).r - 0.5;
    float x = p.x + slow * 1.3 * smoothstep(0.0, 0.8, v) + quick * (0.25 + 0.75 * v);
    float tongues = texture2D(uNoise, vec2(x * 0.24, p.y * 0.1) + at - vec2(0.0, t * 0.75)).g - 0.5;
    // Round at the foot, narrow at the top.
    float w = 0.74 * sqrt(smoothstep(-0.05, 0.16, v)) * (1.0 - 0.9 * smoothstep(0.08, 0.95, v));
    float d = 1.0 - abs(x) / max(w, 0.02);
    return min(d, 0.75) * 0.9 + tongues * (0.9 + 1.9 * v) - 0.95 * v * v;
  }

  void main() {
    if (vMode.w < 0.0) {
      float v = vUv.y;
      float d = flame(vec2(vUv.x * 2.0 - 1.0, v * 2.0 * vErode.y), v, vErode.z) - vErode.x;
      float a = smoothstep(0.0, 0.2, d) * smoothstep(0.0, 0.1, v) * smoothstep(1.0, 0.86, v) * smoothstep(1.0, 0.8, abs(vUv.x * 2.0 - 1.0)) * vTint.a;
      if (a < 0.004) discard;
      // Pale yellow in the heart, orange around it, red at the edges and where it dies.
      float h = 0.36 + 0.6 * smoothstep(0.05, 1.05, d) * (1.0 - 0.75 * v) - 0.13 * v;
      float fog = smoothstep(fogNear, fogFar, vFogDepth);
      a *= 1.0 - fog * 0.5;
      gl_FragColor = vec4(fire(clamp(h * vMode.z, 0.0, 1.0)) * vTint.rgb, 1.0);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vMode.x));
      return;
    }
    // Fire rolls and smoke boils: the sprite is bent a little, differently at every moment.
    float bend = vMode.z > 0.0 ? 0.035 : vMode.y * 0.012;
    vec2 uv = vUv + bend * vec2(sin(vUv.y * 9.0 - vErode.z * 7.0), sin(vUv.x * 8.0 + vErode.z * 5.0) * 0.6) * vUv.y;
    uv = clamp(uv, 0.01, 0.99);
    vec4 t = texture2D(uAtlas, (vCell + uv) * 0.25);
    float a = smoothstep(vErode.x, vErode.x + vErode.y, t.r) * vTint.a;
    if (a < 0.004) discard;

    vec3 col = vTint.rgb;
    if (vMode.y > 0.0) {
      vec2 n2 = t.gb * 2.0 - 1.0;
      vec3 n = vX * n2.x + normalize(vY) * n2.y;
      n.z += sqrt(max(0.05, 1.0 - dot(n2, n2)));
      n = normalize(n);
      // Two soft tones of light, as on the models, and light that comes through the thin parts.
      float d = dot(n, uSunDir) * 0.5 + 0.5;
      d = mix(d, smoothstep(0.3, 0.72, d), 0.65);
      float up = dot(n, uUp) * 0.5 + 0.5;
      vec3 light = uSun * (0.12 + 0.88 * d) + mix(uGround, uSky, up);
      col *= mix(vec3(1.0), light, vMode.y);
      // The fire below shines on the underside; by day it is hardly seen.
      if (vMode.w > 0.0) col += vec3(1.0, 0.27, 0.04) * vMode.w / (1.0 + 2.5 * uSun.g) * (1.0 - up) * (1.0 - up) * (0.35 + 0.65 * t.a);
    }
    if (vMode.z > 0.0) {
      // Cooler where it is thin, and in the folds between the lobes.
      float h = vMode.z * (t.a * (0.62 + 0.45 * t.r) + 0.16 * (t.g + t.b - 1.0) + 0.1 * t.r);
      col = fire(clamp(h, 0.0, 1.0)) * vTint.rgb;
    } else if (vMode.y == 0.0) col *= 0.75 + 0.6 * t.a;

    float fog = smoothstep(fogNear, fogFar, vFogDepth);
    // Light cuts through the haze further than smoke does.
    a *= 1.0 - fog * (0.4 + 0.3 * (1.0 - vMode.x));
    col = mix(col, fogColor, fog * (1.0 - vMode.x) * step(vMode.z, 0.0));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vMode.x));
  }`;

/** The material's lights, copied from the scene once a frame. */
export interface ParticleLight {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
}

export class Particles {
  /** Share of the particles worth making at this graphics quality. */
  density = 1;
  readonly wind = new THREE.Vector3();
  private cap = CAPACITY.high;
  private n = 0;
  private data = new Float32Array(CAPACITY.high * F);
  private styles: Style[] = [];
  private gpu = new Float32Array(CAPACITY.high * G);
  private depth = new Float32Array(CAPACITY.high);
  private order = new Uint16Array(CAPACITY.high);
  private counts = new Uint32Array(BUCKETS + 1);
  private buffer: THREE.InstancedInterleavedBuffer;
  private geometry: THREE.InstancedBufferGeometry;
  private mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private loaded = 0;
  private time = 0;

  constructor(scene: THREE.Scene, private readonly light: ParticleLight) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.gpu, G);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['iPlace', 'iTint', 'iShape', 'iMode', 'iAxis'].forEach((name, i) => this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geometry.instanceCount = 0;
    const blank = new THREE.DataTexture(new Uint8Array([0, 128, 128, 0]), 1, 1);
    blank.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uAtlas: { value: blank },
        uNoise: { value: noise() },
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3() },
        uUp: { value: new THREE.Vector3() },
        uSun: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      // Premultiplied: one material both covers (smoke) and adds light (flames).
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    // After the sea, the glass and the beacons.
    this.mesh.renderOrder = 5;
    this.mesh.userData.noOutline = true;
    scene.add(this.mesh);
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.density = DENSITY[q];
    this.cap = CAPACITY[q];
    this.n = Math.min(this.n, this.cap);
    const size = q === 'high' ? 1024 : 512;
    if (size > this.loaded) {
      this.loaded = size;
      void this.load(size).catch((e) => console.warn('Particle sprites not loaded', e));
    }
  }

  private async load(size: number): Promise<void> {
    const r = await fetch(`${import.meta.env.BASE_URL}textures/particles.webp`);
    if (!r.ok) throw new Error(String(r.status));
    const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
    if (size < this.loaded) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * 2;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(im, 0, 0, size * 2, size * 2);
    im.close();
    const px = new Uint8Array(size * size * 4);
    packTiles(g.getImageData(0, 0, size * 2, size * 2).data, size, px, 0);
    const t = new THREE.DataTexture(px, size, size);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    (this.material.uniforms.uAtlas.value as THREE.Texture).dispose();
    this.material.uniforms.uAtlas.value = t;
  }

  /** Gone at once: a new level or a new attempt. */
  clear(): void {
    this.n = 0;
  }

  /**
   * How many particles to make this frame for a steady `rate` per second,
   * thinned out by the graphics quality. Chance settles the fraction, so slow
   * and fast frames give the same flow.
   */
  count(rate: number, dt: number): number {
    const n = rate * this.density * dt;
    return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
  }

  /** How many to make for a burst of `n`. */
  burst(n: number): number {
    return Math.max(1, Math.round(n * (0.35 + 0.65 * this.density)));
  }

  /** Returns where in the pool it went. */
  emit(s: Style, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, o: EmitOptions = {}): number {
    let i = this.n;
    if (i >= this.cap) {
      // Full: take the place of one of the others.
      i = Math.floor(Math.random() * this.cap);
    } else this.n++;
    const d = this.data;
    const k = i * F;
    d[k + PX] = x;
    d[k + PY] = y;
    d[k + PZ] = z;
    d[k + VX] = vx;
    d[k + VY] = vy;
    d[k + VZ] = vz;
    d[k + AGE] = -(o.delay ?? 0);
    d[k + LIFE] = (s.life[0] + Math.random() * (s.life[1] - s.life[0])) * (o.life ?? 1);
    d[k + SIZE] = (o.size ?? 1) * (0.82 + Math.random() * 0.36);
    d[k + ANGLE] = o.angle ?? (s.upright ? (Math.random() - 0.5) * 0.35 : Math.random() * Math.PI * 2);
    d[k + SPIN] = (s.spin ?? 0) * (Math.random() * 2 - 1) * Math.PI * 2;
    d[k + ALPHA] = o.alpha ?? 1;
    d[k + FLOOR] = o.floor ?? -1e9;
    d[k + SPRITE_NO] = s.sprite + Math.floor(Math.random() * (s.variants ?? 1));
    if (o.color === undefined) d[k + CR] = -1;
    else {
      tmp.set(o.color);
      d[k + CR] = tmp.r;
      d[k + CG] = tmp.g;
      d[k + CB] = tmp.b;
    }
    d[k + UNDER] = o.under ?? 1;
    d[k + SEED] = Math.random();
    this.styles[i] = s;
    return i;
  }

  /** Once a frame, before anything is emitted: the flames of the last frame go. */
  begin(): void {
    for (let i = this.n - 1; i >= 0; i--) if (this.styles[i].flame) this.remove(i);
  }

  /**
   * A tongue of flame for this frame only: call it every frame while it burns.
   * From its foot at (x, y, z) along (dx, dy, dz), its length included, and `r`
   * wide either way. `seed` tells it apart from the others, `wane` 0..1 makes it
   * thinner and `heat` cooler or hotter.
   */
  flame(x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number, seed: number, wane = 0, heat = 1): void {
    const long = Math.hypot(dx, dy, dz);
    if (long < 0.5) return;
    // The quad is drawn out from a square, so it reaches its own half width further than its axis.
    const k = Math.max(0, long / 2 - r) / long;
    const o = F * this.emit(FLAME, x + dx / 2, y + dy / 2, z + dz / 2, dx * k, dy * k, dz * k, { angle: seed });
    this.data[o + SIZE] = r;
    this.data[o + UNDER] = wane;
    this.data[o + SEED] = heat;
  }

  private remove(i: number): void {
    const last = --this.n;
    if (i === last) return;
    this.data.copyWithin(i * F, last * F, last * F + F);
    this.styles[i] = this.styles[last];
  }

  /** Moves them all, then writes what the camera sees for the GPU, far to near. */
  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    for (let left = Math.min(dt, 0.2); left > 1e-5; left -= 0.034) this.advance(Math.min(left, 0.034));
    this.write(camera);
  }

  private advance(dt: number): void {
    const d = this.data;
    const w = this.wind;
    for (let i = this.n - 1; i >= 0; i--) {
      const k = i * F;
      const s = this.styles[i];
      if (s.flame) continue;
      const age = (d[k + AGE] += dt);
      if (age < 0) continue;
      if (age >= d[k + LIFE]) {
        this.remove(i);
        continue;
      }
      const drag = Math.exp(-dt * (s.drag ?? 0));
      const share = s.wind ?? 0;
      // Drag slows it down to the speed of the air, not to a stop.
      d[k + VX] = w.x * share + (d[k + VX] - w.x * share) * drag;
      d[k + VZ] = w.z * share + (d[k + VZ] - w.z * share) * drag;
      d[k + VY] = d[k + VY] * (s.dragUp === undefined ? drag : Math.exp(-dt * s.dragUp)) - (s.gravity ?? 0) * dt;
      d[k + PX] += d[k + VX] * dt;
      d[k + PY] += d[k + VY] * dt;
      d[k + PZ] += d[k + VZ] * dt;
      d[k + ANGLE] += d[k + SPIN] * dt;
      if (s.flutter) {
        const a = age * 5 + d[k + SEED] * 20;
        d[k + PX] += Math.sin(a) * 14 * dt;
        d[k + PZ] += Math.cos(a * 0.8) * 14 * dt;
      }
      if (d[k + PY] < d[k + FLOOR] && d[k + VY] < 0) {
        if (s.floor === undefined) {
          this.remove(i);
          continue;
        }
        d[k + PY] = d[k + FLOOR];
        const keep = s.floor === 'stop' ? 0 : s.floor;
        d[k + VY] *= -keep;
        d[k + VX] *= keep * 1.4;
        d[k + VZ] *= keep * 1.4;
        d[k + SPIN] *= keep;
      }
    }
  }

  private write(camera: THREE.Camera): void {
    const { n, data: d, gpu: g, depth, order, counts } = this;
    camera.updateMatrixWorld();
    const e = camera.matrixWorldInverse.elements;
    // Sort by distance into buckets: exact enough, and quick for thousands.
    counts.fill(0);
    let seen = 0;
    const FAR = 6000;
    for (let i = 0; i < n; i++) {
      const k = i * F;
      const z = -(e[2] * d[k] + e[6] * d[k + 1] + e[10] * d[k + 2] + e[14]);
      // Not born yet, or behind the camera.
      if (d[k + AGE] < 0 || z < -60) {
        depth[i] = -1;
        continue;
      }
      const b = BUCKETS - 1 - Math.floor(Math.sqrt(Math.min(1, Math.max(0, z / FAR))) * (BUCKETS - 1));
      depth[i] = b;
      counts[b + 1]++;
      seen++;
    }
    for (let b = 0; b < BUCKETS; b++) counts[b + 1] += counts[b];
    for (let i = 0; i < n; i++) if (depth[i] >= 0) order[counts[depth[i]]++] = i;

    for (let j = 0; j < seen; j++) {
      const i = order[j];
      const k = i * F;
      const s = this.styles[i];
      const o = j * G;
      const t = d[k + AGE] / d[k + LIFE];
      const grow = s.growth ? 1 - (1 - t) ** s.growth : t;
      const size = Math.max(0.01, (s.size[0] + (s.size[1] - s.size[0]) * grow) * d[k + SIZE]);
      g[o] = d[k + PX];
      g[o + 1] = d[k + PY];
      g[o + 2] = d[k + PZ];
      g[o + 3] = size;

      if (d[k + CR] >= 0) {
        g[o + 4] = d[k + CR];
        g[o + 5] = d[k + CG];
        g[o + 6] = d[k + CB];
      } else {
        const ramp = rampOf(s);
        const last = ramp.length / 3 - 1;
        const at = t * last;
        const c0 = Math.min(last, Math.floor(at));
        const c1 = Math.min(last, c0 + 1);
        for (let c = 0; c < 3; c++) g[o + 4 + c] = ramp[c0 * 3 + c] + (ramp[c1 * 3 + c] - ramp[c0 * 3 + c]) * (at - c0);
      }
      const fadeIn = s.fadeIn ?? 0.08;
      const fadeOut = s.fadeOut ?? 0.4;
      g[o + 7] = s.alpha * d[k + ALPHA] * Math.min(1, fadeIn > 0 ? t / fadeIn : 1, fadeOut > 0 ? (1 - t) / fadeOut : 1);

      let tall = s.tall ?? 1;
      if (s.flutter) tall *= 0.15 + 0.85 * Math.abs(Math.cos(d[k + AGE] * 7 + d[k + SEED] * 9));
      const er = s.erode;
      g[o + 8] = d[k + ANGLE];
      g[o + 9] = d[k + SPRITE_NO] + Math.min(0.98, s.soft ?? 0.3);
      g[o + 10] = tall;
      g[o + 11] = er ? er[0] + (er[1] - er[0]) * t : 0;

      g[o + 12] = s.add ?? 0;
      g[o + 13] = s.lit ?? 0;
      g[o + 14] = s.heat ? Math.max(0.01, s.heat[0] + (s.heat[1] - s.heat[0]) * t) : 0;
      g[o + 15] = (s.under ?? 0) * d[k + UNDER] * Math.max(0, 1 - t * 2.2) ** 2;

      if (s.flame) {
        g[o + 11] = d[k + UNDER];
        g[o + 14] = d[k + SEED];
        g[o + 15] = -1;
      }

      const st = s.stretch ?? 0;
      g[o + 16] = d[k + VX] * st;
      g[o + 17] = d[k + VY] * st;
      g[o + 18] = d[k + VZ] * st;
      g[o + 19] = s.flat ? -1 : st > 0 ? 1 : 0;
    }
    this.geometry.instanceCount = seen;
    this.buffer.clearUpdateRanges();
    if (seen > 0) {
      this.buffer.addUpdateRange(0, seen * G);
      this.buffer.needsUpdate = true;
    }

    const u = this.material.uniforms;
    const { sun, hemi } = this.light;
    u.uTime.value = this.time % 1000;
    (u.uSunDir.value as THREE.Vector3).copy(sun.position).sub(sun.target.position).normalize().transformDirection(camera.matrixWorldInverse);
    (u.uUp.value as THREE.Vector3).set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    (u.uSun.value as THREE.Color).copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    (u.uSky.value as THREE.Color).copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI);
    (u.uGround.value as THREE.Color).copy(hemi.groundColor).multiplyScalar(hemi.intensity / Math.PI);
  }
}
