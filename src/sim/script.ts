import type { Drop } from './hose';
import type { Controls } from './copter';
import type { Game, GameEvent } from './game';
import type { Helipad } from './island';
import type { Medal } from './level';
import type { NutTarget } from './missions/nuts';

/** One line of the mission's list in the HUD: how much of what is done. */
export interface ScriptGoal {
  /** Name of an icon (see ui/icons.ts). */
  icon: string;
  label: string;
  have: number;
  of: number;
  /** Written instead of the two numbers. */
  text?: string;
}

export interface ScriptTarget {
  x: number;
  z: number;
  /** What the pointer at the top of the screen calls it. */
  label: string;
}

/**
 * The rules of a mission that is not one of the nine RescueBlade levels: the
 * four days of Bermuda Triangle, the air lift and the flying school. The game
 * steps it once a tick, after the winch, the hose and the fires; it reads and
 * moves the game's own copter, winch, survivors and pickups.
 */
export abstract class MissionScript {
  constructor(protected readonly g: Game) {}

  /** What moves by itself, briefing included. */
  drift(_events: GameEvent[]): void {}

  /** One tick of the mission, after take-off. */
  abstract step(input: Controls, events: GameEvent[]): void;

  abstract readonly done: boolean;

  abstract goals(): ScriptGoal[];

  abstract target(): ScriptTarget | null;

  /** What a coconut may be thrown at. */
  nutTargets(): NutTarget[] {
    return [];
  }

  /** Whether a drop of the hose in flight does some good here, besides where it lands (see Game.hoseAim). */
  wantsWater(_drop: Drop): boolean {
    return false;
  }

  /** Whether a helipad is worth a landing now, besides those the level asks for. */
  wantsPad(_pad: Helipad): boolean {
    return false;
  }

  /** What the renderer draws between two ticks. */
  moving(): object[] {
    return [];
  }

  /** The medal, when it does not go by time and damage. */
  medal(): Medal | null {
    return null;
  }

  /** The copter can still be flown and hurt. */
  protected get alive(): boolean {
    return this.g.mission === 'running' && this.g.copter.damage < 100;
  }

  protected hurt(damage: number): void {
    const c = this.g.copter;
    c.damage = Math.min(100, c.damage + damage);
  }
}
