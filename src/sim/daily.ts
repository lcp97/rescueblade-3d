import { rng } from './island';
import { LEVELS, LevelDef } from './level';

/**
 * Remake: the challenge of the day. The date draws a mission, the wind and
 * what goes wrong, so everybody flies the very same mission that day and can
 * compare results. No server: the result is a line of text to paste in a chat.
 */
export interface Daily {
  /** Local date, YYYY-MM-DD. */
  date: string;
  level: LevelDef;
  seed: number;
  windScale: number;
  windAngle: number;
}

/** The nine levels in a shuffled order, a new one every nine days, so none comes back too soon. */
export function dailyFor(date: string): Daily {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const n = LEVELS.length;
  const round = Math.floor(day / n);
  const order = LEVELS.map((_, i) => i);
  const shuffle = rng(round * 7919 + 17);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(shuffle() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rand = rng(day * 104729 + 5);
  return {
    date,
    level: LEVELS[order[((day % n) + n) % n]],
    seed: Math.floor(rand() * 2 ** 31),
    windScale: 0.8 + rand() * 1.4,
    windAngle: rand() * Math.PI * 2,
  };
}

/** Today by the player's own clock. */
export function today(now = new Date()): string {
  const two = (v: number) => String(v).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export interface DailyResult {
  score: number;
  ticks: number;
  damage: number;
  medal: 'gold' | 'silver' | 'bronze';
  /** Bonus goals reached, one bit each. */
  goals: number;
  tries: number;
}

/** The better of two results of the same day: by points. */
export function betterOf(a: DailyResult | undefined, b: DailyResult): DailyResult {
  const tries = (a?.tries ?? 0) + 1;
  return a && a.score >= b.score ? { ...a, tries } : { ...b, tries };
}

const MEDAL = { gold: '🥇', silver: '🥈', bronze: '🥉' } as const;

/** The line to paste in a chat. */
export function shareText(d: Daily, r: DailyResult, url: string): string {
  const s = Math.floor(r.ticks / 30);
  const stars = [0, 1, 2].map((i) => (r.goals & (1 << i) ? '⭐' : '▫️')).join('');
  const [y, m, day] = d.date.split('-');
  return [
    `RescueBlade 3D, daily challenge ${day}/${m}/${y}`,
    `${d.level.name}: ${MEDAL[r.medal]} ${r.score.toLocaleString('en-US')} points`,
    `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}  💥 ${Math.round(r.damage)}%  ${stars}`,
    url,
  ].join('\n');
}
