import * as THREE from 'three';
import { EmitOptions, Particles, SPRITE, Style } from './particles';

/**
 * The effects themselves: what smoke, flames, splashes, dust and explosions
 * are made of. The layers of the scene (fire, storm, volcano...) say where and
 * when; everything here is purely visual.
 *
 * Sizes are in stage pixels (the copter is about 90 long), speeds in pixels
 * per second.
 */

const PUFF = { sprite: SPRITE.puff, variants: 6 };

// --- Fire -------------------------------------------------------------------

const EMBER: Style = { sprite: SPRITE.streak, life: [0.9, 2.1], size: [0.7, 0.35], color: [0xffe29a, 0xff8a2a, 0xd8330c], alpha: 1, fadeIn: 0.05, fadeOut: 0.35, soft: 0.5, add: 1, gravity: -26, drag: 0.9, wind: 1.3, stretch: 0.035, flutter: true };
const SMOKE: Style = { ...PUFF, life: [2.6, 4.6], size: [9, 46], growth: 1.5, color: [0x2f2b2e, 0x3f3b3f, 0x5d5960, 0x85828a], alpha: 0.72, fadeIn: 0.2, fadeOut: 0.75, erode: [0.06, 0.66], soft: 0.45, lit: 1, under: 1.15, gravity: -5, drag: 0.55, wind: 1.2, spin: 0.07 };
const STEAM: Style = { ...PUFF, life: [0.9, 1.7], size: [5, 26], growth: 2, color: [0xf4f8fb], alpha: 0.72, fadeIn: 0.12, fadeOut: 0.7, erode: [0.05, 0.7], soft: 0.4, lit: 0.85, gravity: -22, drag: 1.4, wind: 1, spin: 0.15 };
const GLOW: Style = { sprite: SPRITE.glow, life: [0.18, 0.3], size: [1, 1], color: [0xff8a35], alpha: 0.2, fadeIn: 0.4, fadeOut: 0.6, soft: 0.9, add: 1 };
const GROUND_GLOW: Style = { ...GLOW, flat: true, alpha: 0.34 };

// --- Water ------------------------------------------------------------------

/** A tongue of water flung up, along its flight. */
const SPATTER: Style = { sprite: SPRITE.spatter, life: [0.45, 0.8], size: [4, 12], growth: 2, tall: 1.25, color: [0xf2fbff, 0xdff2fb], alpha: 0.95, fadeIn: 0.05, fadeOut: 0.45, erode: [0.02, 0.62], soft: 0.25, lit: 0.8, gravity: 230, drag: 0.5, stretch: 0.03 };
/** White water, too full of air to see through. */
const FROTH: Style = { ...PUFF, life: [0.5, 0.95], size: [6, 15], growth: 2, color: [0xffffff, 0xe4f4fa], alpha: 0.8, fadeIn: 0.06, fadeOut: 0.6, erode: [0.12, 0.8], soft: 0.35, lit: 0.85, gravity: 170, drag: 0.8, spin: 0.2 };
const DROPLET: Style = { sprite: SPRITE.streak, life: [0.6, 1.2], size: [1.1, 0.7], color: [0xf6fdff], alpha: 0.95, fadeIn: 0, fadeOut: 0.2, soft: 0.4, lit: 0.7, gravity: 260, drag: 0.35, stretch: 0.028 };
const MIST: Style = { sprite: SPRITE.wisp, life: [0.7, 1.5], size: [9, 34], growth: 2, color: [0xf1f9fc], alpha: 0.46, fadeIn: 0.15, fadeOut: 0.7, erode: [0, 0.35], soft: 0.6, lit: 0.85, gravity: 6, drag: 1.6, wind: 0.9, spin: 0.12 };
const RIPPLE: Style = { sprite: SPRITE.ring, life: [0.7, 1.2], size: [4, 40], growth: 1.8, color: [0xffffff], alpha: 0.7, fadeIn: 0.05, fadeOut: 0.75, erode: [0.02, 0.4], soft: 0.4, lit: 0.8, flat: true };
const FOAM: Style = { sprite: SPRITE.foam, life: [1.2, 2.4], size: [6, 20], growth: 2.2, color: [0xffffff], alpha: 0.62, fadeIn: 0.1, fadeOut: 0.6, erode: [0, 0.6], soft: 0.4, lit: 0.8, flat: true };
/** Off the crests in a gale: sheets of fine spray, and drops driven flat. The gale carries them, not the breeze. */
const SPINDRIFT: Style = { ...MIST, life: [0.7, 1.3], size: [7, 22], alpha: 0.34, fadeIn: 0.25, gravity: 4, drag: 0.15, wind: 0, stretch: 0.24 };
const STREAK: Style = { ...FOAM, life: [0.9, 1.8], size: [3, 7], tall: 6, alpha: 0.5, fadeIn: 0.25 };
const DRIVEN: Style = { ...DROPLET, life: [0.5, 1], size: [0.85, 0.6], alpha: 0.8, fadeIn: 0.1, gravity: 60, drag: 0.05, stretch: 0.035 };
const BUBBLE: Style = { sprite: SPRITE.drop, life: [0.4, 0.9], size: [0.8, 2.6], color: [0xeafaff], alpha: 0.8, fadeIn: 0.1, fadeOut: 0.15, soft: 0.5, lit: 0.7 };
/** Air under water: it wobbles its way up. */
const RISING: Style = { sprite: SPRITE.ring, life: [1.6, 3.2], size: [0.7, 1.7], color: [0xeafcff], alpha: 0.95, fadeIn: 0.08, fadeOut: 0.15, soft: 0.5, lit: 0.4, gravity: -46, drag: 1.1, flutter: true };
/** The jet of the hose falls like the drops of the simulation (NOZZLE). */
const JET: Style = { sprite: SPRITE.streak, life: [1, 1.6], size: [2, 3.4], color: [0xffffff, 0xd6f1ff], alpha: 0.85, fadeIn: 0, fadeOut: 0.3, soft: 0.45, lit: 0.6, gravity: 720, drag: 0.61, dragUp: 1.54, stretch: 0.045 };
const JET_SPRAY: Style = { sprite: SPRITE.spatter, life: [0.5, 1], size: [1.6, 11], color: [0xf4fcff, 0xdcf2fc], alpha: 0.6, fadeIn: 0.05, fadeOut: 0.5, erode: [0, 0.55], soft: 0.35, lit: 0.75, gravity: 640, drag: 0.8, dragUp: 1.7, stretch: 0.02 };

