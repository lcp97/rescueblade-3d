import { AUTOROTATION, COPTER, ETL, GROUND_EFFECT, REMAKE } from './constants';
import { Island } from './island';
import { TileType } from './level';

/** Player input for one tick. Axes are in [-1, 1]. */
export interface Controls {
  /** +1 tilts the nose down and flies forward. */
  pitch: number;
  /** +1 tilts right and slides right. */
  roll: number;
  /** +1 turns right (clockwise seen from above). */
  yaw: number;
  /** +1 climbs, -1 descends. */
  lift: number;
  brake: boolean;
  /** Winch key held (tap to lower or wind in the cable). */
  winch?: boolean;
}

export const NO_CONTROLS: Controls = { pitch: 0, roll: 0, yaw: 0, lift: 0, brake: false, winch: false };

export type ContactKind = 'none' | 'sea' | 'shore' | 'ground' | 'pad';

export interface CopterState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Heading in radians: forward is (cos, sin) on the (x, z) plane. */
  heading: number;
  /** Degrees, positive = nose down. */
  pitch: number;
  /** Degrees, positive = right side down. */
  roll: number;
  fuel: number;
  damage: number;
  contact: ContactKind;
  /** Helipad index touched this tick, or -1. */
  pad: number;
  /** Ground height under the copter, for the shadow. */
  groundY: number;
  /** Consecutive ticks touching the sea or the shallows. */
  waterTicks: number;
  /** Wrecked in the water (remake rule, see REMAKE.ditchTicks). */
  ditched: boolean;
  /** How hard the skids hit the ground or a pad this tick (px), for the suspension. */
  impact: number;
  /** Rotor speed, 0 to 1 (1 with the engine running). */
  rotor: number;
  /** Translational lift, 0 (hover) to 1 (full). */
  etl: number;
  /** Engine stopped by an empty tank while the copter is still in one piece. */
  autorotating: boolean;
}

export interface CopterEvents {
  splash: boolean;
  hit: boolean;
  refuel: boolean;
}

const RAD = Math.PI / 180;

export function createCopter(island: Island): CopterState {
  const s = island.start;
  return {
    x: s.x,
    y: s.y + COPTER.skidOffset,
    z: s.z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: s.heading,
    pitch: 0,
    roll: 0,
    fuel: 100,
    damage: 0,
    contact: 'pad',
    pad: -1,
    groundY: s.y,
    waterTicks: 0,
    ditched: false,
    impact: 0,
    rotor: 1,
    etl: 0,
    autorotating: false,
  };
}

function tiltTowards(angle: number, input: number): number {
  if (Math.abs(input) > 0.05) {
    const next = angle + COPTER.tiltStep * input;
    return Math.max(-COPTER.maxTilt, Math.min(COPTER.maxTilt, next));
  }
  return angle * REMAKE.autoLevel;
}

/**
 * One 30 Hz tick of Copter.ls (doKeys, DoFly, doGroundHeight) in Simplified
 * controls, extended from one horizontal axis to two.
 */
