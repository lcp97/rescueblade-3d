import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Game } from '../../sim/game';
import { TICK_SECONDS } from '../../sim/constants';
import { LEVELS } from '../../sim/level';
import type { Controls } from '../../sim/copter';
import type { Effects } from '../effects';
import { copyMoving, lerpAngle, Motion } from '../motion';
import { SnowLayer } from '../snow';

const IDLE: Controls = { pitch: 0, roll: 0, yaw: 0, lift: 0, brake: false, winch: false };
const level = (n: number) => LEVELS[n - 1];

/** Runs a level as main.ts does on a screen of `hz`, calling `draw` once a frame. */
function play(game: Game, hz: number, seconds: number, draw: (motion: Motion, dt: number) => void): void {
  const motion = new Motion();
  let prev = copyMoving(game);
  let cur = prev;
  let acc = 0;
  for (let i = 0; i < hz * seconds; i++) {
    acc += 1 / hz;
    while (acc >= TICK_SECONDS) {
      acc -= TICK_SECONDS;
      prev = cur;
      game.step(IDLE);
      cur = copyMoving(game);
    }
    motion.set(prev, acc / TICK_SECONDS);
    draw(motion, 1 / hz);
  }
}

describe('motion between ticks', () => {
  it('turns the short way round', () => {
    expect(lerpAngle(350, 10, 0.5, 360)).toBe(360);
    expect(lerpAngle(10, 350, 0.5, 360)).toBe(0);
    expect(lerpAngle(0, 360, 0.5, 360)).toBe(0);
  });

  it('draws between the last two ticks and leaves the game alone', () => {
    const game = new Game(level(4));
    game.start();
    const prev = copyMoving(game);
    const t = game.traffic[0];
    const from = { ...t };
    game.step(IDLE);
    const to = { ...t };
    expect(to.x).not.toBe(from.x);
    const motion = new Motion();
    motion.set(prev, 0.25);
    expect(motion.of(t).x).toBeCloseTo(from.x + (to.x - from.x) * 0.25, 9);
    expect(t).toEqual(to);
  });

  it('does not glide to a far place, or for something new', () => {
    const game = new Game(level(4));
    const prev = copyMoving(game);
    const motion = new Motion();
    motion.set(prev, 0.5);
    const t = game.traffic[0];
    t.x += 500;
    expect(motion.of(t).x).toBe(t.x);
    expect(motion.of({ x: 7 }).x).toBe(7);
  });

  it('moves the traffic in every frame at 144 Hz, evenly', () => {
    const game = new Game(level(4));
    game.start();
    const at: THREE.Vector3[] = [];
    play(game, 144, 2, (m) => {
      const t = m.of(game.traffic[0]);
      at.push(new THREE.Vector3(t.x, t.y, t.z));
    });
    const steps = at.slice(20).map((p, i) => p.distanceTo(at[i + 19]));
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.5);
  });

  it('rolls the snowball by as much as it travels, at any refresh rate', () => {
    for (const hz of [30, 60, 120, 144]) {
      const game = new Game(level(7));
      game.start();
      const layer = new SnowLayer(new THREE.Scene(), { blow() {} } as unknown as Effects);
      layer.build(game);
      const ball = (layer as unknown as { ball: THREE.Mesh }).ball;
      game.snowball!.vx = 2;
      let turned = 0;
      let rolled = 0;
      const q = ball.quaternion.clone();
      let x = game.snowball!.x;
      let z = game.snowball!.z;
      play(game, hz, 2, (m, dt) => {
        layer.update(game, new THREE.Vector3(), m, dt);
        turned += q.angleTo(ball.quaternion);
        q.copy(ball.quaternion);
        rolled += Math.hypot(ball.position.x - x, ball.position.z - z) / ball.scale.x;
        ({ x, z } = ball.position);
      });
      expect(rolled).toBeGreaterThan(0.5);
      expect(turned / rolled).toBeCloseTo(1, 3);
    }
  });
});
