import { sphereContact } from './collide';
import { GULL, LOAD, PICKUP, SNOW_SURVIVOR, SURVIVOR, WINCH, WIND } from './constants';
import { CopterState } from './copter';
import { INJURED, Injury } from './injured';
import { Island, PickupSpot, SurvivorSpot } from './island';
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
  /** What hangs on the cable with him (gCableItem), or null. */
  item: CableItem | null;
  /** Cycles the man's lines, as speechCounter. */
  speech: number;
}

export interface PickupState extends PickupSpot {
  /** 'held': in the arms of the giant squid. */
  state: 'waiting' | 'held' | 'cable' | 'delivered';
}

export interface SurvivorState extends SurvivorSpot {
  /** Survivor.ls: #ONGROUND, #ONCABLE, #INCOPTER, then #HOME at the base; 'held' in an arm of the giant squid; 'idle' not in need of anything yet (see missions/calls.ts). */
  state: 'waiting' | 'held' | 'cable' | 'aboard' | 'home' | 'idle';
  /** Consecutive ticks the man has been on him (grabCount). */
  grab: number;
  /** Remake: running to a copter that landed nearby. */
  running?: boolean;
  /** Remake: which way (+1 or -1) a running survivor walks around an obstacle. */
  detour?: number;
  /** Level 7 (SnowSurvivor.ls): height of the snow lump over him, and ticks pulled while stuck. */
  lump?: number;
  pull?: number;
  /** The rotor is blowing his snow away this tick. */
  blowing?: boolean;
  /** Remake: hurt, and getting worse (see injured.ts). */
  injury?: Injury;
}

export interface GullState {
  /** SeaGull.ls: #FLY, #HIT, #ONCABLE, #INCOPTER. */
  state: 'fly' | 'dead' | 'cable' | 'aboard';
  x: number;
  y: number;
  z: number;
}

/**
 * Held by the game, which pins the man in place until it comes free: 'rod' a level 6 fuel rod,
 * 'stuck' a level 7 researcher still frozen in, 'tower' the tip of a level 7 radio mast, 'arm' an arm of
 * the giant squid, 'mouth' the jaws of a Bodzilla. 'cargo' and 'alien' are moved by their mission.
 */
export type CableItem = {
  kind: 'pickup' | 'survivor' | 'gull' | 'rod' | 'stuck' | 'tower' | 'warhead' | 'arm' | 'mouth' | 'cargo' | 'alien';
  index: number;
  /** Share of the cable's pull that the copter feels, for 'cargo' and 'alien'. */
  weight?: number;
};

/** Everything the man can grab, and the wind he hangs in. */
export interface WinchWorld {
  pickups: PickupState[];
  survivors: SurvivorState[];
  gulls: GullState[];
  wind: { x: number; z: number };
  /** Length of the cable, when it is not the standard one. */
  cable?: number;
  /** Remake: seats left in the cabin; survivors are not hooked when there are none. */
  cabinFree?: number;
  /** Holding the key with the cable out takes a photograph: letting go of it then does not wind him in. */
  camera?: number;
}

export type WinchEvent =
  | { type: 'winchDown'; speech: number }
  | { type: 'winchUp' }
  | { type: 'guySplash'; x: number; z: number }
  | { type: 'guyOof'; heavy: boolean }
  | { type: 'cabinFull' }
  | { type: 'grab'; kind: PickupSpot['kind'] | 'survivor' | 'gull'; speech: number }
  | { type: 'deliver'; kind: PickupSpot['kind'] | 'survivor' | 'gull'; x: number; y: number; z: number };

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
    item: null,
    speech: 1,
  };
}

/** How hard the load pulls on the copter, as a share of the cable's pull. */
function loadShare(w: WinchState, world: WinchWorld): number {
  let share = LOAD.man;
  const it = w.item;
  if (it?.kind === 'pickup') share += LOAD[world.pickups[it.index].kind];
  else if (it?.kind === 'survivor') share += LOAD.survivor;
  else if (it?.kind === 'gull') share += LOAD.gull;
  else if (it?.kind === 'warhead') share += LOAD.warhead;
  else if (it?.weight) share += it.weight;
  return share;
}

