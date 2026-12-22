/**
 * Keeps the frame rate up by drawing fewer pixels when the graphics card
 * cannot keep up, and more again when it can.
 *
 * It only sees how long frames take, which says little while the game keeps
 * pace with the screen: whether there is power to spare is found out by trying
 * a step up now and then, less and less often when it does not hold.
 */

/** Sizes of the drawing, as a share of the full one per side. */
const STEPS = [1, 0.92, 0.85, 0.78, 0.72, 0.66, 0.6, 0.55, 0.5];
/** Frames per second to hold: enough for any screen, and phones stay cool. */
const TARGET = 60;
/** Seconds of play per measurement, and to let things settle after a change. */
const WINDOW = 0.8;
const SETTLE = 0.4;
/** Below this share of the target the drawing shrinks. */
const SLOW = 0.93;
/** Seconds of smooth play before trying a step up; longer after each try that failed. */
const FIRST_TRY = 6;
const PATIENCE = 4;
/** A try that lasts this long has worked. */
const PROOF = 5;

export type Verdict =
  /** Draw at `Governor.scale` from now on. */
  | 'scale'
  /** Smaller drawings are not enough, or do not help: simpler graphics would. */
  | 'slow'
  | null;

export class Governor {
  /** Share of the full size, per side, to draw the scene at. */
  scale = 1;
  /** Frames per second last measured. */
  fps = TARGET;
  private floor = 0.5;
  private target = TARGET;
  private settle = SETTLE;
  private time = 0;
  private dts: number[] = [];
  /** Seconds of smooth play so far, and how many it takes to try a step up. */
  private smooth = 0;
  private wait = FIRST_TRY;
  /** Seconds since a step up that is still on trial, or -1. */
  private trial = -1;
  /** Size and speed before the first of a run of steps down: did they help at all? */
  private start: { scale: number; fps: number } | null = null;

  /** Starts over at `scale`, never to go below `floor`. */
  reset(floor: number, scale = 1): void {
    this.floor = floor;
    this.scale = Math.max(floor, Math.min(1, scale));
    this.target = TARGET;
    this.wait = FIRST_TRY;
    this.smooth = 0;
    this.trial = -1;
    this.start = null;
    this.pause();
  }

  /** Not in flight: what was measured so far no longer counts. */
  pause(): void {
    this.time = 0;
    this.dts.length = 0;
    this.settle = SETTLE;
  }

  /** Once per frame of play, with the seconds since the last one. */
  frame(dt: number): Verdict {
    if (this.settle > 0) {
      this.settle -= dt;
      return null;
    }
    this.time += dt;
    this.dts.push(dt);
    if (this.time < WINDOW || this.dts.length < 10) return null;
    // Leave the slowest few frames out: a single hiccup is not a slow game.
    const sorted = this.dts.sort((a, b) => a - b);
    const kept = sorted.slice(0, Math.ceil(sorted.length * 0.94) - 1);
    const fps = kept.length / kept.reduce((a, b) => a + b, 0);
    const span = this.time;
    this.time = 0;
    this.dts = [];
    return this.judge(fps, span);
  }

  private judge(fps: number, span: number): Verdict {
    this.fps = fps;
    if (fps < this.target * SLOW) {
      this.smooth = 0;
      if (this.trial >= 0) {
        // The step up did not hold.
        this.trial = -1;
        this.wait *= PATIENCE;
        return this.go(this.next(-1));
      }
      this.start ??= { scale: this.scale, fps };
      if (this.scale > this.floor) {
        // The time goes with the pixels, so with the square of the size.
        const want = this.scale * Math.sqrt(Math.max(0.5, fps / this.target));
        return this.go(Math.max(this.floor, STEPS.find((s) => s <= want + 0.02 && s < this.scale) ?? this.floor));
      }
      const { scale, fps: before } = this.start;
      this.start = null;
      if (scale > this.scale && fps < before * 1.08) {
        // Half the pixels and no faster. Either the screen or the system sets
        // the pace (a phone saving its battery runs at 30), or the time goes elsewhere.
        this.target = fps;
        this.go(scale);
        return Math.abs(fps - 30) < 1.5 || fps > TARGET * 0.8 ? 'scale' : 'slow';
      }
      return 'slow';
    }
    this.start = null;
    this.smooth += span;
    // A screen faster than the target shows the power to spare.
    const spare = fps > this.target * 1.35;
    if (this.trial >= 0) {
      this.trial += span;
      if (this.trial < PROOF && !spare) return null;
      this.trial = -1;
      this.wait = FIRST_TRY;
    }
    if (this.scale < 1 && this.smooth >= (spare ? 1.5 : this.wait)) {
      this.trial = 0;
      return this.go(this.next(1));
    }
    return null;
  }

  private next(dir: 1 | -1): number {
    const i = STEPS.findIndex((s) => s <= this.scale + 1e-3);
    const s = STEPS[Math.min(STEPS.length - 1, Math.max(0, i - dir))];
    return Math.max(this.floor, s);
  }

  private go(scale: number): Verdict {
    if (scale !== this.scale) this.smooth = 0;
    this.scale = scale;
    this.settle = SETTLE;
    return 'scale';
  }
}
