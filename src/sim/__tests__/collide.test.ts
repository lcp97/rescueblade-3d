import { describe, expect, test } from 'vitest';
import { COPTER, SLOPE } from '../constants';
import { Controls, NO_CONTROLS } from '../copter';
import { Game, GameEvent } from '../game';
import { LEVEL1 } from '../level';
import { solidsOf } from '../collide';

function run(game: Game, ticks: number, input: Controls): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) all.push(...game.step(input));
  return all;
}

function freshGame(): Game {
  const g = new Game(LEVEL1);
  g.windScale = 0;
  g.start();
  return g;
}

describe('copter against the world (remake)', () => {
  test('flying into a wall bounces off instead of jumping onto the roof', () => {
    const g = freshGame();
    const hq = g.island.obstacles.find((o) => o.kind === 'hq')!;
    const c = g.copter;
    const fx = Math.cos(hq.angle);
    const fz = Math.sin(hq.angle);
    c.x = hq.x + fx * (hq.halfWidth + 60);
    c.z = hq.z + fz * (hq.halfWidth + 60);
    c.y = hq.base + 40;
    c.heading = hq.angle + Math.PI;
    c.vx = -fx * 5;
    c.vz = -fz * 5;
    c.vy = 0;
    let maxY = c.y;
    const events: GameEvent[] = [];
    for (let i = 0; i < 40; i++) {
      events.push(...g.step({ ...NO_CONTROLS, lift: 0.04 }));
      maxY = Math.max(maxY, c.y);
    }
    expect(maxY).toBeLessThan(hq.top);
    expect(events.some((e) => e.type === 'hit')).toBe(true);
    expect(c.damage).toBeGreaterThan(0);
    expect(c.damage).toBeLessThan(60);
    // Pushed back out: the centre stays outside the building.
    const dx = c.x - hq.x;
    const dz = c.z - hq.z;
    const along = dx * fx + dz * fz;
    expect(along).toBeGreaterThan(hq.halfWidth);
  });

  test('landing from above on a roof still works', () => {
    const g = freshGame();
    const hq = g.island.obstacles.find((o) => o.kind === 'hq')!;
    const c = g.copter;
    c.x = hq.x;
    c.z = hq.z;
    c.y = hq.top + COPTER.skidOffset + 20;
    c.vx = c.vz = c.vy = 0;
    run(g, 90, { ...NO_CONTROLS, lift: -0.5 });
    expect(c.contact).toBe('ground');
    expect(c.y - COPTER.skidOffset).toBeCloseTo(hq.top, 0);
    expect(c.damage).toBe(0);
  });

  test('a palm trunk stops the copter and the rotor shreds the fronds', () => {
    const g = freshGame();
    const palm = g.island.scenery.find((s) => s.kind === 'palm')!;
    const c = g.copter;
    // Fly along +x at the height of the crown, towards the palm.
    c.heading = 0;
    c.x = palm.x - 120;
    c.z = palm.z;
    c.y = palm.y + 45;
    c.vx = 4;
    c.vz = c.vy = 0;
    const events = run(g, 60, { ...NO_CONTROLS, lift: 0.02 });
    expect(events.some((e) => e.type === 'leaves' || e.type === 'rotorStrike')).toBe(true);
    expect(c.damage).toBeGreaterThan(0);
  });

  test('every tree and palm has a solid trunk', () => {
    const g = freshGame();
    const trees = g.island.scenery.filter((s) => s.kind === 'palm' || s.kind === 'tree').length;
    const hard = solidsOf(g.island).solids.filter((s) => !s.soft).length;
    expect(hard).toBeGreaterThanOrEqual(trees);
  });

  test('the copter sits on a gentle slope, tilted with it', () => {
    const g = freshGame();
    const isl = g.island;
    // A spot on land with a slope between 8 and 18 degrees and nothing around.
    let spot: { x: number; z: number } | null = null;
    for (let i = 0; i < 20000 && !spot; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = (i % 97) / 97 * isl.radius;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isl.terrainHeight(x, z) < 15) continue;
      if (isl.scenery.some((s) => s.kind !== 'grass' && s.kind !== 'flower' && Math.hypot(s.x - x, s.z - z) < 80)) continue;
      if (isl.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 150)) continue;
      const gx = (isl.terrainHeight(x + 20, z) - isl.terrainHeight(x - 20, z)) / 40;
      const deg = (Math.atan(Math.abs(gx)) * 180) / Math.PI;
      const gz = (isl.terrainHeight(x, z + 20) - isl.terrainHeight(x, z - 20)) / 40;
      if (deg > 8 && deg < 16 && Math.abs(gz) < 0.05) spot = { x, z };
    }
    expect(spot).not.toBeNull();
    const c = g.copter;
    c.x = spot!.x;
    c.z = spot!.z;
    c.heading = Math.PI / 2; // the slope runs along x: sideways to the copter
    c.y = isl.terrainHeight(c.x, c.z) + COPTER.skidOffset + 25;
    c.vx = c.vy = c.vz = 0;
    run(g, 120, { ...NO_CONTROLS, lift: -0.4 });
    expect(c.contact).toBe('ground');
    expect(Math.abs(c.roll)).toBeGreaterThan(5);
    expect(c.sliding).toBe(false);
    expect(c.damage).toBe(0);
  });

  test('a copter set down across a cliff tips over', () => {
    const g = freshGame();
    const c = g.copter;
    const isl = g.island;
    let spot: { x: number; z: number; dir: number } | null = null;
    for (let i = 0; i < 40000 && !spot; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = (i % 97) / 97 * isl.radius;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isl.terrainHeight(x, z) < 15) continue;
      const gx = (isl.terrainHeight(x + 11, z) - isl.terrainHeight(x - 11, z)) / 22;
      const gz = (isl.terrainHeight(x, z + 11) - isl.terrainHeight(x, z - 11)) / 22;
      if ((Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI > SLOPE.rollover + 6) spot = { x, z, dir: Math.atan2(gz, gx) };
    }
    if (!spot) return; // no slope that steep on this island
    c.x = spot.x;
    c.z = spot.z;
    // The slope runs across the copter.
    c.heading = spot.dir + Math.PI / 2;
    c.y = isl.terrainHeight(c.x, c.z) + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    const events = run(g, 30, { ...NO_CONTROLS, lift: -1 });
    expect(c.rolledOver).toBe(true);
    expect(events.some((e) => e.type === 'rolledOver')).toBe(true);
  });
});
