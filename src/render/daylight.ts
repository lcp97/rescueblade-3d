import * as THREE from 'three';
import type { LevelDef } from '../sim/level';

/**
 * Where the sun stands and what its light is like: every level under an open
 * sky has an hour of its own. The sky's colours for each hour are in sky.ts.
 */

export type Hour = 'day' | 'morning' | 'afternoon' | 'sunset' | 'winter' | 'overcast' | 'clear';

const HOURS: Record<string, Hour> = {
  rb2: 'afternoon',
  rb3: 'sunset',
  rb7: 'winter',
  rb8: 'overcast',
  b3: 'afternoon',
  c1: 'morning',
  calls: 'morning',
  duty: 'clear',
};

export interface Daylight {
  /** Towards the sun: degrees round the map (0 east, 90 south) and above the horizon. */
  turn: number;
  up: number;
  color: number;
  /** Light of the open sky, from above and thrown back by the ground. */
  sky: number;
  ground: number;
  /** Strength of the sun and of the sky, 1 at noon. */
  sun: number;
  hemi: number;
}

const LIGHT: Record<Hour, Daylight> = {
  day: { turn: 31, up: 57, color: 0xfff3d6, sky: 0xdff4ff, ground: 0x5c8a4a, sun: 1, hemi: 1 },
  clear: { turn: 31, up: 50, color: 0xfff1d0, sky: 0xdff4ff, ground: 0x5c8a4a, sun: 1, hemi: 1 },
  morning: { turn: -28, up: 32, color: 0xffecc4, sky: 0xdcecff, ground: 0x5f8658, sun: 1, hemi: 0.94 },
  afternoon: { turn: 148, up: 27, color: 0xffdca0, sky: 0xe2e6f2, ground: 0x7a7c48, sun: 1.05, hemi: 0.86 },
  sunset: { turn: 200, up: 13, color: 0xffa660, sky: 0xcbb4d6, ground: 0x6e5648, sun: 1.1, hemi: 0.72 },
  winter: { turn: 20, up: 20, color: 0xffe2cc, sky: 0xd6e2ff, ground: 0x8794b4, sun: 0.95, hemi: 0.95 },
  overcast: { turn: 31, up: 57, color: 0xeef0ee, sky: 0xdde5ea, ground: 0x5e7a58, sun: 0.55, hemi: 1.12 },
};

/** The hour of a level, or null where the weather sets the light (see storm.ts). */
export function hourOf(level: LevelDef): Hour | null {
  if (level.storm || level.night || level.volcano || level.underwater || level.script === 'tornado') return null;
  return HOURS[level.id] ?? 'day';
}

export const lightOf = (level: LevelDef): Daylight => LIGHT[hourOf(level) ?? 'day'];

/** Towards the sun, length 1. Shared: shaders and lights all read this one. */
export const SUN = new THREE.Vector3();

/** Moves the sun to where it stands in a level. */
export function setSun(level: LevelDef): void {
  const { turn, up } = lightOf(level);
  const t = THREE.MathUtils.degToRad(turn);
  const u = THREE.MathUtils.degToRad(up);
  SUN.set(Math.cos(t) * Math.cos(u), Math.sin(u), Math.sin(t) * Math.cos(u));
}
SUN.set(500, 900, 300).normalize();
