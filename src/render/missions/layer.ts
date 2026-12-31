import * as THREE from 'three';
import type { Game, GameEvent } from '../../sim/game';
import { AlienScript } from '../../sim/missions/aliens';
import { CallsScript } from '../../sim/missions/calls';
import { CargoScript } from '../../sim/missions/cargo';
import { MonsterScript } from '../../sim/missions/monsters';
import { MarksScript, SlalomScript } from '../../sim/missions/school';
import { SubmarineScript } from '../../sim/missions/submarine';
import { TornadoScript } from '../../sim/missions/tornado';
import { BEACON_YELLOW, Beacon, buildBeacon, placeBeacon } from '../beacon';
import type { Effects } from '../effects';
import { release } from '../figure';
import { AlienView } from './aliens';
import { CargoView } from './cargo';
import { CoconutView } from './coconuts';
import { InjuredView } from './injured';
import { MonsterView } from './monsters';
import { MarksView, SlalomView } from './school';
import { SubmarineView } from './submarine';
import { TornadoView } from './tornado';
import type { Frame, MissionView } from './view';

/** Everything that only the missions beside the nine levels have, plus the marks over the injured. */
export class MissionLayer {
  private views: MissionView[] = [];
  private readonly beacon: Beacon;

  constructor(private readonly scene: THREE.Scene, private readonly fx: Effects) {
    this.beacon = buildBeacon(BEACON_YELLOW);
    scene.add(this.beacon.root);
  }

  build(game: Game): void {
    for (const v of this.views) {
      this.scene.remove(v.root);
      release(v.root);
      v.root.traverse((n) => {
        // Only what a view made for itself: the toon materials are shared.
        for (const m of [(n as THREE.Mesh).material].flat()) if (m?.userData.own) m.dispose();
      });
    }
    const { fx } = this;
    const s = game.script;
    this.views = [];
    if (game.level.injured || s instanceof CallsScript) this.views.push(new InjuredView(game));
    if (game.pickups.some((p) => p.kind === 'coconuts')) this.views.push(new CoconutView(game));
    if (s instanceof CargoScript) this.views.push(new CargoView(game, s, fx));
    else if (s instanceof SlalomScript) this.views.push(new SlalomView(game, s));
    else if (s instanceof MarksScript) this.views.push(new MarksView(game, s));
    else if (s instanceof TornadoScript) this.views.push(new TornadoView(s, fx));
    else if (s instanceof AlienScript) this.views.push(new AlienView(game, s, fx));
    else if (s instanceof MonsterScript) this.views.push(new MonsterView(game, s, fx));
    else if (s instanceof SubmarineScript) this.views.push(new SubmarineView(game, s, fx));
    for (const v of this.views) this.scene.add(v.root);
  }

  update(f: Frame): void {
    for (const v of this.views) v.update(f);
    const { game } = f;
    const target = game.mode === 'mission' && (game.mission === 'running' || game.mission === 'briefing') ? game.script?.target() : null;
    if (target) placeBeacon(this.beacon, target.x, Math.max(0, game.island.surfaceAt(target.x, target.z).height), target.z, 75, f.at, f.time);
    else this.beacon.root.visible = false;
  }

  event(e: GameEvent, game: Game): void {
    for (const v of this.views) v.event?.(e, game);
  }
}
