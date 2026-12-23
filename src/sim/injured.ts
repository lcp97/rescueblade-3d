import type { Game } from './game';
import { rng } from './island';

/**
 * Remake: some of the people waiting are hurt and get worse as time goes by.
 * Home in time they are worth a bonus, the more the sooner. Once their time is
 * up they faint: they can still be saved, but it takes the winch man longer to
 * strap them in and the bonus is gone.
 */
export const INJURED = {
  /** Time the first one has, in ticks, and how much more each of the others. */
  first: 150 * 30,
  more: 55 * 30,
  /** Points for one brought home in time: this much, plus this much times the share of time left. */
  points: 500,
  sooner: 1500,
  /** Times longer to strap in one who has fainted. */
  strap: 5,
  /** Share of a healthy survivor's running speed. */
  limp: 0.45,
} as const;

export interface Injury {
  /** Ticks left before he faints, out of `total`. */
  left: number;
  total: number;
}

/** Picks who is hurt on this flight. */
export function injure(g: Game, seed: number): void {
  const n = g.level.injured ?? 0;
  if (n === 0 || g.mode !== 'mission') return;
  const rand = rng(seed ^ 0x1a2b);
  const can = g.survivors.filter((s) => !s.buried && s.carrier === undefined);
  for (let i = 0; i < n && can.length; i++) {
    const s = can.splice(Math.floor(rand() * can.length), 1)[0];
    const total = INJURED.first + INJURED.more * i;
    s.injury = { left: total, total };
  }
}
