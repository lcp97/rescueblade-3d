/**
 * Per-tick constants taken from the original Lingo scripts
 * (extracted/rescueblade/pr_dump/.../Internal/*.ls in rescueblade-recomp).
 *
 * The simulation keeps the original units: one unit is one stage pixel and
 * every value is applied once per tick at 30 ticks per second. Altitude 0 is
 * sea level, which is y = 280 on the original 512x330 stage.
 */
export const TICK_RATE = 30;
export const TICK_SECONDS = 1 / TICK_RATE;

/** Original tile width in pixels (QuadTileNear.ls). */
export const TILE_WIDTH = 128;

/** Copter.ls */
export const COPTER = {
  /** Tilt step per tick while a direction is held, in degrees. */
  tiltStep: 1.2,
  /** Maximum tilt on each axis, in degrees. */
  maxTilt: 30,
  /** Fixed throttle used by the "Simplified" controls. */
  throttle: 0.95,
  /** Direct vertical thrust per tick for up/down in Simplified mode. */
  liftStep: 0.3,
  /** Constant downward pull in Simplified mode while the engine runs. */
  idleSink: 0.01,
  /** Downward pull when out of fuel or fully damaged. */
  deadSink: 0.5,
  /** Velocity damping per tick, both axes. */
  damping: 0.95,
  /** Brake (Space without cable in the original): damping on speed and tilt. */
  brake: 0.95,
  /** Altitude of the flight ceiling (stage y = 10). */
  ceiling: 270,
  /** Spring that pushes the copter back under the ceiling. */
  ceilingSpring: 0.05,
  /** Fuel used per tick is throttle * fuelRate (percent). */
  fuelRate: 0.05,
  /** Distance from the copter's centre to its skids. */
  skidOffset: 16,
  /** Fuel added per tick on a helipad (percent). */
  refuelRate: 0.8,
  /** Tilt is multiplied by this on any ground or water contact. */
  contactTiltDamping: 0.8,
  /** Hard landing thresholds: vertical (diff) and horizontal speed. */
  hardLandingVertical: 2,
  hardLandingHorizontal: 2,
  hardLandingHorizontalPad: 3,
  /** Sea: upward push per pixel of penetration, horizontal drag, damage per tick. */
  seaPush: 0.03,
  seaDrag: 0.9,
  /** Shallows / shore: same, with stronger drag. */
  shorePush: 0.04,
  shoreDrag: 0.5,
  waterDamage: 1,
  /** The copter smokes above this damage. */
  smokeDamage: 70,
} as const;

/**
 * Not in the original: values added to make a 1D game fly in 3D.
 * They are kept apart so the Lingo numbers above stay untouched.
 */
export const REMAKE = {
  /** Yaw rate per tick in degrees at full stick. */
  yawStep: 3,
  /** With no input the tilt returns to level (the original kept the tilt). */
  autoLevel: 0.93,
  /** Horizontal and vertical radius used to ring a buoy (original: 20 px wide). */
  buoyRadius: 34,
} as const;

/** Bell Buoy.ls */
export const BUOY = {
  minHeightAbove: 60,
  maxHeightAbove: 150,
  swayPush: 0.16,
  swaySpring: 0.01,
  swayDamping: 0.99,
  ringAngle: 20,
  bobAmplitude: 5,
  /** The original swell table has 90 steps of 4 degrees. */
  bobPeriodTicks: 90,
  points: 100,
} as const;

/** Mission.ls and Score&Bars.ls */
export const MISSION = {
  helipadPoints: 100,
  level1MinScore: 500,
  completeHoldTicks: 180,
  failedHoldTicks: 200,
  lowFuelPercent: 30,
  highDamagePercent: 80,
  maxScore: 9_999_999,
} as const;