export function stepWinch(w: WinchState, c: CopterState, held: boolean, island: Island, world: WinchWorld): WinchEvent[] {
  const { pickups, survivors, gulls } = world;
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
    if (released && !(world.camera && w.heldTicks >= world.camera)) {
      w.lowering = false;
      ev.push({ type: 'winchUp' });
    }
    w.heldTicks = held ? w.heldTicks + 1 : 0;
    w.length = Math.min(world.cable ?? WINCH.maxLength, w.length + WINCH.speed);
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
    // Pendulum on a rope: gravity and wind, then the cable pulls him back in when taut.
    w.vy -= WINCH.gravity;
    if (w.touching === 'air') {
      w.vx += world.wind.x * WIND.onCable;
      w.vz += world.wind.z * WIND.onCable;
    }
    const dx = hx - (w.x + w.vx);
    const dy = hy - (w.y + w.vy);
    const dz = hz - (w.z + w.vz);
    const d = Math.hypot(dx, dy, dz);
    if (d > w.length && d > 1e-6) {
      const k = (d - w.length) / d;
      w.vx += dx * k;
      w.vy += dy * k;
      w.vz += dz * k;
      // Remake: the load pulls the copter back along the cable.
      const share = loadShare(w, world);
      let px = dx * k * share;
      let py = dy * k * share;
      let pz = dz * k * share;
      const pull = Math.hypot(px, py, pz);
      if (pull > LOAD.maxPull) {
        px *= LOAD.maxPull / pull;
        py *= LOAD.maxPull / pull;
        pz *= LOAD.maxPull / pull;
      }
      if (c.contact === 'none' || py > 0) {
        c.vx -= px;
        c.vy -= py;
        c.vz -= pz;
      }
    }
    w.vy *= WINCH.dampY;
    w.vx *= WINCH.dampXZ;
    w.vz *= WINCH.dampXZ;
    w.x += w.vx;
    w.y += w.vy;
    w.z += w.vz;
    pushOutOfSolids(w, island);
    groundContact(w, island, ev);
  }

  // Hook something (Pickups.ls, Survivor.ls, SeaGull.ls), then deliver it once wound in.
  const feet = w.y - WINCH.feet;
  if (!w.item && w.length >= WINCH.grabMinLength) {
    for (let i = 0; i < pickups.length && !w.item; i++) {
      const p = pickups[i];
      if (p.state !== 'waiting') continue;
      const gap = feet - (p.y + 10);
      if (Math.hypot(p.x - w.x, p.z - w.z) <= WINCH.grabRadius && Math.abs(gap) < WINCH.grabHeight) {
        p.state = 'cable';
        w.item = { kind: 'pickup', index: i };
        ev.push({ type: 'grab', kind: p.kind, speech: w.speech });
      }
    }
    for (let i = 0; i < survivors.length && !w.item; i++) {
      const s = survivors[i];
      if (s.state !== 'waiting' || (s.lump ?? 0) > SNOW_SURVIVOR.lumpMin) continue;
      const gap = feet - (s.y + 12);
      if (Math.hypot(s.x - w.x, s.z - w.z) <= (s.air ? SURVIVOR.airRadius : SURVIVOR.grabRadius) && Math.abs(gap) < SURVIVOR.grabHeight) {
        if ((world.cabinFree ?? 1) <= 0) {
          if (s.grab++ % 60 === 0) ev.push({ type: 'cabinFull' });
          continue;
        }
        if (++s.grab >= SURVIVOR.grabTicks * (s.injury && s.injury.left <= 0 ? INJURED.strap : 1)) {
          s.state = 'cable';
          w.item = { kind: s.lump !== undefined && (s.pull ?? 0) < SNOW_SURVIVOR.pullTicks ? 'stuck' : 'survivor', index: i };
          if (w.item.kind === 'survivor') ev.push({ type: 'grab', kind: 'survivor', speech: w.speech });
        }
      } else {
        s.grab = 0;
      }
    }
    for (let i = 0; i < gulls.length && !w.item; i++) {
      const g = gulls[i];
      if (g.state !== 'fly') continue;
      if (Math.hypot(g.x - w.x, g.z - w.z) < GULL.grabRadius && Math.abs(g.y - w.y) < GULL.grabHeight) {
        g.state = 'cable';
        w.item = { kind: 'gull', index: i };
        ev.push({ type: 'grab', kind: 'gull', speech: w.speech });
      }
    }
  }
  const it = w.item;
  if (it && (it.kind === 'pickup' || it.kind === 'survivor' || it.kind === 'gull')) {
    const home = w.length === 0 && !w.lowering;
    if (it.kind === 'pickup') {
      const p = pickups[it.index];
      p.x = w.x;
      p.y = feet - 12;
      p.z = w.z;
      if (home) p.state = 'delivered';
    } else if (it.kind === 'survivor') {
      const s = survivors[it.index];
      s.x = w.x;
      s.y = feet - 14;
      s.z = w.z;
      if (home) s.state = 'aboard';
    } else {
      const g = gulls[it.index];
      g.x = w.x;
      g.y = feet - 4;
      g.z = w.z;
      if (home) g.state = 'aboard';
    }
    if (home) {
      const kind = it.kind === 'pickup' ? pickups[it.index].kind : it.kind;
      w.item = null;
      ev.push({ type: 'deliver', kind, x: c.x, y: c.y, z: c.z });
    }
  }
  return ev;
}

/**
 * Remake: the man on the cable swings against trunks, rocks and walls
 * instead of through them (he is about 22 px tall from his feet).
 */
function pushOutOfSolids(w: WinchState, island: Island): void {
  for (const h of [4, 14]) {
    const k = sphereContact(w.x, w.y - WINCH.feet + h, w.z, 5, island, false);
    if (!k || k.soft || k.ny > 0.5) continue;
    w.x += k.nx * k.depth;
    w.z += k.nz * k.depth;
    const vn = w.vx * k.nx + w.vz * k.nz;
    if (vn < 0) {
      w.vx -= 1.3 * vn * k.nx;
      w.vz -= 1.3 * vn * k.nz;
    }
  }
}

/** CableGuy.ls doGroundHeight1, on the 3D island. */
function groundContact(w: WinchState, island: Island, ev: WinchEvent[]): void {
  const feet = w.y - WINCH.feet;
  // Remake: a roof counts only when he comes down on it, not when he swings into the wall.
  const s = island.surfaceAt(w.x, w.z, feet - Math.min(0, w.vy) + 6);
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
export function applyPickup(kind: PickupSpot['kind'] | 'survivor' | 'gull', c: CopterState): number {
  switch (kind) {
    case 'survivor':
      return SURVIVOR.pickupPoints;
    case 'gull':
      return GULL.points;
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
    case 'coconuts':
      return PICKUP.nutsPoints;
  }
}
