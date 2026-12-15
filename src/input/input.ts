import { Controls } from '../sim/copter';

/** One-shot actions, consumed once per frame. */
export interface Actions {
  start: boolean;
  restart: boolean;
  camera: boolean;
  pause: boolean;
  mute: boolean;
  help: boolean;
  /** Menu navigation: arrows or d-pad, and gamepad A on the focused button. */
  navPrev: boolean;
  navNext: boolean;
  confirm: boolean;
  /** Escape or gamepad B in menus. */
  back: boolean;
}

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

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F1'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
    target.addEventListener('gamepadconnected', () => (this.gamepadConnected = true));
    target.addEventListener('gamepaddisconnected', () => (this.gamepadConnected = false));
  }

  private key(...codes: string[]): number {
    return codes.some((c) => this.keys.has(c)) ? 1 : 0;
  }

  private gamepad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected) return p;
    return null;
  }

  controls(): Controls {
    let pitch = this.key('KeyW') - this.key('KeyS');
    let roll = this.key('KeyD') - this.key('KeyA');
    let yaw = this.key('ArrowRight', 'KeyE') - this.key('ArrowLeft', 'KeyQ');
    let lift = this.key('ArrowUp', 'Space') - this.key('ArrowDown', 'ShiftLeft', 'ShiftRight');
    let brake = this.keys.has('KeyB');
    let winch = this.keys.has('KeyF');
    const pad = this.gamepad();
    if (pad) {
      const ax = pad.axes;
      pitch += -dz(ax[1] ?? 0);
      roll += dz(ax[0] ?? 0);
      yaw += dz(ax[2] ?? 0);
      lift += -dz(ax[3] ?? 0);
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      lift += rt - lt;
      brake ||= !!pad.buttons[1]?.pressed;
      winch ||= !!pad.buttons[2]?.pressed;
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
      start: p.has('ArrowUp') || p.has('Space') || btn(0) || btn(9),
      restart: p.has('KeyR') || btn(8),
      camera: p.has('KeyC') || btn(3),
      pause: p.has('Escape') || p.has('KeyP') || btn(9),
      mute: p.has('KeyM'),
      help: p.has('KeyH') || p.has('F1'),
      navPrev: p.has('ArrowUp') || p.has('ArrowLeft') || btn(12) || btn(14),
      navNext: p.has('ArrowDown') || p.has('ArrowRight') || btn(13) || btn(15),
      confirm: btn(0),
      back: p.has('Escape') || btn(1),
    };
    if (pad) this.padButtonsPrev = pad.buttons.map((b) => b.pressed);
    this.pressed.clear();
    return a;
  }
}
