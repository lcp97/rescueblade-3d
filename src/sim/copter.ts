import { copterPoint, rotorProbes, sphereContact } from './collide';
import { AUTOROTATION, COLLISION, COPTER, ETL, GROUND_EFFECT, NOZZLE, PRO, REMAKE, SLOPE } from './constants';
import { galePush } from './gale';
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
  /** Remake: closing speed of a knock against something solid this tick (px/tick). */
  bump: number;
  /** Remake: ticks until the next rotor strike or leaf shower counts. */
  strikeCooldown: number;
  leafCooldown: number;
  /** Remake: tipped over on a steep slope. */
  rolledOver: boolean;
  /** Remake: sliding down a slope that is too steep to sit on. */
  sliding: boolean;
  /** Pro controls (see PRO): the throttle is set by hand and the tilt stays. */
  pro: boolean;
  throttle: number;
  /** Size of the tank, 1 for the standard one: fuel lasts that much longer. */
  tank?: number;
}

export interface CopterEvents {
  splash: boolean;
  hit: boolean;
  refuel: boolean;
  /** Remake: where the rotor hit something hard, or shredded leaves. */
  strike?: [number, number, number];
  leaves?: [number, number, number];
  rolledOver?: boolean;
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
    bump: 0,
    strikeCooldown: 0,
    leafCooldown: 0,
    rolledOver: false,
    sliding: false,
    pro: false,
    throttle: PRO.start,
  };
}

function tiltTowards(angle: number, input: number, hold: boolean, max: number): number {
  if (Math.abs(input) > 0.05) {
    const next = angle + COPTER.tiltStep * input;
    return Math.max(-max, Math.min(max, next));
  }
  return hold ? angle : angle * REMAKE.autoLevel;
}

/**
 * One 30 Hz tick of Copter.ls (doKeys, DoFly, doGroundHeight) in Simplified
 * controls, extended from one horizontal axis to two.
 *
 * `hover` is the original's gWaterFlow: while the hose sprays, the stick no
 * longer flies the copter, which stops and hangs where it is. Climbing,
 * descending and turning still work.
 */
