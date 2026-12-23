import { TICK_RATE } from '../sim/constants';
import type { Game } from '../sim/game';

/**
 * The simulation moves things 30 times a second; screens draw 60, 120, 144...
 * This draws everything that moves between its last two ticks, so it glides at
 * any refresh rate. It never touches the game state: `of` hands out copies.
 */

/** Everything the sim moves, copied after a tick and kept by the object it was copied from. */
export type Moving = ReadonlyMap<object, object>;

const LINEAR = ['x', 'y', 'z', 'radius', 'jump', 'claw', 'lump', 'vx', 'vy', 'vz', 'tx', 'tz', 'dx', 'dy', 'dz', 'swingX', 'swingZ', 'bob', 'spray', 'groundY', 'sunk', 'pitch'] as const;
/** Turned the short way round. */
const DEGREES = ['roll', 'sway', 'tilt', 'angle'] as const;
/** Nothing flies this far (px) in a tick: it was put somewhere else, so it does not glide there. */
const JUMP = 60;

export function lerpAngle(a: number, b: number, t: number, turn = Math.PI * 2): number {
  const d = (b - a) % turn;
  return a + (d > turn / 2 ? d - turn : d < -turn / 2 ? d + turn : d) * t;
}

export function copyMoving(g: Game): Moving {
  const out = new Map<object, object>();
  const add = (o: object | null) => o && out.set(o, { ...o });
  for (const list of [g.traffic, g.survivors, g.pickups, g.buoys, g.rods, g.valves, g.towers, g.warheads, g.bergs, g.bergEnemies]) list.forEach(add);
  g.script?.moving().forEach(add);
  for (const one of [g.copter, g.hose, g.wreck, g.snowball, g.missile, g.blackCopter, g.whale, g.volcanoGuy]) add(one);
  return out;
}

export class Motion {
  private prev: Moving = new Map();
  private alpha = 1;

  /** Once a frame: the state one tick ago, and how far (0..1) the frame is from it to the present one. */
  set(prev: Moving, alpha: number): void {
    this.prev = prev;
    this.alpha = alpha;
  }

  /** How many ticks behind the sim this frame is drawn. */
  get lag(): number {
    return 1 - this.alpha;
  }

  /** A copy of `o` where it is to be drawn in this frame. */
  of<T extends object>(o: T): T {
    const from = this.prev.get(o) as Record<string, number> | undefined;
    const out = { ...o };
    if (!from) return out;
    const to = out as Record<string, number>;
    if (Math.hypot((to.x ?? 0) - (from.x ?? 0), (to.y ?? 0) - (from.y ?? 0), (to.z ?? 0) - (from.z ?? 0)) > JUMP) return out;
    const both = (k: string) => typeof from[k] === 'number' && typeof to[k] === 'number';
    for (const k of LINEAR) if (both(k)) to[k] = from[k] + (to[k] - from[k]) * this.alpha;
    for (const k of DEGREES) if (both(k)) to[k] = lerpAngle(from[k], to[k], this.alpha, 360);
    if (both('heading')) to.heading = lerpAngle(from.heading, to.heading, this.alpha);
    return out;
  }

  /** The sim's clock at this frame, in seconds. */
  seconds(tick: number): number {
    return (tick - this.lag) / TICK_RATE;
  }
}
