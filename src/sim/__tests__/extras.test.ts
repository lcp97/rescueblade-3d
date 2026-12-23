import { describe, expect, test } from 'vitest';
import { BONUS } from '../bonus';
import { NO_CONTROLS } from '../copter';
import { betterOf, dailyFor, shareText } from '../daily';
import { Game, GameEvent } from '../game';
import { INJURED } from '../injured';
import { LEVEL1, LEVEL4, LEVEL5, LEVELS } from '../level';
import { BERMUDA, EXTRA, missionAfter, MISSIONS } from '../missions';
import { Radio } from '../radio';
import { SurpriseKind, Surprises, SURPRISE } from '../surprises';
import { Bot } from './bot';

const fly = (g: Game, ticks: number, each?: (e: GameEvent[]) => void) => {
  for (let i = 0; i < ticks; i++) {
    const e = g.step({ ...NO_CONTROLS });
    each?.(e);
  }
};

describe('list of missions', () => {
  test('ids and numbers are unique, and every one can be built', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(new Set(MISSIONS.map((m) => m.number)).size).toBe(MISSIONS.length);
    for (const m of [...BERMUDA, ...EXTRA]) {
      const g = new Game(m);
      expect(g.script, m.id).not.toBeNull();
      expect(m.tag, m.id).toBeTruthy();
      expect(m.call, m.id).toBeTruthy();
      fly(g, 5);
      expect(g.mission).toBe('briefing');
    }
  });

  test('the next mission stays in the same group', () => {
    expect(missionAfter('rb9')).toBeUndefined();
    expect(missionAfter('b1')?.id).toBe('b2');
    expect(missionAfter('c1')).toBeUndefined();
    expect(missionAfter('s1')?.id).toBe('s2');
  });
});

describe('challenge of the day', () => {
  test('the same date gives the same challenge, and nine days give nine levels', () => {
    expect(dailyFor('2026-12-23')).toEqual(dailyFor('2026-12-23'));
    const n = LEVELS.length;
    const first = Math.ceil(Date.parse('2026-12-23') / 86_400_000 / n) * n;
    const ids = Array.from({ length: n }, (_, i) => dailyFor(new Date((first + i) * 86_400_000).toISOString().slice(0, 10)).level.id);
    expect(new Set(ids).size).toBe(n);
  });

  test('keeps the better result and counts the tries', () => {
    const a = { score: 100, ticks: 900, damage: 3, medal: 'silver' as const, goals: 1, tries: 1 };
    const best = betterOf(betterOf(undefined, a), { ...a, score: 50 });
    expect(best).toMatchObject({ score: 100, tries: 2 });
    const text = shareText(dailyFor('2026-12-23'), { ...a, ticks: 95 * 30 }, 'https://example.org/');
    expect(text).toContain('23/12/2026');
    expect(text).toContain('1:35');
    expect(text).toContain('⭐▫️▫️');
  });
});

describe('surprises', () => {
  // Building an island takes a while: one is enough to draw from many seeds.
  const storm = new Game(LEVEL5);
  const draw = (seed: number) => new Surprises(storm, seed).list;

  test('the same seed gives the same flight, and there is not always one', () => {
    const kinds = (seed: number) => draw(seed).map((s) => `${s.kind}@${s.at}`);
    expect(kinds(7)).toEqual(kinds(7));
    const all = Array.from({ length: 60 }, (_, i) => kinds(i));
    expect(all.some((k) => k.length === 0)).toBe(true);
    expect(all.some((k) => k.length === 2)).toBe(true);
    expect(new Set(all.flat().map((k) => k.split('@')[0])).size).toBe(4);
  });

  test('without the option a flight is as it always was', () => {
    expect(new Game(LEVEL5, 0, 'mission', { seed: 3 }).surprises).toBeNull();
    expect(new Game(LEVEL5, 0, 'free', { seed: 3, surprises: true }).surprises).toBeNull();
  });

  const only = (kind: SurpriseKind) => {
    for (let seed = 0; ; seed++) {
      const list = draw(seed);
      if (list.length === 1 && list[0].kind === kind) return new Game(LEVEL5, 0, 'mission', { seed, surprises: true });
    }
  };

  test('a raft drifts with its people still on it', () => {
    const g = only('drift');
    g.start();
    const before = g.island.rafts.map((r) => ({ ...r }));
    fly(g, SURPRISE.first[1] + 600);
    const { raft } = g.surprises!;
    const r = g.island.rafts[raft];
    expect(Math.hypot(r.x - before[raft].x, r.z - before[raft].z)).toBeGreaterThan(60);
    expect(g.island.terrainHeight(r.x, r.z)).toBeLessThan(-20);
    for (const s of g.survivors) if (s.raftIndex === raft) expect(Math.hypot(s.x - r.x, s.z - r.z)).toBeLessThan(r.radius);
  });

  test('the wreck goes down and leaves its people afloat', () => {
    const g = only('sinking');
    g.start();
    fly(g, SURPRISE.first[1] + SURPRISE.sinkTicks + 60);
    expect(g.surprises!.sunk).toBe(SURPRISE.sinkDepth);
    const crew = g.survivors.filter((s) => s.wreckSeat);
    expect(crew).toHaveLength(7);
    for (const s of crew) expect(s.y).toBeGreaterThan(-25);
  });
});

