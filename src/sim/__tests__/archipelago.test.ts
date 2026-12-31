import { describe, expect, test } from 'vitest';
import { Archipelago, themeAt } from '../archipelago';
import { bank, buy, closeShift, kitOf, mergeCareer, newCareer, priceOf, rankOf, sanitizeCareer, STANDARD_KIT, UPGRADES } from '../career';
import { Game, GameOptions } from '../game';
import { ARCHIPELAGO, ISLES } from '../missions/archipelagoMap';
import { DutyScript, PAY } from '../missions/duty';
import { Bot } from './bot';

const idle = { pitch: 0, roll: 0, yaw: 0, lift: 0, brake: false, winch: false };

function shift(seed: number, options: GameOptions = {}): { b: Bot; s: DutyScript } {
  const g = new Game(ARCHIPELAGO, 0, 'mission', { seed, ...options });
  g.windScale = 0.5;
  g.start();
  return { b: new Bot(g), s: g.script as DutyScript };
}

/** Lands on the nearest pad that will do. */
function land(b: Bot, base: boolean, until: () => boolean): void {
  const p = b.g.nearestPad((h) => h.isBase || !base)!;
  b.land(p.x, p.z, p.top, until, 4000);
}

/** Answers whatever the pointer says, as a player would. */
function work(b: Bot, s: DutyScript, ticks: number): void {
  const { g } = b;
  const c = g.copter;
  while (!b.over && g.tick < ticks) {
    const t = s.target();
    if (!t) {
      for (let i = 0; i < 30; i++) b.step(b.stick(c.x, 150, c.z));
      continue;
    }
    if (t.label === 'Refuel here' || c.fuel < 30) {
      land(b, false, () => c.fuel > 95);
      continue;
    }
    if (t.label.startsWith('Bring them')) {
      land(b, true, () => !g.survivors.some((v) => v.state === 'aboard'));
      continue;
    }
    const fire = g.fires.find((f) => f.x === t.x && f.z === t.z && f.state === 'burning');
    if (fire) {
      const a = Math.atan2(c.z - fire.z, c.x - fire.x);
      const x = fire.x + Math.cos(a) * 125;
      const z = fire.z + Math.sin(a) * 125;
      let held = false;
      b.follow(() => ({ x, y: g.island.surfaceAt(x, z).height, z }), 130, () => fire.state !== 'burning', 1500, () => {
        held ||= Math.hypot(x - c.x, z - c.z) < 20 && Math.hypot(c.vx, c.vz) < 0.6;
        return g.hose.spraying ? b.spray(fire.x, fire.z) : held ? { winch: true } : {};
      });
      continue;
    }
    const who = g.survivors.find((v) => v.x === t.x && v.z === t.z && v.state === 'waiting');
    if (who) b.follow(() => who, 13 + 80, () => g.winch.item !== null || (who.state !== 'waiting' && who.state !== 'cable'), 2400, (near) => {
      if (near || g.winch.length > 0) b.cable(g.winch.length < 80 || !near);
    });
    b.reel();
  }
}

describe('the archipelago', () => {
  const g = new Game(ARCHIPELAGO, 0, 'mission', { seed: 1 });
  const isl = g.island as Archipelago;

  test('is as many isles as it says, apart from each other, with land under each', () => {
    expect(isl.isles.length).toBe(ISLES.length);
    isl.isles.forEach((a, i) => {
      expect(isl.isleAt(a.x, a.z)?.name).toBe(a.name);
      isl.isles.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.land.radius + b.land.radius + 800));
      expect(Math.hypot(a.x, a.z) + a.land.radius).toBeLessThan(isl.playRadius);
    });
    expect(isl.terrainHeight(-6000, 6000)).toBeLessThan(-100);
  });

  test('has three bases and pads for fuel that are not too far apart', () => {
    expect(isl.helipads.filter((p) => p.isBase).length).toBe(3);
    for (const p of isl.helipads) {
      expect(isl.surfaceAt(p.x, p.z).pad).toBeGreaterThanOrEqual(0);
      expect(Math.min(...isl.helipads.filter((o) => o !== p).map((o) => Math.hypot(o.x - p.x, o.z - p.z)))).toBeLessThan(5500);
    }
    expect(themeAt(isl, isl.isles[3].x, isl.isles[3].z)).toBe('snow');
    expect(themeAt(isl, 0, 0)).toBeUndefined();
  });

  test('burns whoever dips into the lava of its volcano', () => {
    const v = isl.isles.find((p) => p.land.level.crater)!;
    const { b } = shift(1);
    Object.assign(b.g.copter, { x: v.x, z: v.z, y: v.land.lavaPool().y + 4 });
    b.step(idle);
    expect(b.g.copter.damage).toBeGreaterThan(1);
  });
});

