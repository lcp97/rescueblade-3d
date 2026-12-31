import type { LevelDef } from '../sim/level';

/**
 * Remake: what a place sounds like. Loops made by scripts/make-ambience.py,
 * each louder or softer with where the listener is.
 */
export const PLACES = ['sea', 'rain', 'birds', 'night', 'cold', 'lava', 'deep'] as const;
export type Place = (typeof PLACES)[number];
export type Mix = Partial<Record<Place, number>>;

/** Length of one round, in seconds: LOOP in the script. The file goes on for a little longer. */
export const AMBIENCE_LOOP = 18;

export interface Spot {
  /** Height of the listener over the ground or the sea, px. */
  height: number;
  /** Share of sea around him, 0 to 1. */
  sea: number;
}

/** How loud each loop is, 0 to 1. Only those that belong to the level are named. */
export function mixOf(level: Pick<LevelDef, 'theme' | 'night' | 'storm' | 'volcano' | 'underwater' | 'script' | 'sea'>, { height, sea }: Spot): Mix {
  if (level.underwater) return { deep: 1 };
  // Low over the beach the surf is loudest; high up only a murmur is left of anything.
  const near = 1 / (1 + Math.max(0, height - 40) / 170);
  const shore = Math.min(1, sea * 1.6) * (0.35 + 0.65 * near);
  const land = (1 - sea) * near;
  const mix: Mix = { sea: shore * (level.storm ? 1.5 : level.sea ? 0.8 : 1) };
  if (level.storm) mix.rain = 0.9;
  else if (level.theme === 'snow' || level.sea) mix.cold = 0.45 + 0.4 * (1 - near);
  else if (level.theme === 'volcanic' || level.volcano) mix.lava = 0.35 + 0.65 * land;
  else if (level.night) mix.night = land;
  // Nobody sings with a tornado about, and little grows round a power plant.
  else if (level.script !== 'tornado' && level.theme !== 'industrial') mix.birds = land;
  return mix;
}
