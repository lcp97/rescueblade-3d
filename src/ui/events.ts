import { Sound, SoundName } from '../audio/audio';
import { money } from '../sim/career';
import { NAME } from '../sim/missions/calls';
import { LOADS } from '../sim/missions/cargo';
import { Game, GameEvent } from '../sim/game';
import type { Hud } from './hud';

/** What an event of a mission is shown and heard with. */
export interface Stage {
  game: Game;
  hud: Hud;
  sound: Sound;
  /** Shake, sparks and vibration (0 nudge .. 1 crash). */
  knock: (strength: number, sparks?: boolean, at?: { x: number; y: number; z: number }) => void;
}

/** Channels of the sounds that go on beside the usual ones. */
const CHANNEL = { voice: 4, points: 3, near: 2, big: 14, gun: 15, monster: 16, small: 17 } as const;

const metres = (px: number) => (px / 5).toFixed(1);
let turn = 0;
/** One of a few sounds, each in its turn. */
const next = <T>(list: readonly T[]): T => list[turn++ % list.length];

const BONKS: SoundName[] = ['bonk-1', 'bonk-2', 'bonk-3'];
const GARGLES: SoundName[] = ['gargle-1', 'gargle-2'];

/** Sounds and messages of the surprises, the bonus goals, the injured, Bermuda, the air lift and the school. */
export function missionEvent(e: GameEvent, { game, hud, sound, knock }: Stage): void {
  switch (e.type) {
    case 'surprise':
      hud.toast({ wind: 'The wind is turning!', drift: 'A life raft is adrift!', sinking: 'The wreck is sinking!', engine: 'The engine is misfiring! Land on a pad' }[e.kind]);
      break;
    case 'surpriseOver':
      if (e.kind === 'engine') hud.toast('Engine running smoothly again');
      break;
    case 'cough':
      sound.play('hit', CHANNEL.near, { ifFree: true, volume: 0.35 });
      knock(0.12, false);
      break;
    case 'fainted':
      hud.toast('One of the injured has fainted!');
      break;
    case 'injuredHome':
      if (e.bonus > 0) hud.toast(`Injured survivor home in time! +${e.bonus}`);
      break;
    case 'bonusGoal': {
      const { text } = game.bonus.goals[e.index];
      if (e.state === 'done' && game.mission === 'running') {
        sound.play('points', CHANNEL.points);
        hud.toast(`Bonus goal: ${text}`);
      } else if (e.state === 'lost') hud.toast(`Bonus goal missed: ${text}`);
      break;
    }

    // Rescue calls.
    case 'call':
      sound.play('bell', CHANNEL.voice, { volume: 0.7 });
      if (e.place) hud.toast(`${NAME[e.kind]}, ${e.place}: up to ${money(e.pay ?? 0)}`);
      else hud.toast({ rig: 'New call: rig workers', land: 'New call: survivor on the island', sea: 'New call: swimmer in trouble', group: 'New call: a crew in the water', injured: 'New call: somebody is hurt', fire: 'New call: fire!' }[e.kind]);
      break;
    case 'callAnswered':
      sound.play('points', CHANNEL.points);
      // On duty in the archipelago the pay says it.
      if (game.level.script !== 'duty') hud.toast(`Call answered! ${e.answered} so far`);
      break;
    case 'paid':
      hud.toast(`Call answered! You earn ${money(e.amount)}`);
      break;
    case 'callMissed':
      sound.play('fuel-low', CHANNEL.near);
      hud.toast(e.left ? `Call missed! ${e.left} more and the shift is over` : 'Too many missed calls');
      break;

    // The air lift.
    case 'cargoHooked':
      sound.play('heave', CHANNEL.voice);
      hud.toast(`${LOADS[game.level.cargo![e.index].kind].name} hooked! Lift it off gently`);
      break;
    case 'cargoBump':
      sound.play('hit', CHANNEL.points, { ifFree: true, volume: e.hard ? 0.8 : 0.35 });
      if (e.hard) knock(0.2, false);
      break;
    case 'cargoLost':
      sound.play(e.wet ? 'guy-splash' : 'crash', CHANNEL.near, { pan: e });
      hud.toast(e.wet ? 'Lost in the sea! There is another where it came from' : 'Broken! There is another where it came from');
      break;
    case 'cargoPlaced':
      sound.play('heave-out', CHANNEL.voice);
      sound.play('points', CHANNEL.points);
      hud.toast('Set down on the mark!');
      break;

    // The flying school.
    case 'gate':
      sound.play('bell', CHANNEL.voice);
      hud.toast(e.left ? `${e.left} ${e.left === 1 ? 'gate' : 'gates'} to go` : 'Last gate!');
      break;
    case 'tooHigh':
      hud.toast('Too high: lower, between the buoys');
      break;
    case 'marked':
      sound.play('points', CHANNEL.points);
      hud.toast(`${metres(e.off)} m from the middle${e.off <= 11 ? ': spot on!' : ''}`);
      break;
    case 'glided':
      sound.play('points', CHANNEL.points);
      hud.toast(`Down safely, ${metres(e.off)} m from the middle`);
      break;

    // Bermuda Triangle, day 1 (Mission.ls: the cable guy says once, at the start, that this was not a good idea).
    case 'start':
      if (game.level.script === 'tornado') sound.play('bad-idea', CHANNEL.voice);
      break;
    case 'debrisHit':
      sound.play('hit', CHANNEL.points);
      knock(0.6, true, e);
      break;

    // Day 2 (UFO.ls and MotherShip.ls sounds).
    case 'abducted':
      sound.play('abducted', CHANNEL.big, { pan: e, volume: 0.9 });
      hud.toast('The cable guy has been up to the mother ship!');
      break;
    case 'ufoSeen':
      sound.play('ufo-seen', CHANNEL.big);
      hud.toast('UFO! Get above it and throw coconuts');
      break;
    case 'ufoCharge':
      sound.play('gun-charge', CHANNEL.gun, { pan: e });
      break;
    case 'laser':
      sound.play('gun-fire', CHANNEL.gun, { pan: e });
      break;
    case 'dome':
      sound.play(e.broken ? 'dome-break' : 'dome-donk', CHANNEL.small, { pan: e });
      if (e.broken) hud.toast('The dome is cracked! Hook the alien');
      break;
    case 'alienHooked':
      sound.play('heave', CHANNEL.voice);
      hud.toast('Got the alien! Wind it in');
      break;
    case 'alienCaught':
      sound.play('get-treasure', CHANNEL.points);
      hud.toast('Alien abducted!');
      break;
    case 'shotHit':
      sound.play('missile-hit', CHANNEL.near);
      knock(1, true, e);
      hud.toast(`${e.by === 'laser' ? 'Laser' : 'Fireball'} hit! −${e.damage}% damage`);
      break;

    // Day 3 (Bodzilla.ls and Squid.ls sounds).
    case 'monster': {
      const name = {
        inhale: 'inhale',
        fire: 'exhale',
        gargle: next(GARGLES),
        bonk: next(BONKS),
        open: 'open-wide',
        shut: 'mouth-shut',
        spit: 'spit-out',
        gone: 'splash',
      } as const;
      sound.play(name[e.what], CHANNEL.monster, { pan: e });
      if (e.what === 'gargle') hud.toast('Water in the mouth: no fire for a while');
      if (e.what === 'shut') {
        sound.play('eaten', CHANNEL.voice);
        hud.toast('It has swallowed the cable guy!');
      }
      if (e.what === 'gone') hud.toast('Bodzilla bonked back into the deep!');
      break;
    }
    case 'squid':
      sound.play(e.what === 'hook' ? 'heave' : 'heave-out', CHANNEL.voice);
      if (e.what === 'hook') hud.toast('Now pull until the arm lets go');
      break;
    case 'nutThrow':
      sound.play('coconut', CHANNEL.small);
      if (e.left === 0) hud.toast('That was the last coconut');
      break;

    // Day 4 (Submarine.ls and Marlin.ls sounds).
    case 'photo':
      sound.play('snap', CHANNEL.small);
      hud.toast(e.good ? 'Front page material!' : e.points > 0 ? 'Got it. Closer pictures pay more' : 'Nothing in the picture');
      break;
    case 'noFilm':
      hud.toast('Out of film: there is more at the base');
      break;
    case 'newFilm':
      sound.play('refuel', CHANNEL.points);
      hud.toast('A fresh film in the camera');
      break;
    case 'marlin':
      if (e.what === 'chase') hud.toast('Marlin! Wind the cable guy in');
      else {
        sound.play(`ouch-${next([1, 2, 3, 4] as const)}`, CHANNEL.voice);
        knock(0.4, false);
      }
      break;
    default:
      break;
  }
}

/** The sounds that go on for as long as something lasts, every frame of a flight. */
export function missionLoops(game: Game, sound: Sound): void {
  const { script, winch } = game;
  const strain = winch.item?.kind;
  if (strain === 'arm' || strain === 'mouth') sound.play('heave', CHANNEL.voice, { ifFree: true, volume: 0.8 });
  if (!script) return;
  const eye = 'eye' in script ? (script.eye as { x: number; y: number; z: number }) : null;
  if (eye) {
    // Remake: the wind howls from the funnel, louder the closer it is.
    sound.play('storm-wind', CHANNEL.big, { ifFree: true, volume: 0.9, pan: { x: eye.x, y: 100, z: eye.z } });
  }
}
