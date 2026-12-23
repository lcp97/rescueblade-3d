import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BERG_ENEMY, COMM_TOWER, COPTER, FIRE, FUEL_ROD, MISSILE, SNOW_SURVIVOR, SNOWBALL, VOLCANO_COPTER, VOLCANO_MISSILE, WARHEAD, WINCH } from '../constants';

const FIRE_MAX = FIRE.maxHeight;
import { Controls, NO_CONTROLS } from '../copter';
import { Game, GameEvent } from '../game';
import { hoseLanding } from '../hose';
import { SCENERY_FOOTPRINT } from '../island';
import { hookPoint } from '../winch';
import { LEVEL1, LEVEL1_MAP_TEXT, LEVEL2, LEVEL3, LEVEL4, LEVEL5, LEVEL6, LEVEL7, LEVEL8, LEVEL9, LEVELS, levelUnlocked, medalFor, parseMap, stripPosition } from '../level';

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
  }, 20_000);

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
    g.windScale = 0;
    g.start();
    run(g, 60, { ...NO_CONTROLS, lift: 1 });
    // Terminal climb: (0.3 - 0.01) * 0.95 / (1 - 0.95) = 5.51 px per tick.
    expect(g.copter.vy).toBeGreaterThan(5.2);
    expect(g.copter.vy).toBeLessThan(5.6);
    run(g, 200, { ...NO_CONTROLS, pitch: 1 });
    // Terminal forward speed: 0.95 * sin(30) * 0.95 / 0.05 = 9.03 px per tick.
    expect(Math.hypot(g.copter.vx, g.copter.vz)).toBeCloseTo(9.03, 1);
  });

  test('the wind at the end of the map turns the copter back', () => {
    const g = new Game(LEVEL1);
    g.start();
    let far = 0;
    for (let i = 0; i < 1200; i++) {
      g.copter.y = 200;
      g.copter.fuel = 100;
      run(g, 1, { ...NO_CONTROLS, pitch: 1 });
      far = Math.max(far, Math.hypot(g.copter.x, g.copter.z) - g.island.playRadius);
    }
    // The drawn sea reaches further than anyone can see from there (CAMERA_ROOM in world.ts).
    expect(far).toBeGreaterThan(100);
    expect(far).toBeLessThan(300);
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

  test('points from chests do not replace the bell buoys', () => {
    const g = new Game(LEVEL1);
    g.start();
    g.score = 2468; // two treasure chests
    const land = (pad: { x: number; z: number; top: number }) => {
      flyTo(g, pad.x, pad.z, pad.top + 60);
      for (let i = 0; i < 300 && g.copter.contact !== 'pad'; i++) {
        g.step(autopilot(g, pad.x, pad.z, pad.top + COPTER.skidOffset - 4));
      }
      run(g, 30, NO_CONTROLS);
    };
    const [padA, base, padB] = g.island.helipads;
    land(padA);
    land(padB);
    land(base);
    expect(g.mission).toBe('running');
    expect(g.padsToVisit).toEqual([g.baseTile]);
    expect(g.nextTarget()?.kind).toBe('buoy');
  });

  test('out of fuel in the air the copter autorotates instead of falling', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    run(g, 60, { ...NO_CONTROLS, lift: 1 });
    g.copter.fuel = 0;
    run(g, 60, NO_CONTROLS);
    expect(g.mission).toBe('running');
    expect(g.copter.autorotating).toBe(true);
    // Sink settles near 0.13 / 0.05 = 2.6 px/tick, not the 10 px/tick of a dead copter.
    expect(g.copter.vy).toBeGreaterThan(-3);
    expect(g.copter.rotor).toBeGreaterThan(0.5);
  });

  test('a flare before touchdown turns rotor speed into lift', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    const c = g.copter;
    run(g, 40, { ...NO_CONTROLS, lift: 1 });
    c.fuel = 0;
    run(g, 60, NO_CONTROLS);
    const sink = c.vy;
    const rotor = c.rotor;
    run(g, 10, { ...NO_CONTROLS, lift: 1 });
    expect(c.vy).toBeGreaterThan(sink + 1);
    expect(c.rotor).toBeLessThan(rotor);
  });

  test('stranded on land with an empty tank fails; a helipad refuels', () => {
    const g = new Game(LEVEL1);
    g.start();
    g.copter.fuel = 0;
    // Sitting on the base pad: it refuels, so the engine starts again.
    run(g, 10, NO_CONTROLS);
    expect(g.copter.fuel).toBeGreaterThan(0);
    expect(g.mission).toBe('running');
    // On plain ground it stays empty and the mission fails.
    g.copter.fuel = 100;
    const hq = g.island.obstacles[0];
    flyTo(g, hq.x, hq.z, hq.top + 40);
    g.copter.fuel = 0;
    const events = run(g, 400, { ...NO_CONTROLS, lift: 0 });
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

describe('winch (CableGuy.ls)', () => {
  const tap = (g: Game) => {
    run(g, 3, { ...NO_CONTROLS, winch: true });
    return run(g, 1, NO_CONTROLS);
  };

  test('places test pickups near the base, clear of scenery', () => {
    const g = new Game(LEVEL1);
    const base = g.island.helipads.find((p) => p.isBase)!;
    const land = g.pickups.filter((p) => !p.floating);
    expect(land.length).toBe(4);
    expect(g.pickups.some((p) => p.floating)).toBe(true);
    for (const p of land) {
      expect(Math.hypot(p.x - base.x, p.z - base.z)).toBeLessThan(180);
      expect(g.island.terrainHeight(p.x, p.z)).toBeGreaterThan(0.5);
    }
    for (const p of g.pickups) {
      for (const s of g.island.scenery) {
        if (s.kind === 'grass' || s.kind === 'flower') continue;
        expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThan(SCENERY_FOOTPRINT[s.kind] * s.scale);
      }
    }
  });

  test('a tap lowers the cable to 100 px and another winds it back in', () => {
    const g = new Game(LEVEL1);
    g.start();
    const hover = (gg: Game) => ({ ...autopilot(gg, gg.copter.x, gg.copter.z, 260) });
    run(g, 90, hover);
    const ev = tap(g);
    expect(g.winch.lowering).toBe(true);
    expect(ev.concat(run(g, 1, hover)).length).toBeGreaterThanOrEqual(0);
    run(g, 80, hover);
    expect(g.winch.length).toBe(100);
    const c = g.copter;
    const hang = Math.hypot(g.winch.x - c.x, g.winch.y - (c.y - 8), g.winch.z - c.z);
    expect(hang).toBeGreaterThan(90);
    expect(hang).toBeLessThan(104);
    expect(g.winch.y).toBeLessThan(c.y - 80);
    run(g, 3, (gg) => ({ ...hover(gg), winch: true }));
    run(g, 80, hover);
    expect(g.winch.lowering).toBe(false);
    expect(g.winch.length).toBe(0);
  });

  test('hooks a chest, winds it in and scores 1234', () => {
    const g = new Game(LEVEL1);
    g.start();
    const chest = g.pickups.find((p) => p.kind === 'treasure' && !p.floating)!;
    const target = { x: chest.x, z: chest.z, y: chest.y + 90 };
    run(g, 400, (gg) => autopilot(gg, target.x, target.z, target.y, 4));
    tap(g);
    let events: GameEvent[] = [];
    for (let i = 0; i < 200 && chest.state === 'waiting'; i++) events.push(...run(g, 1, (gg) => autopilot(gg, target.x, target.z, target.y, 2)));
    expect(events.some((e) => e.type === 'grab')).toBe(true);
    expect(chest.state).toBe('cable');
    const before = g.score;
    tap(g);
    events = run(g, 120, (gg) => autopilot(gg, target.x, target.z, target.y + 60, 2));
    expect(chest.state).toBe('delivered');
    expect(events.some((e) => e.type === 'deliver' && e.kind === 'treasure')).toBe(true);
    expect(g.score - before).toBe(1234);
  });

  test('the toolbox repairs and the fuel can refuels', () => {
    for (const kind of ['tools', 'fuel'] as const) {
      const g = new Game(LEVEL1);
      g.start();
      g.copter.damage = 60;
      g.copter.fuel = 40;
      const item = g.pickups.find((p) => p.kind === kind)!;
      // Put the man right on the item with the cable out.
      g.winch.lowering = true;
      g.winch.length = 100;
      g.copter.x = item.x;
      g.copter.z = item.z;
      g.copter.y = item.y + 100;
      g.winch.x = item.x;
      g.winch.z = item.z;
      g.winch.y = item.y + 12;
      run(g, 2, (gg) => autopilot(gg, item.x, item.z, item.y + 100, 1));
      expect(item.state).toBe('cable');
      tap(g);
      run(g, 120, (gg) => autopilot(gg, item.x, item.z, item.y + 140, 1));
      expect(item.state).toBe('delivered');
      if (kind === 'tools') expect(g.copter.damage).toBe(0);
      else expect(g.copter.fuel).toBeGreaterThan(95);
    }
  });

  test('the man floats on the sea instead of sinking', () => {
    const g = new Game(LEVEL1);
    g.start();
    const f = g.pickups.find((p) => p.floating)!;
    const spot = { x: f.x + 120, z: f.z };
    run(g, 500, (gg) => autopilot(gg, spot.x, spot.z, 70, 5));
    tap(g);
    run(g, 150, (gg) => autopilot(gg, spot.x, spot.z, 70, 1));
    expect(g.winch.touching).toBe('water');
    expect(g.winch.y).toBeGreaterThan(-20);
    expect(g.copter.ditched).toBe(false);
  });
});

describe('physics extras (remake)', () => {
  test('a load on the cable drags the copter down', () => {
    const sink = (withChest: boolean) => {
      const g = new Game(LEVEL1);
      g.windScale = 0;
      g.start();
      const c = g.copter;
      // Over open sea, high enough for the man to hang free.
      c.x = g.island.radius * 1.6;
      c.z = 0;
      c.y = 250;
      const w = g.winch;
      w.lowering = true;
      w.length = 100;
      w.x = c.x;
      w.z = 0;
      w.y = c.y - 8 - 100;
      if (withChest) {
        g.pickups[0].state = 'cable';
        w.item = { kind: 'pickup', index: 0 };
      }
      run(g, 60, NO_CONTROLS);
      return 250 - c.y;
    };
    expect(sink(true)).toBeGreaterThan(sink(false) + 3);
  });

  test('ground effect softens a descent near the ground', () => {
    const fall = (agl: number) => {
      const g = new Game(LEVEL1);
      g.windScale = 0;
      g.start();
      const c = g.copter;
      c.x = 0;
      c.z = 0;
      const ground = g.island.surfaceAt(0, 0).height;
      c.groundY = ground;
      c.y = ground + COPTER.skidOffset + agl;
      c.vy = -1.5;
      run(g, 4, NO_CONTROLS);
      return c.vy;
    };
    expect(fall(8)).toBeGreaterThan(fall(150) + 0.1);
  });

  test('the wind drifts a copter left alone, and calm keeps it still', () => {
    for (const scale of [1, 0]) {
      const g = new Game(LEVEL1);
      g.windScale = scale;
      g.start();
      const c = g.copter;
      c.x = 0;
      c.z = 0;
      c.y = 250;
      run(g, 300, (gg) => ({ ...NO_CONTROLS, lift: clamp((250 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) }));
      const drift = Math.hypot(c.x, c.z);
      if (scale) expect(drift).toBeGreaterThan(20);
      else expect(drift).toBeLessThan(0.01);
    }
  });

  test('touchdown reports the impact for the suspension', () => {
    const g = new Game(LEVEL1);
    g.start();
    const ev = run(g, 40, { ...NO_CONTROLS, lift: 1 });
    expect(ev.length).toBeGreaterThanOrEqual(0);
    let max = 0;
    for (let i = 0; i < 200 && g.copter.contact === 'none'; i++) {
      g.step({ ...NO_CONTROLS, lift: -0.3 });
      max = Math.max(max, g.copter.impact);
    }
    expect(g.copter.contact).toBe('pad');
    expect(g.copter.impact).toBeGreaterThan(0);
  });
});

describe('seagulls and survivors (SeaGull.ls, Survivor.ls)', () => {
  test('flying into a gull kills it, costs 20% damage and stops the copter', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    run(g, 1, NO_CONTROLS);
    const gull = g.gulls[0];
    const c = g.copter;
    c.x = gull.x - 5;
    c.z = gull.z;
    c.y = gull.y;
    c.vx = 6;
    const ev = run(g, 1, NO_CONTROLS);
    expect(ev.some((e) => e.type === 'gullHit')).toBe(true);
    expect(gull.state).toBe('dead');
    expect(c.damage).toBeCloseTo(20, 0);
    expect(Math.abs(c.vx)).toBeLessThan(2);
    run(g, 300, NO_CONTROLS);
    expect(gull.state).toBe('dead');
  });

  test('the winch man can catch a gull and bring it in for 1000 points', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    run(g, 1, NO_CONTROLS);
    const gull = g.gulls[3];
    const c = g.copter;
    const w = g.winch;
    const follow = () => {
      c.x = gull.x;
      c.z = gull.z;
      c.y = gull.y + 120;
      c.vx = c.vy = c.vz = 0;
      w.lowering = true;
      w.length = 100;
      w.x = gull.x;
      w.y = gull.y;
      w.z = gull.z;
      w.vx = w.vy = w.vz = 0;
    };
    follow();
    const ev = run(g, 1, NO_CONTROLS);
    expect(ev.some((e) => e.type === 'grab' && e.kind === 'gull')).toBe(true);
    const before = g.score;
    w.lowering = false;
    run(g, 120, (gg) => ({ ...NO_CONTROLS, lift: clamp((gull.y + 140 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) }));
    expect(gull.state).toBe('aboard');
    expect(g.score - before).toBe(1000);
  });

  test('three bonus survivors: winched up for 500, 1000 more when landed at the base', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    expect(g.survivors.length).toBe(3);
    expect(g.survivors.filter((s) => s.raft).length).toBe(1);
    const base = g.island.helipads.find((p) => p.isBase)!;
    for (const s of g.survivors) expect(Math.hypot(s.x - base.x, s.z - base.z)).toBeGreaterThan(300);
    g.start();
    const s = g.survivors[0];
    const c = g.copter;
    const w = g.winch;
    c.x = s.x;
    c.z = s.z;
    c.y = s.y + 110;
    // The man hangs under the copter that was just moved here (no swing across the island).
    w.x = c.x;
    w.y = c.y - 20;
    w.z = c.z;
    w.lowering = true;
    w.length = 100;
    const hold = (gg: Game) => {
      gg.copter.x = s.state === 'waiting' ? s.x : gg.copter.x;
      gg.copter.z = s.state === 'waiting' ? s.z : gg.copter.z;
      return { ...NO_CONTROLS, lift: clamp((s.y + 110 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) };
    };
    let events = run(g, 60, hold);
    expect(s.state).toBe('cable');
    expect(events.some((e) => e.type === 'grab' && e.kind === 'survivor')).toBe(true);
    w.lowering = false;
    const before = g.score;
    events = run(g, 120, (gg) => ({ ...NO_CONTROLS, lift: clamp((s.y + 160 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) }));
    expect(s.state).toBe('aboard');
    expect(g.score - before).toBe(500);
    // Back at the base.
    c.x = base.x;
    c.z = base.z;
    c.y = base.top + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    events = run(g, 20, { ...NO_CONTROLS, lift: -1 });
    expect(s.state).toBe('home');
    expect(events.some((e) => e.type === 'survivorsHome')).toBe(true);
    expect(g.score - before).toBeGreaterThanOrEqual(1500);
  });
});

describe('remake modes and stats', () => {
  test('survivors climb out one at a time on the base pad', () => {
    const g = new Game(LEVEL1);
    g.start();
    const base = g.island.helipads.find((p) => p.isBase)!;
    for (const s of g.survivors) s.state = 'aboard';
    const c = g.copter;
    c.x = base.x;
    c.z = base.z;
    c.y = base.top + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    run(g, 20, { ...NO_CONTROLS, lift: -1 });
    expect(g.survivors.filter((s) => s.state === 'home').length).toBe(1);
    run(g, 40, { ...NO_CONTROLS, lift: -1 });
    expect(g.survivors.filter((s) => s.state === 'home').length).toBe(3);
    expect(g.stats.survivors).toBe(3);
  });

  test('free flight burns no fuel, has no goals and never completes', () => {
    const g = new Game(LEVEL1, 0, 'free');
    g.start();
    run(g, 600, { ...NO_CONTROLS, lift: 1 });
    expect(g.copter.fuel).toBe(100);
    expect(g.nextTarget()).toBeNull();
    expect(g.mission).toBe('running');
  });

  test('damage taken is counted even after a repair', () => {
    const g = new Game(LEVEL1);
    g.start();
    const gull = g.gulls[0];
    const c = g.copter;
    c.x = gull.x;
    c.y = gull.y;
    c.z = gull.z;
    g.step(NO_CONTROLS);
    expect(g.stats.gullsHit).toBe(1);
    expect(g.stats.damageTaken).toBeGreaterThanOrEqual(20);
  });
});

describe('level 2', () => {
  test('has the four pickups of the original map and starts at 50% damage', () => {
    const g = new Game(LEVEL2);
    expect(g.pickups.map((p) => p.kind).sort()).toEqual(['fuel', 'fuel', 'tools', 'treasure']);
    expect(g.pickups.filter((p) => p.floating).length).toBe(2);
    expect(g.copter.damage).toBe(50);
    expect(g.buoys.length).toBe(0);
    expect(g.survivors.length).toBe(0);
    expect(g.island.helipads.length).toBe(1);
    for (const p of g.pickups) if (!p.floating) expect(p.y).toBeGreaterThan(3);
  });

  test('landing at base completes only once every pickup is on board', () => {
    const g = new Game(LEVEL2);
    g.start();
    const base = g.island.helipads[0];
    const land = () => {
      const c = g.copter;
      c.x = base.x;
      c.z = base.z;
      c.y = base.top + COPTER.skidOffset + 2;
      c.vx = c.vy = c.vz = 0;
      run(g, 20, { ...NO_CONTROLS, lift: -1 });
    };
    land();
    expect(g.mission).toBe('running');
    expect(g.nextTarget()?.kind).toBe('pickup');
    for (const p of g.pickups) p.state = 'delivered';
    expect(g.nextTarget()?.kind).toBe('base');
    run(g, 40, { ...NO_CONTROLS, lift: 1 });
    land();
    expect(g.mission).toBe('complete');
  });

  test('a winched pickup counts towards the mission', () => {
    const g = new Game(LEVEL2);
    g.start();
    const p = g.pickups.find((pp) => !pp.floating)!;
    const c = g.copter;
    const w = g.winch;
    c.x = p.x;
    c.z = p.z;
    c.y = p.y + 110;
    // The man hangs under the copter that was just moved here (no swing across the island).
    w.x = c.x;
    w.y = c.y - 20;
    w.z = c.z;
    w.lowering = true;
    w.length = 100;
    const hold = (gg: Game) => {
      gg.copter.x = p.x;
      gg.copter.z = p.z;
      return { ...NO_CONTROLS, lift: clamp((p.y + 110 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) };
    };
    run(g, 60, hold);
    expect(p.state).toBe('cable');
    w.lowering = false;
    run(g, 150, (gg) => ({ ...NO_CONTROLS, lift: clamp((p.y + 160 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) }));
    expect(p.state).toBe('delivered');
  });
});

describe('cabin and survivors running aboard', () => {
  const landNear = (g: Game, x: number, z: number) => {
    const c = g.copter;
    c.x = x;
    c.z = z;
    c.y = g.island.surfaceAt(x, z).height + COPTER.skidOffset + 1;
    c.vx = c.vy = c.vz = 0;
    // Settle onto the skids (they rest on the slope, not on the centre point).
    run(g, 20, { ...NO_CONTROLS, lift: -1 });
  };

  test('survivors run to a copter landed nearby and climb in', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    const s = g.survivors.find((sv) => !sv.raft && sv.y < 10)!;
    // Land a little inland from the survivor on the beach.
    const r = Math.hypot(s.x, s.z);
    const x = s.x * (1 - 70 / r);
    const z = s.z * (1 - 70 / r);
    landNear(g, x, z);
    const before = g.score;
    const events = run(g, 150, NO_CONTROLS);
    expect(s.state).toBe('aboard');
    expect(events.some((e) => e.type === 'boarded')).toBe(true);
    expect(g.score - before).toBe(500);
  });

  test('a full cabin turns survivors away', () => {
    const g = new Game(LEVEL1);
    g.windScale = 0;
    g.start();
    const s = g.survivors.find((sv) => !sv.raft && sv.y < 10)!;
    for (let i = 0; i < 4; i++) g.survivors.push({ ...s, state: 'aboard', grab: 0 });
    expect(g.cabinFree).toBe(0);
    const r = Math.hypot(s.x, s.z);
    landNear(g, s.x * (1 - 70 / r), s.z * (1 - 70 / r));
    const events = run(g, 150, NO_CONTROLS);
    expect(s.state).toBe('waiting');
    expect(events.some((e) => e.type === 'cabinFull')).toBe(true);
  });
});

describe('remake flight and medals', () => {
  test('translational lift: flying forward climbs better and burns less than a hover', () => {
    const hover = new Game(LEVEL1);
    hover.windScale = 0;
    hover.start();
    run(hover, 60, { ...NO_CONTROLS, lift: 1 });
    const f0 = hover.copter.fuel;
    run(hover, 200, NO_CONTROLS);
    const hoverBurn = f0 - hover.copter.fuel;

    const cruise = new Game(LEVEL1);
    cruise.windScale = 0;
    cruise.start();
    run(cruise, 60, { ...NO_CONTROLS, lift: 1 });
    const f1 = cruise.copter.fuel;
    run(cruise, 200, { ...NO_CONTROLS, pitch: 1 });
    expect(cruise.copter.etl).toBeGreaterThan(0.9);
    expect(f1 - cruise.copter.fuel).toBeLessThan(hoverBurn * 0.8);
  });

  test('medals: gold for fast and careful, bronze for just finishing', () => {
    expect(medalFor(LEVEL1, 60 * 30, 0)).toBe('gold');
    expect(medalFor(LEVEL1, 150 * 30, 20)).toBe('silver');
    expect(medalFor(LEVEL1, 60 * 30, 40)).toBe('bronze');
    expect(medalFor(LEVEL1, 400 * 30, 0)).toBe('bronze');
  });
});

describe('check-up fixes', () => {
  test('a destroyed copter does not answer the controls', () => {
    const g = new Game(LEVEL1);
    g.start();
    const c = g.copter;
    c.y += 150;
    c.contact = 'none';
    c.damage = 100;
    const heading = c.heading;
    for (let i = 0; i < 20; i++) g.step({ pitch: 1, roll: 1, yaw: 1, lift: 1, brake: false });
    expect(g.mission).toBe('failed');
    expect(c.heading).toBe(heading);
    expect(Math.hypot(c.vx, c.vz)).toBeLessThan(0.2);
  });

  test('out of fuel on top of a buoy fails the mission instead of hanging forever', () => {
    const g = new Game(LEVEL1);
    g.start();
    g.windScale = 0;
    const c = g.copter;
    const b = g.buoys[0];
    c.x = b.x;
    c.z = b.z;
    c.y = 80;
    c.contact = 'none';
    c.fuel = 0;
    let ticks = 0;
    while (g.mission === 'running' && ticks < 600) {
      g.step(NO_CONTROLS);
      ticks++;
    }
    expect(g.mission).toBe('failed');
    expect(g.failReason).toBe('fuel');
  });
});

describe('level 4: oil rig', () => {
  test('three rafts with seven workers, one more under the yellow helicopter', () => {
    const g = new Game(LEVEL4);
    expect(g.island.rafts.length).toBe(3);
    const onRafts = g.survivors.filter((s) => s.raft);
    expect(onRafts.length).toBe(7);
    expect(g.survivors.filter((s) => s.carrier === 0).length).toBe(1);
    expect(g.traffic.length).toBe(1);
    // Rafts float out at sea, inside the play area.
    for (const r of g.island.rafts) {
      expect(g.island.terrainHeight(r.x, r.z)).toBeLessThan(-20);
      expect(Math.hypot(r.x, r.z)).toBeLessThan(g.island.playRadius);
    }
    // The oil rig stands out at sea too, with a deck to land on.
    const rig = g.island.obstacles.find((o) => o.kind === 'oilrig')!;
    expect(g.island.terrainHeight(rig.x, rig.z)).toBeLessThan(-20);
    expect(g.island.surfaceAt(rig.x - 45 * Math.cos(rig.angle), rig.z - 45 * Math.sin(rig.angle)).height).toBe(rig.top);
    expect(g.padsToVisit).toEqual([]);
  });

  test('the yellow helicopter laps the island and carries its rider along', () => {
    const g = new Game(LEVEL4);
    g.start();
    const t = g.traffic[0];
    const rider = g.survivors.find((s) => s.carrier === 0)!;
    const x0 = t.x;
    const z0 = t.z;
    run(g, 60, NO_CONTROLS);
    // 2 px per tick along its circle.
    expect(Math.hypot(t.x - x0, t.z - z0)).toBeGreaterThan(100);
    expect(Math.hypot(t.x - x0, t.z - z0)).toBeLessThan(125);
    expect(rider.x).toBeCloseTo(t.x);
    expect(rider.z).toBeCloseTo(t.z);
    expect(rider.y).toBeLessThan(t.y);
  });

  test('the winch man can take the rider off the rope ladder', () => {
    const g = new Game(LEVEL4);
    g.start();
    const t = g.traffic[0];
    const rider = g.survivors.find((s) => s.carrier === 0)!;
    g.copter.y = t.y + 60;
    g.winch.lowering = true;
    g.winch.length = 100;
    // Fly in formation, clear above the yellow helicopter's rotor.
    const follow = (gg: Game) => {
      const c = gg.copter;
      c.x = t.x;
      c.z = t.z;
      c.vx = c.vz = 0;
      return { ...NO_CONTROLS, lift: clamp((t.y + 60 - c.y) * 0.08 - c.vy * 0.6) };
    };
    run(g, 120, follow);
    expect(g.traffic[0].state).toBe('fly');
    expect(rider.state).toBe('cable');
  });

  test('touching the yellow helicopter is a write-off (YellowCopter.ls)', () => {
    const g = new Game(LEVEL4);
    g.start();
    const t = g.traffic[0];
    const c = g.copter;
    c.x = t.x;
    c.y = t.y;
    c.z = t.z;
    c.vx = c.vy = c.vz = 0;
    const ev = run(g, 2, NO_CONTROLS);
    expect(ev.some((e) => e.type === 'trafficHit')).toBe(true);
    expect(c.damage).toBe(100);
    run(g, 200, NO_CONTROLS);
    expect(g.traffic[0].state).toBe('sunk');
  });

  test('completes once seven workers reach Rescue Control', () => {
    const g = new Game(LEVEL4);
    g.start();
    expect(g.nextTarget()?.kind).toBe('survivor');
    const base = g.island.helipads.find((p) => p.isBase)!;
    const c = g.copter;
    c.x = base.x;
    c.z = base.z;
    c.y = base.top + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    // Six already home, one aboard: unloading him ends the mission.
    g.survivors.slice(0, 6).forEach((s) => (s.state = 'home'));
    g.survivors[6].state = 'aboard';
    expect(g.nextTarget()?.kind).toBe('base');
    run(g, 60, { ...NO_CONTROLS, lift: -1 });
    expect(g.rescued).toBe(7);
    expect(g.mission).toBe('complete');
  });

  test('opens once levels 1 to 3 that exist have a score (gLockOut)', () => {
    expect(LEVELS.map((l) => l.number)).toContain(4);
    expect(levelUnlocked(1, () => false)).toBe(true);
    expect(levelUnlocked(2, () => false)).toBe(true);
    expect(levelUnlocked(4, () => false)).toBe(false);
    expect(levelUnlocked(4, (id) => id === 'rb1')).toBe(false);
    expect(levelUnlocked(4, (id) => id === 'rb1' || id === 'rb2' || id === 'rb3')).toBe(true);
    expect(levelUnlocked(4, () => false, true)).toBe(true);
  });
});

describe('level 3: fire fighting', () => {
  test('five burning palms, on land, where the original map has them', () => {
    const g = new Game(LEVEL3);
    expect(g.fires.length).toBe(5);
    for (const f of g.fires) {
      expect(f.y).toBeGreaterThan(3);
      expect(f.state).toBe('burning');
      // On the tile of a scenery 7 palm (Flames.ls sprites sit on them).
      expect(LEVEL3.map.scenery[Math.floor(g.island.stripAt(f.x, f.z))]).toBe(7);
    }
    expect(g.padsToVisit).toEqual([]);
    expect(g.nextTarget()?.kind).toBe('fire');
  });

  test('holding the winch key sprays after 15 ticks and winds the cable up; a tap still lowers it', () => {
    const g = new Game(LEVEL3);
    g.start();
    const c = g.copter;
    c.y = 200;
    const hover = (winch: boolean) => (gg: Game) => ({ ...NO_CONTROLS, winch, lift: clamp((200 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) });
    // Tap: the cable guy goes down, no water.
    run(g, 3, hover(true));
    run(g, 2, hover(false));
    expect(g.winch.lowering).toBe(true);
    expect(g.hose.spraying).toBe(false);
    // Hold: after 15 ticks the hose starts and the cable winds up.
    const ev = run(g, 20, hover(true));
    expect(ev.some((e) => e.type === 'sprayStart')).toBe(true);
    expect(g.hose.spraying).toBe(true);
    expect(g.winch.lowering).toBe(false);
    expect(g.hose.drops.some((d) => d.active)).toBe(true);
    // Letting go stops the water and does not lower the cable again.
    const ev2 = run(g, 2, hover(false));
    expect(ev2.some((e) => e.type === 'sprayStop')).toBe(true);
    expect(g.winch.lowering).toBe(false);
  });

  test('the stick swings the nozzle towards where it pushes, and it drifts back', () => {
    const g = new Game(LEVEL3);
    g.start();
    const c = g.copter;
    c.heading = 0;
    run(g, 30, { ...NO_CONTROLS, pitch: 1 });
    // Forward is +x at heading 0: nozzleAngle settles towards 6 / 0.05 * 0.95 = 114 degrees.
    expect(g.hose.swingX).toBeGreaterThan(60);
    expect(Math.abs(g.hose.swingZ)).toBeLessThan(1);
    run(g, 90, NO_CONTROLS);
    expect(Math.abs(g.hose.swingX)).toBeLessThan(2);
  });

  test('spraying from beside a fire puts it out and finishes the mission with the last one', () => {
    const g = new Game(LEVEL3);
    g.start();
    const c = g.copter;
    for (const f of g.fires.slice(1)) f.state = 'out';
    const f = g.fires[0];
    // Hover beside the fire, clear of the heat, pushing towards it: the jet swings forward onto it.
    c.heading = 0;
    const hold = (gg: Game) => {
      gg.copter.x = f.x - 130;
      gg.copter.z = f.z;
      gg.copter.vx = gg.copter.vz = 0;
      gg.copter.heading = 0;
      return { ...NO_CONTROLS, winch: true, pitch: 1, lift: clamp((f.y + 180 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) };
    };
    c.y = f.y + 180;
    const ev = run(g, 600, hold);
    expect(ev.some((e) => e.type === 'fireOut')).toBe(true);
    expect(g.mission).toBe('complete');
    expect(c.damage).toBe(0);
  });

  test('while spraying the copter stops and hovers, and the stick only aims the jet (gWaterFlow in Copter.ls)', () => {
    const g = new Game(LEVEL3);
    g.start();
    const c = g.copter;
    c.y = 200;
    c.heading = 0;
    // Arrive at speed, then hold the winch key with the stick still pushed.
    run(g, 30, { ...NO_CONTROLS, pitch: 1 });
    expect(Math.hypot(c.vx, c.vz)).toBeGreaterThan(3);
    run(g, 60, { ...NO_CONTROLS, pitch: 1, winch: true });
    expect(g.hose.spraying).toBe(true);
    const from = { x: c.x, y: c.y, z: c.z };
    run(g, 150, { ...NO_CONTROLS, pitch: 1, roll: 1, winch: true });
    expect(Math.hypot(c.x - from.x, c.z - from.z)).toBeLessThan(2);
    expect(Math.abs(c.y - from.y)).toBeLessThan(2);
    // Two directions at once swing it as far as one, not up over the copter.
    expect(g.hose.swingX).toBeGreaterThan(60);
    expect(g.hose.swingZ).toBeGreaterThan(60);
    expect(Math.hypot(g.hose.swingX, g.hose.swingZ)).toBeLessThan(115);
    // Climbing still works, and letting go gives the stick back.
    run(g, 20, { ...NO_CONTROLS, lift: 1, winch: true });
    expect(c.y).toBeGreaterThan(from.y + 10);
    run(g, 30, { ...NO_CONTROLS, pitch: 1 });
    expect(Math.hypot(c.vx, c.vz)).toBeGreaterThan(3);
  });

  test('the aim ring is where the drops land', () => {
    const g = new Game(LEVEL3);
    g.start();
    g.copter.y = 200;
    const input = { ...NO_CONTROLS, pitch: 1, winch: true };
    run(g, 150, input);
    const c = g.copter;
    const at = hoseLanding(g.island, c.x, c.y, c.z, g.hose.swingX, g.hose.swingZ);
    let hits = 0;
    for (let i = 0; i < 30; i++) {
      g.step(input);
      for (const s of g.hose.splashes) {
        hits++;
        expect(Math.hypot(s.x - at.x, s.z - at.z)).toBeLessThan(12);
      }
    }
    expect(hits).toBeGreaterThan(5);
  });

  test('a player flies up to a fire, holds the key and pushes the stick: it goes out', () => {
    const g = new Game(LEVEL3);
    g.start();
    const f = g.fires[0];
    const c = g.copter;
    Object.assign(c, { x: f.x - 170, z: f.z, y: f.y + 170, heading: 0, vx: 0, vy: 0, vz: 0 });
    const ev = run(g, 300, { ...NO_CONTROLS, winch: true, pitch: 1 });
    expect(ev.some((e) => e.type === 'fireOut')).toBe(true);
    expect(c.damage).toBe(0);
  });

  test('flying low over a fire fans it and burns the copter (1% per tick)', () => {
    const g = new Game(LEVEL3);
    g.start();
    const f = g.fires[0];
    const c = g.copter;
    const hold = (gg: Game) => {
      gg.copter.x = f.x + 40;
      gg.copter.z = f.z;
      gg.copter.vx = gg.copter.vz = 0;
      return { ...NO_CONTROLS, lift: clamp((f.y + 120 - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) };
    };
    c.y = f.y + 120;
    run(g, 10, hold);
    expect(c.damage).toBeGreaterThanOrEqual(9);
    expect(f.height).toBeGreaterThan(FIRE_MAX);
  });
});

describe('level 5: storm rescue', () => {
  test('seven on the wreck, five on two rafts, one under the yellow helicopter', () => {
    const g = new Game(LEVEL5);
    expect(g.survivors.length).toBe(13);
    expect(g.survivors.filter((s) => s.wreckSeat).length).toBe(7);
    expect(g.island.rafts.length).toBe(2);
    expect(g.survivors.filter((s) => s.raft).length).toBe(5);
    expect(g.survivors.filter((s) => s.carrier === 0).length).toBe(1);
    expect(g.buoys.length).toBe(3);
    expect(g.rescueTarget).toBe(12);
    const w = g.island.wreck!;
    expect(g.island.terrainHeight(w.x, w.z)).toBeLessThan(-20);
    expect(Math.hypot(w.x, w.z)).toBeLessThan(g.island.playRadius);
  });

  test('the swell lifts and drops the sea and what floats on it (SeaSwell.ls)', () => {
    const g = new Game(LEVEL5);
    g.start();
    const r = g.island.rafts[0];
    const s = g.survivors.find((v) => v.raftIndex === 0)!;
    const ys: number[] = [];
    for (let i = 0; i < 90; i++) {
      g.step(NO_CONTROLS);
      ys.push(s.y);
      expect(s.y).toBeCloseTo(3 + g.island.swellAt(r.x, r.z));
    }
    // 4 degrees a tick: a full swell in 90 ticks, 15 px either way.
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(25);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(30.01);
    // Calm seas elsewhere.
    expect(new Game(LEVEL4).island.swellAt(100, 100)).toBe(0);
  });

  test('wreck survivors stay on deck as it rocks', () => {
    const g = new Game(LEVEL5);
    g.start();
    run(g, 40, NO_CONTROLS);
    for (const s of g.survivors.filter((v) => v.wreckSeat)) {
      const [x, z] = g.island.wreckPoint(s.wreckSeat![0], s.wreckSeat![1]);
      expect(s.x).toBeCloseTo(x);
      expect(s.z).toBeCloseTo(z);
      expect(s.y).toBeCloseTo(s.wreckSeat![2] + g.wreck!.bob);
    }
  });

  test('a crashing wave pushes a low copter down (the crumpus)', () => {
    const g = new Game(LEVEL5);
    g.start();
    const w = g.wreck!;
    let pushed = false;
    for (let i = 0; i < 200 && !pushed; i++) {
      const [sx, sz] = g.island.wreckPoint(w.sprayAlong, 0);
      const c = g.copter;
      c.x = sx;
      c.z = sz;
      c.y = 90;
      c.vx = c.vy = c.vz = 0;
      c.pitch = 0;
      const big = w.spray > 100;
      g.step(NO_CONTROLS);
      if (big && c.pitch > 0) pushed = true;
    }
    expect(pushed).toBe(true);
  });

  test('lightning is deterministic', () => {
    const flashes = () => {
      const g = new Game(LEVEL5);
      g.start();
      const ticks: number[] = [];
      for (let i = 0; i < 2000; i++) if (g.step(NO_CONTROLS).some((e) => e.type === 'lightning')) ticks.push(g.tick);
      return ticks;
    };
    const a = flashes();
    expect(a.length).toBeGreaterThan(2);
    expect(flashes()).toEqual(a);
  });

  test('completes once twelve reach Rescue Control', () => {
    const g = new Game(LEVEL5);
    g.start();
    const base = g.island.helipads.find((p) => p.isBase)!;
    const c = g.copter;
    c.x = base.x;
    c.z = base.z;
    c.y = base.top + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    g.survivors.slice(0, 11).forEach((s) => (s.state = 'home'));
    g.survivors[11].state = 'aboard';
    run(g, 60, { ...NO_CONTROLS, lift: -1 });
    expect(g.rescued).toBe(12);
    expect(g.mission).toBe('complete');
  });
});

describe('level 6: fuel rods', () => {
  test('the plant of score frame 30: eight workers, seven fires, three rods, four transformers, two valves', () => {
    const g = new Game(LEVEL6);
    expect(g.survivors.length).toBe(8);
    expect(g.survivors.filter((s) => s.roof).length).toBe(5);
    expect(g.fires.length).toBe(7);
    expect(g.fires.every((f) => f.bare)).toBe(true);
    expect(g.rods.length).toBe(3);
    expect(g.transformers.length).toBe(4);
    expect(g.valves.length).toBe(2);
    // A building on every scenery 8, 9 and 10 tile of the original map.
    const kinds = g.island.obstacles.map((o) => o.kind);
    expect(kinds.filter((k) => k === 'cooling').length).toBe(8);
    expect(kinds.filter((k) => k === 'reactor').length).toBe(2);
    expect(kinds.filter((k) => k === 'rodLab').length).toBe(1);
    // Roof workers stand on top of their building; the remake adds a base pad.
    for (const s of g.survivors.filter((v) => v.roof)) expect(s.y).toBeGreaterThan(90);
    expect(g.island.helipads.some((p) => p.isBase)).toBe(true);
    expect(g.padsToVisit).toEqual([]);
  });

  test('a hooked rod rises as the copter climbs, and is out after 65 px (FuelRod.ls)', () => {
    const g = new Game(LEVEL6);
    g.start();
    const r = g.rods[0];
    const c = g.copter;
    c.x = r.x;
    c.z = r.z;
    c.y = r.y + FUEL_ROD.length + 75;
    c.vx = c.vy = c.vz = 0;
    g.winch.lowering = true;
    const target = c.y;
    const ev = run(g, 400, (gg) => {
      gg.copter.x = r.x;
      gg.copter.z = r.z;
      if (r.state === 'out') return NO_CONTROLS;
      return { ...NO_CONTROLS, lift: gg.tick > 60 ? 1 : clamp((target - gg.copter.y) * 0.08 - gg.copter.vy * 0.6) };
    });
    expect(ev.some((e) => e.type === 'rodHooked')).toBe(true);
    expect(ev.some((e) => e.type === 'rodOut')).toBe(true);
    expect(r.state).toBe('out');
    expect(r.y - r.startY).toBeGreaterThanOrEqual(FUEL_ROD.pullOut);
    expect(g.winch.item).toBeNull();
  });

  test('spraying a rod that is out cools it (500 points), one it is in does nothing', () => {
    const g = new Game(LEVEL6);
    g.start();
    const [a, b] = g.rods;
    a.state = 'out';
    a.glow = 10;
    // Every tick a drop lands on each rod (the hose step is replaced to inject the splashes).
    (g as unknown as { stepHose: () => void }).stepHose = function () {
      (this as unknown as Game).hose.splashes = [
        { x: a.x, y: a.y, z: a.z },
        { x: b.x, y: b.y, z: b.z },
      ];
    };
    const cooled = run(g, 10, NO_CONTROLS).some((e) => e.type === 'rodCooled');
    expect(cooled).toBe(true);
    expect(a.state).toBe('cooled');
    expect(b.state).toBe('in');
    expect(g.score).toBeGreaterThanOrEqual(FUEL_ROD.points);
  });

  test('a transformer arcs at a cable guy that comes near: 0.5% a tick (Transformer.ls)', () => {
    const g = new Game(LEVEL6);
    g.start();
    const t = g.island.transformers[0];
    const c = g.copter;
    c.x = t.x + 60;
    c.z = t.z;
    c.y = t.top + 80;
    c.vx = c.vy = c.vz = 0;
    const ev = run(g, 10, (gg) => {
      gg.copter.x = t.x + 60;
      gg.copter.z = t.z;
      gg.copter.y = t.top + 80;
      gg.copter.vy = 0;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'arc' && e.on)).toBe(true);
    expect(g.transformers[0].arc).not.toBeNull();
    expect(c.damage).toBeCloseTo(5, 0);
  });

  test('steam scalds a cable guy over the valve; splashes shut it for 70 ticks (SteamValve.ls)', () => {
    const g = new Game(LEVEL6);
    g.start();
    const v = g.island.valves[0];
    const c = g.copter;
    const hold = (gg: Game) => {
      gg.copter.x = v.x;
      gg.copter.z = v.z;
      gg.copter.y = v.top + 100;
      gg.copter.vy = 0;
      return NO_CONTROLS;
    };
    run(g, 5, hold);
    expect(g.valves[0].scalding).toBe(true);
    expect(c.damage).toBeGreaterThan(5);
    // Splashes on the valve knock the wheel shut.
    (g as unknown as { stepHose: () => void }).stepHose = function () {
      (this as unknown as Game).hose.splashes = [{ x: v.x, y: v.top, z: v.z }];
    };
    const ev = run(g, 40, NO_CONTROLS);
    expect(ev.some((e) => e.type === 'valveShut')).toBe(true);
    expect(g.valves[0].state).toBe('shut');
    (g as unknown as { stepHose: () => void }).stepHose = function () {
      (this as unknown as Game).hose.splashes = [];
    };
    const more = run(g, 75, NO_CONTROLS);
    expect(more.some((e) => e.type === 'steamOn')).toBe(true);
  });

  test('completes with eight workers home and seven fires out or rods cooled (Mission.ls)', () => {
    const g = new Game(LEVEL6);
    g.start();
    const base = g.island.helipads.find((p) => p.isBase)!;
    const c = g.copter;
    c.x = base.x;
    c.z = base.z;
    c.y = base.top + COPTER.skidOffset + 2;
    c.vx = c.vy = c.vz = 0;
    g.survivors.slice(0, 7).forEach((s) => (s.state = 'home'));
    g.survivors[7].state = 'aboard';
    g.fires.slice(0, 5).forEach((f) => (f.state = 'out'));
    g.rods[0].state = 'cooled';
    run(g, 60, { ...NO_CONTROLS, lift: -1 });
    expect(g.rescued).toBe(8);
    expect(g.hazardsDone).toBe(6);
    expect(g.mission).toBe('running');
    g.rods[1].state = 'cooled';
    run(g, 2, NO_CONTROLS);
    expect(g.mission).toBe('complete');
  });
});

describe('level 7: snow fields', () => {
  test('the snow fields of score frame 32: three buried researchers, four fires, two leaning masts, a snowball', () => {
    const g = new Game(LEVEL7);
    expect(g.survivors.length).toBe(3);
    expect(g.survivors.every((s) => s.lump === SNOW_SURVIVOR.lumpStart)).toBe(true);
    expect(g.fires.length).toBe(4);
    expect(g.towers.length).toBe(2);
    expect(g.towers.every((t) => t.state === 'leaning' && t.tilt === COMM_TOWER.startTilt)).toBe(true);
    expect(g.snowball).not.toBeNull();
    expect(g.hazardTarget).toBe(9);
    expect(g.island.helipads.some((p) => p.isBase)).toBe(true);
    expect(g.island.obstacles.filter((o) => o.kind === 'cabin').length).toBeGreaterThanOrEqual(2);
  });

  test('the cable guy near a buried researcher blows the snow away, 0.25 a tick (SnowSurvivor.ls)', () => {
    const g = new Game(LEVEL7);
    g.start();
    const s = g.survivors[0];
    const ticks = (SNOW_SURVIVOR.lumpStart - SNOW_SURVIVOR.lumpMin) / SNOW_SURVIVOR.blowRate + 5;
    const ev = run(g, ticks, (gg) => {
      gg.copter.x = s.x + 20;
      gg.copter.z = s.z;
      // Cable in: the guy rides in the door, well within 100 px of the lump.
      gg.copter.y = s.y + 80;
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(s.lump).toBe(SNOW_SURVIVOR.lumpMin);
    expect(ev.filter((e) => e.type === 'dugOut').length).toBe(1);
  });

  test('a dug-out researcher is frozen in: the cable must pull up for 40 ticks', () => {
    const g = new Game(LEVEL7);
    g.start();
    const s = g.survivors[0];
    s.lump = SNOW_SURVIVOR.lumpMin;
    g.winch.item = { kind: 'stuck', index: 0 };
    const ev = run(g, 60, (gg) => {
      gg.copter.x = s.x;
      gg.copter.z = s.z;
      gg.copter.y = s.y + 150;
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      gg.winch.length = 40;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'freed')).toBe(true);
    expect(g.winch.item?.kind).toBe('survivor');
    expect(s.pull).toBeGreaterThan(SNOW_SURVIVOR.pullTicks);
  });

  test('pulling a hooked mast from the far side, above the tip, stands it up (CommTower.ls)', () => {
    const g = new Game(LEVEL7);
    g.start();
    const spot = g.island.towers[0];
    const st = g.towers[0];
    st.state = 'cable';
    g.winch.item = { kind: 'tower', index: 0 };
    const score = g.score;
    const ev = run(g, 200, (gg) => {
      const tip = gg.towerTip(0);
      gg.copter.x = tip.x - Math.cos(spot.lean) * 60;
      gg.copter.z = tip.z - Math.sin(spot.lean) * 60;
      gg.copter.y = tip.y + 100;
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      gg.winch.length = 30;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'towerUp')).toBe(true);
    expect(st.state).toBe('up');
    expect(g.winch.item).toBeNull();
    expect(g.score - score).toBeGreaterThanOrEqual(COMM_TOWER.points);
  });

  test('the rotor wash rolls the snowball and it grows; on a fire it smothers it and melts (SnowBall.ls)', () => {
    const g = new Game(LEVEL7);
    g.start();
    const b = g.snowball!;
    const x0 = b.x;
    const z0 = b.z;
    run(g, 60, (gg) => {
      const bb = gg.snowball!;
      gg.copter.x = bb.x - SNOWBALL.reach / 2;
      gg.copter.z = bb.z;
      gg.copter.y = bb.y + 40;
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(Math.hypot(g.snowball!.x - x0, g.snowball!.z - z0)).toBeGreaterThan(20);
    expect(g.snowball!.radius).toBeGreaterThan(SNOWBALL.startRadius);

    // Parked on a fire, it puts it out and shrinks.
    const f = g.fires[0];
    const ball = g.snowball!;
    ball.x = f.x;
    ball.z = f.z;
    ball.vx = ball.vz = 0;
    const r0 = ball.radius;
    const ev = run(g, 200, (gg) => {
      gg.copter.x = f.x + 900;
      gg.copter.z = f.z;
      gg.copter.y = 400;
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'snowHiss')).toBe(true);
    expect(f.state).not.toBe('burning');
    expect(g.snowball!.radius).toBeLessThan(r0);
  });

  test('the mission ends at nine: three researchers, two masts and four fires (Mission.ls)', () => {
    const g = new Game(LEVEL7);
    g.start();
    for (const s of g.survivors) s.state = 'aboard';
    g.towers[0].state = 'up';
    g.towers[0].tilt = 0;
    for (const f of g.fires) f.state = 'out';
    expect(g.snowDone).toBe(8);
    run(g, 5, NO_CONTROLS);
    expect(g.mission).toBe('running');
    g.towers[1].state = 'up';
    g.towers[1].tilt = 0;
    expect(g.snowDone).toBe(9);
    run(g, 5, NO_CONTROLS);
    expect(g.mission).toBe('complete');
  });

  test('level 7 is in the level list', () => {
    expect(LEVELS.map((l) => l.id)).toContain('rb7');
    expect(LEVEL7.number).toBe(7);
  });
});

describe('level 8: warheads', () => {
  /** Holds the copter still at (x, y, z) every tick. */
  const hold = (x: number, y: number, z: number) => (g: Game) => {
    g.copter.x = x;
    g.copter.y = y;
    g.copter.z = z;
    g.copter.vx = g.copter.vy = g.copter.vz = 0;
    return NO_CONTROLS;
  };

  test('the open sea of score frame 34: ship base, submarine with three sailors and three warheads, a raft, three bergs', () => {
    const g = new Game(LEVEL8);
    const isl = g.island;
    // No island anywhere: the sea floor is deep under the whole level.
    for (const [x, z] of [[0, 0], [300, -200], [-700, 400]]) expect(isl.terrainHeight(x, z)).toBeLessThan(-100);
    const base = isl.helipads.find((p) => p.isBase)!;
    expect(base.ship).toBe(true);
    expect(isl.start.y).toBe(base.top);
    expect(g.survivors.length).toBe(6);
    expect(g.survivors.filter((s) => s.raft).length).toBe(3);
    expect(g.warheads.length).toBe(3);
    expect(g.bergs.length).toBe(3);
    expect(g.bergEnemies.length).toBe(9);
    expect(isl.bergEnemies.filter((e) => e.gunner).length).toBe(3);
    expect(g.blackCopter).not.toBeNull();
    expect(g.whale).not.toBeNull();
    expect(g.rescueTarget).toBe(6);
  });

  test('a hooked warhead is unscrewed by 40 ticks of pulling up, then hangs on the cable (WarHead.ls)', () => {
    const g = new Game(LEVEL8);
    g.start();
    const h = g.warheads[0];
    h.state = 'stuck';
    g.winch.item = { kind: 'warhead', index: 0 };
    const ev = run(g, 60, (gg) => {
      gg.winch.length = 40;
      return hold(h.x, h.y + 140, h.z)(gg);
    });
    expect(ev.some((e) => e.type === 'warheadLoose')).toBe(true);
    expect(h.state).toBe('cable');
    expect(h.pull).toBeGreaterThan(WARHEAD.pullTicks);
    // It cannot be wound in (cableState = #GODOWN).
    expect(g.winch.lowering).toBe(true);
  });

  test('lowered over the ship, the warhead drops into the hold for 500 points', () => {
    const g = new Game(LEVEL8);
    g.start();
    const h = g.warheads[1];
    h.state = 'cable';
    g.winch.item = { kind: 'warhead', index: 1 };
    // Keep the black helicopter out of it.
    g.blackCopter = null;
    const [hx, hy, hz] = g.island.holdPoint();
    const score = g.score;
    const ev = run(g, 200, hold(hx, hy + 90, hz));
    expect(ev.some((e) => e.type === 'warheadHome')).toBe(true);
    expect(h.state).toBe('home');
    expect(g.warheadsHome).toBe(1);
    expect(g.winch.item).toBeNull();
    expect(g.score - score).toBeGreaterThanOrEqual(WARHEAD.points);
  });

  test('the black helicopter lowers its claw onto a carried warhead and flies off with it; it can be snatched back', () => {
    const g = new Game(LEVEL8);
    g.start();
    const h = g.warheads[0];
    h.state = 'cable';
    g.winch.item = { kind: 'warhead', index: 0 };
    const sub = g.island.sub!;
    // Hover well away from the ship with the warhead dangling.
    const ev = run(g, 900, (gg) => {
      gg.winch.length = 60;
      return hold(sub.x, 150, sub.z + 300)(gg);
    });
    expect(ev.some((e) => e.type === 'warheadStolen')).toBe(true);
    expect(h.state).toBe('claw');
    expect(g.blackCopter!.got).toBe(true);
    expect(g.winch.item).toBeNull();
    // Reach the claw with the cable guy after 30 ticks: back on the cable.
    h.stolen = WARHEAD.stolenTicks + 1;
    const back = run(g, 6, (gg) => {
      const bc = gg.blackCopter!;
      bc.vx = bc.vy = bc.vz = 0;
      // Straight above it, with the cable guy's feet at the warhead on the claw.
      hold(bc.x, bc.y + 65, bc.z)(gg);
      const [, hy] = hookPoint(gg.copter);
      const feetY = h.y + 6;
      gg.winch.length = hy - (feetY + WINCH.feet);
      gg.winch.x = bc.x;
      gg.winch.y = feetY + WINCH.feet;
      gg.winch.z = bc.z;
      gg.winch.vx = gg.winch.vy = gg.winch.vz = 0;
      return NO_CONTROLS;
    });
    expect(back.some((e) => e.type === 'warheadBack')).toBe(true);
    expect(g.winch.item?.kind).toBe('warhead');
  });

  test('the rotor wash tilts a berg until its soldiers slide into the sea (IceBerg.ls, BergEnemy.ls)', () => {
    const g = new Game(LEVEL8);
    g.start();
    const b = g.island.bergs[0];
    const ev = run(g, 200, hold(b.x + 40, b.top + 30, b.z));
    const st = g.bergs[0];
    expect(Math.hypot(st.tx, st.tz)).toBeGreaterThan(5);
    const mine = g.bergEnemies.filter((_, i) => g.island.bergEnemies[i].berg === 0);
    expect(mine.every((e) => e.state !== 'on')).toBe(true);
    expect(ev.filter((e) => e.type === 'enemyPlop').length).toBeGreaterThanOrEqual(3);
  });

  test('the gunner fires a homing missile that hits a hovering copter for 19% (Missile.ls)', () => {
    const g = new Game(LEVEL8);
    g.start();
    const b = g.island.bergs[1];
    const before = g.copter.damage;
    const ev = run(g, 300, hold(b.x + 200, 120, b.z + 150));
    expect(ev.some((e) => e.type === 'missileLaunch')).toBe(true);
    expect(ev.some((e) => e.type === 'missileHit')).toBe(true);
    expect(g.copter.damage - before).toBeGreaterThanOrEqual(MISSILE.damage);
    // Out of range nobody fires.
    const far = new Game(LEVEL8);
    for (const e of far.island.bergEnemies) expect(Math.hypot(far.island.bergs[e.berg].x, far.island.bergs[e.berg].z)).toBeGreaterThan(BERG_ENEMY.range + 60);
    far.start();
    // In the middle of the level every gunner is more than a screen away.
    const quiet = run(far, 300, hold(0, 200, 0));
    expect(quiet.some((e) => e.type === 'missileLaunch')).toBe(false);
    expect(BERG_ENEMY.range).toBeGreaterThan(0);
  });

  test('touching the whale spout makes it roll and slap the cable guy away for 500 points (Whale.ls)', () => {
    const g = new Game(LEVEL8);
    g.start();
    const [sx, sy, sz] = g.whaleSpout();
    const score = g.score;
    const ev = run(g, 120, (gg) => {
      if (gg.whale!.state === 'wait' && gg.tick < 20) {
        gg.winch.length = 50;
        gg.winch.x = sx;
        gg.winch.y = sy + WINCH.feet;
        gg.winch.z = sz;
      }
      return hold(sx + 30, sy + 100, sz)(gg);
    });
    expect(ev.some((e) => e.type === 'whaleSlap')).toBe(true);
    expect(g.score - score).toBeGreaterThanOrEqual(500);
  });

  test('the mission ends with six sailors home and three warheads in the hold (Mission.ls)', () => {
    const g = new Game(LEVEL8);
    g.start();
    for (const s of g.survivors) s.state = 'home';
    g.warheads[0].state = 'home';
    g.warheads[1].state = 'home';
    run(g, 5, NO_CONTROLS);
    expect(g.mission).toBe('running');
    g.warheads[2].state = 'home';
    run(g, 5, NO_CONTROLS);
    expect(g.mission).toBe('complete');
  });
});

describe('level 9: the volcano', () => {
  test('a volcanic island with a crater in the middle, a base pad, and the cable guy on the black helicopter\'s claw', () => {
    const g = new Game(LEVEL9);
    const isl = g.island;
    // The crater rim stands above the lava pool in the middle.
    const rim = isl.terrainHeight(isl.radius * 0.17, 0);
    const floor = isl.terrainHeight(0, 0);
    expect(rim).toBeGreaterThan(floor + 40);
    expect(isl.lavaPool().y).toBeGreaterThan(floor);
    expect(isl.helipads.some((p) => p.isBase)).toBe(true);
    expect(g.blackCopter?.mode).toBe('attack');
    expect(g.volcanoGuy?.state).toBe('claw');
    expect(g.survivors.length).toBe(0);
  });

  test('there is no winch: the cable guy is the hostage', () => {
    const g = new Game(LEVEL9);
    g.start();
    run(g, 20, (gg) => ({ ...NO_CONTROLS, winch: gg.tick % 4 < 2 }));
    expect(g.winch.length).toBe(0);
    expect(g.winch.lowering).toBe(false);
  });

  test('it only fires while the copter is chased fast, then flees after ten missiles (VolcanoCopter.ls)', () => {
    const g = new Game(LEVEL9);
    g.start();
    const b = g.blackCopter!;
    // Hovering: no missiles however long.
    const calm = run(g, 400, (gg) => {
      gg.copter.vx = gg.copter.vz = 0;
      gg.copter.y = 200;
      gg.copter.vy = 0;
      return NO_CONTROLS;
    });
    expect(calm.some((e) => e.type === 'missileLaunch')).toBe(false);
    // Flying fast (held at 6 px a tick, so nothing hits): ten missiles, then it flees.
    g.copter.damage = 0;
    let launches = 0;
    for (let t = 0; t < 3000 && b.mode === 'attack'; t++) {
      const ev = run(g, 1, (gg) => {
        gg.copter.vx = 6;
        gg.copter.vz = 0;
        gg.copter.vy = 0;
        gg.copter.y = 250;
        gg.copter.damage = 0;
        return NO_CONTROLS;
      });
      launches += ev.filter((e) => e.type === 'missileLaunch').length;
    }
    expect(launches).toBe(VOLCANO_COPTER.missiles);
    expect(b.mode).toBe('flee');
  });

  test('a volcano missile costs 34%', () => {
    const g = new Game(LEVEL9);
    g.start();
    const c = g.copter;
    const m = g.missile;
    Object.assign(m, { state: 'fly', x: c.x + 60, y: c.y + 8, z: c.z, dx: -1, dy: 0, dz: 0, speed: 6, age: 0, damage: VOLCANO_MISSILE.damage, kick: VOLCANO_MISSILE.kick });
    const ev = run(g, 5, (gg) => {
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'missileHit')).toBe(true);
    expect(c.damage).toBeGreaterThanOrEqual(VOLCANO_MISSILE.damage);
  });

  test('fleeing low, it drops the cable guy; once he lands the mission is complete (VolcanoGuy.ls, Mission.ls)', () => {
    const g = new Game(LEVEL9);
    g.start();
    const b = g.blackCopter!;
    b.mode = 'flee';
    b.fired = VOLCANO_COPTER.missiles;
    const ev = run(g, 600, (gg) => {
      gg.copter.vx = gg.copter.vy = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(ev.some((e) => e.type === 'guyDropped')).toBe(true);
    expect(ev.some((e) => e.type === 'guyFree')).toBe(true);
    expect(g.volcanoGuy!.state).toBe('free');
    expect(g.mission).toBe('complete');
  });

  test('the lava in the crater burns the copter', () => {
    const g = new Game(LEVEL9);
    g.start();
    const pool = g.island.lavaPool();
    run(g, 20, (gg) => {
      gg.copter.x = 0;
      gg.copter.z = 0;
      gg.copter.y = pool.y + 10;
      gg.copter.vx = gg.copter.vz = 0;
      return NO_CONTROLS;
    });
    expect(g.copter.damage).toBeGreaterThan(10);
  });

  test('all nine levels are in the list', () => {
    expect(LEVELS.map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
