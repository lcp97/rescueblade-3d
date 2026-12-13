import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { COPTER } from '../constants';
import { Controls, NO_CONTROLS } from '../copter';
import { Game, GameEvent } from '../game';
import { SCENERY_FOOTPRINT } from '../island';
import { LEVEL1, LEVEL1_MAP_TEXT, parseMap, stripPosition } from '../level';

const clamp = (v: number, lim = 1) => Math.max(-lim, Math.min(lim, v));

function run(game: Game, ticks: number, input: Controls | ((g: Game) => Controls)): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) all.push(...game.step(typeof input === 'function' ? input(game) : input));
  return all;
}

/** Small autopilot: flies to (x, z) at altitude y using only the player's controls. */
function autopilot(game: Game, x: number, z: number, y: number, maxSpeed = 7): Controls {
  const c = game.copter;
  const dvx = clamp((x - c.x) * 0.04, maxSpeed) - c.vx;
  const dvz = clamp((z - c.z) * 0.04, maxSpeed) - c.vz;
  const fx = Math.cos(c.heading);
  const fz = Math.sin(c.heading);
  return {
    pitch: clamp((dvx * fx + dvz * fz) * 0.6),
    roll: clamp((-dvx * fz + dvz * fx) * 0.6),
    yaw: 0,
    lift: clamp((y - c.y) * 0.08 - c.vy * 0.6),
    brake: false,
  };
}

/** Climbs to a safe cruise altitude, flies over (x, z), then settles at altitude y. */
function flyTo(game: Game, x: number, z: number, y: number, ticks = 900): GameEvent[] {
  const events: GameEvent[] = [];
  const c = game.copter;
  const cruise = 220;
  for (let i = 0; i < 120 && c.y < cruise - 10; i++) {
    events.push(...game.step(autopilot(game, c.x, c.z, cruise)));
  }
  for (let i = 0; i < ticks; i++) {
    const far = Math.hypot(c.x - x, c.z - z) > 30;
    events.push(...game.step(autopilot(game, x, z, far ? cruise : y)));
    if (!far && Math.abs(c.y - y) < 6 && Math.hypot(c.vx, c.vz) < 0.5) break;
  }
  return events;
}

describe('level data', () => {
  test('embedded map matches the original file in public/levels', () => {
    const file = readFileSync(new URL('../../../public/levels/rb-level1.txt', import.meta.url), 'utf8');
    expect(parseMap(file)).toEqual(parseMap(LEVEL1_MAP_TEXT));
  });

  test('parses the original Level 1 map', () => {
    expect(LEVEL1.map.types).toHaveLength(34);
    expect(LEVEL1.map.types[16]).toBe(4);
    expect(() => parseMap('1,2\n1\n1,2')).toThrow();
  });

  test('buoys keep their original strip positions', () => {
    const pos = LEVEL1.buoyStageX.map((x) => stripPosition(LEVEL1, x));
    // All three are over sea tiles (type 0) in the original strip.
    for (const p of pos) expect(LEVEL1.map.types[Math.floor(p)]).toBe(0);
  });
});

describe('island', () => {
  const game = new Game(LEVEL1);
  const island = game.island;

  test('has the three helipads of Level 1 and the base in the middle tile', () => {
    expect(island.helipads.map((p) => p.tile)).toEqual([3, 16, 23]);
    expect(island.helipads.filter((p) => p.isBase).map((p) => p.tile)).toEqual([16]);
  });

  test('pads are dry land and buoys float in deep water', () => {
    for (const p of island.helipads) expect(island.surfaceAt(p.x, p.z).type).toBe(4);
    for (const b of island.buoys) expect(island.surfaceAt(b.x, b.z).type).toBe(0);
  });

  test('scenery models never intersect each other, pads, buildings or the pier', () => {
    const items = island.scenery;
    const big = items.filter((s) => s.kind !== 'grass' && s.kind !== 'flower');
    expect(big.filter((s) => s.kind === 'umbrella').length).toBeGreaterThan(2);
    const r = (s: (typeof items)[number]) => SCENERY_FOOTPRINT[s.kind] * s.scale;
    for (const s of items) {
      for (const b of big) {
        if (b === s) continue;
        expect(Math.hypot(s.x - b.x, s.z - b.z)).toBeGreaterThanOrEqual(r(s) + r(b) - 1e-6);
      }
      for (const p of island.helipads) expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThan(p.radius);
      for (const o of island.obstacles) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThan(Math.max(o.halfWidth, o.halfDepth));
    }
  });

  test('the copter starts parked on the base pad', () => {
    const c = game.copter;
    expect(island.surfaceAt(c.x, c.z).pad).toBe(island.helipads.findIndex((p) => p.isBase));
    expect(c.y - COPTER.skidOffset).toBeCloseTo(island.start.y);
  });
});

