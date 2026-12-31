import { describe, expect, test } from 'vitest';
import { Game } from '../game';
import { RESCUE_CALLS } from '../missions';
import { CALLS, CallsScript } from '../missions/calls';
import { Bot } from './bot';

function shift(seed: number): { b: Bot; s: CallsScript } {
  const g = new Game(RESCUE_CALLS, 0, 'mission', { seed });
  g.windScale = 0.5;
  g.start();
  return { b: new Bot(g), s: g.script as CallsScript };
}

const idle = { pitch: 0, roll: 0, yaw: 0, lift: 0, brake: false, winch: false };

/** Answers whatever the pointer says, as a player would. */
function work(b: Bot, s: CallsScript, ticks: number): void {
  const { g } = b;
  while (!b.over && g.tick < ticks) {
    const t = s.target();
    if (!t) {
      b.home(() => !!s.target() && g.copter.fuel > 60);
      continue;
    }
    if (t.label === 'Back to base') {
      b.home(() => !g.survivors.some((v) => v.state === 'aboard'));
      continue;
    }
    b.refuel(35);
    const fire = g.fires.find((f) => f.x === t.x && f.z === t.z && f.state === 'burning');
    if (fire) {
      // From beside it, out of the heat.
      const a = Math.atan2(g.copter.z - fire.z, g.copter.x - fire.x);
      const x = fire.x + Math.cos(a) * 125;
      const z = fire.z + Math.sin(a) * 125;
      b.follow(() => ({ x, y: g.island.surfaceAt(x, z).height, z }), 130, () => fire.state !== 'burning', 900, () => {
        const near = Math.hypot(x - g.copter.x, z - g.copter.z) < 20 && Math.hypot(g.copter.vx, g.copter.vz) < 0.6;
        return near || g.hose.spraying ? b.spray(fire.x, fire.z) : {};
      });
      continue;
    }
    const who = g.survivors.find((v) => v.x === t.x && v.z === t.z && v.state === 'waiting');
    if (who) b.follow(() => who, 13 + 80, () => g.winch.item !== null || (who.state !== 'waiting' && who.state !== 'cable'), 900, (near) => {
      if (near || g.winch.length > 0) b.cable(g.winch.length < 80 || !near);
    });
    b.reel();
  }
}

describe('rescue calls', () => {
  test('a shift nobody works ends after five missed calls', () => {
    const { b, s } = shift(3);
    // Safe on its pad, so only the calls can end it.
    for (let i = 0; i < 12000 && !b.over; i++) b.step(idle);
    expect(b.g.mission).toBe('complete');
    expect(s.missed).toBe(CALLS.misses);
    expect(s.answered).toBe(0);
    expect(s.medal()).toBe('bronze');
  });

  test('calls can be answered, come ever faster, and end the shift in the end', () => {
    const { b, s } = shift(4);
    work(b, s, 40000);
    const at: number[] = [];
    for (const e of b.events) if (e.type === 'call') at.push(e.number);
    expect(at.length).toBe(s.count);
    expect(s.answered).toBeGreaterThanOrEqual(CALLS.silver);
    expect(b.over).toBe(true);
  });

  test('the same seed gives the same calls', () => {
    const run = () => {
      const { b } = shift(11);
      for (let i = 0; i < 2400; i++) b.step(idle);
      return b.events.filter((e) => e.type === 'call');
    };
    const first = run();
    expect(first.length).toBeGreaterThan(2);
    expect(run()).toEqual(first);
  });
});
