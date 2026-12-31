/** Remappable keyboard actions, with up to two keys each. */
export type BindAction =
  | 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'
  | 'climb' | 'descend' | 'brake' | 'winch' | 'camera' | 'light' | 'pause' | 'restart' | 'mute' | 'help';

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
  light: 'Searchlight on / off',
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
  light: ['KeyL'],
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
  musicVolume: number;
  /** Sea, birds, rain. */
  ambienceVolume: number;
  /** Multiplies the wind: 0 is the calm of the original, 1 the default, 2 a gale. */
  wind: number;
  /** Gamepad: push the right stick up to descend, like a plane. */
  invertClimb: boolean;
  /** Gamepad stick response: 0.5 gentle to 1.5 sharp. */
  stickSensitivity: number;
  quality: Quality;
  /** Draw fewer pixels when the game cannot hold 60 frames per second. */
  adaptive: boolean;
  hints: boolean;
  /** Gamepad / phone vibration and camera shake on knocks. */
  vibration: boolean;
  shake: boolean;
  /** Remake: the throttle stays where it is set and the copter does not level itself. */
  pro: boolean;
  /** Remake: something goes wrong halfway through most flights. */
  surprises: boolean;
  /** Remake: the calls from Rescue Control. */
  radio: boolean;
  /** Remake: the camera goes round the copter before take-off and after the mission. */
  shots: boolean;
  /** Every built level open in the menu, whatever the progress. */
  unlockAll: boolean;
  bindings: Record<BindAction, string[]>;
}

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.8,
  engineVolume: 1,
  musicVolume: 0.6,
  ambienceVolume: 1,
  wind: 1,
  invertClimb: false,
  stickSensitivity: 1,
  quality: 'auto',
  adaptive: true,
  hints: true,
  vibration: true,
  shake: true,
  pro: false,
  surprises: true,
  radio: true,
  shots: true,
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
      // An action newer than this save: its key may already do something else.
      else bindings[a] = bindings[a].filter((c) => !Object.values(s.bindings as object).some((l) => Array.isArray(l) && l.includes(c)));
    }
  }
  return {
    volume: num(s.volume, 0, 1, d.volume),
    engineVolume: num(s.engineVolume, 0, 1.5, d.engineVolume),
    musicVolume: num(s.musicVolume, 0, 1, d.musicVolume),
    ambienceVolume: num(s.ambienceVolume, 0, 1.5, d.ambienceVolume),
    wind: num(s.wind, 0, 2, d.wind),
    invertClimb: bool(s.invertClimb, d.invertClimb),
    stickSensitivity: num(s.stickSensitivity, 0.5, 1.5, d.stickSensitivity),
    quality: QUALITIES.includes(s.quality as Quality) ? (s.quality as Quality) : d.quality,
    adaptive: bool(s.adaptive, d.adaptive),
    hints: bool(s.hints, d.hints),
    vibration: bool(s.vibration, d.vibration),
    shake: bool(s.shake, d.shake),
    pro: bool(s.pro, d.pro),
    surprises: bool(s.surprises, d.surprises),
    radio: bool(s.radio, d.radio),
    shots: bool(s.shots, d.shots),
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

/** What the automatic graphics settled on, so the next visit starts smooth. */
export interface Tuning {
  /** What 'auto' came down to. */
  auto: 'low' | 'medium' | 'high';
  /** Share of the full size the scene is drawn at, and the quality that goes with it. */
  scale: number;
  quality: 'low' | 'medium' | 'high';
}

const TUNING_KEY = 'rb3d_tuning';
/** After this long, or on another screen, it is measured afresh. */
const TUNING_DAYS = 14;

/** `screen` says what the game was drawn on: size and pixel ratio. */
export function sanitizeTuning(raw: unknown, screen: string, now: number): Tuning | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const known = (q: unknown): q is Tuning['auto'] => q === 'low' || q === 'medium' || q === 'high';
  if (!known(t.auto) || !known(t.quality) || typeof t.scale !== 'number' || !(t.scale > 0 && t.scale <= 1)) return null;
  if (t.screen !== screen || typeof t.time !== 'number' || !(Math.abs(now - t.time) < TUNING_DAYS * 864e5)) return null;
  return { auto: t.auto, quality: t.quality, scale: t.scale };
}

export function loadTuning(screen: string): Tuning | null {
  try {
    return sanitizeTuning(JSON.parse(localStorage.getItem(TUNING_KEY) ?? 'null'), screen, Date.now());
  } catch {
    return null;
  }
}

export function saveTuning(t: Tuning, screen: string): void {
  try {
    localStorage.setItem(TUNING_KEY, JSON.stringify({ ...t, screen, time: Date.now() }));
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