// --- Dust, bits, sparks -----------------------------------------------------

const DUST: Style = { ...PUFF, life: [0.7, 1.4], size: [4, 20], growth: 2, color: [0xe8d6a8], alpha: 0.6, fadeIn: 0.1, fadeOut: 0.7, erode: [0.12, 0.75], soft: 0.45, lit: 0.9, gravity: -8, drag: 2.2, wind: 1, spin: 0.12 };
const DUST_VEIL: Style = { sprite: SPRITE.wisp, life: [0.8, 1.6], size: [10, 34], growth: 1.8, color: [0xe8d6a8], alpha: 0.6, fadeIn: 0.15, fadeOut: 0.7, erode: [0, 0.4], soft: 0.6, lit: 0.9, gravity: -4, drag: 1.8, wind: 1, spin: 0.08 };
const GRIT: Style = { sprite: SPRITE.drop, life: [0.4, 0.8], size: [0.8, 0.6], color: [0xb9a57a], alpha: 0.9, fadeIn: 0, fadeOut: 0.3, soft: 0.6, lit: 0.9, gravity: 170, drag: 0.6 };
const BLADE: Style = { sprite: SPRITE.leaf, life: [0.6, 1.2], size: [1.5, 1.5], tall: 1.6, color: [0x5fae45], alpha: 1, fadeIn: 0, fadeOut: 0.25, soft: 0.4, lit: 1, gravity: 60, drag: 1.4, wind: 1, spin: 1.5, flutter: true };
const LEAF: Style = { ...BLADE, life: [1.6, 3], size: [2.9, 2.9], tall: 1.2, gravity: 46, drag: 1.7, floor: 'stop' };
/** Leaves and scraps carried past by a gale. */
const TORN: Style = { ...BLADE, life: [0.9, 1.6], size: [2.4, 2.4], tall: 1.3, fadeIn: 0.1, gravity: 14, drag: 0.05, wind: 0 };
const FEATHER: Style = { sprite: SPRITE.feather, life: [2, 3.6], size: [3.4, 3.4], color: [0xffffff], alpha: 1, fadeIn: 0, fadeOut: 0.3, soft: 0.4, lit: 0.9, gravity: 38, drag: 1.9, wind: 1, spin: 0.8, flutter: true };
const SPARK: Style = { sprite: SPRITE.streak, life: [0.35, 0.95], size: [1.1, 0.5], color: [0xfff3c0, 0xffb52e, 0xff5a12], alpha: 1, fadeIn: 0, fadeOut: 0.4, soft: 0.45, add: 1, gravity: 240, drag: 0.5, stretch: 0.04, floor: 0.45 };
const FLASH: Style = { sprite: SPRITE.blast, life: [0.16, 0.22], size: [14, 60], growth: 3, color: [0xfff4d0, 0xffd27a], alpha: 1, fadeIn: 0, fadeOut: 0.6, soft: 0.5, add: 0.9 };
const FIREBALL: Style = { ...PUFF, life: [0.75, 1.35], size: [9, 34], growth: 3, color: [0xffffff], alpha: 1, fadeIn: 0.03, fadeOut: 0.3, erode: [0, 0.7], soft: 0.34, add: 0.12, heat: [1.12, 0.05], gravity: -34, drag: 3.1, wind: 0.6, spin: 0.2 };
const SHOCK: Style = { ...RIPPLE, life: [0.5, 0.6], size: [10, 190], growth: 2.4, color: [0xffe2b0], alpha: 0.75, lit: 0, add: 0.6 };

