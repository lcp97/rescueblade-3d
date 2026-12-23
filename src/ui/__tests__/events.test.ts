import { expect, test } from 'vitest';
import type { Sound } from '../../audio/audio';
import { Game } from '../../sim/game';
import { DAY1, DAY2 } from '../../sim/missions';
import type { Hud } from '../hud';
import { missionEvent, missionLoops } from '../events';

/** The names of the sounds of the start and of a few seconds of flight; no channel is ever busy. */
function heard(level: typeof DAY1): string[] {
  const game = new Game(level, 0, 'mission');
  const names: string[] = [];
  const sound = { play: (name: string) => names.push(name) } as unknown as Sound;
  missionEvent({ type: 'start' }, { game, hud: {} as Hud, sound, knock: () => {} });
  for (let i = 0; i < 100; i++) missionLoops(game, sound);
  return names;
}

test('the cable guy regrets the tornado once, and the wind goes on', () => {
  const names = heard(DAY1);
  expect(names.filter((n) => n === 'bad-idea')).toHaveLength(1);
  expect(names.filter((n) => n === 'storm-wind')).toHaveLength(100);
});

test('he does not say it on the other days', () => {
  expect(heard(DAY2)).not.toContain('bad-idea');
});
