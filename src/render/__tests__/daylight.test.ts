import { describe, expect, test } from 'vitest';
import { MISSIONS } from '../../sim/missions';
import { hourOf, setSun, SUN } from '../daylight';

describe('the hour of a level', () => {
  test('weather and night keep their own light', () => {
    for (const m of MISSIONS) if (m.night || m.storm || m.volcano || m.underwater) expect(hourOf(m)).toBeNull();
    expect(hourOf(MISSIONS.find((m) => m.id === 'rb3')!)).toBe('sunset');
  });

  test('the sun is always up, with a direction of length 1', () => {
    for (const m of MISSIONS) {
      setSun(m);
      expect(SUN.length()).toBeCloseTo(1);
      expect(SUN.y).toBeGreaterThan(0.2);
    }
  });
});
