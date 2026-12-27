import { Controls } from '../sim/copter';
import { BindAction, DEFAULT_BINDINGS } from '../ui/settings';
import { TouchControls } from './touch';

/** One-shot actions, consumed once per frame. */
export interface Actions {
  start: boolean;
  restart: boolean;
  camera: boolean;
  pause: boolean;
  mute: boolean;
  help: boolean;
  /** Menu navigation: up / down arrows or d-pad, and gamepad A on the focused button. */
  navPrev: boolean;
  navNext: boolean;
  /** Left (-1) or right (+1): changes the focused slider or list, else moves the focus. */
  navSide: number;
  confirm: boolean;
  /** Escape or gamepad B in menus. */
  back: boolean;
}

/** What the player steers with. */
export type Device = 'keys' | 'touch' | 'pad';

const DEADZONE = 0.18;

function dz(v: number): number {
  if (Math.abs(v) < DEADZONE) return 0;
  return Math.sign(v) * ((Math.abs(v) - DEADZONE) / (1 - DEADZONE));
}

/**
 * Keyboard and gamepad input.
 *
 * Keyboard: W/S forward and back, A/D slide sideways, Left/Right (or Q/E) turn,
 * Up/Down (or Space/Shift) climb and descend as in the original, B brakes
 * (Space in the original), F works the winch (also Space in the original). Gamepad (standard mapping): left stick flies, right stick turns
 * and climbs, triggers climb and descend, B brakes, X works the winch.
 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private padButtonsPrev: boolean[] = [];
  gamepadConnected = false;
  readonly touch = new TouchControls();
  /** The one used last, so that the tips name the right controls. */
  device: Device = this.touch.enabled ? 'touch' : 'keys';
  bindings: Record<BindAction, string[]> = DEFAULT_BINDINGS;
  invertClimb = false;
  stickSensitivity = 1;
  /** While set, the next key press is handed to this callback instead of the game (key remapping). */
  capture: ((code: string) => void) | null = null;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const cb = this.capture;
        this.capture = null;
        cb(e.code);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F1'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (Object.values(this.bindings).some((codes) => codes.includes(e.code))) this.device = 'keys';
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
    target.addEventListener('gamepadconnected', () => (this.gamepadConnected = true));
    target.addEventListener('gamepaddisconnected', () => (this.gamepadConnected = false));
  }

  private held(a: BindAction): number {
    return this.bindings[a].some((c) => this.keys.has(c)) ? 1 : 0;
  }

  private tapped(a: BindAction): boolean {
    return this.bindings[a].some((c) => this.pressed.has(c));
  }

  /** Stick value after the dead zone, shaped by the sensitivity (a power curve). */
  private stick(v: number): number {
    const d = dz(v);
    return Math.sign(d) * Math.min(1, Math.abs(d) ** (1 / this.stickSensitivity));
  }

  private gamepad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected) return p;
    return null;
  }

  /** Vibration on/off (options). */
  rumbleEnabled = true;

  /**
   * Shakes the gamepad (dual-rumble where the browser supports it) or, on a
   * phone, vibrates. `strength` from 0 to 1.
   */
  rumble(strength: number, ms = 120 + strength * 250): void {
    if (!this.rumbleEnabled) return;
    const pad = this.gamepad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null;
    if (pad?.vibrationActuator?.playEffect) {
      void pad.vibrationActuator
        .playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, 0.3 + strength * 0.7) })
        .catch(() => undefined);
    } else if (this.touch.enabled && navigator.vibrate) {
      navigator.vibrate(Math.round(ms * 0.6));
    }
  }

  controls(): Controls {
    let pitch = this.held('forward') - this.held('back');
    let roll = this.held('right') - this.held('left');
    let yaw = this.held('turnRight') - this.held('turnLeft');
    let lift = this.held('climb') - this.held('descend');
    let brake = !!this.held('brake');
    let winch = !!this.held('winch');
    const pad = this.gamepad();
    if (pad) {
      const ax = pad.axes;
      pitch += -this.stick(ax[1] ?? 0);
      roll += this.stick(ax[0] ?? 0);
      yaw += this.stick(ax[2] ?? 0);
      lift += (this.invertClimb ? 1 : -1) * this.stick(ax[3] ?? 0);
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      lift += rt - lt;
      brake ||= !!pad.buttons[1]?.pressed;
      winch ||= !!pad.buttons[2]?.pressed;
    }
    if (this.touch.enabled) {
      pitch += this.touch.pitch;
      roll += this.touch.roll;
      yaw += this.touch.yaw;
      lift += this.touch.lift;
      brake ||= this.touch.brake;
      winch ||= this.touch.winch;
    }
    const c = (v: number) => Math.max(-1, Math.min(1, v));
    return { pitch: c(pitch), roll: c(roll), yaw: c(yaw), lift: c(lift), brake, winch };
  }

  actions(): Actions {
    const p = this.pressed;
    const pad = this.gamepad();
    const btn = (i: number) => {
      const now = !!pad?.buttons[i]?.pressed;
      const was = this.padButtonsPrev[i] ?? false;
      return now && !was;
    };
    const a: Actions = {
      // Enter is left to the focused menu button.
      start: this.tapped('climb') || p.has('ArrowUp') || p.has('Space') || btn(0) || btn(9),
      restart: this.tapped('restart') || btn(8),
      camera: this.tapped('camera') || btn(3),
      pause: this.tapped('pause') || btn(9),
      mute: this.tapped('mute'),
      help: this.tapped('help'),
      navPrev: p.has('ArrowUp') || btn(12),
      navNext: p.has('ArrowDown') || btn(13),
      navSide: (p.has('ArrowRight') || btn(15) ? 1 : 0) - (p.has('ArrowLeft') || btn(14) ? 1 : 0),
      confirm: btn(0),
      back: p.has('Escape') || btn(1),
    };
    if (pad && (pad.buttons.some((b) => b.pressed) || pad.axes.slice(0, 4).some((v) => dz(v)))) this.device = 'pad';
    else if (this.touch.active) this.device = 'touch';
    const taps = this.touch.enabled ? this.touch.consumeTaps() : null;
    if (taps?.has('camera')) a.camera = true;
    if (taps?.has('pause')) a.pause = true;
    if (pad) this.padButtonsPrev = pad.buttons.map((b) => b.pressed);
    this.pressed.clear();
    return a;
  }
}
