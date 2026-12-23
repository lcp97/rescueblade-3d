import { Game } from '../sim/game';
import { loadFlags, setFlag } from './save';

interface Hint {
  id: string;
  text: string;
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
    text: 'Hold <kbd>↑</kbd> or <kbd>Space</kbd> to climb',
    when: () => true,
    done: (g) => agl(g) > 50,
  },
  {
    id: 'fly',
    text: '<kbd>W</kbd><kbd>S</kbd> fly · <kbd>A</kbd><kbd>D</kbd> slide · <kbd>Q</kbd><kbd>E</kbd> turn · follow the arrow',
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
    text: 'Tap <kbd>F</kbd> to lower the winch man, keep him on the target, tap again to wind him in',
    when: (g) =>
      g.survivors.some((s) => s.state === 'waiting' && near(g, s.x, s.z, 160)) ||
      g.pickups.some((p) => p.state === 'waiting' && near(g, p.x, p.z, 160)),
    done: (g) => g.winch.item !== null,
  },
  {
    id: 'hose',
    text: 'Hold <kbd>F</kbd> near the fire: you hover on the spot and <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> aim the water. The ring turns green on target',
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

/**
 * First-flight tips shown at the bottom of the screen, one at a time. Each one
 * goes away for good once the player has done what it says.
 */
export class Hints {
  private flags = loadFlags();
  private current: Hint | null = null;
  private shownFor = 0;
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
      } else return;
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
    if (h) this.el.innerHTML = `<b>Tip</b><span>${h.text}</span>`;
    this.el.classList.toggle('show', !!h);
  }
}
