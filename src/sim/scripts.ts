import type { Game } from './game';
import type { ScriptName } from './level';
import { AlienScript } from './missions/aliens';
import { CallsScript } from './missions/calls';
import { CargoScript } from './missions/cargo';
import { DutyScript } from './missions/duty';
import { MonsterScript } from './missions/monsters';
import { GlideScript, MarksScript, SlalomScript } from './missions/school';
import { SubmarineScript } from './missions/submarine';
import { TornadoScript } from './missions/tornado';
import type { MissionScript } from './script';

/** The rules of a mission of its own, or null on the nine levels. */
export function createScript(name: ScriptName | undefined, g: Game): MissionScript | null {
  switch (name) {
    case 'cargo':
    case 'load':
      return new CargoScript(g);
    case 'calls':
      return new CallsScript(g);
    case 'duty':
      return new DutyScript(g);
    case 'tornado':
      return new TornadoScript(g);
    case 'aliens':
      return new AlienScript(g);
    case 'monsters':
      return new MonsterScript(g);
    case 'submarine':
      return new SubmarineScript(g);
    case 'slalom':
      return new SlalomScript(g);
    case 'marks':
      return new MarksScript(g);
    case 'glide':
      return new GlideScript(g);
    default:
      return null;
  }
}
