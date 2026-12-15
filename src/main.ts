import './style.css';
import { Sound } from './audio/audio';
import { Input } from './input/input';
import { SceneView, snapshot, Snapshot } from './render/scene';
import { TICK_SECONDS } from './sim/constants';
import { Game, GameEvent } from './sim/game';
import { LEVEL1 } from './sim/level';
import { Hud } from './ui/hud';

const BEST_KEY = 'rb3d_best_rb1';

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    /* private mode: ignore */
  }
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input();
const sound = new Sound(import.meta.env.BASE_URL);

let game = new Game(LEVEL1, loadBest());
const view = new SceneView(canvas, game);
let hud = new Hud(game);
let prev: Snapshot = snapshot(game);
let cur: Snapshot = snapshot(game);
let paused = false;
/** Time of the last restart press during a flight: a second press within RESTART_WINDOW restarts. */
let restartArmedAt = -Infinity;
const RESTART_WINDOW = 1500;
let completeShownNext = false;
let oofCount = 0;

const GRAB_TEXT = {
  treasure: 'Treasure hooked! Wind it in',
  fuel: 'Fuel can hooked!',
  tools: 'Toolbox hooked!',
  survivor: 'Survivor on the cable! Wind him in',
  gull: 'Caught a seagull!',
} as const;
const DELIVER_TEXT = {
  treasure: 'Treasure on board!',
  fuel: 'Tank refilled!',
  tools: 'Copter repaired!',
  survivor: 'Survivor on board: land at the base',
  gull: 'Seagull on board!',
} as const;
const DELIVER_SOUND = {
  treasure: 'get-treasure',
  fuel: 'get-fuel',
  tools: 'get-tools',
  survivor: 'points',
  gull: 'grab-gull',
} as const;

hud.showBriefing(LEVEL1.missionText, game.bestScore);

function resize(): void {
  view.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

function setPaused(p: boolean): void {
  paused = p;
  sound.setPaused(p);
  hud.showPause(p);
}

// Pause when the player switches window or tab, so the copter does not fly on its own.
function autoPause(): void {
  if (game.mission === 'running' && !paused) setPaused(true);
}
window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
});

function restart(): void {
  sound.setPaused(false);
  sound.stopAll();
  restartArmedAt = -Infinity;
  hud.dispose();
  game = new Game(LEVEL1, loadBest());
  view.setGame(game);
  hud = new Hud(game);
  prev = cur = snapshot(game);
  paused = false;
  completeShownNext = false;
  hud.showBriefing(LEVEL1.missionText, game.bestScore);
}

