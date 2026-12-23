import * as THREE from 'three';
import type { Game, GameEvent } from '../../sim/game';
import type { CopterModel } from '../copter';
import type { Motion } from '../motion';

/** What a frame is drawn from. */
export interface Frame {
  game: Game;
  motion: Motion;
  /** The copter and the man on the cable, where they are drawn. */
  at: THREE.Vector3;
  body: CopterModel;
  man: THREE.Vector3;
  camera: THREE.PerspectiveCamera;
  time: number;
  dt: number;
  /** The sim's clock at this frame, in ticks. */
  tick: number;
}

/**
 * The picture of one mission's own things. It is built once a level and kept
 * when the level starts over, so it reads the script from the frame every time.
 */
export interface MissionView {
  readonly root: THREE.Group;
  update(f: Frame): void;
  event?(e: GameEvent, game: Game): void;
}

/** A material of the view's own, freed with it. */
export function own<T extends THREE.Material>(m: T): T {
  m.userData.own = true;
  return m;
}