export function stepCopter(c: CopterState, input: Controls, island: Island, hover = false): CopterEvents {
  const ev: CopterEvents = { splash: false, hit: false, refuel: false };

  // doKeys. Remake: a destroyed copter no longer answers the controls (the
  // original stopped reading the keys once the mission had failed).
  const wrecked = c.damage >= 100;
  if (wrecked) input = NO_CONTROLS;
  else if (hover) input = { ...input, pitch: 0, roll: 0, brake: false };
  c.heading += input.yaw * REMAKE.yawStep * RAD;
  // Submarine.ls: 20 degrees at most, against the copter's 30.
  const maxTilt = island.level.underwater ? COPTER.maxTiltSub : COPTER.maxTilt;
  c.pitch = tiltTowards(c.pitch, input.pitch, c.pro, maxTilt);
  c.roll = tiltTowards(c.roll, input.roll, c.pro, maxTilt);
  if (input.brake) {
    c.vx *= COPTER.brake;
    c.vz *= COPTER.brake;
    c.pitch *= COPTER.brake;
    c.roll *= COPTER.brake;
  }
  if (hover) {
    c.vx *= NOZZLE.hover;
    c.vz *= NOZZLE.hover;
    c.pitch *= NOZZLE.hover;
    c.roll *= NOZZLE.hover;
  }

  const alive = c.fuel > 0 && c.damage < 100;
  if (c.pro) {
    const max = c.y > COPTER.ceiling ? PRO.ceilingMax : PRO.max;
    c.throttle = alive ? Math.max(PRO.min, Math.min(max, c.throttle + PRO.step * input.lift)) : PRO.min;
  }
  const throttle = c.pro ? c.throttle : COPTER.throttle;
  const hs0 = Math.hypot(c.vx, c.vz);
  c.etl = smooth(ETL.start, ETL.full, hs0);
  const agl0 = c.y - COPTER.skidOffset - c.groundY;
  // Holding a hover well above the ground (not climbing): no ground cushion, no clean air.
  const highHover = c.contact === 'none' && agl0 > GROUND_EFFECT.height && (c.pro || input.lift <= 0) ? 1 - c.etl : 0;
  c.autorotating = !alive && c.damage < 100;
  // Remake: it also keeps its height while spraying, instead of slowly sinking.
  const keepHeight = hover && !c.pro && input.lift === 0 && c.contact === 'none';
  const vy0 = c.vy;
  if (alive) {
    c.rotor += (1 - c.rotor) * 0.1;
    if (c.pro) {
      c.vy += throttle * Math.cos(c.pitch * RAD) * Math.cos(c.roll * RAD) - PRO.gravity;
    } else {
      c.vy += COPTER.liftStep * input.lift * (1 + (input.lift > 0 ? ETL.climbBonus * c.etl : 0));
      c.vy -= COPTER.idleSink;
    }
    // Remake: translational lift, and the cost of hovering high.
    c.vy += ETL.lift * c.etl - ETL.hoverSink * highHover;
    if (keepHeight) c.vy = vy0 * NOZZLE.hover;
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
  const [gx, gy, gz] = galePush(island, c.x, c.z, island.tick);
  c.vx += gx;
  c.vz += gz;
  if (c.contact === 'none') c.vy += gy;

  // DoFly
  if (c.fuel > 0) {
    const use = 1 - ETL.fuelSaving * c.etl + ETL.hoverFuel * highHover;
    c.fuel = Math.max(0, c.fuel - (throttle * COPTER.fuelRate * use) / (c.tank ?? 1));
  }
  c.y += c.vy;

  // doGroundHeight: diff is how far the skids would be below the surface next tick.
  // Remake: a roof or a deck is a landing spot only when the skids come
  // down on it; from the side it is a wall (see collideWorld).
  const surf = island.surfaceAt(c.x, c.z, c.y - COPTER.skidOffset + Math.min(0, c.vy) + COLLISION.stepUp);
  c.groundY = surf.height;
  const wasAirborne = c.contact === 'none';
  c.impact = 0;
  c.pad = -1;
  // Remake: on land the skids touch at four points and the copter sits on the slope.
  const land = surf.type === TileType.Ground && surf.height <= island.terrainHeight(c.x, c.z) + 0.01 ? groundTilt(c, island) : null;
  const support = land ? land.support : surf.height;
  const diff = support - (c.y - COPTER.skidOffset + c.vy);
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
        c.fuel = Math.min(100, c.fuel + COPTER.refuelRate / (c.tank ?? 1));
        c.vx = 0;
        c.vz = 0;
        tiltDamp(c);
        break;
      }
      default:
        c.contact = 'ground';
        if (wasAirborne) c.impact = Math.max(0.3, diff);
        c.vy += diff;
        if (diff > COPTER.hardLandingVertical || (hSpeed > COPTER.hardLandingHorizontal && !c.sliding)) {
          c.damage += Math.max(0, hSpeed * 2 + (diff - COPTER.hardLandingVertical) * 2);
          ev.hit = true;
        }
        if (land) {
          // Rest on the skids now, with no spring left to throw the copter up again.
          c.y += c.vy;
          c.vy = 0;
          sitOnSlope(c, land, ev);
        } else {
          c.vx = 0;
          c.vz = 0;
          c.sliding = false;
          tiltDamp(c);
        }
    }
  } else {
    c.contact = 'none';
    c.sliding = false;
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
  collideWorld(c, island, ev);
  return ev;
}

interface GroundTilt {
  /** Skid height that keeps all four contact points on or above the ground. */
  support: number;
  /** Tilt that would rest the skids on the slope, in degrees. */
  pitch: number;
  roll: number;
  /** Ground slope under the centre (degrees) and its downhill direction. */
  slope: number;
  downX: number;
  downZ: number;
}

/** Ground under the four skid contact points. */
function groundTilt(c: CopterState, island: Island): GroundTilt {
  const L = SLOPE.halfLength;
  const T = SLOPE.halfTrack;
  const fx = Math.cos(c.heading);
  const fz = Math.sin(c.heading);
  const h = (a: number, s: number) => island.terrainHeight(c.x + fx * a - fz * s, c.z + fz * a + fx * s);
  const fl = h(L, -T);
  const fr = h(L, T);
  const rl = h(-L, -T);
  const rr = h(-L, T);
  const pitch = (Math.atan2((rl + rr - fl - fr) / 2, 2 * L) * 180) / Math.PI;
  const roll = (Math.atan2((fl + rl - fr - rr) / 2, 2 * T) * 180) / Math.PI;
  // Corner heights relative to the skid centre, with the copter resting on
  // the slope (as far as it can lean before tipping over).
  const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  const tp = Math.tan((lim(pitch, SLOPE.noseOver) * Math.PI) / 180);
  const tr = Math.tan((lim(roll, SLOPE.rollover) * Math.PI) / 180);
  // The skids are rails: their middles can sit on a bump too.
  const support = Math.max(
    fl + L * tp - T * tr,
    fr + L * tp + T * tr,
    rl - L * tp - T * tr,
    rr - L * tp + T * tr,
    h(0, -T) - T * tr,
    h(0, T) + T * tr,
  );
  // Slope over the skids' footprint (small bumps do not count): uphill gradient on the ground plane.
  const up = (rl + rr - fl - fr) / 2 / (2 * L); // rise per px going backwards
  const right = (fr + rr - fl - rl) / 2 / (2 * T); // rise per px going right
  const gx = -fx * up - fz * right;
  const gz = -fz * up + fx * right;
  const g = Math.hypot(gx, gz);
  return {
    support,
    pitch,
    roll,
    slope: (Math.atan(g) * 180) / Math.PI,
    downX: g > 1e-6 ? -gx / g : 0,
    downZ: g > 1e-6 ? -gz / g : 0,
  };
}

