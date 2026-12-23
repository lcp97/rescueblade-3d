import { describe, expect, test } from 'vitest';
import { Game } from '../game';
import { AIR_LIFT, DAY1, DAY2, DAY3, DAY4, SCHOOL_GLIDE, SCHOOL_LOAD, SCHOOL_MARKS, SCHOOL_SLALOM } from '../missions';
import { AlienScript } from '../missions/aliens';
import { CargoScript, LOADS } from '../missions/cargo';
import { MonsterScript } from '../missions/monsters';
import { MarksScript, SlalomScript } from '../missions/school';
import { DIVE, SubmarineScript } from '../missions/submarine';
import type { LevelDef } from '../level';
import { Bot } from './bot';

function begin(level: LevelDef): Bot {
  const g = new Game(level);
  g.windScale = 0.5;
  g.start();
  return new Bot(g);
}

function carry(b: Bot): void {
  const { g } = b;
  const s = g.script as CargoScript;
  for (let guard = 0; guard < 12 && !b.over; guard++) {
    const i = s.loads.findIndex((l) => l.state === 'depot');
    if (i < 0) {
      if (s.done) break;
      b.follow(() => ({ x: g.copter.x, y: g.copter.y, z: g.copter.z }), 0, () => s.loads.some((l) => l.state === 'depot'), 200);
      continue;
    }
    b.refuel(70);
    const l = s.loads[i];
    const h = LOADS[l.kind].height;
    b.follow(() => ({ x: l.x, y: l.y + h, z: l.z }), 13 + 70, () => l.state === 'cable', 2400, (near) => {
      if (near || g.winch.length > 0) b.cable(true);
    });
    const site = s.sites[i];
    // Lift it clear, carry it over, then come down slowly.
    const hang = () => g.winch.length + 13 + 9 + h;
    let low = 200;
    b.follow(() => ({ x: site.x, y: 0, z: site.z }), 200, () => l.state !== 'cable', 3000, () => {
      const c = g.copter;
      const d = Math.hypot(site.x - c.x, site.z - c.z);
      if (d > 12 || Math.hypot(g.winch.vx, g.winch.vz) > 1) low = Math.max(low, c.y);
      else low = Math.max(site.y + hang() - 14, low - 1);
      return { lift: Math.max(-1, Math.min(1, ((d > 45 ? 225 : low) - c.y) * 0.08 - c.vy * 0.6)) };
    });
  }
}

