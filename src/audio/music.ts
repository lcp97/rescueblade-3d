import type { LevelDef } from '../sim/level';

/** A piece of music that goes round (made by @AlessandroBerrone for rescueblade-recomp). */
export interface Track {
  /** File in public/music. */
  name: string;
  /** Length of one round, in seconds; the file goes on a little past it. */
  loop: number;
}

/** Bars x beats a bar, at a tempo in beats a minute. */
const track = (name: string, bars: number, beats: number, tempo: number): Track => ({ name, loop: (bars * beats * 60) / tempo });

export const MENU_TRACK = track('menu-theme', 30, 4, 120);
const HELIPADS = track('helipads', 40, 4, 100);
const CABLE_GUY = track('cable-guy', 40, 4, 116);

/** One piece per level, after what happens in it. */
const TRACKS: Record<string, Track> = {
  rb1: HELIPADS,
  rb2: CABLE_GUY,
  rb3: track('palm-fires', 40, 4, 126),
  rb4: track('oil-rig', 44, 4, 126),
  rb5: track('storm-force', 80, 3, 156),
  rb6: track('meltdown', 48, 4, 138),
  rb7: track('ice-station', 48, 4, 126),
  rb8: track('sub-zero', 40, 4, 112),
  rb9: track('volcano', 56, 4, 152),
  b1: track('tornado', 80, 3, 176),
  b2: track('aliens', 44, 4, 112),
  b3: track('monsters', 44, 4, 120),
  b4: track('sunken-treasure', 36, 4, 92),
  c1: CABLE_GUY,
};
TRACKS.calls = TRACKS.rb4;
TRACKS.duty = CABLE_GUY;

export function trackOf(level: Pick<LevelDef, 'id'>): Track {
  return TRACKS[level.id] ?? HELIPADS;
}
