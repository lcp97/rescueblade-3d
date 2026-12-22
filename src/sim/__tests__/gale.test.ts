import { describe, expect, test } from 'vitest';
import { dance } from '../../render/gale';
import { NO_CONTROLS } from '../copter';
import { Game } from '../game';
import { GALE, galeAt, galePush, GUST_MEAN, gustAt } from '../gale';
import { LEVEL1 } from '../level';

const game = () => {
  const g = new Game(LEVEL1);
  g.start();
  return g;
};

describe('the gale at the end of the map', () => {
  test('gusts come and go, and average what the push is balanced on', () => {
    let sum = 0;
    let peaks = 0;
    let prev = 0;
    const n = 30 * 600;
    for (let i = 0; i < n; i++) {
      const v = gustAt(i);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (v > 0.45 && prev <= 0.45) peaks++;
      prev = v;
      sum += v;
    }
    expect(sum / n).toBeCloseTo(GUST_MEAN, 1);
    // One every two to six seconds or so.
    expect(peaks).toBeGreaterThan(100);
    expect(peaks).toBeLessThan(300);
  });

  test('it only pushes past the edge, back towards the island', () => {
    const { island } = game();
    const r = island.playRadius;
    expect(galePush(island, r - 1, 0, 50)).toEqual([0, 0, 0]);
    expect(galeAt(island, r + GALE.from, 0, 50).strength).toBe(0);
    expect(galeAt(island, r + GALE.full, 0, 50).strength).toBe(1);
    for (let tick = 0; tick < 300; tick++) expect(galePush(island, 0, r + 100, tick)[2]).toBeLessThan(0);
  });

  test('a copter flying into it is thrown to and fro, around where a steady wind would stop it', () => {
    const g = game();
    const past: number[] = [];
    for (let i = 0; i < 4000; i++) {
      g.copter.y = 200;
      g.copter.fuel = 100;
      g.step({ ...NO_CONTROLS, pitch: 1 });
      if (i > 1000) past.push(Math.hypot(g.copter.x, g.copter.z) - g.island.playRadius);
    }
    const mean = past.reduce((a, b) => a + b, 0) / past.length;
    expect(mean).toBeGreaterThan(100);
    expect(mean).toBeLessThan(122);
    expect(Math.max(...past) - Math.min(...past)).toBeGreaterThan(40);
  });

  test('the copter is drawn dancing in it, and steady out of it', () => {
    const calm = dance({ strength: 0, gust: 1, x: 1, z: 0 }, 0.4, 3);
    for (const v of Object.values(calm)) expect(v).toBeCloseTo(0, 10);
    let most = 0;
    for (let t = 0; t < 20; t += 0.05) {
      const d = dance({ strength: 1, gust: 1, x: 1, z: 0 }, 0.4, t);
      most = Math.max(most, Math.abs(d.roll));
      for (const v of Object.values(d)) expect(Math.abs(v)).toBeLessThan(32);
    }
    expect(most).toBeGreaterThan(10);
  });
});
