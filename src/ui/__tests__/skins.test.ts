import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hasLivery } from '../../render/liveries';
import { DEFAULT_SKIN, SKINS } from '../../sim/skins';
import { canWear, ownsSkin, sanitizeSkins, winSkin } from '../save';

describe('the workshop', () => {
  test('every skin has its paint and its picture', () => {
    for (const s of SKINS) {
      expect(hasLivery(s.id), s.id).toBe(true);
      expect(existsSync(new URL(`../../../public/skins/${s.id}.webp`, import.meta.url)), s.id).toBe(true);
    }
  });
});

describe('saved skins', () => {
  const nothing = { owned: [], equipped: DEFAULT_SKIN, fresh: [], all: false };

  test('nothing saved, or junk, gives the standard skin', () => {
    expect(sanitizeSkins(null)).toEqual(nothing);
    expect(sanitizeSkins({ owned: 'shark', equipped: 3, fresh: {}, all: 'yes' })).toEqual(nothing);
  });

  test('unknown skins, repeats and skins not owned are dropped', () => {
    expect(sanitizeSkins({ owned: ['shark', 'nope', 'shark', DEFAULT_SKIN], equipped: 'gold', fresh: ['gold', 'shark'] })).toEqual({ owned: ['shark'], equipped: DEFAULT_SKIN, fresh: ['shark'], all: false });
  });

  test('with every skin unlocked any can be worn, but none is owned', () => {
    const save = sanitizeSkins({ equipped: 'gold', all: true });
    expect(save.equipped).toBe('gold');
    expect(canWear(save, 'shark')).toBe(true);
    expect(ownsSkin(save, 'shark')).toBe(false);
    expect(sanitizeSkins({ ...save, all: false }).equipped).toBe(DEFAULT_SKIN);
  });

  test('a skin is new once: winning it again changes nothing', () => {
    const save = sanitizeSkins(null);
    expect(winSkin(save, 'shark')).toBe(true);
    expect(winSkin(save, 'shark')).toBe(false);
    expect(winSkin(save, DEFAULT_SKIN)).toBe(false);
    expect(save.owned).toEqual(['shark']);
    expect(save.fresh).toEqual(['shark']);
  });
});
