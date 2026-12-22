import { describe, expect, test } from 'vitest';
import { Governor, Verdict } from '../governor';

/**
 * Plays for some seconds on a screen of `hz`, when drawing the full size takes
 * `pixels` ms of work that shrinks with the size and `fixed` ms that does not.
 */
function play(g: Governor, seconds: number, o: { hz?: number; pixels: number; fixed?: number }): Verdict[] {
  const out: Verdict[] = [];
  const beat = 1000 / (o.hz ?? 60);
  for (let t = 0; t < seconds; ) {
    const cost = o.pixels * g.scale ** 2 + (o.fixed ?? 0);
    // Frames are shown on the beat of the screen, late ones on the next.
    const dt = (Math.ceil(cost / beat - 1e-9) * beat) / 1000 || beat / 1000;
    const v = g.frame(dt);
    if (v) out.push(v);
    t += dt;
  }
  return out;
}

const fresh = (floor = 0.5, scale = 1) => {
  const g = new Governor();
  g.reset(floor, scale);
  return g;
};

describe('Governor', () => {
  test('leaves a game that keeps pace alone', () => {
    const g = fresh();
    expect(play(g, 60, { pixels: 10 })).toEqual([]);
    expect(g.scale).toBe(1);
  });

  test('shrinks the drawing until it holds 60 frames per second', () => {
    const g = fresh();
    play(g, 5, { pixels: 26 });
    expect(26 * g.scale ** 2).toBeLessThan(1000 / 60);
    expect(g.scale).toBeGreaterThan(0.6);
  });

  test('grows back when the load goes, and stops trying what does not hold', () => {
    const g = fresh();
    play(g, 5, { pixels: 26 });
    play(g, 60, { pixels: 10 });
    expect(g.scale).toBe(1);
    const h = fresh();
    play(h, 20, { pixels: 26 });
    // Tries become rare: at most a couple of changes a minute after a while.
    play(h, 120, { pixels: 26 });
    expect(play(h, 60, { pixels: 26 }).length).toBeLessThanOrEqual(3);
  });

  test('a single hiccup changes nothing', () => {
    const g = fresh();
    for (let i = 0; i < 600; i++) expect(g.frame(i % 100 === 50 ? 0.25 : 1 / 60)).toBeNull();
  });

  test('asks for simpler graphics when the smallest drawing is still slow', () => {
    const g = fresh(0.72);
    expect(play(g, 6, { pixels: 60 })).toContain('slow');
    expect(g.scale).toBe(0.72);
  });

  test('asks for simpler graphics at full size when the pixels are not to blame', () => {
    const g = fresh();
    expect(play(g, 8, { pixels: 1, fixed: 48 })).toContain('slow');
    expect(g.scale).toBe(1);
  });

  test('accepts a system that runs at 30 on purpose, at full size', () => {
    const g = fresh();
    const said = play(g, 30, { hz: 30, pixels: 5 });
    expect(said).not.toContain('slow');
    expect(g.scale).toBe(1);
  });

  test('sees the power to spare on a fast screen', () => {
    const g = fresh(0.5, 0.6);
    play(g, 20, { hz: 120, pixels: 5 });
    expect(g.scale).toBe(1);
  });
});
