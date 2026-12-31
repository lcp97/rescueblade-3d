import * as THREE from 'three';
import type { Game } from '../sim/game';
import type { Island } from '../sim/island';
import { Effects, STYLES } from './effects';
import type { Style } from './particles';
import { layerIndex, TEX } from './surfaces';

/**
 * Level 9: the lava pool churning in the crater, the smoke column rising from
 * it, and fountains of molten rock thrown up now and then (VOLCAN backdrop,
 * remake). The volcano of the archipelago has them too.
 */

/** The column over the crater: huge, slow billows, lit from below by the lava. */
const COLUMN: Style = { ...STYLES.SMOKE, life: [7, 11], size: [32, 150], growth: 1.5, color: [0x2b2023, 0x3a2f33, 0x55484c, 0x6d5f62], alpha: 0.92, fadeIn: 0.08, fadeOut: 0.5, erode: [0, 0.6], under: 1.1, gravity: -11, drag: 0.22, wind: 1, spin: 0.03 };
const FUME: Style = { ...STYLES.SMOKE, life: [1.4, 2.6], size: [9, 34], alpha: 0.5, under: 1.3 };
/** Clots of lava: they glow, stretch as they fly and cool as they fall. */
const CLOT: Style = { ...STYLES.SPATTER, life: [1.4, 2.6], size: [5.5, 3.5], color: [0xffffff], alpha: 1, fadeOut: 0.15, erode: [0, 0.35], soft: 0.2, lit: 0, add: 0.25, heat: [1.1, 0.45], gravity: 150, drag: 0.15, stretch: 0.03, spin: 0.3 };

/** From this far the crater smokes, px. */
const SEEN = 5600;

