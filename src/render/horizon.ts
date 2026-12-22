/**
 * What lies past the edge of the map, worked out once on the CPU for sky.ts:
 * the outlines of the coasts around the horizon and the banks of cloud over
 * them. No Three.js here, so it can be tested on its own.
 *
 * Directions run once round the horizon, 0..1; heights are the sine of the
 * angle above it.
 */

import { rng } from '../sim/island';

export type Coast = 'islands' | 'port' | 'ice' | 'volcanoes' | 'capes';

/** Outlines are sampled at this many directions, clouds are drawn this wide and high. */
export const OUTLINE_SIZE = 4096;
export const BANK_WIDTH = 4096;
export const BANK_HEIGHT = 192;
/** The clouds reach up to here (see the note on heights). */
export const BANK_TOP = 0.26;

/** Smooth noise, -1..1, that meets itself after a whole turn: `n` bumps round the horizon. */
function ringNoise(u: number, n: number, seed: number): number {
  const at = (i: number) => {
    const s = Math.sin((((i % n) + n) % n) * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const x = u * n;
  const i = Math.floor(x);
  const f = x - i;
  return at(i) + (at(i + 1) - at(i)) * f * f * (3 - 2 * f);
}

/** The same with finer and finer bumps on top; `sharp` folds them into crests. */
function ridges(u: number, n: number, seed: number, octaves: number, sharp = false): number {
  let sum = 0;
  let amp = 0.5;
  for (let k = 0; k < octaves; k++) {
    const v = ringNoise(u, n * 2 ** k, seed + k * 7);
    sum += amp * (sharp ? 1 - 2 * Math.abs(v) : v);
    amp *= 0.5;
  }
  return sum;
}

/** Shortest way round from b to a, -0.5..0.5. */
const apart = (a: number, b: number): number => a - b - Math.round(a - b);

/**
 * Three outlines, one behind the other, as red (near), green and blue (far);
 * alpha is the light on the slopes of the near one, 0..1. Height 0 is open sea.
 */
export function outlines(coast: Coast, seed: number): Float32Array {
  const n = OUTLINE_SIZE;
  const out = new Float32Array(n * 4);
  const rand = rng(seed * 977 + 13);
  const raise = (k: number, layer: number, h: number) => {
    const i = (((k % n) + n) % n) * 4 + layer;
    if (h > out[i]) out[i] = h;
  };
  /** A stretch of land centred on `at`, `half` of a turn to each side. */
  const land = (layer: number, at: number, half: number, h: number, shape: (x: number, u: number) => number) => {
    const from = Math.floor((at - half) * n);
    const to = Math.ceil((at + half) * n);
    for (let k = from; k <= to; k++) {
      const u = k / n - Math.floor(k / n);
      const x = apart(k / n, at) / half;
      if (Math.abs(x) < 1) raise(k, layer, h * Math.max(0, shape(x, u)));
    }
  };
  /** Spreads `count` stretches of land round the horizon, never evenly. */
  const spread = (layer: number, count: number, half: [number, number], h: [number, number], shape: (x: number, u: number) => number) => {
    const turn = rand();
    for (let i = 0; i < count; i++) {
      land(layer, turn + (i + (rand() - 0.5) * 0.55) / count, half[0] + rand() * (half[1] - half[0]), h[0] + rand() * (h[1] - h[0]), shape);
    }
  };
  const s = seed * 17;
  const hill = (rough: number, bumps: number) => (x: number, u: number) =>
    (1 - x * x) ** 0.8 * (0.62 + rough * ridges(u, bumps, s, 3)) + (1 - x * x) * 0.05 * ringNoise(u, 900, s + 3);

  switch (coast) {
    case 'islands':
      spread(2, 5, [0.05, 0.1], [0.024, 0.045], hill(1, 34));
      spread(1, 4, [0.03, 0.06], [0.026, 0.05], hill(1.1, 46));
      spread(0, 4, [0.012, 0.032], [0.018, 0.036], hill(1, 80));
      break;
    case 'capes':
      spread(2, 4, [0.05, 0.12], [0.018, 0.034], hill(1, 30));
      spread(1, 3, [0.03, 0.07], [0.022, 0.04], hill(1.1, 44));
      break;
    case 'ice': {
      const peaks = (x: number, u: number) => (1 - x * x) ** 0.7 * (0.5 + 1.05 * ridges(u, 54, s, 5, true));
      // Floating ice: flat tops and sheer sides, a little askew.
      const slab = (x: number, u: number) => (Math.abs(x) > 0.94 ? 0.5 : 0.82 + x * 0.16 + 0.1 * Math.sign(ringNoise(u, 420, s)) * (1 - Math.abs(x)));
      spread(2, 4, [0.06, 0.12], [0.06, 0.095], peaks);
      spread(1, 4, [0.03, 0.06], [0.035, 0.06], peaks);
      spread(0, 7, [0.004, 0.013], [0.007, 0.016], slab);
      break;
    }
    case 'volcanoes': {
      // Cones with a broken rim, concave towards the foot.
      const cone = (x: number, u: number) => {
        const a = Math.abs(x);
        return Math.min(0.93 + 0.025 * ringNoise(u, 900, s), 1.1 * (1 - a) ** 1.8 + 0.1 * (1 - a)) + 0.08 * (1 - a) * ridges(u, 260, s, 2);
      };
      spread(2, 4, [0.045, 0.062], [0.07, 0.11], cone);
      spread(2, 4, [0.05, 0.09], [0.012, 0.022], hill(1, 40));
      spread(1, 4, [0.024, 0.04], [0.03, 0.055], cone);
      spread(0, 4, [0.008, 0.02], [0.01, 0.02], hill(1.4, 130));
      break;
    }
    case 'port': {
      // A mainland coast: hills behind, and towns that stand on it, each with a port along the shore.
      spread(2, 5, [0.07, 0.13], [0.016, 0.032], hill(0.8, 28));
      const box = (layer: number, at: number, half: number, h: number) => land(layer, at, half, h, () => 1);
      const first = rand();
      for (const at of [first, first + 0.31 + rand() * 0.08, first + 0.66 + rand() * 0.06]) {
        const half = 0.045 + rand() * 0.035;
        // The ground: one unbroken shore well past the last house, and low hills behind it.
        land(0, at, half * 1.5, 0.0034, (x, u) => Math.min(1, (1 - Math.abs(x)) * 5) * (1 + 0.25 * ringNoise(u, 260, s)));
        land(1, at, half * 1.9, 0.0105, (x, u) => (1 - x * x) ** 0.8 * (0.75 + 0.5 * ridges(u, 90, s, 3)));
        // Houses crowd together and rise towards the middle of the town.
        const centre = at + (rand() - 0.5) * half * 0.7;
        const rise = (u: number) => Math.exp(-(((u - centre) / (half * 0.42)) ** 2));
        for (let u = at - half; u < at + half; ) {
          const wide = 0.0014 + rand() * 0.0022;
          box(1, u, wide / 2, 0.006 + rand() * 0.005 + rise(u) * (0.004 + rand() ** 2 * 0.03));
          u += wide * (0.75 + rand() * 0.6);
        }
        for (let u = at - half * 1.1; u < at + half * 1.1; ) {
          const wide = 0.0012 + rand() * 0.0026;
          const kind = rand();
          if (kind < 0.04) {
            // Cooling tower: wide at the foot, drawn in towards the top.
            land(0, u + 0.002, 0.003, 0.013 + rand() * 0.004, (x) => (Math.abs(x) < 0.5 ? 1 : 1 - ((Math.abs(x) - 0.5) / 0.5) ** 0.6));
            u += 0.0055;
          } else if (kind < 0.09) box(0, u, 0.0004, 0.017 + rand() * 0.009);
          else if (kind < 0.85) box(0, u, wide / 2, 0.0045 + rand() * 0.004 + rise(u) * rand() ** 2 * 0.012);
          u += wide * (0.8 + rand() * 0.5);
        }
      }
      break;
    }
  }
  // Light on the near slopes: they face the light where they rise towards it.
  for (let k = 0; k < n; k++) {
    let slope = 0;
    for (let d = 1; d <= 6; d++) slope += out[((k + d) % n) * 4] - out[((k - d + n) % n) * 4];
    out[k * 4 + 3] = Math.min(1, Math.max(0, 0.5 + slope * 12));
  }
  return out;
}

/**
 * Banks of fair-weather cloud standing round the horizon, heaped from round
 * puffs over a flat base. Red and green: which way the surface faces (right
 * and up); blue: how far off in the haze; alpha: cover. Lit in the sky shader.
 */
export function cloudBanks(seed = 5): Uint8Array {
  const w = BANK_WIDTH;
  const h = BANK_HEIGHT;
  const data = new Uint8Array(w * h * 4);
  const perRad = w / (Math.PI * 2);
  const perUp = h / BANK_TOP;
  const rand = rng(seed);
  const depth = new Float32Array(w * h);
  // From the farthest to the nearest, each bank over the ones before.
  const rows = [
    { count: 20, base: [0.012, 0.03], wide: [0.08, 0.2], tall: [0.02, 0.045], puff: [0.004, 0.011], haze: 0.62 },
    { count: 13, base: [0.02, 0.05], wide: [0.1, 0.26], tall: [0.04, 0.085], puff: [0.006, 0.018], haze: 0.34 },
    { count: 7, base: [0.035, 0.075], wide: [0.1, 0.24], tall: [0.06, 0.12], puff: [0.008, 0.026], haze: 0.12 },
  ];
  const pick = ([a, b]: number[]) => a + rand() * (b - a);
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      depth.fill(-Infinity);
      const at = ((i + rand() * 0.9) / row.count) * Math.PI * 2;
      const base = pick(row.base);
      const half = pick(row.wide) / 2;
      const tall = Math.min(pick(row.tall), BANK_TOP - base - 0.03);
      const lean = (rand() - 0.5) * 0.8;
      const puffs = Math.round(40 + (half / row.puff[1]) * 20);
      for (let p = 0; p < puffs; p++) {
        const x = (rand() + rand() - 1) * 1.0;
        const roof = tall * (1 - Math.abs(x - lean * 0.5) ** 1.6) * (0.7 + 0.3 * Math.sin(x * 9 + i * 5));
        if (roof <= 0) continue;
        const up = rand() ** 0.7 * roof;
        const r = pick(row.puff) * (1.15 - 0.5 * (up / tall)) * (1.1 - 0.5 * Math.abs(x));
        const cx = (at + x * half) * perRad;
        const cy = (base + up) * perUp;
        const rx = r * perRad;
        const ry = r * perUp;
        const front = rand() * 0.8 * rx;
        for (let py = Math.max(0, Math.floor(cy - ry)); py <= Math.min(h - 1, Math.ceil(cy + ry)); py++) {
          const over = (py + 0.5) / perUp - base;
          if (over < -0.002) continue;
          for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
            const dx = (px + 0.5 - cx) / rx;
            const dy = (py + 0.5 - cy) / ry;
            const d2 = dx * dx + dy * dy;
            if (d2 >= 1) continue;
            const k = py * w + (((px % w) + w) % w);
            const z = Math.sqrt(1 - d2);
            const near = z * rx + front;
            // The rim and the base are soft over a texel or two.
            const cover = Math.min(1, (1 - Math.sqrt(d2)) * rx * 0.7) * Math.min(1, Math.max(0, (over + 0.002) / 0.004));
            const a0 = data[k * 4 + 3] / 255;
            if (near > depth[k]) {
              // The puffs melt together: each also faces the way the whole heap does.
              const nx = dx * 0.5 + x * 0.5;
              const ny = dy * 0.5 + ((up / tall) * 1.3 - 0.5) * 0.8;
              const put = (o: number, v: number) => (data[k * 4 + o] = Math.round(a0 > 0 ? data[k * 4 + o] * (1 - cover) + v * cover : v));
              put(0, Math.min(255, Math.max(0, 127.5 + nx * 127.5)));
              put(1, Math.min(255, Math.max(0, 127.5 + ny * 127.5)));
              put(2, row.haze * 255);
              if (cover > 0.5) depth[k] = near;
            }
            data[k * 4 + 3] = Math.round(255 * Math.max(a0, a0 + (1 - a0) * cover));
          }
        }
      }
    }
  }
  return data;
}