function handle(events: GameEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'start':
        hud.hidePanel();
        break;
      case 'points':
        hud.addFloating(`+${e.amount}`, e.x, e.y, e.z);
        break;
      case 'padVisited':
        sound.play('points', 3);
        hud.toast(game.island.helipads[e.pad].isBase ? 'Back at base!' : 'Helipad reached!');
        break;
      case 'bell':
        sound.play('bell', 4, { pan: { x: e.x, y: 30, z: e.z }, ifFree: !e.first });
        if (e.first && game.mission === 'running') hud.toast('Ding! Bell buoy rung');
        break;
      case 'buoyBump':
        sound.play('hit', 3, { ifFree: true, volume: Math.min(1, 0.3 + e.speed / 6) });
        break;
      case 'splash':
        sound.play('splash', 3, { ifFree: true });
        break;
      case 'hit':
        sound.play('hit', 3, { ifFree: true });
        break;
      case 'winchDown':
        sound.play('winch-down', 3);
        if (e.speech) sound.play(`guy-down-${e.speech as 1 | 2 | 3 | 4 | 5 | 6 | 7}`, 4, { ifFree: true });
        break;
      case 'winchUp':
        sound.play('winch-up', 3);
        break;
      case 'guySplash':
        sound.play('guy-splash', 4, { pan: { x: e.x, y: 0, z: e.z } });
        break;
      case 'guyOof':
        sound.play(`oof-${((oofCount++ % 4) + 1) as 1 | 2 | 3 | 4}`, 4, { ifFree: true, volume: e.heavy ? 1 : 0.7 });
        break;
      case 'grab':
        if (e.kind === 'survivor') sound.play(`guy-up-${e.speech as 1 | 2 | 3 | 4 | 5 | 6 | 7}`, 4);
        else if (e.kind === 'gull') sound.play('grab-gull', 3);
        else sound.play(e.kind === 'fuel' ? 'grab-fuel' : 'grab-treasure', 4);
        hud.toast(GRAB_TEXT[e.kind]);
        break;
      case 'deliver':
        sound.play(DELIVER_SOUND[e.kind], 3);
        hud.toast(DELIVER_TEXT[e.kind]);
        break;
      case 'gullHit':
        sound.play('hit-gull', 3, { pan: { x: e.x, y: e.y, z: e.z } });
        hud.toast('Seagull strike! −20% damage');
        break;
      case 'survivorsHome':
        sound.play('points', 3);
        hud.toast(e.count > 1 ? `${e.count} survivors safe at Rescue Control!` : 'Survivor safe at Rescue Control!');
        break;
      case 'refuel':
        sound.play('refuel', 3, { ifFree: true, volume: 0.6 });
        break;
      case 'warning':
        sound.play('fuel-low', 3, { ifFree: true, volume: 0.7 });
        break;
      case 'complete':
        sound.play('mission-complete', 1);
        if (e.newBest) saveBest(game.score);
        hud.showComplete(e.bonus, e.newBest);
        break;
      case 'failed':
        sound.play('mission-failed', 1);
        if (e.reason !== 'fuel') sound.play('crash', 4);
        hud.showFailed(e.reason);
        break;
    }
  }
}

let last = performance.now();
let acc = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  const a = input.actions();
  if (a.start || a.camera || a.pause || a.mute || a.restart) sound.unlock();
  if (a.mute) hud.toast(sound.toggleMute() ? 'Sound off' : 'Sound on');
  if (a.camera) {
    const mode = view.nextCamera();
    hud.toast(mode === 'chase' ? 'Chase camera' : mode === 'high' ? 'High camera' : 'Side camera (classic)');
  }

  if (game.mission === 'briefing') {
    if (a.start) handle(game.start());
  } else if (game.mission === 'running') {
    if (a.pause || a.help) setPaused(!paused);
    if (a.restart) {
      if (paused || now - restartArmedAt < RESTART_WINDOW) restart();
      else {
        restartArmedAt = now;
        hud.toast('Press R again to restart');
      }
    }
  } else if (game.mission === 'complete') {
    if (!completeShownNext && game.endTicks >= 180) {
      completeShownNext = true;
      hud.showCompleteNext(game.score);
    }
    if (completeShownNext && (a.start || a.restart)) restart();
  } else if (game.mission === 'failed') {
    // Mission.ls restarts the level 200 ticks after a failure.
    if (a.start || a.restart || game.endTicks >= 200) restart();
  }

  if (!paused) {
    acc += dt;
    while (acc >= TICK_SECONDS) {
      acc -= TICK_SECONDS;
      prev = cur;
      handle(game.step(input.controls()));
      cur = snapshot(game);
    }
  }

  const c = game.copter;
  sound.setEngine(game.mission !== 'briefing' && c.fuel > 0 && c.damage < 100, Math.min(1, Math.abs(c.vy) / 5 + Math.hypot(c.vx, c.vz) / 12));
  const l = view.listener();
  sound.setListener(l.pos, l.forward);

  view.render(prev, cur, paused ? 1 : acc / TICK_SECONDS, paused ? 0 : dt);
  hud.update(view.cameraYaw, (x, y, z) => view.project(x, y, z));
}

document.addEventListener('pointerdown', () => sound.unlock());
document.getElementById('loading')?.remove();
requestAnimationFrame(frame);

// Handy for debugging from the browser console.
(window as unknown as { rb3d: unknown }).rb3d = { get game() { return game; }, view };