const LAVA_VERTEX = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** Plates of dark crust drifting on the melt: they part, and the light shows between them. */
const LAVA_FRAGMENT = /* glsl */ `
  uniform sampler2DArray uTex;
  uniform float uTime;
  uniform float uRadius;
  varying vec2 vAt;
  vec2 cell(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  void main() {
    float r = length(vAt) / uRadius;
    // The melt wells up in the middle and creeps outwards, turning slowly.
    float turn = uTime * 0.025 * (1.4 - r);
    vec2 p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vAt / 19.0;
    vec2 warp = textureLod(uTex, vec3(vAt / 170.0 + uTime * 0.006, ${layerIndex('basalt')}.0), 2.0).xy - 0.5;
    p += warp * 1.6;
    vec2 i = floor(p);
    vec2 f = fract(p);
    float d1 = 9.0;
    float d2 = 9.0;
    vec2 id = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 h = cell(i + g);
      vec2 o = g + 0.5 + 0.36 * sin(uTime * (0.16 + 0.2 * h.x) + 6.28 * h) - f;
      float d = dot(o, o);
      if (d < d1) { d2 = d1; d1 = d; id = h; } else if (d < d2) d2 = d;
    }
    float gap = sqrt(d2) - sqrt(d1);
    float grain = texture(uTex, vec3(vAt / 46.0, ${layerIndex('basalt')}.0)).x;
    // Each plate sinks and melts through in its turn; none lasts over the vent.
    float melt = 0.5 + 0.5 * sin(uTime * (0.22 + 0.25 * id.y) + id.x * 40.0);
    float vent = smoothstep(0.42, 0.0, r + (grain - 0.5) * 0.2);
    float crust = smoothstep(0.03, 0.26, gap - (grain - 0.5) * 0.22) * (1.0 - 0.8 * smoothstep(0.62, 0.95, melt)) * (1.0 - vent);
    float heat = 1.0 - crust * (0.78 + 0.22 * grain) + vent * 0.25 + 0.06 * sin(uTime * 2.3 + r * 9.0);
    vec3 c = mix(vec3(0.045, 0.012, 0.008), vec3(0.42, 0.025, 0.004), smoothstep(0.05, 0.4, heat));
    c = mix(c, vec3(1.0, 0.2, 0.01), smoothstep(0.35, 0.68, heat));
    c = mix(c, vec3(1.25, 0.62, 0.08), smoothstep(0.66, 0.96, heat));
    c = mix(c, vec3(1.6, 1.25, 0.5), smoothstep(1.0, 1.3, heat));
    c *= 0.8 + 0.4 * grain;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

export class VolcanoLayer {
  private group = new THREE.Group();
  private lava: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private glow: THREE.PointLight | null = null;
  /** Seconds to the next fountain, and what is left of the one going on. */
  private next = 2;
  private fountain = 0;
  private readonly vent = new THREE.Vector3();
  /** Middle of the crater, and the island it is on. */
  private readonly at = { x: 0, z: 0 };
  private isle: Island | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    scene.add(this.group);
  }

  build(game: Game): void {
    this.scene.remove(this.group);
    this.lava?.geometry.dispose();
    this.lava?.material.dispose();
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.lava = null;
    this.glow = null;
    const crater = game.island.isles.find((i) => i.land.level.volcano || i.land.level.crater);
    this.isle = crater?.land ?? null;
    if (!crater) return;
    this.at.x = crater.x;
    this.at.z = crater.z;
    this.group.position.set(crater.x, 0, crater.z);
    const pool = crater.land.lavaPool();
    const r = pool.radius * 1.35;
    this.lava = new THREE.Mesh(
      new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: { uTex: TEX.uTex, uTime: { value: 0 }, uRadius: { value: r } }, vertexShader: LAVA_VERTEX, fragmentShader: LAVA_FRAGMENT }),
    );
    this.lava.position.y = pool.y;
    this.lava.userData.noOutline = true;
    this.group.add(this.lava);
    this.glow = new THREE.PointLight(0xff6a1f, 3, 700, 1.2);
    this.glow.position.set(0, pool.y + 40, 0);
    this.group.add(this.glow);
    this.next = 2;
    this.fountain = 0;
  }

  update(eye: THREE.Vector3, time: number, dt: number): void {
    if (!this.lava || !this.isle) return;
    // Behind the haze of the next isle nobody sees it.
    this.group.visible = Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < SEEN;
    if (!this.group.visible) return;
    const { fx } = this;
    const { p } = fx;
    const { x: ox, z: oz } = this.at;
    const pool = this.isle.lavaPool();
    this.lava.material.uniforms.uTime.value = time;
    this.lava.position.y = pool.y + Math.sin(time * 0.7) * 0.8;
    const y = this.lava.position.y;
    const spot = (share: number): [number, number] => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * pool.radius * share;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const r1 = () => Math.random() * 2 - 1;

    // The column, fumes curling off the melt, and embers in the updraught.
    for (let k = p.count(8, dt); k > 0; k--) {
      const [x, z] = spot(0.55);
      p.emit(COLUMN, ox + x, y + 24, oz + z, r1() * 7, 40 + Math.random() * 16, r1() * 7);
    }
    for (let k = p.count(7, dt); k > 0; k--) {
      const [x, z] = spot(1);
      p.emit(FUME, ox + x, y + 4, oz + z, -x * 0.12, 16 + Math.random() * 14, -z * 0.12);
    }
    for (let k = p.count(20, dt); k > 0; k--) {
      const [x, z] = spot(0.9);
      p.emit(STYLES.EMBER, ox + x, y + 3, oz + z, r1() * 22, 40 + Math.random() * 60, r1() * 22, { size: 1.9, life: 1.6 });
    }
    for (let k = p.count(5, dt); k > 0; k--) fx.glow(ox, y + 22, oz, pool.radius * 2.1, 0xff5a1c, 1.5, 1.6);

    // Bubbles burst on the surface all the time; now and then a fountain breaks through.
    for (let k = p.count(3.5, dt); k > 0; k--) {
      const [x, z] = spot(0.95);
      for (let j = p.burst(4); j > 0; j--) p.emit(CLOT, ox + x + r1() * 2, y + 1, oz + z + r1() * 2, r1() * 24, 30 + Math.random() * 45, r1() * 24, { size: 0.5, floor: y - 1 });
    }
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 3.5 + Math.random() * 4;
      this.fountain = 0.9 + Math.random() * 0.8;
      const [x, z] = spot(0.6);
      this.vent.set(ox + x, y, oz + z);
      for (let k = p.burst(7); k > 0; k--) p.emit(STYLES.FIREBALL, ox + x + r1() * 8, y + 4, oz + z + r1() * 8, r1() * 40, 30 + Math.random() * 40, r1() * 40, { size: 0.7 });
    }
    if (this.fountain > 0) {
      this.fountain -= dt;
      const v = this.vent;
      const up = 130 * Math.min(1, this.fountain * 2) + 40;
      for (let k = p.count(75, dt); k > 0; k--) {
        p.emit(CLOT, v.x + r1() * 5, v.y + 2, v.z + r1() * 5, r1() * 34, up * (0.55 + Math.random() * 0.6), r1() * 34, { size: 0.6 + Math.random() * 0.8, floor: y - 1 });
      }
      for (let k = p.count(14, dt); k > 0; k--) fx.glow(v.x, v.y + 34, v.z, 90, 0xff7a22, 1.6);
    }
    if (this.glow) this.glow.intensity = 2.6 + Math.sin(time * 3.1) * 0.35 + Math.sin(time * 7.3) * 0.2 + (this.fountain > 0 ? 1 : 0);
  }
}