describe('missions of their own can be completed with the player\'s controls', () => {
  test('air lift', () => {
    const b = begin(AIR_LIFT);
    carry(b);
    expect(b.g.mission).toBe('complete');
  });

  test('swinging load', () => {
    const b = begin(SCHOOL_LOAD);
    carry(b);
    expect(b.g.mission).toBe('complete');
  });

  test('slalom', () => {
    const b = begin(SCHOOL_SLALOM);
    const s = b.g.script as SlalomScript;
    const c = b.g.copter;
    while (!b.over && b.g.tick < 6000) {
      const gate = s.gates[s.next];
      if (!gate) break;
      // Through the middle: aim past it.
      const d = Math.hypot(gate.x - c.x, gate.z - c.z) || 1;
      b.step(b.stick(gate.x + ((gate.x - c.x) / d) * 60, 80, gate.z + ((gate.z - c.z) / d) * 60, 6));
    }
    expect(b.g.mission).toBe('complete');
  });

  test('spot landing', () => {
    const b = begin(SCHOOL_MARKS);
    const s = b.g.script as MarksScript;
    for (let i = 0; i < 4; i++) b.land(s.marks[i].x, s.marks[i].z, s.marks[i].y, () => s.next > i);
    expect(b.g.mission).toBe('complete');
    expect(s.average).toBeLessThan(11);
  });

  test('engine off', () => {
    const b = begin(SCHOOL_GLIDE);
    const { g } = b;
    const c = g.copter;
    const pad = g.island.start;
    while (!b.over && g.tick < 6000) {
      const agl = c.y - 16 - pad.y;
      const st = b.stick(pad.x, 0, pad.z, 9);
      // Glide in nose down, then flare.
      st.lift = agl < 34 ? Math.max(0, Math.min(1, (-0.9 - c.vy) * 1.2)) : 0;
      b.step(st);
    }
    expect(g.mission).toBe('complete');
  });

  test('day 1: the tornado', () => {
    const b = begin(DAY1);
    b.rescue((i) => b.g.survivors[i], 12);
    expect(b.g.mission).toBe('complete');
  });

  test('day 2: the aliens', () => {
    const b = begin(DAY2);
    const { g } = b;
    const s = g.script as AlienScript;
    fires(b);
    nuts(b, () => s.ufo.state === 'hunt', () => s.ufo, 75);
    b.fetch(() => s.ufo, 14, 70);
    // Under the mother ships there is only room for a short cable.
    b.rescue((i) => g.survivors[i], 12, 53);
    expect(g.mission).toBe('complete');
  });

  test('day 3: the monsters', () => {
    const b = begin(DAY3);
    const { g } = b;
    fires(b);
    b.rescue((i) => g.survivors[i], 12);
    expect(g.mission).toBe('complete');
  });

  test('day 3: water and coconuts send a Bodzilla back under', () => {
    const b = begin(DAY3);
    const { g } = b;
    const s = g.script as MonsterScript;
    b.step(b.stick(g.copter.x, 200, g.copter.z));
    const z = s.bodzillas[2];
    b.follow(() => ({ x: z.x, y: 0, z: z.z }), 150, () => z.mode === 'gone', 3000, (near) => {
      const [mx, , mz] = s.mouth(z);
      return near ? b.spray(mx, mz) : undefined;
    });
    expect(z.mode).toBe('gone');
  });

  test('day 4: the submarine', () => {
    const b = begin(DAY4);
    const { g } = b;
    const s = g.script as SubmarineScript;
    for (const p of s.planes) {
      let held = 0;
      b.follow(() => ({ x: p.x, y: p.y, z: p.z }), 110, () => p.done, 2400, (near) => {
        if (g.winch.length < 60) {
          if (near || g.winch.length > 0) b.cable(true);
          return;
        }
        held = (held + 1) % 40;
        return { winch: held > 0 && held < DIVE.hold + 3 };
      });
      b.reel();
      b.refuel();
    }
    g.pickups.forEach((p) => {
      if (p.kind === 'treasure' && !b.over) for (let k = 0; k < 3 && p.state !== 'delivered'; k++) {
        b.refuel();
        b.fetch(() => p, p.state === 'held' ? 14 : 10);
      }
    });
    expect(g.mission).toBe('complete');
  });
});

function fires(b: Bot): void {
  const { g } = b;
  for (const f of g.fires) {
    b.refuel(60);
    // Stay 130 px short of it, on the side the copter comes from, out of the heat (80), and swing the jet onto it.
    const d = Math.hypot(g.copter.x - f.x, g.copter.z - f.z) || 1;
    const x = f.x + ((g.copter.x - f.x) / d) * 130;
    const z = f.z + ((g.copter.z - f.z) / d) * 130;
    b.follow(() => ({ x, y: 0, z }), 190, () => f.state !== 'burning', 2400, (near) => (near ? b.spray(f.x, f.z) : undefined));
  }
}

function nuts(b: Bot, wanted: () => boolean, at: () => { x: number; y: number; z: number }, up: number): void {
  const { g } = b;
  for (let guard = 0; guard < 8 && wanted() && !b.over; guard++) {
    b.refuel();
    if (g.hose.nuts <= 0) {
      const sack = g.pickups.find((p) => p.kind === 'coconuts' && p.state === 'waiting');
      if (!sack) break;
      b.fetch(() => sack, 10);
    }
    b.follow(at, up, () => !wanted() || g.hose.nuts <= 0 || g.copter.fuel < 25, 1800, () => ({ winch: Math.hypot(at().x - g.copter.x, at().z - g.copter.z) < 170 }));
  }
}
