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
  maxTiltSub: 20,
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
 * Copter.ls with the Pro controls: up and down set the throttle, which stays
 * where it is left, gravity pulls all the time and the tilt does not go back
 * to level by itself.
 */
export const PRO = {
  start: 0.95,
  step: 0.01,
  min: 0.5,
  max: 2,
  /** Near the ceiling the throttle is held down to this. */
  ceilingMax: 1.5,
  gravity: 1,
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
  /** Ticks of continuous water contact before the copter is wrecked (1.5 s). */
  ditchTicks: 45,
  /** Skids this far under the water surface wreck the copter at once. */
  ditchDepth: 12,
} as const;

/**
 * Collisions with bell buoys (not in the original, where the copter could
 * not reach the buoys). Sizes match the buoy model: float radius 14, about
 * 46 px from the waterline to the lamp.
 */
export const BUOY_BODY = {
  radius: 14,
  bottom: -6,
  top: 46,
  /** Copter collision cylinder: radius, and span below/above its centre. */
  copterRadius: 24,
  copterBelow: 16,
  copterAbove: 12,
  /** Share of the closing speed kept after a bump. */
  restitution: 0.45,
  /** How much of the impulse goes into the buoy (it is lighter than the copter). */
  buoyShare: 0.7,
  /** Spring pulling a pushed buoy back to its mooring, and its water drag. */
  mooringSpring: 0.012,
  drag: 0.94,
  /** Mooring chain length and the most a buoy can heel over, in degrees. */
  maxDrift: 60,
  maxSway: 40,
  /** Degrees of sway per px/tick of impact speed. */
  swayPerSpeed: 2.2,
  /** Impacts below this speed (px/tick) do no damage, like a soft landing. */
  safeSpeed: 2,
  /** Damage per px/tick above the safe speed. */
  damagePerSpeed: 2,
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

/** CableGuy.ls: the winch man on the end of the cable. */
export const WINCH = {
  /** Cable length limits and winch speed, px and px/tick. */
  maxLength: 100,
  speed: 1.5,
  /** A tap shorter than this (ticks) toggles the winch; a longer hold does not lower it. */
  tapTicks: 15,
  gravity: 0.5,
  dampY: 0.95,
  dampXZ: 0.98,
  /** Below the copter's centre, where the cable leaves the winch. */
  hookBelow: 8,
  /** From the man's centre to his feet. */
  feet: 5,
  /** Remake: the original sinks him slowly (0.01); in 3D he floats at the surface. */
  waterLift: 0.06,
  waterDamp: 0.8,
  /** Pickups.ls: grab when within this box and with at least 50 px of cable out. */
  grabRadius: 16,
  grabHeight: 22,
  grabMinLength: 50,
} as const;

/** Pickups.ls rewards, given when the item is winched into the copter. */
export const PICKUP = {
  treasurePoints: 1234,
  fuelPoints: 10,
  toolsPoints: 10,
  nutsPoints: 10,
} as const;

/** Remake: what hangs on the cable pulls the copter (share of the cable's pull). */
export const LOAD = {
  man: 0.05,
  treasure: 0.16,
  fuel: 0.12,
  tools: 0.12,
  survivor: 0.18,
  coconuts: 0.12,
  gull: 0.02,
  /** A fuel rod stuck in its pod: heavy, it holds the copter back. */
  rod: 0.6,
  warhead: 0.2,
  /** Most the cable can yank the copter in one tick, px/tick. */
  maxPull: 0.35,
} as const;

/** Remake: cushion of air under the rotor near the ground. */
export const GROUND_EFFECT = {
  /** Height of the skids above the surface where it starts, px. */
  height: 40,
  /** Extra lift per tick at the surface. */
  lift: 0.008,
  /** Extra damping of a descent per tick at the surface. */
  sinkDamping: 0.06,
} as const;

/** Remake: slowly turning breeze with gusts (acceleration in px/tick²). */
export const WIND = {
  base: 0.006,
  gust: 0.008,
  /** Share of the wind felt by the winch man and his load. */
  onCable: 0.6,
} as const;

/** SeaGull.ls */
export const GULL = {
  damage: 20,
  /** Horizontal and vertical reach of the copter, px (original: 30 x 15). */
  hitRadius: 40,
  hitBelow: 20,
  hitAbove: 28,
  /** What is left of the copter's speed after the strike (original: gXVel = 0). */
  speedKept: 0.2,
  /** Winch man grab box (original: 30 x 15). */
  grabRadius: 22,
  grabHeight: 18,
  points: 1000,
} as const;

/** Survivor.ls */
export const SURVIVOR = {
  grabRadius: 14,
  grabHeight: 22,
  /** Remake: someone flying about in the air reaches out for him. */
  airRadius: 26,
  /** Ticks the man must stay on him before he grabs on (two checks 5 ticks apart). */
  grabTicks: 6,
  pickupPoints: 500,
  homePoints: 1000,
  /** Ticks on the base pad between two survivors climbing out (survivorOutDelay). */
  unloadTicks: 16,
} as const;

/**
 * Remake: effective translational lift. Above a walking pace the rotor bites
 * into clean air, so the copter climbs better and burns less fuel; a hover
 * well above the ground costs a little more.
 */
export const ETL = {
  /** Horizontal speed (px/tick) where the effect starts and where it is full. */
  start: 1.5,
  full: 4.5,
  /** Extra climb, as a share of the climb input, at full effect. */
  climbBonus: 0.35,
  /** Extra lift per tick at full effect. */
  lift: 0.012,
  /** Share of fuel saved at full effect. */
  fuelSaving: 0.3,
  /** Hover out of ground effect: extra sink per tick and extra fuel share. */
  hoverSink: 0.006,
  hoverFuel: 0.15,
} as const;

/**
 * Remake: autorotation. With the engine stopped (empty tank) the rotor keeps
 * turning in the air rushing up through it. Rotor speed builds up while
 * descending; pulling up (climb) trades it for lift, to flare before touchdown.
 */
export const AUTOROTATION = {
  /** Downward pull per tick; less with forward speed (ETL). */
  sink: 0.13,
  glideShare: 0.35,
  /** Rotor speed gained per px/tick of descent, and lost per tick. */
  spinUp: 0.006,
  decay: 0.004,
  /** Lift per tick at full climb input and full rotor speed, and rotor speed it costs. */
  flareLift: 0.3,
  flareDrain: 0.025,
  /** Below this rotor speed the blades give no more lift. */
  minRotor: 0.15,
  /** Ticks stopped on the ground with an empty tank before the mission fails. */
  strandedTicks: 45,
} as const;

/** Remake: Choplifter-style cabin and survivors who run to a landed copter. */
export const CABIN = {
  capacity: 4,
  /** Survivors on land run to a copter that lands within this distance (px). */
  callRadius: 170,
  /** Running speed (px/tick) and distance at which they climb in. */
  runSpeed: 1.6,
  boardRadius: 26,
} as const;

/** YellowCopter.ls: other aircraft crossing the level. */
export const TRAFFIC = {
  /** Ground speed, px per tick (Xpos + 2 on top of the scroll). */
  speed: 2,
  /** Collision box against the copter: horizontal and vertical reach (40 x 20). */
  hitRadius: 40,
  hitHeight: 20,
  /** A collision is a write-off: gDamagePercent = 100. */
  damage: 100,
  /** Bob of the original's swellList: 5 px. */
  bobAmplitude: 5,
  /** Falling speed after a collision, px per tick (Ypos + 1). */
  fallSpeed: 1,
  /** Remake: the survivor hangs this far under the skids, on a rope ladder. */
  riderBelow: 56,
} as const;

/** WaterNozzle.ls and WaterPlosh.ls: the hose under the copter (levels 3 and 6). */
export const NOZZLE = {
  /** Hold the winch key this long to start spraying (sprayWait >= 15); the cable winds up. */
  holdTicks: 15,
  /** Swing per tick towards the pushed direction, and decay back to straight down. */
  swingStep: 6,
  swingDecay: 0.95,
  /** Copter.ls with gWaterFlow = 1: damping per tick on speed and tilt while spraying. */
  hover: 0.9,
  /** One drop of water every 3 ticks from a pool of 10 sprites. */
  dropEvery: 3,
  pool: 10,
  /** Launch speed along the nozzle, px per tick, from 10 px under the copter. */
  dropSpeed: 8,
  dropBelow: 10,
  /** Per tick: gravity, then drag on the horizontal and vertical speed. */
  gravity: 0.8,
  dragH: 0.98,
  dragV: 0.95,
} as const;

/** Flames.ls: burning palm trees. */
export const FIRE = {
  /** Sprite height of a full flame. */
  maxHeight: 183,
  /** Spring back towards full height, and damping of that speed. */
  spring: 0.018,
  damping: 0.8,
  /** A splash within this distance knocks the flame down (original: 100 px on the strip). */
  hitRadius: 100,
  hitKnock: 6.4,
  /** Out below this height or after this many hits. */
  outHeight: 40,
  outHits: 50,
  points: 500,
  /** The copter within 80 px fans the flames and takes 1% damage per tick. */
  heatRadius: 80,
  heatDamage: 1,
  heatFan: 2,
  /** Remake: the heat reaches this far above the top of the flame. */
  heatAbove: 60,
  /** Dying embers shrink by this much per tick (#DOWSED). */
  dieRate: 1,
} as const;

/** SeaSwell.ls: the sea tiles rise and fall (swellHeight 15 on level 5). */
export const SWELL = {
  /** Phase step along the strip: 40 degrees per 128 px tile ((i * 10 + counter) mod 90, 4 degrees a step). */
  k: (40 * Math.PI) / 180 / 128,
  /** Phase step per tick: 4 degrees. */
  w: (4 * Math.PI) / 180,
  /** Remake: the waves roll in from this direction (radians). */
  dir: 0.6,
  /** Remake: the swell fades from full at the second depth to none at the first, near the shore. */
  calmDepth: [2, 24],
} as const;

/** ShipWreck.ls: a wreck rocking in the swell, waves crashing over it (the "crumpus"). */
export const WRECK = {
  /** Rocking: 15 px, 2 degrees a step, two steps a tick. */
  bobAmplitude: 15,
  bobStep: 4,
  /** The crash of spray grows to 12 x 15 = 180 px, on a 2-degree cosine cycle. */
  sprayMax: 180,
  sprayStep: 2,
  /** Reach of the spray along the wreck, and its push on the copter per tick. */
  sprayRadius: 100,
  sprayPush: 0.1,
  sprayTilt: 0.5,
  /** Remake: height of the deck above the waterline, and half the length and beam of the hull. */
  deck: 26,
  halfLength: 150,
  halfBeam: 30,
} as const;

/** Lightning.ls: one chance in 200 per tick of a flash. */
export const STORM = {
  flashChance: 1 / 200,
} as const;

/** Transformer.ls: arcs at the cable guy (or the copter) when he comes near. */
export const TRANSFORMER = {
  /** Horizontal reach and how far above the transformer the arc jumps, px. */
  reach: 120,
  above: 168,
  /** gDamagePercent per tick while arcing. */
  damage: 0.5,
  /** Remake: box and height of the transformer. */
  halfWidth: 34,
  halfDepth: 22,
  height: 44,
} as const;

/** SteamValve.ls: a jet of steam that scalds the cable guy; the hose shuts it for a while. */
export const STEAM_VALVE = {
  /** Valve angle springs back towards 60 degrees while it falls by 1 a tick (it settles near 50). */
  rest: 60,
  spring: 0.1,
  fall: 1,
  damping: 0.99,
  /** Kick of one splash within 50 px. */
  splashKick: 8,
  splashRadius: 50,
  /** Ticks it stays shut. */
  shutTicks: 70,
  /** Scalds the cable guy within 40 px: 2% per tick. */
  scaldRadius: 40,
  damage: 2,
  /** Steam column height: valveAngle + 70 + random(80). */
  steamBase: 70,
  steamRandom: 80,
  /** Remake: pipe box and height. */
  halfWidth: 26,
  halfDepth: 12,
  height: 30,
} as const;

/** FuelRod.ls and FuelRodPods.ls. */
export const FUEL_ROD = {
  /** Length of a rod, px. */
  length: 84,
  /** How far it sticks out of its pod at the start. */
  showing: 27,
  /** Grab radius at its top (the original needs the cable guy within 6 px). */
  grabRadius: 10,
  grabHeight: 14,
  /** Pulled up by 65 px it is out (#UP). */
  pullOut: 65,
  /** The rod rises by 1.3 times how far the cable is stretched, at most this much a tick (remake). */
  rise: 1.3,
  maxRise: 2,
  /** Glow (blend): back to 100 by 1 a tick; one splash within 80 px takes 6 off. */
  glowMax: 100,
  splashRadius: 80,
  splashCool: 6,
  points: 500,
  /** Remake: pods box and height, and the spacing of the three rods. */
  podHalfWidth: 52,
  podHalfDepth: 22,
  podHeight: 20,
} as const;

/** SnowSurvivor.ls: the rotor blows away the snow lump before he can be hooked, then he has to be pulled free. */
export const SNOW_SURVIVOR = {
  /** The cable guy within 70 px across and 100 px up or down blows the snow off. */
  blowReach: 70,
  blowHeight: 100,
  /** Lump height (SNOWLU_1, 32 px) melts by 0.25 a tick down to 6. */
  lumpStart: 32,
  lumpMin: 6,
  blowRate: 0.25,
  /** Ticks of a taut cable pulling up before he comes free (pullCount > 40). */
  pullTicks: 40,
} as const;

/** SnowBall.ls: the rotor wash rolls it and makes it grow; every 4 ticks it smothers fires like a splash. */
export const SNOWBALL = {
  /** Pushed when the copter is within 64 px across (hardest at 32) and at most 100 px above it. */
  reach: 64,
  above: 100,
  push: 0.3,
  grow: 0.14,
  minRadius: 10,
  maxRadius: 32,
  friction: 0.95,
  /** A fire it rolls over shrinks it and slows it. */
  melt: 0.2,
  slow: 0.9,
  ploshEvery: 4,
  /** Remake: it starts a little bigger so it can be seen from afar. */
  startRadius: 16,
} as const;

/** CommTower.ls: a radio mast leaning 50 degrees; hook its tip and pull it upright. */
export const COMM_TOWER = {
  height: 128,
  /** The tip the cable guy grabs is 100 px up the mast. */
  grabAlong: 100,
  grabRadius: 12,
  startTilt: 50,
  /** Degrees it straightens per tick while the cable pulls the right way. */
  pullStep: 0.5,
  points: 500,
} as const;

/** WarHead.ls: unscrew a warhead from the submarine and drop it in the ship's hold. */
export const WARHEAD = {
  grabRadius: 12,
  grabHeight: 14,
  /** Ticks of a taut cable pulling up before it comes loose (pullCount > 40), rising 0.05 px a tick. */
  pullTicks: 40,
  rise: 0.05,
  /** Dropped within 100 px of the ship and 40 px of its deck (remake: anywhere over the hold). */
  holdReach: 100,
  holdHeight: 40,
  points: 500,
  /** Ticks on the claw before the cable guy can snatch it back (stolenCount > 30). */
  stolenTicks: 30,
} as const;

/** BlackCopter.ls: hovers high over the cable guy and lowers its claw on a warhead. */
export const BLACK_COPTER = {
  /** Hover height (locV 30 on a 280 px sea line) and its escape height with a warhead (locV 120). */
  hover: 250,
  escape: 160,
  spring: 0.005,
  damp: 0.95,
  /** It aims ahead of the cable guy by 15 ticks of the copter's speed. */
  lead: 15,
  clawStep: 1.5,
  /** The claw hangs 40 px under it, plus clawHeight. */
  clawDrop: 40,
  clawMax: 200,
  grabRadius: 10,
  /** Fleeing with a warhead: +0.3 px/tick² along its circle (remake: it laps the level). */
  flee: 0.3,
  /** Remake: it keeps this far from the player's copter. */
  keepAway: 90,
} as const;

/** IceBerg.ls: the rotor wash tilts it, its spring rights it. */
export const ICEBERG = {
  reach: 60,
  /** Copter 20 to 90 px above the berg's middle; the closer, the stronger the push. */
  above: 90,
  below: 20,
  push: 0.001,
  spring: 0.005,
  damp: 0.9,
  top: 40,
  radius: 55,
} as const;

/** BergEnemy.ls and Missile.ls: soldiers slide off a tilted berg; the gunner fires homing missiles. */
export const BERG_ENEMY = {
  /** xSlide += tilt * 0.1, and over 55 px he falls in. */
  slide: 0.1,
  fallOff: 55,
  /** Fires every 80 ticks (first after 30) while within the screen's reach of the copter. */
  fireEvery: 80,
  fireStart: 50,
  range: 360,
  sink: 2,
} as const;

export const MISSILE = {
  /** Degrees it turns towards the copter each tick, speed gain and top speed. */
  turn: 2.5,
  accel: 0.2,
  maxSpeed: 6,
  /** Hit within 50 px across and 20 px up or down: 19% damage and a kick up. */
  hitRadius: 50,
  hitHeight: 20,
  damage: 19,
  kick: 2,
  /** Remake: it gives up after this many ticks. */
  life: 300,
  boomTicks: 20,
} as const;

/** Whale.ls: touch its spout and it rolls over, slapping the cable guy away. */
export const WHALE = {
  /** The spout is 93 px up and 16 px back from its middle. */
  spoutUp: 93,
  spoutBack: 16,
  touch: 12,
  roll: 0.95,
  slap: 50,
  points: 500,
} as const;

/** Level 9 terrain (remake): the island is a volcano with a crater in the middle. */
export const VOLCANO = {
  /** Crater rim at this fraction of the island radius, 35 + rim px high. */
  rimU: 0.17,
  rim: 150,
  floor: 95,
  /** The lava pool's surface: touching it is like a crash. */
  lava: 100,
  lavaDamage: 2,
} as const;

/** VolcanoCopter.ls: the black helicopter flies ahead of the copter and fires while it is chased. */
export const VOLCANO_COPTER = {
  /** It keeps 200 px ahead, plus 25 to 35 ticks of the copter's speed. */
  ahead: 200,
  lead: 30,
  spring: 0.005,
  /** Below stage y 150 it is pushed back up: 130 px above the ground here. */
  minAbove: 130,
  lift: 0.01,
  damp: 0.95,
  /** First missile after 80 ticks, then every 50 to 100, and only while the copter flies faster than 5 px a tick. */
  firstWait: 80,
  waitMin: 50,
  waitRand: 50,
  chaseSpeed: 5,
  /** After ten missiles it flees (0.2 px/tick²), keeping 100 px from the copter. */
  missiles: 10,
  flee: 0.2,
  fleeAbove: 55,
  fleeSpring: 0.007,
  /** Remake: it lets the cable guy go once the claw is this close to the ground. */
  drop: 22,
} as const;

/** VolcanoMissile.ls: the same homing missile with a bigger bang. */
export const VOLCANO_MISSILE = {
  damage: 34,
  kick: 5,
  /** Launched pointing 20 degrees down. */
  pitch: 20,
} as const;

/** VolcanoGuy.ls: the cable guy falls to the ground and jumps for joy (grav 1, jumpVel 10). */
export const VOLCANO_GUY = {
  gravity: 1,
  jump: 10,
} as const;

/**
 * Remake: the copter's shape against the world (the original only tested
 * the ground under its centre). Probes are spheres in the copter's frame:
 * `a` forward, `s` to the right, `h` up from the centre, `r` radius.
 */
export const COLLISION = {
  hull: [
    { a: 15, s: 0, h: 2, r: 12 },
    { a: -6, s: 0, h: 4, r: 12 },
    { a: -32, s: 0, h: 10, r: 5 },
  ],
  tail: { a: -56, s: 0, h: 16, r: 8 },
  /** Main rotor: tips and mid-blade ring, at the hub height. */
  rotorHeight: 24,
  rotorRadius: 42,
  rotorMid: 24,
  rotorProbes: 12,
  rotorProbeRadius: 3,
  /** Share of the closing speed kept after a bump into something solid. */
  restitution: 0.3,
  /** Closing speeds (px/tick) below this scrape without damage. */
  safeSpeed: 1.2,
  /** Damage: a flat knock plus this much per px/tick above the safe speed. */
  knockDamage: 2,
  damagePerSpeed: 7,
  /** A rotor strike on something hard. */
  rotorStrikeDamage: 6,
  rotorStrikeBounce: 0.6,
  /** Ticks between two strikes or leaf showers. */
  strikeCooldown: 12,
  leafCooldown: 6,
  /** Rotor in a tree crown: drag on the speed and a little damage. */
  leafDrag: 0.9,
  leafDamage: 0.3,
  /** Body pushing through foliage. */
  foliageDrag: 0.97,
  /** Roofs and decks count as landing spots only within this of the skids. */
  stepUp: 8,
} as const;

/**
 * Remake: landing on slopes. The skids touch at four points and the copter
 * sits on the slope; past `slide` degrees it slides downhill, past
 * `rollover` (sideways) or `noseOver` (along) it tips over.
 */
export const SLOPE = {
  /** Skid contact points: half length and half track. */
  halfLength: 18,
  halfTrack: 11,
  slide: 24,
  slideAccel: 0.35,
  slideFriction: 0.88,
  rollover: 32,
  noseOver: 38,
  /** Share of the gap to the ground tilt closed per tick while touching. */
  settle: 0.35,
} as const;
