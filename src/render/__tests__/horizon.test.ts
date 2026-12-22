import { describe, expect, it } from 'vitest';
import { BANK_HEIGHT, BANK_WIDTH, cloudBanks, Coast, OUTLINE_SIZE, outlines } from '../horizon';

const COASTS: Coast[] = ['islands', 'capes', 'ice', 'volcanoes', 'port'];

describe('horizon', () => {
  it.each(COASTS)('%s: low land with open sea in between, the same every time', (coast) => {
    const a = outlines(coast, 3);
    expect(a.length).toBe(OUTLINE_SIZE * 4);
    let land = 0;
    let top = 0;
    for (let k = 0; k < OUTLINE_SIZE; k++) {
      const h = Math.max(a[k * 4], a[k * 4 + 1], a[k * 4 + 2]);
      expect(h).toBeGreaterThanOrEqual(0);
      if (h > 0.001) land++;
      top = Math.max(top, h);
    }
    expect(top).toBeGreaterThan(0.015);
    // The sky shader stops looking for land at 0.14.
    expect(top).toBeLessThan(0.135);
    expect(land / OUTLINE_SIZE).toBeGreaterThan(0.2);
    expect(land / OUTLINE_SIZE).toBeLessThan(1);
    expect(outlines(coast, 3)).toEqual(a);
    expect(outlines(coast, 4)).not.toEqual(a);
  });

  it('hills go on where the turn closes', () => {
    for (let seed = 1; seed <= 9; seed++) {
      const a = outlines('islands', seed);
      for (let layer = 0; layer < 3; layer++) expect(Math.abs(a[layer] - a[(OUTLINE_SIZE - 1) * 4 + layer])).toBeLessThan(0.004);
    }
  });

  it('clouds stand clear of the horizon and of the top of their picture', () => {
    const d = cloudBanks();
    const cover = (row: number) => {
      let n = 0;
      for (let x = 0; x < BANK_WIDTH; x++) if (d[(row * BANK_WIDTH + x) * 4 + 3] > 0) n++;
      return n / BANK_WIDTH;
    };
    expect(cover(0)).toBe(0);
    expect(cover(BANK_HEIGHT - 1)).toBe(0);
    expect(cover(Math.round(BANK_HEIGHT * 0.25))).toBeGreaterThan(0.2);
    expect(cover(Math.round(BANK_HEIGHT * 0.25))).toBeLessThan(0.9);
  });
});