describe('on duty', () => {
  test('a shift nobody works ends after five missed calls, and earns nothing', () => {
    const { b, s } = shift(3);
    for (let i = 0; i < 30000 && !b.over; i++) b.step(idle);
    expect(b.g.mission).toBe('complete');
    expect(s.missed).toBe(5);
    expect(s.earned).toBe(0);
  });

  test('calls come from all over the map and can be worked, for pay', () => {
    const { b, s } = shift(4);
    work(b, s, 30 * 60 * 12);
    const calls = b.events.filter((e) => e.type === 'call');
    expect(new Set(calls.map((e) => e.place)).size).toBeGreaterThan(4);
    expect(s.answered).toBeGreaterThan(8);
    const paid = b.events.filter((e) => e.type === 'paid');
    expect(paid.length).toBe(s.answered);
    expect(paid.reduce((sum, e) => sum + e.amount, 0)).toBe(s.earned);
    expect(s.earned / s.answered).toBeGreaterThan(80);
    expect(s.earned / s.answered).toBeLessThan(400);
  }, 60000);

  test('every place a call can come from can be reached by the cable', () => {
    for (let seed = 1; seed < 9; seed++) {
      const { b, s } = shift(seed, { rank: 5 });
      for (let i = 0; i < 12000 && !b.over; i++) {
        for (const e of b.step(idle)) {
          if (e.type !== 'call') continue;
          expect(e.pay).toBeGreaterThanOrEqual(PAY.each.land);
          const call = s.calls[s.calls.length - 1];
          if (call.kind === 'fire') {
            const theme = themeAt(b.g.island, e.x, e.z);
            if (theme) expect(b.g.fires[call.who[0]].bare).toBe(true);
            continue;
          }
          for (const who of call.who.map((k) => b.g.survivors[k])) expect(who.y).toBeCloseTo(call.kind === 'rig' ? b.g.island.surfaceAt(who.x, who.z).height : Math.max(-7, b.g.island.terrainHeight(who.x, who.z)), 0);
        }
      }
    }
  });

  test('the pilot can end the shift', () => {
    const { b, s } = shift(5);
    b.step(idle);
    s.finish();
    b.step(idle);
    expect(b.g.mission).toBe('complete');
  });

  test('an empty tank turns the pointer to the nearest pad', () => {
    const { b, s } = shift(6);
    for (let i = 0; i < 200; i++) b.step(idle);
    const c = b.g.copter;
    Object.assign(c, { y: 200, x: 4000, z: 1500, fuel: 20 });
    b.step(idle);
    expect(s.target()?.label).toBe('Refuel here');
    const pad = b.g.nearestPad()!;
    expect(b.g.padWanted(pad)).toBe(true);
    expect(s.placeOf(pad)).toBe('Green Horn');
  });

  test('the upgrades do what they say', () => {
    const use = (tank: number) => {
      const { b } = shift(7, { kit: { ...STANDARD_KIT, tank } });
      for (let i = 0; i < 300; i++) b.step(b.stick(0, 200, 0));
      return 100 - b.g.copter.fuel;
    };
    expect(use(1) / use(1.5)).toBeCloseTo(1.5, 1);

    const { b } = shift(7, { kit: { cable: 160, tank: 1, seats: 5 } });
    expect(b.g.cabinFree).toBe(5);
    let most = 0;
    for (let i = 0; i < 500; i++) {
      b.cable(true);
      b.step(b.stick(b.g.island.start.x, 290, b.g.island.start.z));
      most = Math.max(most, b.g.winch.length);
    }
    expect(most).toBe(160);
  });
});

describe('the career', () => {
  test('pays, promotes and sells upgrades', () => {
    const c = newCareer();
    expect(kitOf(c)).toEqual(STANDARD_KIT);
    expect(buy(c, 'cable')).toBe(false);
    for (let i = 0; i < 10; i++) bank(c, 200, 1);
    expect(rankOf(c.calls)).toBe(1);
    expect(buy(c, 'cable')).toBe(true);
    expect(c.money).toBe(2000 - UPGRADES[0].prices[0]);
    expect(kitOf(c).cable).toBe(130);
    c.money = 1e6;
    for (const { id, prices } of UPGRADES) for (let i = 0; i <= prices.length; i++) buy(c, id);
    expect(kitOf(c)).toEqual({ cable: 200, tank: 1.8, seats: 5 });
    expect(priceOf(c, 'seat')).toBeNull();
  });

  test('a wreck costs half of the shift, never more than there is', () => {
    const c = newCareer();
    c.money = 1000;
    bank(c, 300, 2);
    const r = closeShift(c, { calls: 1, people: 2, pay: 300 }, true);
    expect(r.lost).toBe(150);
    expect(c.money).toBe(1150);
    expect(c.earned).toBe(150);
    expect(c.shifts).toBe(1);
    c.money = 10;
    expect(closeShift(c, { calls: 1, people: 2, pay: 300 }, true).lost).toBe(10);
    expect(closeShift(c, { calls: 3, people: 2, pay: 900 }, false)).toMatchObject({ lost: 0, bestCalls: true, bestPay: true });
  });

  test('survives a damaged save, and the further one wins', () => {
    expect(sanitizeCareer(null)).toEqual(newCareer());
    expect(sanitizeCareer({ money: -5, calls: 'x', upgrades: { cable: 99, tank: 2 } }).upgrades).toEqual({ cable: 3, tank: 2, seat: 0 });
    const a = { ...newCareer(), calls: 5, money: 10, bestPay: 900 };
    const b = { ...newCareer(), calls: 9, money: 1 };
    expect(mergeCareer(a, b)).toMatchObject({ calls: 9, money: 1, bestPay: 900 });
  });

  test('ranks draw larger crews, never more than the cabin holds', () => {
    for (const seats of [4, 5]) {
      const { b, s } = shift(11, { rank: 5, kit: { ...STANDARD_KIT, seats } });
      let most = 0;
      for (let i = 0; i < 9000 && !b.over; i++) if (b.step(idle).some((e) => e.type === 'call')) most = Math.max(most, s.calls[s.calls.length - 1].who.length);
      expect(most).toBeLessThanOrEqual(seats);
    }
  });
});
