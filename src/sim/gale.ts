import type { Island } from './island';

/**
 * Remake: the strong wind at the end of the map. It blows straight back towards
 * the island, harder the further out you go, in gusts. On average it pushes as
 * hard as a steady wind would, so it turns the copter back at the same place.
 */
export const GALE = {
  /** Push back per px past the edge of the play area, px/tick² (on average). */
  push: 0.004,
  /** How much the push swells in a gust and slackens between two. */
  swing: 0.45,
  /** Shoves sideways and up or down that make the copter hard to hold, px/tick². */
  sideways: 0.075,
  updraft: 0.05,
  /** It is seen and heard a little before it pushes, and is at its fullest this far out, px. */
  from: -170,
  full: 110,
  /** Most of it that the winch man feels, px/tick². */
  onCable: 0.09,
} as const;

export interface Gale {
  /** 0 out of it .. 1 in the thick of it. */
  strength: number;
  /** 0 in a lull .. 1 at the peak of a gust. */
  gust: number;
  /** Where it blows to (unit vector). */
  x: number;
  z: number;
}

const { sin, max, min } = Math;

/**
 * Gusts: sharp peaks every two or three seconds, never quite evenly spaced.
 * `tick` may be a fraction, to draw between two ticks.
 */
export function gustAt(tick: number): number {
  const t = tick / 30;
  const wave = 0.5 + 0.5 * sin(t * 2.5 + 1.5 * sin(t * 0.61) + 0.9 * sin(t * 0.23 + 1));
  return wave * wave * (0.75 + 0.25 * sin(t * 0.47 + 2));
}
/** Average of gustAt over a long time. */
export const GUST_MEAN = 0.28;

export function galeAt(island: Island, x: number, z: number, tick: number): Gale {
  const r = Math.hypot(x, z) || 1;
  const k = max(0, min(1, (r - island.playRadius - GALE.from) / (GALE.full - GALE.from)));
  return { strength: k * k * (3 - 2 * k), gust: gustAt(tick), x: -x / r, z: -z / r };
}

/** Push of the gale on the copter in one tick (px/tick²). */
export function galePush(island: Island, x: number, z: number, tick: number): [number, number, number] {
  const past = Math.hypot(x, z) - island.playRadius;
  if (past <= 0) return [0, 0, 0];
  const g = galeAt(island, x, z, tick);
  const t = tick / 30;
  const back = past * GALE.push * (1 + (GALE.swing * (g.gust - GUST_MEAN)) / (1 - GUST_MEAN));
  // Turbulence comes in as the wind does: none right at the edge.
  const rough = min(1, past / GALE.full) * (0.4 + 0.6 * g.gust);
  const side = GALE.sideways * rough * (0.6 * sin(t * 3.1) + 0.4 * sin(t * 5.3 + 1));
  const up = GALE.updraft * rough * (0.6 * sin(t * 3.7 + 2) + 0.4 * sin(t * 6.1));
  return [g.x * back - g.z * side, up, g.z * back + g.x * side];
}
