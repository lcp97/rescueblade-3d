import { NOZZLE } from './constants';
import type { Island } from './island';

/** A drop in flight (WaterPlosh.ls). */
export interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** WaterNozzle.ls: a drop leaving the hose under a copter at (x, y, z), with the nozzle swung (swingX, swingZ) degrees. */
export function launchDrop(x: number, y: number, z: number, swingX: number, swingZ: number): Drop {
  const swing = Math.hypot(swingX, swingZ);
  const a = (swing * Math.PI) / 180;
  const side = (NOZZLE.dropSpeed * Math.sin(a)) / (swing || 1);
  return { x, y: y - NOZZLE.dropBelow, z, vx: side * swingX, vy: -NOZZLE.dropSpeed * Math.cos(a), vz: side * swingZ };
}

/** WaterPlosh.ls: one tick of a falling drop. */
export function flyDrop(d: Drop): void {
  d.vy -= NOZZLE.gravity;
  d.x += d.vx;
  d.y += d.vy;
  d.z += d.vz;
  d.vx *= NOZZLE.dragH;
  d.vz *= NOZZLE.dragH;
  d.vy *= NOZZLE.dragV;
}

/**
 * Where the water comes down with the nozzle as it is now: the same flight as
 * the drops. `along` sees the drop after each tick of it.
 */
export function hoseLanding(island: Island, x: number, y: number, z: number, swingX: number, swingZ: number, along?: (d: Drop) => void): { x: number; y: number; z: number } {
  const d = launchDrop(x, y, z, swingX, swingZ);
  for (let i = 0; i < 200; i++) {
    const px = d.x;
    const py = d.y;
    const pz = d.z;
    flyDrop(d);
    along?.(d);
    const ground = island.surfaceAt(d.x, d.z).height;
    if (d.y <= ground) {
      // Part of the last step, so the point glides instead of jumping a tick's flight at a time.
      const before = py - island.surfaceAt(px, pz).height;
      const t = before > 0 ? before / (before + ground - d.y) : 1;
      const lx = px + (d.x - px) * t;
      const lz = pz + (d.z - pz) * t;
      return { x: lx, y: island.surfaceAt(lx, lz).height, z: lz };
    }
  }
  return { x: d.x, y: d.y, z: d.z };
}
