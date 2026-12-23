import type { DropState, Game } from '../game';

/**
 * Coconuts (WaterNozzle.ls with gCoconuts > 0): hooked by the sackful, they
 * take the place of the water in the hose until they run out.
 */
export const NUTS = {
  /** In a sack, and ticks between two throws (ploshDelay grows by 0.2 a tick). */
  sack: 12,
  every: 15,
  /** Remake: thrown at a target this close (px, on the map), the cable guy leads it as far as his arm allows (px/tick). */
  aim: 300,
  arm: 8.5,
} as const;

export interface NutTarget {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

/** Turns a coconut that is just leaving the hand towards the nearest target below. */
export function aimNut(d: DropState, targets: NutTarget[], gravity: number): void {
  const near = targets
    .filter((t) => t.y < d.y + 30)
    .map((t) => ({ t, d: Math.hypot(t.x - d.x, t.z - d.z) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!near || near.d > NUTS.aim) return;
  // Falls from hand to target in about so many ticks (drag left out).
  const fall = Math.max(4, d.y - near.t.y);
  const vy = near.t.y > d.y - 25 ? 3 : -1;
  const ticks = (vy + Math.sqrt(vy * vy + 2 * gravity * fall)) / gravity;
  const slow = (1 - 0.98 ** ticks) / 0.02;
  let vx = (near.t.x - d.x + near.t.vx * ticks) / slow;
  let vz = (near.t.z - d.z + near.t.vz * ticks) / slow;
  const v = Math.hypot(vx, vz);
  if (v > NUTS.arm) {
    vx *= NUTS.arm / v;
    vz *= NUTS.arm / v;
  }
  d.vx = vx;
  d.vz = vz;
  d.vy = vy;
}

/** Sacks that were emptied come back once there is not a coconut left. */
export function restock(g: Game, spots: { x: number; y: number; z: number }[], wanted: boolean): void {
  if (!wanted || g.hose.nuts > 0) return;
  const sacks = g.pickups.filter((p) => p.kind === 'coconuts');
  if (sacks.some((p) => p.state !== 'delivered')) return;
  sacks.forEach((p, i) => Object.assign(p, spots[i], { state: 'waiting' }));
}

/** Coconuts in the air that touch a ball round (x, y, z); they are used up. */
export function nutHits(g: Game, x: number, y: number, z: number, r: number): number {
  let n = 0;
  for (const d of g.hose.drops) {
    if (!d.active || !d.nut) continue;
    // They fall fast: look at where they were half a tick ago as well.
    const hit = [0, 0.5].some((k) => Math.hypot(d.x - d.vx * k - x, d.y - d.vy * k - y, d.z - d.vz * k - z) < r);
    if (!hit) continue;
    d.active = false;
    n++;
  }
  return n;
}
