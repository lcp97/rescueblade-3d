import { beforeEach, describe, expect, test, vi } from 'vitest';
import { newCareer } from '../../sim/career';
import { backupText, loadCareer, loadRecords, loadSkins, mergeRecord, restoreBackup, saveCareer, saveCompleted, saveSkins } from '../save';

const stats = { ticks: 3000, damageTaken: 12, survivors: 2, gullsHit: 0, gullsCaught: 0, treasures: 0, minFuel: 100, arcs: 0, missileHits: 0, stolen: 0, inTime: 0, broken: 0, bites: 0 };

/** Another browser, with nothing saved. */
function fresh(): void {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
}

beforeEach(fresh);

describe('progress in a file', () => {
  test('goes from one browser to another', () => {
    saveCompleted('rb1', 5000, stats, 'gold', 5);
    saveSkins({ ...loadSkins(), owned: [...loadSkins().owned] });
    const file = backupText();
    fresh();
    expect(loadRecords()).toEqual({});
    expect(restoreBackup(file)).toBe(true);
    expect(loadRecords().rb1).toMatchObject({ score: 5000, ticks: 3000, medal: 'gold', goals: 5, completed: true });
  });

  test('takes nothing away: the better of the two stays', () => {
    saveCompleted('rb1', 900, { ...stats, ticks: 2000 }, 'bronze', 1);
    const file = backupText();
    fresh();
    saveCompleted('rb1', 4000, { ...stats, damageTaken: 0 }, 'silver', 2);
    saveCompleted('rb2', 700, stats, 'bronze');
    restoreBackup(file);
    expect(loadRecords().rb1).toMatchObject({ score: 4000, ticks: 2000, damage: 0, medal: 'silver', goals: 3 });
    expect(loadRecords().rb2.score).toBe(700);
  });

  test('the career that got further goes on, whole', () => {
    saveCareer({ ...newCareer(), calls: 40, money: 700, upgrades: { cable: 2, tank: 1, seat: 0 } });
    const file = backupText();
    fresh();
    saveCareer({ ...newCareer(), calls: 3, money: 9000 });
    restoreBackup(file);
    expect(loadCareer()).toMatchObject({ calls: 40, money: 700, upgrades: { cable: 2, tank: 1, seat: 0 } });
    // An older save, from before there was a career, leaves it alone.
    restoreBackup('{"game":"rescueblade-3d"}');
    expect(loadCareer()).toMatchObject({ calls: 40, money: 700 });
  });

  test('anything else is turned away and changes nothing', () => {
    saveCompleted('rb1', 900, stats, 'bronze');
    const before = loadRecords();
    for (const junk of ['', 'hello', '[]', 'null', '{"game":"tetris","records":{"rb1":{"score":1}}}']) expect(restoreBackup(junk)).toBe(false);
    expect(restoreBackup('{"game":"rescueblade-3d","records":{"rb1":{"score":"lots"}},"skins":7,"flags":[1]}')).toBe(true);
    expect(loadRecords()).toEqual(before);
  });

  test('on call the longest shift is the best', () => {
    const r = { score: 1, damage: 0, survivors: 0, completed: true };
    expect(mergeRecord({ ...r, ticks: 100 }, { ...r, ticks: 900 }).ticks).toBe(100);
    expect(mergeRecord({ ...r, ticks: 100 }, { ...r, ticks: 900 }, true).ticks).toBe(900);
    saveCompleted('calls', 10, { ...stats, ticks: 100 }, 'bronze', 0, false, true);
    expect(saveCompleted('calls', 5, { ...stats, ticks: 900 }, 'bronze', 0, false, true)).toMatchObject({ ticks: true, score: false });
    expect(loadRecords().calls.ticks).toBe(900);
  });
});
