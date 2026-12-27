import type { Device } from '../input/input';
import { Game } from '../sim/game';
import { loadFlags, setFlag } from './save';
import { BindAction, DEFAULT_BINDINGS, keyLabel } from './settings';

type Bindings = Record<BindAction, string[]>;
/** Shows the keys of some actions: the first key of each, or up to `n` of them. */
type Keys = (actions: BindAction[], n?: number) => string;

interface Hint {
  id: string;
  /** What it says with each kind of controls; one text where they do not matter. */
  text: string | { keys: (k: Keys) => string; touch: string; pad: string };
  /** When the hint should appear. */
  when: (g: Game) => boolean;
  /** When it has been followed and can go away for good. */
  done: (g: Game) => boolean;
}

const near = (g: Game, x: number, z: number, d: number) => Math.hypot(g.copter.x - x, g.copter.z - z) < d;
const agl = (g: Game) => g.copter.y - 16 - g.copter.groundY;

const HINTS: Hint[] = [
  {
    id: 'climb',
    text: {
      keys: (k) => `Hold ${k(['climb'], 2)} to climb`,
      touch: 'Push the <b>right stick</b> up to climb',
      pad: 'Hold the <b>right trigger</b> to climb',
    },
    when: () => true,
    done: (g) => agl(g) > 50,
  },
  {
    id: 'fly',
    text: {
      keys: (k) => `${k(['forward', 'back'])} fly · ${k(['left', 'right'])} slide · ${k(['turnLeft', 'turnRight'])} turn · follow the arrow`,
      touch: '<b>Left stick</b> to fly, <b>right stick</b> sideways to turn. Follow the arrow',
      pad: '<b>Left stick</b> to fly, <b>right stick</b> sideways to turn. Follow the arrow',
    },
    when: (g) => agl(g) > 50,
    done: (g) => Math.hypot(g.copter.vx, g.copter.vz) > 3,
  },
  {
    id: 'buoy',
    text: 'Hover over the buoy: the rotor wash rocks it until the bell rings',
    when: (g) => g.mode === 'mission' && g.buoys.some((b) => !b.rung && near(g, b.x, b.z, 220)),
    done: (g) => g.buoys.some((b) => b.rung),
  },
  {
    id: 'land',
    text: 'Come down slowly and keep the descent meter green to land without damage',
    when: (g) =>
      g.mode === 'mission' && g.island.helipads.some((p) => !p.isBase && g.padsToVisit.includes(p.tile) && near(g, p.x, p.z, 200)),
    done: (g) => g.visitedPads.size > 0,
  },
  {
    id: 'winch',
    text: {
      keys: (k) => `Tap ${k(['winch'])} to lower the winch man, keep him on the target, tap again to wind him in`,
      touch: 'Tap <b>Winch</b> to lower the winch man, keep him on the target, tap again to wind him in',
      pad: 'Tap <kbd>X</kbd> to lower the winch man, keep him on the target, tap again to wind him in',
    },
    when: (g) =>
      g.survivors.some((s) => s.state === 'waiting' && near(g, s.x, s.z, 160)) ||
      g.pickups.some((p) => p.state === 'waiting' && near(g, p.x, p.z, 160)),
    done: (g) => g.winch.item !== null,
  },
  {
    id: 'hose',
    text: {
      keys: (k) => `Hold ${k(['winch'])} near the fire: you hover on the spot and ${k(['forward', 'left', 'back', 'right'])} aim the water. The ring turns green on target`,
      touch: 'Hold <b>Winch</b> near the fire: you hover on the spot and the <b>left stick</b> aims the water. The ring turns green on target',
      pad: 'Hold <kbd>X</kbd> near the fire: you hover on the spot and the <b>left stick</b> aims the water. The ring turns green on target',
    },
    when: (g) => !!g.level.hose && g.fires.some((f) => f.state === 'burning' && near(g, f.x, f.z, 260)),
    done: (g) => g.fires.some((f) => f.state !== 'burning'),
  },
  {
    id: 'fuel',
    text: 'Low on fuel: land on any helipad to refuel',
    when: (g) => g.copter.fuel < 40,
    done: (g) => g.copter.fuel > 60,
  },
];

/** The words of a tip for the controls in use, with the player's own keys. */
export function hintText(id: string, device: Device, bindings: Bindings): string {
  const text = HINTS.find((h) => h.id === id)!.text;
  if (typeof text === 'string') return text;
  if (device !== 'keys') return text[device];
  return text.keys((actions, n = 1) => {
    const labels = actions.flatMap((a) => bindings[a].filter(Boolean).slice(0, n)).map((c) => `<kbd>${keyLabel(c)}</kbd>`);
    return labels.join(n > 1 ? ' or ' : '') || '<kbd>-</kbd>';
  });
}

/**
 * First-flight tips shown at the bottom of the screen, one at a time. Each one
 * goes away for good once the player has done what it says.
 */
export class Hints {
  private flags = loadFlags();
  private current: Hint | null = null;
  private shownFor = 0;
  private html = '';
  device: Device = 'keys';
  bindings: Bindings = DEFAULT_BINDINGS;
  private readonly el = document.getElementById('hint')!;

  constructor(public enabled = true) {}

  /** `dt` is the time played since the last call, in seconds. */
  update(g: Game, dt: number): void {
    if (!this.enabled || g.mission !== 'running') return this.show(null);
    if (this.current) {
      this.shownFor += dt;
      // Done, or ignored for 20 s: retire it.
      if (this.current.done(g) || this.shownFor > 20) {
        this.flags[`hint_${this.current.id}`] = true;
        setFlag(`hint_${this.current.id}`);
        this.show(null);
      } else return this.write();
    }
    const next = HINTS.find((h) => !this.flags[`hint_${h.id}`] && !h.done(g) && h.when(g));
    if (next) this.show(next);
  }

  /** Forget which tips were seen, so they show again. */
  reset(): void {
    for (const h of HINTS) setFlag(`hint_${h.id}`, false);
    this.flags = loadFlags();
  }

  private show(h: Hint | null): void {
    if (h === this.current) return;
    this.current = h;
    this.shownFor = 0;
    this.write();
    this.el.classList.toggle('show', !!h);
  }

  /** Again when the player picks up other controls while the tip is up. */
  private write(): void {
    if (!this.current) return;
    const html = `<b>Tip</b><span>${hintText(this.current.id, this.device, this.bindings)}</span>`;
    if (html !== this.html) this.el.innerHTML = this.html = html;
  }
}