describe('flight (Copter.ls coefficients)', () => {
  test('nothing moves during the briefing', () => {
    const g = new Game(LEVEL1);
    const y = g.copter.y;
    run(g, 30, { ...NO_CONTROLS, lift: 1 });
    expect(g.copter.y).toBe(y);
  });

  test('parked on the pad the copter stays put without damage', () => {
    const g = new Game(LEVEL1);
    g.start();
    run(g, 120, NO_CONTROLS);
    expect(g.copter.damage).toBe(0);
    expect(g.copter.contact).toBe('pad');
  });

  test('climb rate and top speed match the 1D original', () => {
    const g = new Game(LEVEL1);
    g.start();
    run(g, 60, { ...NO_CONTROLS, lift: 1 });
    // Terminal climb: (0.3 - 0.01) * 0.95 / (1 - 0.95) = 5.51 px per tick.
    expect(g.copter.vy).toBeGreaterThan(5.2);
    expect(g.copter.vy).toBeLessThan(5.6);
    run(g, 200, { ...NO_CONTROLS, pitch: 1 });
    // Terminal forward speed: 0.95 * sin(30) * 0.95 / 0.05 = 9.03 px per tick.
    expect(Math.hypot(g.copter.vx, g.copter.vz)).toBeCloseTo(9.03, 1);
  });

  test('fuel burns at throttle * 0.05 per tick in the air', () => {
    const g = new Game(LEVEL1);
    g.start();
    run(g, 100, { ...NO_CONTROLS, lift: 1 });
    expect(g.copter.fuel).toBeCloseTo(100 - 100 * 0.95 * 0.05, 5);
  });

  test('dropping onto land at speed is a hard landing', () => {
    const g = new Game(LEVEL1);
    g.start();
    // Fly inland over flat ground, then cut the lift and fall.
    const hq = g.island.obstacles[0];
    flyTo(g, hq.x, hq.z, hq.top + 120);
    const events = run(g, 120, { ...NO_CONTROLS, lift: -1 });
    expect(events.some((e) => e.type === 'hit')).toBe(true);
    expect(g.copter.damage).toBeGreaterThan(0);
  });

  test('touching the sea adds 1% damage per tick, and 1.5 s in the water wrecks the copter', () => {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.island.buoys[0];
    flyTo(g, b.x + 80, b.z, 60);
    const c = g.copter;
    // Hover just low enough for the skids to dip in the water.
    let firstWet = -1;
    let events: GameEvent[] = [];
    for (let i = 0; i < 200 && g.mission === 'running'; i++) {
      events = g.step({ ...NO_CONTROLS, lift: (8 - c.y) * 0.1 - c.vy * 0.5 });
      if (c.contact === 'sea' && firstWet < 0) firstWet = i;
    }
    expect(firstWet).toBeGreaterThanOrEqual(0);
    expect(g.mission).toBe('failed');
    expect(g.failReason).toBe('water');
    expect(events).toContainEqual({ type: 'failed', reason: 'water' });
  });

  test('a brief splash is survivable', () => {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.island.buoys[0];
    flyTo(g, b.x + 80, b.z, 40);
    const c = g.copter;
    let wet = 0;
    for (let i = 0; i < 60; i++) {
      g.step({ ...NO_CONTROLS, lift: i < 25 ? (14 - c.y) * 0.2 - c.vy * 0.5 : 1 });
      if (c.contact === 'sea') wet++;
    }
    expect(wet).toBeGreaterThan(0);
    expect(wet).toBeLessThan(45);
    expect(g.mission).toBe('running');
  });

  test('diving into the sea wrecks the copter at once', () => {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.island.buoys[0];
    flyTo(g, b.x + 80, b.z, 120);
    let ticks = 0;
    while (g.mission === 'running' && ticks < 200) {
      g.step({ ...NO_CONTROLS, lift: -1, pitch: 0 });
      ticks++;
    }
    expect(g.failReason).toBe('water');
    expect(g.copter.waterTicks).toBeLessThan(45);
  });
});