/** Sits the copter on the slope: it tilts with the ground, slides when too steep, tips over when far too steep. */
function sitOnSlope(c: CopterState, g: GroundTilt, ev: CopterEvents): void {
  c.pitch += (g.pitch - c.pitch) * SLOPE.settle;
  c.roll += (g.roll - c.roll) * SLOPE.settle;
  if (!c.rolledOver && c.damage < 100 && (Math.abs(g.roll) > SLOPE.rollover || Math.abs(g.pitch) > SLOPE.noseOver)) {
    c.rolledOver = true;
    c.damage = 100;
    ev.rolledOver = true;
    ev.hit = true;
  }
  if (g.slope > SLOPE.slide) {
    const a = SLOPE.slideAccel * (Math.sin((g.slope * Math.PI) / 180) - Math.sin((SLOPE.slide * Math.PI) / 180));
    c.vx = c.vx * SLOPE.slideFriction + g.downX * a;
    c.vz = c.vz * SLOPE.slideFriction + g.downZ * a;
    c.sliding = true;
  } else {
    c.vx = 0;
    c.vz = 0;
    c.sliding = false;
  }
}

const ROTOR = rotorProbes();
const HARD = [...COLLISION.hull, COLLISION.tail];

/**
 * Remake: the copter's hull, tail and rotor against trees, rocks, buildings
 * and hillsides. Hard things push the copter back and hurt by the closing
 * speed; the rotor hitting them is a strike; leaves are only shredded.
 */
function collideWorld(c: CopterState, island: Island, ev: CopterEvents): void {
  c.bump = 0;
  if (c.strikeCooldown > 0) c.strikeCooldown--;
  if (c.leafCooldown > 0) c.leafCooldown--;
  let close = 0;
  let foliage = false;
  const push = (nx: number, ny: number, nz: number, depth: number, e: number) => {
    c.x += nx * depth;
    c.y += ny * depth;
    c.z += nz * depth;
    const vn = c.vx * nx + c.vy * ny + c.vz * nz;
    if (vn < 0) {
      c.vx -= (1 + e) * vn * nx;
      c.vy -= (1 + e) * vn * ny;
      c.vz -= (1 + e) * vn * nz;
      return -vn;
    }
    return 0;
  };
  for (const p of HARD) {
    const [px, py, pz] = copterPoint(c, p.a, p.s, p.h);
    // The hull rests on its skids, so only the tail boom feels the hillside.
    const k = sphereContact(px, py, pz, p.r, island, p === COLLISION.tail);
    if (!k) continue;
    if (k.soft) {
      foliage = true;
      continue;
    }
    close = Math.max(close, push(k.nx, k.ny, k.nz, k.depth, COLLISION.restitution));
  }
  // The rotor only reaches the ground near hills or when the copter is low.
  const nearGround = c.y - c.groundY < COLLISION.rotorHeight + COLLISION.rotorRadius + 60;
  for (const p of ROTOR) {
    const [px, py, pz] = copterPoint(c, p.a, p.s, p.h);
    const k = sphereContact(px, py, pz, p.r, island, nearGround);
    if (!k) continue;
    if (k.soft) {
      foliage = true;
      c.vx *= COLLISION.leafDrag;
      c.vz *= COLLISION.leafDrag;
      if (c.leafCooldown === 0) {
        c.leafCooldown = COLLISION.leafCooldown;
        c.damage += COLLISION.leafDamage;
        ev.leaves = [px, py, pz];
      }
      continue;
    }
    push(k.nx, k.ny, k.nz, k.depth, COLLISION.rotorStrikeBounce);
    if (c.strikeCooldown === 0 && c.rotor > 0.2) {
      c.strikeCooldown = COLLISION.strikeCooldown;
      c.damage += COLLISION.rotorStrikeDamage;
      ev.strike = [px, py, pz];
      ev.hit = true;
      close = Math.max(close, COLLISION.safeSpeed + 1);
    }
  }
  if (foliage) {
    c.vx *= COLLISION.foliageDrag;
    c.vz *= COLLISION.foliageDrag;
  }
  if (close > COLLISION.safeSpeed) {
    c.damage += COLLISION.knockDamage + (close - COLLISION.safeSpeed) * COLLISION.damagePerSpeed;
    ev.hit = true;
  }
  c.bump = close;
  c.damage = Math.min(100, c.damage);
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function tiltDamp(c: CopterState): void {
  c.pitch *= COPTER.contactTiltDamping;
  c.roll *= COPTER.contactTiltDamping;
}
