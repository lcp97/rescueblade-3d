import { describe, expect, test } from 'vitest';
import { MISSIONS } from '../../sim/missions';
import { slapOf } from '../../ui/soundscape';
import { mixOf } from '../ambience';
import { trackOf } from '../music';

const low = { height: 20, sea: 0.5 };
const level = (id: string) => MISSIONS.find((m) => m.id === id)!;

describe('the sound of a place', () => {
  test('rain in the storm, birds in fair weather, crickets at night, bubbles in the deep', () => {
    expect(mixOf(level('rb5'), low).rain).toBeGreaterThan(0.5);
    expect(mixOf(level('rb1'), low).birds).toBeGreaterThan(0.3);
    expect(mixOf(level('rb1'), low).rain).toBeUndefined();
    expect(mixOf(level('b2'), low).night).toBeGreaterThan(0.3);
    expect(mixOf(level('b4'), low)).toEqual({ deep: 1 });
  });

  test('birds fade with height, and the surf is loudest over the beach', () => {
    const high = { height: 600, sea: 0.5 };
    expect(mixOf(level('rb1'), high).birds!).toBeLessThan(mixOf(level('rb1'), low).birds! / 2);
    expect(mixOf(level('rb1'), high).sea!).toBeLessThan(mixOf(level('rb1'), low).sea!);
    expect(mixOf(level('rb1'), { height: 20, sea: 0 }).sea).toBe(0);
  });

  test('every mission has a tune', () => {
    for (const m of MISSIONS) expect(trackOf(m)).toBeTruthy();
  });

  test('blades slap in a descent and in a hard bank, not in level flight or on the ground', () => {
    const c = { vx: 6, vy: 0, vz: 0, roll: 0, pitch: 5, contact: 'none' };
    expect(slapOf(c)).toBe(0);
    expect(slapOf({ ...c, vy: -2.5 })).toBeGreaterThan(0.8);
    expect(slapOf({ ...c, roll: 26 })).toBeGreaterThan(0.4);
    expect(slapOf({ ...c, vy: -2.5, contact: 'ground' })).toBe(0);
  });
});
