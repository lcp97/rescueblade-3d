/** Remappable keyboard actions, with up to two keys each. */
export type BindAction =
  | 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'
  | 'climb' | 'descend' | 'brake' | 'winch' | 'camera' | 'pause' | 'restart' | 'mute' | 'help';

export const BIND_LABELS: Record<BindAction, string> = {
  forward: 'Fly forward',
  back: 'Fly back',
  left: 'Slide left',
  right: 'Slide right',
  turnLeft: 'Turn left',
  turnRight: 'Turn right',
  climb: 'Climb',
  descend: 'Descend',
  brake: 'Brake',
  winch: 'Winch (tap)',
  camera: 'Change camera',
  pause: 'Pause',
  restart: 'Restart (press twice in flight)',
  mute: 'Sound on / off',
  help: 'Show controls',
};

export const DEFAULT_BINDINGS: Record<BindAction, string[]> = {
  forward: ['KeyW'],
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  turnLeft: ['ArrowLeft', 'KeyQ'],
  turnRight: ['ArrowRight', 'KeyE'],
  climb: ['ArrowUp', 'Space'],
  descend: ['ArrowDown', 'ShiftLeft'],
  brake: ['KeyB'],
  winch: ['KeyF'],
  camera: ['KeyC'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  help: ['KeyH', 'F1'],
};

/** 'auto' starts from a guess for the device and steps down if the game runs slowly. */
export type Quality = 'auto' | 'low' | 'medium' | 'high';

export interface Settings {
  /** 0 to 1. */
  volume: number;
  engineVolume: number;
  /** Multiplies the wind: 0 is the calm of the original, 1 the default, 2 a gale. */
  wind: number;
  /** Gamepad: push the right stick up to descend, like a plane. */
  invertClimb: boolean;
  /** Gamepad stick response: 0.5 gentle to 1.5 sharp. */
  stickSensitivity: number;
  quality: Quality;
  hints: boolean;
  /** Gamepad / phone vibration and camera shake on knocks. */
  vibration: boolean;
  shake: boolean;
  /** Every built level open in the menu, whatever the progress. */
  unlockAll: boolean;
  bindings: Record<BindAction, string[]>;
}

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.8,
  engineVolume: 1,
  wind: 1,
  invertClimb: false,
  stickSensitivity: 1,
  quality: 'auto',
  hints: true,
  vibration: true,
  shake: true,
  unlockAll: false,
  bindings: DEFAULT_BINDINGS,
};

const KEY = 'rb3d_settings';

const QUALITIES: Quality[] = ['auto', 'low', 'medium', 'high'];

/**
 * Settings read back from storage, checked field by field: anything missing,
 * of the wrong type or out of range falls back to its default, so a damaged
 * or hand-edited save can never break the game.
 */
export function sanitizeSettings(raw: unknown): Settings {
  const d = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return d;
  const s = raw as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number, def: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  const bindings = structuredClone(DEFAULT_BINDINGS);
  if (s.bindings && typeof s.bindings === 'object') {
    for (const a of Object.keys(bindings) as BindAction[]) {
      const list = (s.bindings as Record<string, unknown>)[a];
      if (Array.isArray(list)) bindings[a] = list.filter((c): c is string => typeof c === 'string' && c.length > 0).slice(0, 2);
    }
  }
  return {
    volume: num(s.volume, 0, 1, d.volume),
    engineVolume: num(s.engineVolume, 0, 1.5, d.engineVolume),
    wind: num(s.wind, 0, 2, d.wind),
    invertClimb: bool(s.invertClimb, d.invertClimb),
    stickSensitivity: num(s.stickSensitivity, 0.5, 1.5, d.stickSensitivity),
    quality: QUALITIES.includes(s.quality as Quality) ? (s.quality as Quality) : d.quality,
    hints: bool(s.hints, d.hints),
    vibration: bool(s.vibration, d.vibration),
    shake: bool(s.shake, d.shake),
    unlockAll: bool(s.unlockAll, d.unlockAll),
    bindings,
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** Short label for a KeyboardEvent.code. */
export function keyLabel(code: string): string {
  const named: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift',
    ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab',
    Backspace: '⌫', MetaLeft: 'Cmd', MetaRight: 'R-Cmd',
  };
  if (named[code]) return named[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}