export function stepCopter(c: CopterState, input: Controls, island: Island): CopterEvents {
  const ev: CopterEvents = { splash: false, hit: false, refuel: false };
  const throttle = COPTER.throttle;

  // doKeys. Remake: a destroyed copter no longer answers the controls (the
  // original stopped reading the keys once the mission had failed).
  const wrecked = c.damage >= 100;
  if (wrecked) input = NO_CONTROLS;
  c.heading += input.yaw * REMAKE.yawStep * RAD;
  c.pitch = tiltTowards(c.pitch, input.pitch);
  c.roll = tiltTowards(c.roll, input.roll);
  if (input.brake) {
    c.vx *= COPTER.brake;
    c.vz *= COPTER.brake;
    c.pitch *= COPTER.brake;
    c.roll *= COPTER.brake;
  }

  const alive = c.fuel > 0 && c.damage < 100;
  const hs0 = Math.hypot(c.vx, c.vz);
  c.etl = smooth(ETL.start, ETL.full, hs0);
  const agl0 = c.y - COPTER.skidOffset - c.groundY;
  // Holding a hover well above the ground (not climbing): no ground cushion, no clean air.
  const highHover = c.contact === 'none' && agl0 > GROUND_EFFECT.height && input.lift <= 0 ? 1 - c.etl : 0;
  c.autorotating = !alive && c.damage < 100;
  if (alive) {
    c.rotor += (1 - c.rotor) * 0.1;
    c.vy += COPTER.liftStep * input.lift * (1 + (input.lift > 0 ? ETL.climbBonus * c.etl : 0));
    c.vy -= COPTER.idleSink;
    // Remake: translational lift, and the cost of hovering high.
    c.vy += ETL.lift * c.etl - ETL.hoverSink * highHover;
  } else if (c.autorotating) {
    // Remake: autorotation instead of a fall like a stone.
    if (c.contact === 'none') {
      c.rotor += Math.max(0, -c.vy) * AUTOROTATION.spinUp;
    }
    c.rotor -= AUTOROTATION.decay;
    c.vy -= AUTOROTATION.sink * (1 - AUTOROTATION.glideShare * c.etl);
    if (input.lift > 0 && c.rotor > AUTOROTATION.minRotor) {
      c.vy += AUTOROTATION.flareLift * input.lift * c.rotor;
      c.rotor -= AUTOROTATION.flareDrain * input.lift;
    }
    c.rotor = Math.max(0, Math.min(1, c.rotor));
  } else {
    c.rotor = Math.max(0, c.rotor - 0.01);
    c.vy -= COPTER.deadSink;
  }
  const fx = Math.cos(c.heading);
  const fz = Math.sin(c.heading);
  // The cyclic needs a turning rotor.
  const bite = wrecked ? 0 : c.autorotating ? Math.max(0.3, c.rotor) : 1;
  const forward = throttle * Math.sin(c.pitch * RAD) * bite;
  const side = throttle * Math.sin(c.roll * RAD) * bite;
  c.vx += fx * forward - fz * side;
  c.vz += fz * forward + fx * side;
  c.vx *= COPTER.damping;
  c.vz *= COPTER.damping;
  c.vy *= COPTER.damping;

  // Remake: ground effect, a cushion of air that softens hover and touchdown.
  if (alive) {
    const agl = c.y - COPTER.skidOffset - c.groundY;
    if (agl < GROUND_EFFECT.height) {
      const f = 1 - Math.max(0, agl) / GROUND_EFFECT.height;
      c.vy += GROUND_EFFECT.lift * f;
      if (c.vy < 0) c.vy *= 1 - GROUND_EFFECT.sinkDamping * f;
    }
  }

  if (c.y > COPTER.ceiling) c.vy -= (c.y - COPTER.ceiling) * COPTER.ceilingSpring;

  // Soft border of the play area (not in the original: the strip looped).
  const r = Math.hypot(c.x, c.z);
  if (r > island.playRadius) {
    const push = (r - island.playRadius) * 0.004;
    c.vx -= (c.x / r) * push;
    c.vz -= (c.z / r) * push;
  }

  // DoFly
  if (c.fuel > 0) {
    const use = 1 - ETL.fuelSaving * c.etl + ETL.hoverFuel * highHover;
    c.fuel = Math.max(0, c.fuel - throttle * COPTER.fuelRate * use);
  }
  c.y += c.vy;

  // doGroundHeight: diff is how far the skids would be below the surface next tick.
  const surf = island.surfaceAt(c.x, c.z);
  c.groundY = surf.height;
  const wasAirborne = c.contact === 'none';
  c.impact = 0;
  c.pad = -1;
  const diff = surf.height - (c.y - COPTER.skidOffset + c.vy);
  const hSpeed = Math.hypot(c.vx, c.vz);
  if (diff >= 0) {
    switch (surf.type) {
      case TileType.Sea:
        c.contact = 'sea';
        ev.splash = true;
        c.vy += diff * COPTER.seaPush;
        c.vx *= COPTER.seaDrag;
        c.vz *= COPTER.seaDrag;
        tiltDamp(c);
        c.damage += COPTER.waterDamage;
        break;
      case TileType.Shallows:
      case TileType.Shore:
        c.contact = 'shore';
        ev.splash = true;
        c.vy += diff * COPTER.shorePush;
        c.vx *= COPTER.shoreDrag;
        c.vz *= COPTER.shoreDrag;
        tiltDamp(c);
        c.damage += COPTER.waterDamage;
        break;
      case TileType.Helipad: {
        c.contact = 'pad';
        c.pad = surf.pad;
        if (wasAirborne) c.impact = Math.max(0.3, diff);
        c.vy += diff;
        if (diff > COPTER.hardLandingVertical || hSpeed > COPTER.hardLandingHorizontalPad) {
          c.damage += Math.max(0, hSpeed * 2 + (diff - COPTER.hardLandingHorizontalPad) * 2);
          ev.hit = true;
        }
        if (c.fuel < 100) ev.refuel = true;
        c.fuel = Math.min(100, c.fuel + COPTER.refuelRate);
        c.vx = 0;
        c.vz = 0;
        tiltDamp(c);
        break;
      }
      default:
        c.contact = 'ground';
        if (wasAirborne) c.impact = Math.max(0.3, diff);
        c.vy += diff;
        if (diff > COPTER.hardLandingVertical || hSpeed > COPTER.hardLandingHorizontal) {
          c.damage += Math.max(0, hSpeed * 2 + (diff - COPTER.hardLandingVertical) * 2);
          ev.hit = true;
        }
        c.vx = 0;
        c.vz = 0;
        tiltDamp(c);
    }
  } else {
    c.contact = 'none';
  }
  // Remake rule: a copter that stays in the water, or sinks into it, is wrecked.
  if (c.contact === 'sea' || c.contact === 'shore') {
    c.waterTicks++;
    const depth = surf.height - (c.y - COPTER.skidOffset);
    if (c.waterTicks >= REMAKE.ditchTicks || depth > REMAKE.ditchDepth) {
      c.ditched = true;
      c.damage = 100;
    }
  } else {
    c.waterTicks = 0;
  }
  c.damage = Math.min(100, c.damage);

  c.x += c.vx;
  c.z += c.vz;
  return ev;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function tiltDamp(c: CopterState): void {
  c.pitch *= COPTER.contactTiltDamping;
  c.roll *= COPTER.contactTiltDamping;
}
