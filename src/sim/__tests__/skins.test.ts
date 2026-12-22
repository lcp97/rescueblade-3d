import { describe, expect, test } from 'vitest';
import { FEAT_TEXT, FEATS, FeatTracker } from '../feats';
import { Game, GameEvent } from '../game';
import { LEVEL1, LEVEL2, LEVEL5, LEVEL8, LEVEL9, LEVELS } from '../level';
import { CHEST_ODDS, CHEST_RARITIES, chestOdds, DEFAULT_SKIN, openChest, skinById, SKINS } from '../skins';

/** A repeatable stand-in for Math.random. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('the skins', () => {
  test('every skin is complete, with an id of its own', () => {
    expect(new Set(SKINS.map((s) => s.id)).size).toBe(SKINS.length);
    expect(new Set(SKINS.map((s) => s.name)).size).toBe(SKINS.length);
    for (const s of SKINS) {
      expect(s.id).toMatch(/^[a-z0-9]+$/);
      expect(s.text.trim()).not.toBe('');
    }
    expect(SKINS.filter((s) => s.rarity === 'standard').map((s) => s.id)).toEqual([DEFAULT_SKIN]);
  });

  test('every secret skin has a deed that earns it, and no other skin has', () => {
    expect(Object.keys(FEAT_TEXT).sort()).toEqual(SKINS.filter((s) => s.rarity === 'secret').map((s) => s.id).sort());
  });
});

describe('treasure chests', () => {
  test('the odds add up, and later levels have better ones', () => {
    for (const odds of CHEST_ODDS) expect(CHEST_RARITIES.reduce((sum, r) => sum + odds[r], 0)).toBe(100);
    expect(chestOdds(3)).toBe(CHEST_ODDS[0]);
    expect(chestOdds(4)).toBe(CHEST_ODDS[1]);
    expect(chestOdds(9)).toBe(CHEST_ODDS[2]);
    expect(chestOdds(9).legendary).toBeGreaterThan(chestOdds(1).legendary);
  });

  test('each rarity comes out about as often as its odds say, and secret skins never', () => {
    const rand = rng(7);
    const n = 20000;
    const seen = new Set<string>();
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const s = openChest(8, rand);
      seen.add(s.id);
      count[s.rarity] = (count[s.rarity] ?? 0) + 1;
    }
    for (const r of CHEST_RARITIES) expect((count[r] / n) * 100).toBeCloseTo(chestOdds(8)[r], -0.5);
    expect([...seen].sort()).toEqual(SKINS.filter((s) => s.rarity !== 'standard' && s.rarity !== 'secret').map((s) => s.id).sort());
  });

  test('the ends of the dice are safe', () => {
    expect(openChest(1, () => 0).rarity).toBe('common');
    expect(openChest(1, () => 1 - Number.EPSILON).rarity).toBe('legendary');
  });

  test('every level has a chest to win, within reach', () => {
    for (const level of LEVELS) {
      const g = new Game(level);
      const chests = g.island.pickups.filter((p) => p.kind === 'treasure');
      expect(chests.length + (level.gift ?? 0), `level ${level.number}`).toBeGreaterThan(0);
      for (const c of chests) {
        const ground = g.island.terrainHeight(c.x, c.z);
        if (c.floating) expect(ground, `level ${level.number}`).toBeLessThan(0);
        else expect(ground, `level ${level.number}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('secret skins', () => {
  const done = (level: typeof LEVEL1): Game => {
    const g = new Game(level);
    g.mission = 'complete';
    return g;
  };
  const slap = { type: 'whaleSlap' } as GameEvent;

  test('an ordinary mission earns none', () => {
    for (const level of LEVELS) {
      const g = done(level);
      g.stats.ticks = 30 * 60 * 20;
      g.stats.damageTaken = 5;
      expect(new FeatTracker().earned(g, 8)).toEqual([]);
    }
  });

  test('nor does a failed one, or free flight', () => {
    const g = done(LEVEL5);
    g.mission = 'failed';
    expect(new FeatTracker().earned(g, 9)).toEqual([]);
    const free = new Game(LEVEL5, 0, 'free');
    free.mission = 'complete';
    expect(new FeatTracker().earned(free, 9)).toEqual([]);
  });

  test('the storm against the clock', () => {
    const g = done(LEVEL5);
    g.stats.ticks = FEATS.stormTicks;
    expect(new FeatTracker().earned(g, 0)).toEqual(['thunder']);
    g.stats.ticks++;
    expect(new FeatTracker().earned(g, 0)).toEqual([]);
  });

  test('gulls caught, none hurt', () => {
    const g = done(LEVEL2);
    g.stats.gullsCaught = FEATS.gulls;
    expect(new FeatTracker().earned(g, 0)).toEqual(['seagull']);
    g.stats.gullsHit = 1;
    expect(new FeatTracker().earned(g, 0)).toEqual([]);
  });

  test('the whale, three times in one mission', () => {
    const g = new Game(LEVEL8);
    const feats = new FeatTracker();
    for (let i = 0; i < FEATS.slaps; i++) {
      g.mission = 'complete';
      expect(feats.earned(g, 0)).toEqual([]);
      g.mission = 'running';
      feats.watch(g, [slap]);
    }
    g.mission = 'complete';
    expect(feats.earned(g, 0)).toEqual(['orca']);
  });

  test('the volcano without a scratch, and nine gold medals', () => {
    const g = done(LEVEL9);
    g.stats.damageTaken = 0;
    expect(new FeatTracker().earned(g, 9)).toEqual(['blackout', 'gold']);
  });

  test('a landing with a dead engine: high enough, on a helipad, unhurt', () => {
    const glide = (height: number, pad: number, hurt: number): string[] => {
      const g = new Game(LEVEL2);
      g.mission = 'running';
      const feats = new FeatTracker();
      const c = g.copter;
      const before = c.damage;
      c.contact = 'none';
      c.y = c.groundY + 16 + height;
      c.fuel = 0;
      feats.watch(g, []);
      c.contact = 'ground';
      c.pad = pad;
      c.damage = before + hurt;
      feats.watch(g, []);
      g.mission = 'complete';
      return feats.earned(g, 0);
    };
    expect(glide(FEATS.glideFrom + 1, 0, 0)).toEqual(['phantom']);
    expect(glide(FEATS.glideFrom - 5, 0, 0)).toEqual([]);
    expect(glide(FEATS.glideFrom + 1, -1, 0)).toEqual([]);
    expect(glide(FEATS.glideFrom + 1, 0, 2)).toEqual([]);
  });

  test('all of them are in the catalogue', () => {
    for (const id of Object.keys(FEAT_TEXT)) expect(skinById(id)?.rarity).toBe('secret');
  });
});
