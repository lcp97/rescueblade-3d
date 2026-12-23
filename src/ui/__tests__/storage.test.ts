import { describe, expect, test } from 'vitest';
import { sanitizeDaily, sanitizeRecords } from '../save';
import { DEFAULT_BINDINGS, DEFAULT_SETTINGS, sanitizeSettings, sanitizeTuning } from '../settings';

describe('saved settings', () => {
  test('nothing saved gives the defaults', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('junk')).toEqual(DEFAULT_SETTINGS);
  });

  test('good values are kept', () => {
    const s = sanitizeSettings({ volume: 0.3, quality: 'low', hints: false, bindings: { brake: ['KeyX'] } });
    expect(s.volume).toBe(0.3);
    expect(s.quality).toBe('low');
    expect(s.hints).toBe(false);
    expect(s.bindings.brake).toEqual(['KeyX']);
    expect(s.bindings.forward).toEqual(DEFAULT_BINDINGS.forward);
  });

  test('damaged values fall back or are clamped', () => {
    const s = sanitizeSettings({ volume: 'loud', wind: 99, quality: 'ultra', shake: 1, bindings: { brake: 'KeyX', winch: [3, 'KeyG', 'KeyH', 'KeyJ'] } });
    expect(s.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(s.wind).toBe(2);
    expect(s.quality).toBe(DEFAULT_SETTINGS.quality);
    expect(s.shake).toBe(DEFAULT_SETTINGS.shake);
    expect(s.bindings.brake).toEqual(DEFAULT_BINDINGS.brake);
    expect(s.bindings.winch).toEqual(['KeyG', 'KeyH']);
  });

  test('the defaults are never shared with what is returned', () => {
    const s = sanitizeSettings({});
    s.bindings.brake.push('KeyZ');
    expect(DEFAULT_BINDINGS.brake).toEqual(['KeyB']);
  });
});

describe('saved records', () => {
  test('good records are kept', () => {
    const r = sanitizeRecords({ rb1: { score: 1500, ticks: 2400, damage: 3, survivors: 2, completed: true, medal: 'gold' } });
    expect(r.rb1).toEqual({ score: 1500, ticks: 2400, damage: 3, survivors: 2, completed: true, medal: 'gold' });
  });

  test('bonus goals and the Pro mark are kept, and only what is known of them', () => {
    const r = sanitizeRecords({ b1: { score: 10, ticks: 5, damage: 0, survivors: 8, completed: true, goals: 0b1101, pro: true } });
    expect(r.b1.goals).toBe(0b101);
    expect(r.b1.pro).toBe(true);
  });

  test('damaged records never reach the menu', () => {
    expect(sanitizeRecords(null)).toEqual({});
    expect(sanitizeRecords([1, 2])).toEqual({});
    const r = sanitizeRecords({ rb1: { score: '<img>', ticks: -5, medal: 'platinum' }, rb2: 7, '<b>': { score: 1 } });
    expect(r.rb1).toEqual({ score: 0, ticks: 0, damage: -1, survivors: 0, completed: false });
    expect(r.rb2).toBeUndefined();
    expect(Object.keys(r)).toEqual(['rb1']);
  });
});

describe('saved challenge of the day', () => {
  const good = { date: '2026-12-23', score: 4200, ticks: 3100, damage: 6, medal: 'silver', goals: 5, tries: 2 };

  test('comes back on the same day only', () => {
    const { date, ...result } = good;
    expect(sanitizeDaily(good, date)).toEqual(result);
    expect(sanitizeDaily(good, '2026-12-24')).toBeUndefined();
  });

  test('damaged results are forgotten', () => {
    for (const bad of [{}, { ...good, score: 'x' }, { ...good, ticks: -1 }, { ...good, medal: 'platinum' }, { ...good, tries: undefined }]) expect(sanitizeDaily(bad, good.date)).toBeUndefined();
  });
});

describe('what the automatic graphics settled on', () => {
  const now = 1.8e12;
  const good = { auto: 'medium', quality: 'medium', scale: 0.85, screen: '10x10@1', time: now - 1000 };

  test('comes back on the same screen', () => {
    expect(sanitizeTuning(good, '10x10@1', now)).toEqual({ auto: 'medium', quality: 'medium', scale: 0.85 });
  });

  test('is measured afresh on another screen, after two weeks or when damaged', () => {
    expect(sanitizeTuning(good, '20x10@1', now)).toBeNull();
    expect(sanitizeTuning(good, '10x10@1', now + 15 * 864e5)).toBeNull();
    for (const bad of [null, 'x', { ...good, scale: 0 }, { ...good, scale: 'a' }, { ...good, auto: 'ultra' }]) expect(sanitizeTuning(bad, '10x10@1', now)).toBeNull();
  });
});