describe('mission 1', () => {
  test('hovering over a buoy rings its bell for 100 points', () => {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.buoys[0];
    const events = flyTo(g, b.x, b.z, 110);
    events.push(...run(g, 300, (gg) => autopilot(gg, b.x, b.z, 110)));
    expect(events.some((e) => e.type === 'bell')).toBe(true);
    expect(b.rung).toBe(true);
    expect(g.score).toBe(100);
  });

  test('can be won: all buoys, both outer pads, then back to base', () => {
    const g = new Game(LEVEL1);
    g.start();
    const events: GameEvent[] = [];
    const land = (pad: { x: number; z: number; top: number }) => {
      events.push(...flyTo(g, pad.x, pad.z, pad.top + 60));
      for (let i = 0; i < 300 && g.copter.contact !== 'pad'; i++) {
        events.push(...g.step(autopilot(g, pad.x, pad.z, pad.top + COPTER.skidOffset - 4)));
      }
      events.push(...run(g, 30, NO_CONTROLS));
    };
    for (const b of g.buoys) {
      events.push(...flyTo(g, b.x, b.z, 110));
      for (let i = 0; i < 300 && !b.rung; i++) events.push(...g.step(autopilot(g, b.x, b.z, 110)));
    }
    const [padA, base, padB] = g.island.helipads;
    land(padA);
    land(padB);
    land(base);

    expect(g.copter.damage).toBeLessThan(20);
    expect(g.mission).toBe('complete');
    const done = events.find((e) => e.type === 'complete');
    expect(done).toBeDefined();
    // 3 buoys + 2 pads = 500, plus what is left of the 2200 time bonus.
    expect(g.score).toBeGreaterThanOrEqual(500);
    expect(g.score).toBe(500 + (done as { bonus: number }).bonus);
  });

  test('running out of fuel fails the mission', () => {
    const g = new Game(LEVEL1);
    g.start();
    g.copter.fuel = 0.5;
    const events = run(g, 30, { ...NO_CONTROLS, lift: 1 });
    expect(g.mission).toBe('failed');
    expect(events).toContainEqual({ type: 'failed', reason: 'fuel' });
  });
});

describe('buoy collisions', () => {
  /** Puts the copter level with a buoy's float, `gap` px away, moving at it at `speed`. */
  function setup(speed: number, gap = 45) {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.buoys[1];
    const c = g.copter;
    c.x = b.x - gap;
    c.z = b.z;
    c.y = 40;
    c.vx = speed;
    c.vy = c.vz = 0;
    c.heading = 0;
    return { g, b, c };
  }

  test('the copter cannot fly through a buoy', () => {
    const { g, b, c } = setup(6);
    run(g, 40, { ...NO_CONTROLS, lift: 0.05 });
    expect(c.x).toBeLessThan(b.x);
    expect(c.vx).toBeLessThan(0.5);
  });

  test('a bump pushes the buoy, rocks it, and it swings back to its mooring', () => {
    const { g, b } = setup(5);
    const events: GameEvent[] = [];
    let maxSway = 0;
    for (let i = 0; i < 20; i++) {
      events.push(...g.step({ ...NO_CONTROLS, lift: 0.05 }));
      maxSway = Math.max(maxSway, Math.abs(b.sway));
    }
    expect(events.some((e) => e.type === 'buoyBump')).toBe(true);
    expect(b.x).toBeGreaterThan(b.anchorX + 2);
    expect(maxSway).toBeGreaterThan(5);
    expect(maxSway).toBeLessThanOrEqual(40);
    g.copter.x -= 300;
    run(g, 900, NO_CONTROLS);
    expect(Math.hypot(b.x - b.anchorX, b.z - b.anchorZ)).toBeLessThan(1);
  });

  test('a hard bump damages the copter, a gentle one does not', () => {
    const soft = setup(1.5);
    run(soft.g, 40, { ...NO_CONTROLS, lift: 0.05 });
    const hard = setup(8);
    const events = run(hard.g, 40, { ...NO_CONTROLS, lift: 0.05 });
    expect(hard.c.damage).toBeGreaterThan(soft.c.damage + 5);
    expect(events.some((e) => e.type === 'hit')).toBe(true);
  });

  test('the copter can sit on top of a buoy', () => {
    const g = new Game(LEVEL1);
    g.start();
    const b = g.buoys[0];
    const c = g.copter;
    c.x = b.x;
    c.z = b.z;
    c.y = 90;
    c.vx = c.vy = c.vz = 0;
    run(g, 60, { ...NO_CONTROLS, lift: -0.2 });
    expect(c.contact).not.toBe('sea');
    expect(c.y).toBeGreaterThan(40);
  });
});