describe('injured survivors', () => {
  test('are drawn from the seed, get worse and faint', () => {
    const g = new Game(LEVEL4, 0, 'mission', { seed: 1 });
    const hurt = g.survivors.filter((s) => s.injury);
    expect(hurt).toHaveLength(2);
    expect(new Game(LEVEL4).survivors.some((s) => s.injury)).toBe(false);
    g.start();
    expect(g.nextTarget()?.kind).toBe('injured');
    let fainted = 0;
    fly(g, INJURED.first + INJURED.more + 5, (ev) => (fainted += ev.filter((e) => e.type === 'fainted').length));
    expect(fainted).toBe(2);
    expect(g.nextTarget()?.kind).toBe('survivor');
    expect(g.bonus.states[0]).toBe('lost');
  });

  test('brought home in time they are worth more', () => {
    const g = new Game(LEVEL4, 0, 'mission', { seed: 1 });
    g.start();
    const s = g.survivors.find((v) => v.injury)!;
    s.state = 'aboard';
    const ev: GameEvent[] = [];
    fly(g, 40, (e) => ev.push(...e));
    expect(ev.some((e) => e.type === 'injuredHome' && e.bonus > INJURED.points)).toBe(true);
    expect(g.stats.inTime).toBe(1);
  });
});

describe('bonus goals', () => {
  test('three for each mission outside the school', () => {
    for (const m of MISSIONS) expect(BONUS[m.id]?.length ?? 0, m.id).toBe(m.id.startsWith('s') ? 0 : 3);
  });

  test('a goal to keep is lost by one slip, and pays only at the end', () => {
    const g = new Game(LEVEL1);
    g.start();
    fly(g, 3);
    expect(g.bonus.states).toEqual(['open', 'open', 'open']);
    g.stats.gullsHit = 1;
    const ev: GameEvent[] = [];
    fly(g, 1, (e) => ev.push(...e));
    expect(ev).toContainEqual({ type: 'bonusGoal', index: 1, state: 'lost' });
    expect(g.bonus.bits).toBe(0);
    g.mission = 'complete';
    fly(g, 1);
    expect(g.bonus.bits).toBe(0b001);
  });
});

describe('radio', () => {
  test('calls the mission, and an alarm cuts in', () => {
    const g = new Game(LEVEL1);
    const radio = new Radio(g, () => 0);
    radio.step(g.start());
    fly(g, 40, (e) => radio.step(e));
    expect(radio.line?.weight).toBe(1);
    g.copter.fuel = 20;
    fly(g, 2, (e) => radio.step(e));
    expect(radio.line?.weight).toBe(2);
    expect(radio.line?.text).toMatch(/fuel/i);
  });
});

describe('Pro controls', () => {
  test('the throttle stays where it is put and the tilt is held', () => {
    const g = new Game(LEVEL1, 0, 'mission', { pro: true });
    g.windScale = 0;
    g.start();
    const c = g.copter;
    for (let i = 0; i < 40; i++) g.step({ ...NO_CONTROLS, lift: 1 });
    expect(c.throttle).toBeGreaterThan(1.3);
    fly(g, 20);
    expect(c.vy).toBeGreaterThan(1);
    for (let i = 0; i < 8; i++) g.step({ ...NO_CONTROLS, pitch: 0.5 });
    const tilt = c.pitch;
    expect(tilt).toBeGreaterThan(3);
    fly(g, 20);
    expect(c.pitch).toBeCloseTo(tilt, 5);
  });

  test('a level can be flown with them', () => {
    const g = new Game(LEVEL1, 0, 'mission', { pro: true });
    g.windScale = 0;
    g.start();
    const b = new Bot(g);
    const c = g.copter;
    const pad = g.island.start;
    // Up to 120 and hold: the throttle is worked in small steps, as a pilot would.
    for (let i = 0; i < 900; i++) {
      const want = 1 + Math.max(-0.3, Math.min(0.3, (120 - c.y) * 0.01 - c.vy * 0.12));
      b.step({ ...b.stick(pad.x, 120, pad.z), lift: Math.max(-1, Math.min(1, (want - c.throttle) * 20)) });
    }
    expect(Math.abs(c.y - 120)).toBeLessThan(12);
    expect(c.damage).toBe(0);
  });
});
