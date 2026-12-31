import type { OtherRotor, Sound } from '../audio/audio';
import { Mix, mixOf } from '../audio/ambience';
import { themeAt } from '../sim/archipelago';
import { MENU_TRACK, trackOf } from '../audio/music';
import type { Game } from '../sim/game';

/** What the player hears besides the effects: the rotor, other aircraft, the place and the music. */
export interface Scene {
  game: Game;
  /** On a level (its briefing included), not in the menus or the workshop. */
  playing: boolean;
  garage: boolean;
  /** The camera sits in the cabin. */
  inside: boolean;
  camera: { x: number; y: number; z: number };
}

/** Other aircraft are heard up to here, px. */
const EARSHOT = 1100;
/** Seconds between two looks at what lies around the listener. */
const LOOK = 0.25;

/** How hard the blades slap: coming down through their own wake, or banking hard. 0 to 1. */
export function slapOf(c: { vy: number; vx: number; vz: number; roll: number; pitch: number; contact: string }): number {
  if (c.contact !== 'none') return 0;
  const speed = Math.hypot(c.vx, c.vz);
  const descent = Math.max(0, Math.min(1, (-c.vy - 0.5) / 2)) * Math.min(1, 0.35 + speed / 6);
  const bank = Math.max(0, Math.min(1, (Math.hypot(c.roll, c.pitch * 0.6) - 13) / 15));
  return Math.min(1, descent + bank * 0.7);
}

export class Soundscape {
  private wait = 0;
  private turn = 1;

  constructor(private readonly sound: Sound) {}

  update({ game, playing, garage, inside, camera }: Scene, dt: number): void {
    const { sound } = this;
    const c = game.copter;
    const flying = game.mission !== 'briefing';
    // The engine winds up at take-off; without fuel only the rotor's own spin is left.
    this.turn += ((flying ? (c.fuel > 0 ? 1 : c.rotor) : 0.45) - this.turn) * (1 - Math.exp(-dt * 1.8));
    const load = Math.min(1, Math.abs(c.vy) / 5 + Math.hypot(c.vx, c.vz) / 12);
    const on = !garage && flying && c.damage < 100 && (c.fuel > 0 || c.rotor > 0.05);
    sound.setEngine(on, { load: c.fuel > 0 ? load : 0, slap: slapOf(c), inside: inside ? 1 : 0, turn: this.turn }, game.level.underwater ? 'sub-engine' : 'engine');

    const ended = game.mission === 'complete' || game.mission === 'failed';
    sound.setMusic(!playing ? MENU_TRACK : ended ? null : trackOf(game.level));

    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = LOOK;
    sound.setOther(playing ? this.nearest(game, camera) : null);
    sound.setAmbience(garage ? {} : this.place(game, camera, playing ? 1 : 0.6));
  }

  private nearest(game: Game, at: Scene['camera']): OtherRotor | null {
    let best: OtherRotor | null = null;
    let reach = EARSHOT;
    const hear = (x: number, y: number, z: number, rate: number) => {
      const d = Math.hypot(x - at.x, y - at.y, z - at.z);
      if (d >= reach) return;
      reach = d;
      best = { x, y, z, rate };
    };
    game.traffic.forEach((t, i) => {
      if (t.state === 'fly' && game.level.traffic?.[i]?.kind !== 'balloon') hear(t.x, t.y, t.z, 1);
    });
    const b = game.blackCopter;
    if (b) hear(b.x, b.y, b.z, 1.22);
    return best;
  }

  private place(game: Game, at: Scene['camera'], share: number): Mix {
    const isl = game.island;
    let sea = 0;
    const DIRECTIONS = 12;
    for (let i = 0; i < DIRECTIONS; i++) {
      const a = (i / DIRECTIONS) * Math.PI * 2;
      const r = i % 2 ? 120 : 260;
      if (isl.terrainHeight(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r) <= 0) sea += 1 / DIRECTIONS;
    }
    const mix = mixOf({ ...game.level, theme: themeAt(isl, at.x, at.z) }, { height: at.y - Math.max(0, isl.terrainHeight(at.x, at.z)), sea });
    for (const k of Object.keys(mix) as (keyof Mix)[]) mix[k]! *= share;
    return mix;
  }
}
