import { PICKUP, WINCH } from './constants';
import { CopterState } from './copter';
import { Island, PickupSpot } from './island';
import { TileType } from './level';

/**
 * The rescue winch (CableGuy.ls): a man on a cable under the copter. A tap of
 * the winch key lowers him, another tap winds him back up. He swings on the
 * cable like a pendulum, lands on the ground, floats in the sea, and hooks
 * whatever he touches (Pickups.ls), which is delivered once he is back in.
 */
export interface WinchState {
  lowering: boolean;
  /** Cable paid out, px (gCableLength). */
  length: number;
  /** Ticks the key has been held (winchWait). */
  heldTicks: number;
  prevHeld: boolean;
  x: number;
  y: number;
  z: number;
  /** Position at the previous tick, for render interpolation. */
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  /** What his feet touched last tick. */
  touching: 'air' | 'ground' | 'water';
  /** Index into Game.pickups of the item on the cable, or -1 (gCableItem). */
  item: number;
  /** Cycles the man's lines, as speechCounter. */
  speech: number;
}

export interface PickupState extends PickupSpot {
  state: 'waiting' | 'cable' | 'delivered';
}

export type WinchEvent =
  | { type: 'winchDown'; speech: number }
  | { type: 'winchUp' }
  | { type: 'guySplash'; x: number; z: number }
  | { type: 'guyOof'; heavy: boolean }
  | { type: 'grab'; kind: PickupSpot['kind'] }
  | { type: 'deliver'; kind: PickupSpot['kind']; x: number; y: number; z: number };

export function hookPoint(c: CopterState): [number, number, number] {
  return [c.x, c.y - WINCH.hookBelow, c.z];
}

export function createWinch(c: CopterState): WinchState {
  const [x, y, z] = hookPoint(c);
  return {
    lowering: false,
    length: 0,
    heldTicks: 0,
    prevHeld: false,
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    vx: 0,
    vy: 0,
    vz: 0,
    touching: 'air',
    item: -1,
    speech: 1,
  };
}

export function stepWinch(w: WinchState, c: CopterState, held: boolean, island: Island, pickups: PickupState[]): WinchEvent[] {
  const ev: WinchEvent[] = [];
  w.px = w.x;
  w.py = w.y;
  w.pz = w.z;

  // Tap to toggle (CableGuy.ls #GOUP / #GODOWN).
  const released = !held && w.prevHeld;
  if (!w.lowering) {
    if (released && w.heldTicks < WINCH.tapTicks) {
      w.lowering = true;
      ev.push({ type: 'winchDown', speech: w.length === 0 ? w.speech : 0 });
      if (w.length === 0) w.speech = (w.speech % 7) + 1;
    }
    w.heldTicks = held ? w.heldTicks + 1 : 0;
    w.length = Math.max(0, w.length - WINCH.speed);
  } else {
    if (released) {
      w.lowering = false;
      w.heldTicks = 0;
      ev.push({ type: 'winchUp' });
    }
    w.length = Math.min(WINCH.maxLength, w.length + WINCH.speed);
  }
  w.prevHeld = held;

  const [hx, hy, hz] = hookPoint(c);
  if (w.length === 0 && !w.lowering) {
    // Wound in: he rides in the door.
    w.x = w.px = hx;
    w.y = w.py = hy;
    w.z = w.pz = hz;
    w.vx = w.vy = w.vz = 0;
    w.touching = 'air';
  } else {
    // Pendulum on a rope: gravity, then the cable pulls him back in when taut.
    w.vy -= WINCH.gravity;
    const dx = hx - (w.x + w.vx);
    const dy = hy - (w.y + w.vy);
    const dz = hz - (w.z + w.vz);
    const d = Math.hypot(dx, dy, dz);
    if (d > w.length && d > 1e-6) {
      const k = (d - w.length) / d;
      w.vx += dx * k;
      w.vy += dy * k;
      w.vz += dz * k;
    }
    w.vy *= WINCH.dampY;
    w.vx *= WINCH.dampXZ;
    w.vz *= WINCH.dampXZ;
    w.x += w.vx;
    w.y += w.vy;
    w.z += w.vz;
    groundContact(w, island, ev);
  }

  // Hook a pickup (Pickups.ls #ONGROUND), then deliver it once wound in.
  if (w.item < 0 && w.length >= WINCH.grabMinLength) {
    const feet = w.y - WINCH.feet;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.state !== 'waiting') continue;
      const top = p.y + 10;
      if (Math.hypot(p.x - w.x, p.z - w.z) <= WINCH.grabRadius && feet - top < WINCH.grabHeight && feet - top > -WINCH.grabHeight) {
        p.state = 'cable';
        w.item = i;
        ev.push({ type: 'grab', kind: p.kind });
        break;
      }
    }
  }
  if (w.item >= 0) {
    const p = pickups[w.item];
    p.x = w.x;
    p.y = w.y - WINCH.feet - 12;
    p.z = w.z;
    if (w.length === 0 && !w.lowering) {
      p.state = 'delivered';
      w.item = -1;
      ev.push({ type: 'deliver', kind: p.kind, x: c.x, y: c.y, z: c.z });
    }
  }
  return ev;
}

/** CableGuy.ls doGroundHeight1, on the 3D island. */
function groundContact(w: WinchState, island: Island, ev: WinchEvent[]): void {
  const s = island.surfaceAt(w.x, w.z);
  const feet = w.y - WINCH.feet;
  const diff = s.height - feet;
  const water = s.type === TileType.Sea || s.type === TileType.Shallows;
  if (diff < 0) {
    w.touching = 'air';
    return;
  }
  if (water) {
    if (w.touching !== 'water') ev.push({ type: 'guySplash', x: w.x, z: w.z });
    w.vy = (w.vy + diff * WINCH.waterLift) * WINCH.waterDamp;
    w.vx *= 0.95;
    w.vz *= 0.95;
    w.touching = 'water';
  } else {
    const speed = Math.hypot(w.vx, w.vz);
    if (w.touching !== 'ground' || speed > 0.5) {
      ev.push({ type: 'guyOof', heavy: w.touching !== 'ground' && w.vy < -3 });
    }
    w.y = s.height + WINCH.feet;
    w.vy = Math.max(0, w.vy);
    w.vx *= 0.5;
    w.vz *= 0.5;
    w.touching = 'ground';
  }
}

/** Pickups.ls #ONCABLE when wound in: what each item gives. */
export function applyPickup(kind: PickupSpot['kind'], c: CopterState): number {
  switch (kind) {
    case 'treasure':
      return PICKUP.treasurePoints;
    case 'fuel':
      if (c.fuel <= 0) return 0;
      c.fuel = 100;
      return PICKUP.fuelPoints;
    case 'tools':
      if (c.damage >= 100) return 0;
      c.damage = 0;
      return PICKUP.toolsPoints;
  }
}