/** What the ground is made of, for what gets thrown up from it. */
export type Surface = 'water' | 'sand' | 'grass' | 'snow' | 'ash' | 'paved';
const DUST_COLOR: Record<Surface, number> = { water: 0xf2fbff, sand: 0xf3e2b8, grass: 0xc2b083, snow: 0xe4eeff, ash: 0x5d534f, paved: 0xa9a49b };

const { cos, sin, PI, random, hypot, max, min, sqrt } = Math;
/** -1 .. 1 */
const r1 = () => random() * 2 - 1;

export class Effects {
  private readonly eye = new THREE.Vector3();

  constructor(readonly p: Particles) {}

  /** Once a frame, before the layers. */
  begin(camera: THREE.Camera, wind: { x: number; z: number }): void {
    this.p.begin();
    this.eye.copy(camera.position);
    // The simulation's wind is a push per tick: a fresh breeze drifts smoke at about 30 px a second.
    this.p.wind.set(wind.x * 420, 0, wind.z * 420);
  }

  /** Share of the particles worth making this far away; the rest is made up in size. */
  private lod(x: number, y: number, z: number): number {
    return min(1, max(0.3, 620 / (hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z) + 1)));
  }

  /**
   * A fire on the ground, `h` high and about `r` wide at the foot: flames,
   * embers, glow, and a column of smoke lit from below.
   */
  fire(x: number, y: number, z: number, h: number, r: number, dt: number, smoke = 1): void {
    const { p } = this;
    const lod = this.lod(x, y, z);
    const big = 1 / sqrt(lod);
    const full = min(1, h / 120);
    // One tall flame in the middle and lower ones around it, all leaning with the wind.
    const seed = x * 0.0137 + z * 0.0071;
    const lean = h * 0.0035;
    const wx = p.wind.x * lean;
    const wz = p.wind.z * lean;
    const foot = y - h * 0.04;
    p.flame(x, foot, z, wx, h * 1.45, wz, r * (0.9 + 0.6 * full), seed);
    const around = lod > 0.6 ? 4 : lod > 0.4 ? 2 : 0;
    for (let k = 0; k < around; k++) {
      const a = seed * 7 + (k * 2 * PI) / around;
      const tall = 0.62 + 0.2 * sin(k * 2.4 + seed * 5);
      p.flame(x + cos(a) * r * 0.75, foot, z + sin(a) * r * 0.75, wx * tall - cos(a) * r * 0.4, h * 1.3 * tall, wz * tall - sin(a) * r * 0.4, r * 0.85, seed + 1.7 + k * 2.3, 0.04);
    }
    if (lod > 0.45) for (let k = p.count(9 * full, dt); k > 0; k--) p.emit(EMBER, x + r1() * r * 0.6, y + h * (0.3 + random() * 0.5), z + r1() * r * 0.6, r1() * 26, h * 0.5 + random() * 45, r1() * 26);
    for (let k = p.count(26, dt); k > 0; k--) {
      p.emit(GLOW, x, y + h * 0.4, z, 0, 0, 0, { size: r * 1.2 + h * 0.75, alpha: 0.24 + 0.24 * full });
      p.emit(GROUND_GLOW, x, y + 2, z, 0, 0, 0, { size: r * 3.1 * (0.6 + 0.4 * full), alpha: 0.45 });
    }
    if (smoke > 0) this.smoke(x + wx * 0.6, y + h * 0.7, z + wz * 0.6, r * 0.45, 15 * smoke * lod, dt, { size: (0.65 + 0.35 * full) * min(1, r / 19) * big, under: 1 });
  }

  /** A column of smoke from a spot `r` wide. */
  smoke(x: number, y: number, z: number, r: number, rate: number, dt: number, o: EmitOptions = {}): void {
    for (let k = this.p.count(rate, dt); k > 0; k--) this.p.emit(SMOKE, x + r1() * r, y + r1() * 5, z + r1() * r, r1() * 9, 40 + random() * 18, r1() * 9, o);
  }

  steam(x: number, y: number, z: number, n: number, size = 1, vy = 30): void {
    for (let k = this.p.burst(n); k > 0; k--) this.p.emit(STEAM, x + r1() * 5 * size, y, z + r1() * 5 * size, r1() * 18 * size, vy * (0.7 + random() * 0.6), r1() * 18 * size, { size });
  }

  /** A jet of steam under pressure, reaching `h`. */
  steamJet(x: number, y: number, z: number, h: number, dt: number): void {
    for (let k = this.p.count(75, dt); k > 0; k--) this.p.emit(STEAM, x + r1() * 2.5, y, z + r1() * 2.5, r1() * 11, h * 2.5 * (0.75 + random() * 0.5), r1() * 11, { size: 1, life: 0.7 });
    for (let k = this.p.count(26, dt); k > 0; k--) this.p.emit(MIST, x + r1() * 2, y + random() * h * 0.2, z + r1() * 2, r1() * 8, h * 2.7, r1() * 8, { size: 0.55, life: 0.6 });
  }

  /** Something hits the water: a crown of spray, drops, mist and a ripple. `size` 1 is a person falling in. */
  splash(x: number, y: number, z: number, size: number): void {
    const { p } = this;
    for (let k = p.burst(9 * sqrt(size)); k > 0; k--) {
      const a = random() * 2 * PI;
      const out = (10 + random() * 26) * sqrt(size);
      p.emit(SPATTER, x + cos(a) * 3 * size, y + 2, z + sin(a) * 3 * size, cos(a) * out, (50 + random() * 60) * sqrt(size), sin(a) * out, { size: 0.75 * sqrt(size), life: 0.8 + 0.2 * size, floor: y - 4 });
    }
    for (let k = p.burst(12 * sqrt(size)); k > 0; k--) {
      const a = random() * 2 * PI;
      const out = (25 + random() * 50) * sqrt(size);
      p.emit(DROPLET, x + cos(a) * 3 * size, y + 2, z + sin(a) * 3 * size, cos(a) * out, (60 + random() * 95) * sqrt(size), sin(a) * out, { size: 0.8 + 0.2 * size, floor: y });
    }
    // Froth in the heart of it.
    for (let k = p.burst(5 * size); k > 0; k--) p.emit(FROTH, x + r1() * 5 * sqrt(size), y + 2, z + r1() * 5 * sqrt(size), r1() * 22 * sqrt(size), (35 + random() * 55) * sqrt(size), r1() * 22 * sqrt(size), { size: 0.6 * sqrt(size), floor: y - 5 });
    for (let k = p.burst(3 * size); k > 0; k--) p.emit(MIST, x + r1() * 6 * size, y + 5 * size, z + r1() * 6 * size, r1() * 20 * size, 16 + random() * 22, r1() * 20 * size, { size: 0.7 * sqrt(size) });
    p.emit(RIPPLE, x, y + 1.2, z, 0, 0, 0, { size: 0.7 * size });
    p.emit(RIPPLE, x, y + 1.2, z, 0, 0, 0, { size: 0.45 * size, delay: 0.22 });
    for (let k = p.burst(3 * size); k > 0; k--) p.emit(FOAM, x + r1() * 9 * size, y + 1, z + r1() * 9 * size, 0, 0, 0, { size: 0.6 * sqrt(size), delay: random() * 0.3 });
  }

  /** A single drop on the water or the ground: rain, or the hose. */
  plip(x: number, y: number, z: number, size: number, wet: boolean): void {
    if (wet) this.p.emit(RIPPLE, x, y + 0.9, z, 0, 0, 0, { size: size * 0.16, life: 0.5, alpha: 0.8 });
    this.p.emit(SPATTER, x, y + 0.8, z, r1() * 6, 16 + random() * 14, r1() * 6, { size: size * 0.2, life: 0.4, alpha: 0.7 });
  }

  /** The hose at full pressure, from the nozzle along (dx, dy, dz), down to `floor`. */
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, dt: number): void {
    const { p } = this;
    const put = (s: Style, spread: number, o: EmitOptions) => {
      // Spread over the frame, so a slow one still draws an unbroken jet.
      const t = random() * dt;
      p.emit(s, x + vx * t, y + vy * t, z + vz * t, vx + r1() * spread, vy + r1() * spread, vz + r1() * spread, o);
    };
    for (let k = p.count(150, dt); k > 0; k--) put(JET, 6, { floor });
    for (let k = p.count(70, dt); k > 0; k--) put(JET_SPRAY, 14, { floor });
    for (let k = p.count(14, dt); k > 0; k--) put(MIST, 12, { size: 0.35, alpha: 0.5 });
  }

  /** The hose hits: spray off water or ground, and hissing steam off a fire. */
  jetHit(x: number, y: number, z: number, wet: boolean, hot: boolean): void {
    const { p } = this;
    for (let k = p.burst(7); k > 0; k--) p.emit(SPATTER, x + r1() * 5, y + 2, z + r1() * 5, r1() * 46, 26 + random() * 48, r1() * 46, { size: 0.9, life: 0.7, floor: y - 3 });
    for (let k = p.burst(2); k > 0; k--) p.emit(FROTH, x + r1() * 4, y + 1, z + r1() * 4, r1() * 24, 16 + random() * 24, r1() * 24, { size: 0.6, floor: y - 4 });
    for (let k = p.burst(6); k > 0; k--) p.emit(DROPLET, x, y + 2, z, r1() * 80, 45 + random() * 60, r1() * 80, { size: 0.8, floor: y });
    p.emit(MIST, x, y + 5, z, r1() * 20, 14, r1() * 20, { size: 0.6 });
    if (wet) {
      p.emit(RIPPLE, x, y + 1.2, z, 0, 0, 0, { size: 0.55 });
      p.emit(FOAM, x + r1() * 6, y + 1, z + r1() * 6, 0, 0, 0, { size: 0.7 });
    }
    if (hot) this.steam(x, y + 12, z, 5, 1.1, 60);
  }

  /** A wave breaking over a wall of steel, `h` high. */
  breaker(x: number, y: number, z: number, h: number, dt: number): void {
    const { p } = this;
    const v = sqrt(2 * 230 * max(4, h));
    for (let k = p.count(70, dt); k > 0; k--) p.emit(SPATTER, x + r1() * 22, y + random() * 8, z + r1() * 22, r1() * 26, v * (0.45 + random() * 0.6), r1() * 26, { size: 1.6 + random() * 0.8, life: 1.5 });
    for (let k = p.count(26, dt); k > 0; k--) p.emit(FROTH, x + r1() * 20, y + random() * 8, z + r1() * 20, r1() * 20, v * (0.35 + random() * 0.45), r1() * 20, { size: 1.3 + random() * 0.6, life: 1.4 });
    for (let k = p.count(50, dt); k > 0; k--) p.emit(DROPLET, x + r1() * 20, y, z + r1() * 20, r1() * 55, v * (0.5 + random() * 0.65), r1() * 55, { size: 1.5, life: 1.3 });
    for (let k = p.count(22, dt); k > 0; k--) p.emit(MIST, x + r1() * 24, y + h * random() * 0.6, z + r1() * 24, r1() * 24, 25 + h * 0.5, r1() * 24, { size: 1.5 });
  }

  /** A whale's blow. */
  spout(x: number, y: number, z: number, dt: number): void {
    const { p } = this;
    for (let k = p.count(60, dt); k > 0; k--) p.emit(MIST, x + r1() * 2, y, z + r1() * 2, r1() * 16, 75 + random() * 45, r1() * 16, { size: 0.6, life: 1.1 });
    for (let k = p.count(45, dt); k > 0; k--) p.emit(SPATTER, x + r1(), y, z + r1(), r1() * 20, 95 + random() * 45, r1() * 20, { size: 0.55, life: 1.3 });
    for (let k = p.count(30, dt); k > 0; k--) p.emit(DROPLET, x, y, z, r1() * 26, 110 + random() * 50, r1() * 26);
  }

  /** What the rotor blows off the surface under the copter. `k` 0..1: how close it is. */
  wash(kind: Surface, x: number, y: number, z: number, k: number, dt: number): void {
    const { p } = this;
    const c = DUST_COLOR[kind];
    // The downwash hits the ground under the rotor and runs outwards, curling up at the rim.
    const ring = (s: Style, r0: number, r1_: number, out: number, up: number, o: EmitOptions) => {
      const a = random() * 2 * PI;
      const r = r0 + random() * (r1_ - r0);
      const v = out * (0.7 + random() * 0.6);
      const turn = v * 0.35;
      p.emit(s, x + cos(a) * r, y + 1.5, z + sin(a) * r, cos(a) * v - sin(a) * turn, up * (0.5 + random()), sin(a) * v + cos(a) * turn, o);
    };
    if (kind === 'water') {
      for (let n = p.count(190 * k, dt); n > 0; n--) ring(MIST, 16, 44, 95, 11, { size: 0.95, alpha: 0.8 });
      for (let n = p.count(95 * k, dt); n > 0; n--) ring(SPATTER, 19, 40, 110, 34, { size: 0.7, life: 0.8, floor: y });
      for (let n = p.count(90 * k, dt); n > 0; n--) ring(DROPLET, 20, 42, 140, 55, { size: 0.65, floor: y });
      for (let n = p.count(4 * k, dt); n > 0; n--) p.emit(RIPPLE, x, y + 1, z, 0, 0, 0, { size: 1.9, life: 0.9, alpha: 0.55 });
      for (let n = p.count(34 * k, dt); n > 0; n--) ring(FOAM, 24, 60, 30, 0, { size: 0.7, alpha: 0.7 });
      return;
    }
    const dusty = kind === 'grass' ? 0.4 : kind === 'paved' ? 0.4 : 1;
    const thick = kind === 'snow' ? 1.2 : 1;
    for (let n = p.count(80 * k * dusty, dt); n > 0; n--) ring(DUST, 18, 42, 125, 20, { color: c, size: 0.85 * thick, alpha: kind === 'grass' ? 0.8 : 1.25 });
    for (let n = p.count(60 * k * dusty, dt); n > 0; n--) ring(DUST_VEIL, 24, 50, 105, 12, { color: c, size: thick, alpha: 1.2 });
    if (kind === 'grass') for (let n = p.count(48 * k, dt); n > 0; n--) ring(BLADE, 14, 44, 115, 48, { color: [0x5fae45, 0x8cc152, 0xc9d86a][Math.floor(random() * 3)] });
    else if (kind !== 'paved') for (let n = p.count(60 * k, dt); n > 0; n--) ring(GRIT, 18, 44, 140, 45, { color: kind === 'snow' ? 0xffffff : kind === 'ash' ? 0x3a3330 : 0xb8995c, floor: y });
  }

  /** A gust off one thing: snow off a mast, powder off a lump. */
  blow(kind: Surface, x: number, y: number, z: number, dx: number, dz: number, dt: number, rate = 26): void {
    const o = { color: DUST_COLOR[kind] };
    for (let n = this.p.count(rate, dt); n > 0; n--) this.p.emit(DUST, x + r1() * 9, y + r1() * 4, z + r1() * 9, dx * 70 + r1() * 24, 16 + random() * 22, dz * 70 + r1() * 24, { ...o, size: 0.7 });
    for (let n = this.p.count(rate, dt); n > 0; n--) this.p.emit(GRIT, x + r1() * 9, y + r1() * 4, z + r1() * 9, dx * 90 + r1() * 40, 24 + random() * 34, dz * 90 + r1() * 40, { ...o, size: 1.2 });
  }

  /** Something heavy lands. */
  thud(kind: Surface, x: number, y: number, z: number, size: number): void {
    for (let n = this.p.burst(9 * size); n > 0; n--) {
      const a = random() * 2 * PI;
      const v = 50 + random() * 55;
      this.p.emit(DUST, x + cos(a) * 4, y + 2, z + sin(a) * 4, cos(a) * v * size, 12 + random() * 20, sin(a) * v * size, { color: DUST_COLOR[kind], size: 0.9 * size });
    }
  }

  sparks(x: number, y: number, z: number, n: number, speed: number, floor?: number, color?: number): void {
    for (let k = this.p.burst(n); k > 0; k--) {
      const a = random() * 2 * PI;
      const v = speed * (0.4 + random() * 0.9);
      const up = random() * 1.3 - 0.2;
      this.p.emit(SPARK, x + r1() * 2, y + r1() * 2, z + r1() * 2, cos(a) * v, up * speed, sin(a) * v, { floor, color });
    }
  }

  glow(x: number, y: number, z: number, size: number, color: number, alpha = 1, life = 1): void {
    this.p.emit(GLOW, x, y, z, 0, 0, 0, { size, color, alpha, life });
  }

  leaves(x: number, y: number, z: number, floor: number): void {
    const tints = [0x3fa34d, 0x5fae45, 0x2f7f3a, 0x8cc152];
    for (let k = this.p.burst(14); k > 0; k--) this.p.emit(LEAF, x + r1() * 7, y + r1() * 4, z + r1() * 7, r1() * 95, 20 + random() * 80, r1() * 95, { color: tints[k % 4], floor });
    for (let k = this.p.burst(8); k > 0; k--) this.p.emit(BLADE, x + r1() * 7, y, z + r1() * 7, r1() * 110, 10 + random() * 80, r1() * 110, { color: tints[k % 4] });
  }

  feathers(x: number, y: number, z: number): void {
    for (let k = this.p.burst(22); k > 0; k--) this.p.emit(FEATHER, x + r1() * 4, y + r1() * 4, z + r1() * 4, r1() * 105, 30 + random() * 90, r1() * 105, { color: k % 3 ? 0xffffff : 0xc9ced6, size: 0.6 + random() * 0.6 });
    for (let k = this.p.burst(4); k > 0; k--) this.p.emit(DUST_VEIL, x, y, z, r1() * 40, 12, r1() * 40, { color: 0xffffff, size: 0.4 });
  }

  /**
   * An explosion: flash, fireball that cools into smoke, sparks and, close to
   * the ground, a shock wave running over it. `size` 1 is the missile.
   */
  explosion(x: number, y: number, z: number, size: number, ground: { y: number; kind: Surface } | null): void {
    const { p } = this;
    p.emit(FLASH, x, y, z, 0, 0, 0, { size });
    p.emit(GLOW, x, y, z, 0, 0, 0, { size: 130 * size, alpha: 1.7, life: 1.7 });
    for (let k = p.burst(26); k > 0; k--) {
      const a = random() * 2 * PI;
      const up = random() * 1.2 - 0.3;
      const flat = sqrt(max(0, 1 - up * up));
      const v = (45 + random() * 105) * size;
      p.emit(FIREBALL, x + cos(a) * 3, y + up * 3, z + sin(a) * 3, cos(a) * flat * v, up * v, sin(a) * flat * v, { size: size * (0.7 + random() * 0.5) });
    }
    for (let k = p.burst(12); k > 0; k--) {
      const a = random() * 2 * PI;
      const v = (18 + random() * 34) * size;
      p.emit(SMOKE, x + cos(a) * 9 * size, y + random() * 10 * size, z + sin(a) * 9 * size, cos(a) * v, 12 + random() * 26, sin(a) * v, { size: size * 0.95, delay: 0.22 + random() * 0.35, under: 0.8 });
    }
    this.sparks(x, y, z, 34 * size, 190 * sqrt(size), ground?.y);
    for (let k = p.burst(14); k > 0; k--) p.emit(EMBER, x + r1() * 10 * size, y + r1() * 8, z + r1() * 10 * size, r1() * 90 * size, 30 + random() * 90, r1() * 90 * size, { size: 1.5 });
    if (!ground) return;
    p.emit(SHOCK, x, ground.y + 2, z, 0, 0, 0, { size });
    if (ground.kind === 'water') {
      p.emit(RIPPLE, x, ground.y + 1, z, 0, 0, 0, { size: 3 * size, delay: 0.1 });
      for (let k = p.burst(16); k > 0; k--) p.emit(SPATTER, x + r1() * 16, ground.y, z + r1() * 16, r1() * 70, 70 + random() * 80, r1() * 70, { size: size * 1.2 });
    } else {
      for (let k = p.burst(22); k > 0; k--) {
        const a = random() * 2 * PI;
        const v = (110 + random() * 80) * size;
        p.emit(DUST, x + cos(a) * 12, ground.y + 3, z + sin(a) * 12, cos(a) * v, 6 + random() * 14, sin(a) * v, { color: DUST_COLOR[ground.kind], size: 1.25 * size });
      }
    }
  }

  /** A second, smaller burst inside a wreck. */
  fireball(x: number, y: number, z: number, size: number): void {
    const { p } = this;
    p.emit(FLASH, x, y, z, 0, 0, 0, { size: size * 0.7 });
    for (let k = p.burst(11); k > 0; k--) p.emit(FIREBALL, x + r1() * 3, y + r1() * 3, z + r1() * 3, r1() * 75 * size, r1() * 40 + 30, r1() * 75 * size, { size: size * (0.7 + random() * 0.5) });
    this.sparks(x, y, z, 10, 140);
  }

  /** Flames and black smoke out of a broken engine, blown back along (bx, by, bz). */
  engineFire(x: number, y: number, z: number, bx: number, by: number, bz: number, dt: number): void {
    const { p } = this;
    // Thrown back by the airflow, and up by its own heat; hovering, it stands almost straight.
    p.flame(x - bx * 2, y - 1, z - bz * 2, bx * 24, by * 24 + 15, bz * 24, 5.5, 3.1);
    p.flame(x, y, z, bx * 15 - bz * 3, by * 15 + 12, bz * 15 + bx * 3, 4.2, 8.4, 0.03);
    for (let k = p.count(14, dt); k > 0; k--) p.emit(GLOW, x + bx * 8, y + 6, z + bz * 8, 0, 0, 0, { size: 21, alpha: 0.6 });
    for (let k = p.count(6, dt); k > 0; k--) p.emit(EMBER, x, y, z, bx * 80 + r1() * 25, 24 + random() * 30, bz * 80 + r1() * 25, { life: 0.6 });
  }

  /** Smoke trail of something burning or damaged in flight. */
  trail(x: number, y: number, z: number, size: number, dark: boolean, rate: number, dt: number, vx = 0, vz = 0): void {
    for (let k = this.p.count(rate, dt); k > 0; k--) this.p.emit(SMOKE, x + r1() * 1.5, y + r1() * 1.5, z + r1() * 1.5, vx + r1() * 5, 12 + random() * 12, vz + r1() * 5, { size, life: 0.55, under: dark ? 0.35 : 0, color: dark ? undefined : 0xa9a7ae, alpha: dark ? 0.95 : 0.6 });
  }

  /** A rocket motor: flame, and a white trail that hangs in the air. */
  rocket(x: number, y: number, z: number, dx: number, dy: number, dz: number, dt: number): void {
    const { p } = this;
    p.flame(x + dx * 2, y + dy * 2, z + dz * 2, -dx * 34, -dy * 34, -dz * 34, 5, 5.3, 0, 1.12);
    for (let k = p.count(46, dt); k > 0; k--) p.emit(STEAM, x - dx * 6 * random(), y - dy * 6 * random(), z - dz * 6 * random(), -dx * 26 + r1() * 7, -dy * 26 + 6, -dz * 26 + r1() * 7, { size: 0.4, life: 1.25 });
    for (let k = p.count(60, dt); k > 0; k--) p.emit(GLOW, x - dx * 4, y - dy * 4, z - dz * 4, 0, 0, 0, { size: 22, life: 0.35 });
  }

  /**
   * The gale at the end of the map around the copter at `at`: spray torn off
   * the crests in sheets, drops and foam driven along, and bits flying past.
   */
  gale(kind: Surface, g: { strength: number; gust: number; x: number; z: number }, at: THREE.Vector3, eye: THREE.Vector3, floor: (x: number, z: number) => number, dt: number): void {
    const { p } = this;
    const k = g.strength * (0.3 + 0.7 * g.gust);
    const v = 190 + 190 * g.gust;
    // Anywhere from the camera to well beyond the copter, a little upwind.
    const put = (s: Style, wide: number, back: number, y: (floor: number) => number, speed: number, up: number, o: EmitOptions = {}) => {
      const f = random() * 2.1 - 0.2;
      const x = eye.x + (at.x - eye.x) * f + r1() * wide - g.x * back;
      const z = eye.z + (at.z - eye.z) * f + r1() * wide - g.z * back;
      const sp = v * speed * (0.8 + random() * 0.4);
      p.emit(s, x, y(floor(x, z)), z, g.x * sp + r1() * 14, up * random(), g.z * sp + r1() * 14, o);
    };
    const thrown = kind === 'snow' ? 0xf4f8ff : undefined;
    for (let n = p.count(75 * k, dt); n > 0; n--) put(SPINDRIFT, 300, 90, (y) => y + 3 + random() * 12, 0.8, 16, { size: 0.8 + random() * 0.7 });
    for (let n = p.count(26 * k, dt); n > 0; n--) put(STREAK, 320, 40, (y) => y + 1, 0.3, 0, { angle: Math.atan2(g.x, -g.z) + r1() * 0.12, size: 0.7 + random() * 0.8 });
    for (let n = p.count(70 * k, dt); n > 0; n--) put(DRIVEN, 220, 150, (y) => y + 4 + random() * 40, 1.25, 50, { color: thrown });
    // Close to the copter, at its own height.
    for (let n = p.count(26 * k, dt); n > 0; n--) put(DRIVEN, 130, 190, (y) => max(y + 5, at.y + r1() * 55), 1.4, 12, { color: thrown, size: 1.2 });
    const bits = kind === 'snow' ? [0xffffff] : kind === 'ash' ? [0x3a3330, 0x5d534f] : [0x5fae45, 0x8cc152, 0xc9a24a];
    for (let n = p.count(9 * k, dt); n > 0; n--) put(TORN, 110, 200, (y) => max(y + 8, at.y + r1() * 45), 1.1, 24, { color: bits[Math.floor(random() * bits.length)], size: kind === 'snow' || kind === 'ash' ? 0.6 : 1 });
  }

  /** `n` bubbles of air rising under water, from a spot `r` wide. */
  bubbles(x: number, y: number, z: number, r: number, n: number, size = 1): void {
    for (let k = 0; k < n; k++) this.p.emit(RISING, x + r1() * r, y + r1() * r * 0.5, z + r1() * r, r1() * 12, 10 + random() * 20, r1() * 12, { size: size * (0.5 + random() * 0.8) });
  }

  bubble(x: number, z: number, r: number): void {
    this.p.emit(BUBBLE, x + r1() * r, 0.9, z + r1() * r);
    if (random() < 0.35) this.p.emit(FOAM, x + r1() * r, 0.8, z + r1() * r, 0, 0, 0, { size: 0.5 });
    if (random() < 0.2) this.p.emit(RIPPLE, x + r1() * r, 0.9, z + r1() * r, 0, 0, 0, { size: 0.25 });
  }
}

/** Styles the volcano and the storm use on their own. */
export const STYLES = { SMOKE, EMBER, FIREBALL, SPATTER, GLOW };
