import { CABIN, MISSION, VOLCANO_COPTER } from '../sim/constants';
import { Game, MissionStats } from '../sim/game';
import { formatTicks, LevelRecord, loadRecords, NewRecords } from './save';
import { BIND_LABELS, BindAction, keyLabel, Settings } from './settings';

let bindings: Record<BindAction, string[]> | null = null;
/** Lets the help tables show the player's own keys. */
export function setHelpBindings(b: Record<BindAction, string[]>): void {
  bindings = b;
}

let unlockAll = false;
/** The options toggle that opens every level in the menu. */
export function setUnlockAll(on: boolean): void {
  unlockAll = on;
}
import { Island } from '../sim/island';
import { LEVELS, levelUnlocked, Medal } from '../sim/level';

const MEDAL_ICON: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
const MEDAL_NAME: Record<Medal, string> = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Renders the island top-down once, for the mini-map background. */
function islandImage(island: Island, size: number, range: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * 2 * range;
      const z = ((j + 0.5) / size - 0.5) * 2 * range;
      const h = island.terrainHeight(x, z);
      let r = 31, gg = 128, b = 166, a = 200;
      const snow = island.level.theme === 'snow';
      if (h > 7) [r, gg, b] = snow ? (h > 120 ? [214, 222, 240] : [238, 242, 250]) : h > 120 ? [168, 156, 134] : [96, 172, 70];
      else if (h > 0) [r, gg, b] = snow ? [206, 220, 232] : [240, 214, 140];
      else if (h > -16) [r, gg, b] = [74, 190, 200];
      if (island.level.theme === 'volcanic' && h > 0) {
        // Dark rock, with the lava glowing in the crater.
        [r, gg, b] = h > 120 ? [92, 80, 76] : h > 7 ? [120, 108, 102] : [70, 64, 62];
        if (Math.hypot(x, z) < island.lavaPool().radius) [r, gg, b] = [255, 120, 30];
      }
      if (Math.hypot(x, z) > island.playRadius) a = 120;
      const k = (j * size + i) * 4;
      img.data.set([r, gg, b, a], k);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export interface FloatingText {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  /** Seconds on screen. */
  age: number;
}

/**
 * Writes to the page only when a value really changed. The HUD is refreshed
 * every frame, and most frames nothing on it moves: skipping the writes
 * spares the browser the style and layout work, which counts on phones.
 */
class Dom {
  private readonly els = new Map<string, HTMLElement>();
  private readonly last = new Map<string, string | boolean>();

  private el(id: string): HTMLElement {
    let e = this.els.get(id);
    if (!e) {
      e = $(id);
      this.els.set(id, e);
    }
    return e;
  }

  private changed(key: string, value: string | boolean): boolean {
    if (this.last.get(key) === value) return false;
    this.last.set(key, value);
    return true;
  }

  text(id: string, value: string): void {
    if (this.changed(`t:${id}`, value)) this.el(id).textContent = value;
  }

  style(id: string, prop: 'width' | 'transform', value: string): void {
    if (this.changed(`s:${id}:${prop}`, value)) this.el(id).style[prop] = value;
  }

  cls(id: string, name: string, on: boolean): void {
    if (this.changed(`c:${id}:${name}`, on)) this.el(id).classList.toggle(name, on);
  }

  hidden(id: string, hidden: boolean): void {
    if (this.changed(`h:${id}`, hidden)) this.el(id).hidden = hidden;
  }
}

/**
 * HTML overlay HUD: score that rolls towards the real value (Score&Bars.ls),
 * fuel and damage bars that flash, mission panels, compass arrow and mini-map.
 */
export class Hud {
  private displayScore = 0;
  private displayFuel = 100;
  private displayDamage = 0;
  /** Seconds since this HUD was made, for flashing and the mini-map refresh. */
  private time = 0;
  private mapDrawn = -1;
  private readonly dom = new Dom();
  private readonly mapBg: HTMLCanvasElement;
  private readonly mapCtx: CanvasRenderingContext2D;
  private readonly mapSize = 168;
  private readonly mapRange: number;
  readonly floating: FloatingText[] = [];

  constructor(private readonly game: Game) {
    this.mapRange = game.island.playRadius * 1.05;
    this.mapBg = islandImage(game.island, this.mapSize, this.mapRange);
    const canvas = $<HTMLCanvasElement>('minimap');
    canvas.width = canvas.height = this.mapSize;
    this.mapCtx = canvas.getContext('2d')!;
    this.displayScore = game.score;
    // Objective rows that apply to this level.
    const L = game.level;
    $('obj-buoys-row').hidden = L.goal !== 'pads-buoys';
    $('obj-pads-row').hidden = L.goal !== 'pads-buoys';
    $('obj-pickups-row').hidden = L.goal !== 'pickups';
    $('obj-fires-row').hidden = L.goal !== 'fires' && L.goal !== 'plant' && L.goal !== 'snow';
    $('obj-rods-row').hidden = L.goal !== 'plant';
    $('obj-masts-row').hidden = L.goal !== 'snow';
    $('obj-warheads-row').hidden = L.goal !== 'warheads';
    $('obj-missiles-row').hidden = L.goal !== 'volcano';
    $('obj-guy-row').hidden = L.goal !== 'volcano';
    $('obj-hazards-row').hidden = L.goal !== 'plant' && L.goal !== 'snow';
    $('obj-hazards-label').textContent = L.goal === 'snow' ? 'Mission tasks' : 'Fires out + rods cooled';
    $('obj-survivors-row').hidden = game.survivors.length === 0;
    $('obj-cabin-row').hidden = game.survivors.length === 0;
    // A rescue level: the survivors are the mission, not a bonus, and it ends at Rescue Control.
    const rescue = L.goal === 'rescue' || L.goal === 'plant' || L.goal === 'snow' || L.goal === 'warheads';
    $('obj-base').hidden = rescue || L.goal === 'fires' || L.goal === 'volcano';
    $('obj-survivors-row').classList.toggle('bonus', !rescue);
    $('obj-survivors-label').textContent = rescue ? `${L.peopleName ?? 'Survivors'} saved` : 'Bonus: survivors';
    this.displayDamage = game.copter.damage;
  }

  private panel(cls: string, html: string): void {
    const panel = $('panel');
    panel.className = `panel ${cls}`;
    panel.innerHTML = html;
    panel.hidden = false;
    focusFirst(panel);
  }

  showMenu(records: Record<string, LevelRecord>): void {
    this.panel('menu', menuHtml(records));
  }

  /** Key remapping: click a key, then press the new one. `waiting` is the slot being changed. */
  showControls(b: Record<BindAction, string[]>, waiting: string | null = null): void {
    const rows = (Object.keys(BIND_LABELS) as BindAction[])
      .map((a) => {
        const slot = (i: number) => {
          const id = `${a}:${i}`;
          const label = waiting === id ? 'press a key…' : b[a][i] ? keyLabel(b[a][i]) : '+';
          return `<button class="key${waiting === id ? ' waiting' : ''}" data-action="bind:${id}">${label}</button>`;
        };
        return `<tr><td>${BIND_LABELS[a]}</td><td>${slot(0)}${slot(1)}</td></tr>`;
      })
      .join('');
    this.panel(
      'controls-screen',
      `<h1>Controls</h1>
      <p class="hint small">Click a key and press the new one. Esc while waiting clears that slot.</p>
      <table class="bind">${rows}</table>
      ${GAMEPAD_HELP}
      ${buttons([['resetkeys', 'Default keys'], ['back', 'Back']])}`,
    );
    if (waiting) document.querySelector<HTMLButtonElement>('button.key.waiting')?.focus();
  }

  /** `autoQuality` is what "auto" graphics currently resolve to. */
  showOptions(s: Settings, autoQuality = ''): void {
    const range = (id: keyof Settings, label: string, min: number, max: number, step: number, fmt: (v: number) => string) =>
      `<label class="opt"><span>${label}</span><input type="range" data-setting="${id}" min="${min}" max="${max}" step="${step}" value="${s[id]}">
      <output>${fmt(s[id] as number)}</output></label>`;
    const check = (id: keyof Settings, label: string) =>
      `<label class="opt"><span>${label}</span><input type="checkbox" data-setting="${id}" ${s[id] ? 'checked' : ''}><output></output></label>`;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    this.panel(
      'options',
      `<h1>Options</h1>
      <div class="opts">
        ${range('volume', 'Volume', 0, 1, 0.05, pct)}
        ${range('engineVolume', 'Engine', 0, 1.5, 0.05, pct)}
        ${range('wind', 'Wind', 0, 2, 0.1, (v) => (v === 0 ? 'calm (original)' : pct(v)))}
        ${range('stickSensitivity', 'Stick sensitivity', 0.5, 1.5, 0.1, pct)}
        ${check('invertClimb', 'Invert climb on the right stick')}
        <label class="opt"><span>Graphics</span><select data-setting="quality">
          ${(['auto', 'low', 'medium', 'high'] as const).map((q) => `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${q}</option>`).join('')}
        </select><output id="quality-now">${s.quality === 'auto' ? `now: ${autoQuality}` : ''}</output></label>
        ${check('adaptive', 'Lower the resolution to keep it smooth')}
        ${check('hints', 'First-flight tips')}
        ${check('vibration', 'Vibration (gamepad, phone)')}
        ${check('shake', 'Camera shake on knocks')}
        ${check('unlockAll', 'Unlock all levels')}
      </div>
      ${buttons([['resethints', 'Show tips again'], ['controls', 'Keys'], ['back', 'Back']])}`,
    );
  }

  showBriefing(text: string, record: LevelRecord): void {
    const free = this.game.mode === 'free';
    this.panel(
      'briefing',
      free
        ? `<h1>Free <span>flight</span></h1>
      <p class="mission">Fly anywhere you like.</p>
      <p class="hint">No goals, no clock and a tank that never runs dry. Crashes still count, so mind the landings.
      The winch, the props and the survivors are all there to play with.</p>
      <p class="go">Press <kbd>↑</kbd> <kbd>Space</kbd> or <kbd>Enter</kbd> to take off</p>
      ${buttons([['takeoff', 'Take off'], ['menu', 'Back']])}`
        : `<h2>Level ${this.game.level.number}</h2>
      <p class="mission">${text.replace(/\n/g, '<br>')}</p>
      <p class="hint">${this.game.level.briefingHint}</p>
      ${record.score > 0 ? `<p class="best">Best score: ${record.score}${record.ticks ? ` · best time ${formatTicks(record.ticks)}` : ''}</p>` : ''}
      <p class="go">Press <kbd>↑</kbd> <kbd>Space</kbd> or <kbd>Enter</kbd> to take off</p>
      ${buttons([['takeoff', 'Take off'], ['menu', 'Back']])}`,
    );
  }

  showComplete(bonus: number, newBest: boolean): void {
    const panel = $('panel');
    panel.className = 'panel complete';
    panel.innerHTML = `<h1>MISSION COMPLETE</h1><p class="mission">${this.game.level.completeText}<br>TimeBonus = ${bonus}</p>
      ${newBest ? '<p class="best">NEW HI-SCORE!</p>' : ''}`;
    panel.hidden = false;
  }

  /** Mission debrief: what was done, against the level's records. */
  showDebrief(score: number, stats: MissionStats, old: LevelRecord, nr: NewRecords, medal: Medal): void {
    const g = this.game;
    const m = g.level.medals;
    const target = (t: { ticks: number; damage: number }) => `${formatTicks(t.ticks)} and ${t.damage}% damage or less`;
    const next =
      medal === 'gold'
        ? 'Top marks!'
        : medal === 'silver'
          ? `Gold: ${target(m.gold)}.`
          : `Silver: ${target(m.silver)} · Gold: ${target(m.gold)}.`;
    const badge = (on: boolean) => (on ? ' <b class="new">NEW RECORD</b>' : '');
    const rows: [string, string, string][] = [
      ['Score', String(score) + badge(nr.score), old.score ? String(old.score) : '-'],
      ['Time', formatTicks(stats.ticks) + badge(nr.ticks), old.ticks ? formatTicks(old.ticks) : '-'],
      ['Damage taken', `${Math.round(stats.damageTaken)}%` + badge(nr.damage), old.damage >= 0 ? `${old.damage}%` : '-'],
      ...((g.level.goal === 'pads-buoys'
        ? [
            ['Bell buoys', `${g.buoys.filter((b) => b.rung).length}/${g.buoys.length}`, ''],
            ['Helipads', `${g.island.helipads.length}/${g.island.helipads.length}`, ''],
          ]
        : g.level.goal === 'pickups'
          ? [['Pickups', `${g.pickups.filter((p) => p.state === 'delivered').length}/${g.pickups.length}`, '']]
          : g.level.goal === 'fires'
            ? [['Fires put out', `${g.fires.filter((f) => f.state !== 'burning').length}/${g.fires.length}`, '']]
            : g.level.goal === 'plant'
              ? [
                  ['Fires put out', `${g.fires.filter((f) => f.state !== 'burning').length}/${g.fires.length}`, ''],
                  ['Fuel rods cooled', `${g.rods.filter((r) => r.state === 'cooled').length}/${g.rods.length}`, ''],
                ]
              : g.level.goal === 'volcano'
                ? [['Missiles fired at you', String(g.blackCopter?.fired ?? 0), '']]
                : g.level.goal === 'warheads'
                ? [['Warheads in the hold', `${g.warheadsHome}/${g.warheads.length}`, '']]
                : g.level.goal === 'snow'
                ? [
                    ['Fires put out', `${g.fires.filter((f) => f.state !== 'burning').length}/${g.fires.length}`, ''],
                    ['Radio masts up', `${g.towers.filter((t) => t.state === 'up').length}/${g.towers.length}`, ''],
                  ]
                : []) as [string, string, string][]),
      ...((g.survivors.length
        ? [[`${g.level.peopleName ?? 'Survivors'} saved`, `${stats.survivors}/${g.survivors.length}` + badge(nr.survivors), String(old.survivors)]]
        : []) as [string, string, string][]),
      ['Treasure chests', String(stats.treasures), ''],
      ['Seagulls caught / hit', `${stats.gullsCaught} / ${stats.gullsHit}`, ''],
    ];
    this.panel(
      'complete debrief',
      `<h1>MISSION COMPLETE</h1>
      <p class="medal ${medal}">${MEDAL_ICON[medal]} ${MEDAL_NAME[medal]} MEDAL${nr.medal && old.medal ? ' <b class="new">NEW BEST</b>' : ''}</p>
      <p class="hint small">${next}</p>
      <table class="stats"><tr><th></th><th>This flight</th><th>Record</th></tr>
      ${rows.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
      <p class="hint">${nextLevelHint(g.level.number)}</p>
      ${buttons([['again', 'Fly again'], ['menu', 'Menu']])}`,
    );
  }

  showFailed(reason: 'damage' | 'fuel' | 'water'): void {
    const text = { damage: 'EXTREME DAMAGE!', fuel: 'OUT OF FUEL!', water: 'DITCHED IN THE SEA!' }[reason];
    this.panel(
      'failed',
      `<h1>MISSION FAILED</h1><p class="mission">${text}</p>
      <p class="go">Press <kbd>Enter</kbd> or <kbd>R</kbd> to try again</p>
      ${buttons([['again', 'Try again'], ['menu', 'Menu']])}`,
    );
  }

  showPause(paused: boolean): void {
    if (!paused) {
      $('panel').hidden = true;
      return;
    }
    this.panel(
      'pause',
      `<h1>PAUSED</h1>${buttons([['resume', 'Resume'], ['again', 'Restart'], ['controls', 'Keys'], ['menu', 'Menu']])}${controlsHelp()}`,
    );
  }

  hidePanel(): void {
    $('panel').hidden = true;
  }

  toast(text: string): void {
    const t = $('toast');
    t.textContent = text;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
  }

  addFloating(text: string, x: number, y: number, z: number): void {
    const el = document.createElement('div');
    el.className = 'floating';
    el.textContent = text;
    $('hud').appendChild(el);
    this.floating.push({ el, x, y, z, age: 0 });
  }

  /**
   * Called every frame with the frame time in seconds. `cameraYaw` is the
   * camera's heading on the map, radians. Everything eases by time, not by
   * frame, so it looks the same at 30, 60 or 144 frames a second.
   */
  update(dt: number, cameraYaw: number, project: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean }): void {
    const g = this.game;
    const c = g.copter;
    const d = this.dom;
    this.time += dt;

    this.displayScore += (g.score - this.displayScore) * (1 - Math.exp(-dt * 13));
    if (Math.abs(g.score - this.displayScore) < 0.5) this.displayScore = g.score;
    d.text('score', String(Math.round(this.displayScore)).padStart(7, '0'));
    d.text('timebonus', String(g.timeBonus));

    const ease = 1 - Math.exp(-dt * 3);
    this.displayFuel += (c.fuel - this.displayFuel) * ease;
    this.displayDamage += (c.damage - this.displayDamage) * ease;
    const flash = Math.floor(this.time / 0.13) % 2 === 0;
    d.style('fuel', 'width', `${Math.max(0, this.displayFuel).toFixed(1)}%`);
    d.cls('fuel', 'flash', this.displayFuel < MISSION.lowFuelPercent && flash);
    d.style('damage', 'width', `${Math.min(100, this.displayDamage).toFixed(1)}%`);
    d.cls('damage', 'flash', c.damage > MISSION.highDamagePercent && flash);

    // Objectives.
    const rung = g.buoys.filter((b) => b.rung).length;
    const outer = g.island.helipads.filter((p) => !p.isBase);
    const padsDone = outer.filter((p) => !g.padsToVisit.includes(p.tile)).length;
    d.text('obj-buoys', `${rung}/${g.buoys.length}`);
    d.text('obj-pads', `${padsDone}/${outer.length}`);
    d.cls('obj-buoys-row', 'done', rung === g.buoys.length);
    d.cls('obj-pads-row', 'done', padsDone === outer.length);
    d.cls('obj-base', 'done', g.mission === 'complete');
    const saved = g.survivors.filter((s) => s.state === 'home').length;
    const got = g.pickups.filter((p) => p.state === 'delivered').length;
    const out = g.fires.filter((f) => f.state !== 'burning').length;
    d.text('obj-fires', `${out}/${g.fires.length}`);
    d.cls('obj-fires-row', 'done', out === g.fires.length);
    const cooled = g.rods.filter((r) => r.state === 'cooled').length;
    d.text('obj-rods', `${cooled}/${g.rods.length}`);
    d.cls('obj-rods-row', 'done', cooled === g.rods.length);
    const fired = g.blackCopter?.fired ?? 0;
    d.text('obj-missiles', `${Math.min(fired, VOLCANO_COPTER.missiles)}/${VOLCANO_COPTER.missiles}`);
    d.cls('obj-missiles-row', 'done', fired >= VOLCANO_COPTER.missiles);
    d.cls('obj-guy-row', 'done', g.volcanoGuy?.state === 'free');
    d.text('obj-warheads', `${g.warheadsHome}/${g.warheads.length}`);
    d.cls('obj-warheads-row', 'done', g.warheadsHome === g.warheads.length);
    const masts = g.towers.filter((t) => t.state === 'up').length;
    d.text('obj-masts', `${masts}/${g.towers.length}`);
    d.cls('obj-masts-row', 'done', masts === g.towers.length);
    const tasks = g.level.goal === 'snow' ? g.snowDone : g.hazardsDone;
    d.text('obj-hazards', `${Math.min(tasks, g.hazardTarget)}/${g.hazardTarget}`);
    d.cls('obj-hazards-row', 'done', tasks >= g.hazardTarget);
    d.text('obj-pickups', `${got}/${g.pickups.length}`);
    d.cls('obj-pickups-row', 'done', got === g.pickups.length);
    const snow = g.level.goal === 'snow';
    const savedOf = g.level.goal === 'rescue' || g.level.goal === 'plant' || g.level.goal === 'warheads' ? g.rescueTarget : g.survivors.length;
    // On the snow fields a researcher counts once lifted aboard (Mission.ls level 7).
    const savedNow = snow ? g.survivors.filter((s) => s.state === 'aboard' || s.state === 'home').length : saved;
    d.text('obj-survivors', `${savedNow}/${savedOf}`);
    d.cls('obj-survivors-row', 'done', savedNow >= savedOf);
    d.text('obj-cabin', `${g.cabinCount}/${CABIN.capacity}`);
    d.cls('obj-cabin-row', 'full', g.cabinFree <= 0);

    // Autorotation: engine out, rotor speed and when to flare.
    const auto = c.autorotating && c.contact === 'none' && g.mission === 'running';
    d.hidden('autorot', !auto);
    if (auto) {
      d.style('rotor-fill', 'width', `${Math.round(c.rotor * 100)}%`);
      const aglNow = c.y - 16 - c.groundY;
      d.text('autorot-tip', aglNow < 45 && c.vy < -1.2 ? 'FLARE NOW: hold climb!' : 'Glide to a helipad, flare just before touchdown');
    }
    d.cls('etl', 'on', c.etl > 0.6 && c.contact === 'none' && !c.autorotating);

    // Altitude and vertical speed, coloured when a touchdown would be hard.
    const agl = Math.max(0, c.y - 16 - c.groundY);
    d.text('alt', `ALT ${Math.round(agl)}  ▼${Math.max(0, -c.vy).toFixed(1)}`);
    d.cls('alt', 'danger', agl < 40 && (-c.vy > 2 || Math.hypot(c.vx, c.vz) > 2.5));

    // Descent meter: green is a soft touchdown, yellow close to the limit,
    // red would damage the copter (a hard landing is more than 2 px/tick).
    const sinkRate = Math.max(0, -c.vy);
    d.style('sink-fill', 'width', `${Math.round(Math.min(100, (sinkRate / 4) * 100))}%`);
    const near = agl < 120 && c.contact === 'none';
    d.cls('sink', 'danger', near && sinkRate > 2);
    d.cls('sink', 'caution', near && sinkRate > 1.3 && sinkRate <= 2);
    d.cls('sink', 'idle', !near);
    d.text('sink-label', near && sinkRate > 2 ? 'TOO FAST' : 'DESCENT');

    // Wind: arrow relative to the camera, speed in knots for flavour.
    const w = g.wind;
    d.style('wind-arrow', 'transform', `rotate(${Math.round(((w.angle - cameraYaw - Math.PI / 2) * 180) / Math.PI)}deg)`);
    d.text('wind-speed', `${Math.round(4 + w.strength * 14)} kn`);

    // Compass arrow towards the next target, relative to the camera.
    const target = g.nextTarget();
    const showCompass = !!target && g.mission === 'running';
    if (target && showCompass) {
      const bearing = Math.atan2(target.z - c.z, target.x - c.x);
      const rel = bearing - cameraYaw;
      d.style('compass-arrow', 'transform', `rotate(${Math.round((rel * 180) / Math.PI)}deg)`);
      const dist = Math.hypot(target.x - c.x, target.z - c.z);
      const label = { buoy: 'Bell buoy', pad: 'Helipad', pickup: 'Pickup', base: 'Back to base', survivor: g.level.peopleName?.replace(/s$/, '') ?? 'Survivor', fire: 'Fire', rod: 'Fuel rod', tower: 'Radio mast', warhead: 'Warhead', hold: "Ship's hold", claw: 'Stolen warhead', black: 'Black helicopter', guy: 'Cable guy' }[target.kind];
      d.text('compass-label', `${label} · ${Math.round(dist / 5)} m`);
    }
    d.hidden('compass', !showCompass);

    d.hidden('border-warning', Math.hypot(c.x, c.z) < g.island.playRadius);

    // The mini-map does not need more than 30 redraws a second.
    if (this.time - this.mapDrawn >= 1 / 30) {
      this.mapDrawn = this.time;
      this.drawMap(cameraYaw);
    }
    this.updateFloating(dt, project);
  }

  private drawMap(cameraYaw: number): void {
    const g = this.game;
    const ctx = this.mapCtx;
    const s = this.mapSize;
    const toMap = (x: number, z: number): [number, number] => [
      (x / this.mapRange / 2 + 0.5) * s,
      (z / this.mapRange / 2 + 0.5) * s,
    ];
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    // Rotate so the camera's forward direction points up.
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-cameraYaw - Math.PI / 2);
    ctx.translate(-s / 2, -s / 2);
    ctx.drawImage(this.mapBg, 0, 0);
    for (const p of g.island.helipads) {
      const [x, y] = toMap(p.x, p.z);
      const todo = g.padsToVisit.includes(p.tile);
      ctx.fillStyle = p.isBase ? '#f0642d' : todo ? '#ffd23f' : '#5ee27a';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.strokeStyle = '#1d1a2b';
      ctx.strokeRect(x - 4, y - 4, 8, 8);
    }
    for (const b of g.buoys) {
      const [x, y] = toMap(b.x, b.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = b.rung ? '#5ee27a' : '#e8262b';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    if (g.level.goal === 'pickups') {
      for (const p of g.pickups) {
        if (p.state !== 'waiting') continue;
        const [x, y] = toMap(p.x, p.z);
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.fillStyle = '#ffd23f';
        ctx.fill();
        ctx.strokeStyle = '#1d1a2b';
        ctx.stroke();
      }
    }
    g.towers.forEach((t, i) => {
      if (t.state === 'up') return;
      const tip = g.towerTip(i);
      const foot = g.island.towers[i];
      const [x0, y0] = toMap(foot.x, foot.z);
      const [x1, y1] = toMap(tip.x, tip.z);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#d33';
      ctx.stroke();
      ctx.lineWidth = 1;
    });
    if (g.snowball) {
      const [x, y] = toMap(g.snowball.x, g.snowball.z);
      ctx.beginPath();
      ctx.arc(x, y, 2 + g.snowball.radius / 8, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.strokeStyle = '#1d1a2b';
      ctx.stroke();
    }
    for (const r of g.rods) {
      if (r.state === 'cooled') continue;
      const [x, y] = toMap(r.x, r.z);
      ctx.fillStyle = r.state === 'out' ? '#ff9a2a' : '#d8ff3a';
      ctx.fillRect(x - 2, y - 5, 4, 10);
      ctx.strokeStyle = '#1d1a2b';
      ctx.strokeRect(x - 2, y - 5, 4, 10);
    }
    for (const f of g.fires) {
      if (f.state !== 'burning') continue;
      const [x, y] = toMap(f.x, f.z);
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.quadraticCurveTo(x + 5, y, x, y + 4);
      ctx.quadraticCurveTo(x - 5, y, x, y - 6);
      ctx.fillStyle = '#ff8a2a';
      ctx.fill();
      ctx.strokeStyle = '#1d1a2b';
      ctx.stroke();
    }
    for (const o of g.island.obstacles) {
      if (o.kind === 'cooling' || o.kind === 'reactor' || o.kind === 'rodLab') {
        const [x, y] = toMap(o.x, o.z);
        ctx.fillStyle = '#b9b29a';
        ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
        continue;
      }
      if (o.kind === 'ship' || o.kind === 'sub') {
        // Level 8: the hulls drawn to scale along their length.
        const [x0, y0] = toMap(o.x - Math.cos(o.angle) * o.halfWidth, o.z - Math.sin(o.angle) * o.halfWidth);
        const [x1, y1] = toMap(o.x + Math.cos(o.angle) * o.halfWidth, o.z + Math.sin(o.angle) * o.halfWidth);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineCap = 'round';
        ctx.lineWidth = o.kind === 'ship' ? 6 : 4;
        ctx.strokeStyle = o.kind === 'ship' ? '#c9ccd3' : '#4a4658';
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.lineCap = 'butt';
        continue;
      }
      if (o.kind === 'berg') {
        const [x, y] = toMap(o.x, o.z);
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#e4f7fa';
        ctx.fill();
        continue;
      }
      if (o.kind !== 'oilrig') continue;
      const [x, y] = toMap(o.x, o.z);
      ctx.fillStyle = '#8f97a3';
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.strokeStyle = '#f2b51c';
      ctx.strokeRect(x - 5, y - 5, 10, 10);
    }
    for (const h of g.warheads) {
      if (h.state === 'home') continue;
      const [x, y] = toMap(h.x, h.z);
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 4, y + 3);
      ctx.lineTo(x - 4, y + 3);
      ctx.closePath();
      ctx.fillStyle = '#7dff6a';
      ctx.fill();
      ctx.strokeStyle = '#1d1a2b';
      ctx.stroke();
    }
    const bc = g.blackCopter;
    if (bc) {
      const [x, y] = toMap(bc.x, bc.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1d1a2b';
      ctx.fill();
      ctx.strokeStyle = '#ff4d4d';
      ctx.stroke();
    }
    const vg = g.volcanoGuy;
    if (vg && vg.state !== 'claw') {
      const [x, y] = toMap(vg.x, vg.z);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f0642d';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    if (g.missile.state === 'fly') {
      const [x, y] = toMap(g.missile.x, g.missile.z);
      ctx.fillStyle = '#ff4d4d';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    for (const t of g.traffic) {
      if (t.state !== 'fly') continue;
      const [x, y] = toMap(t.x, t.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#f2c21b';
      ctx.fill();
      ctx.strokeStyle = '#1d1a2b';
      ctx.stroke();
    }
    for (const sv of g.survivors) {
      if (sv.state !== 'waiting') continue;
      const [x, y] = toMap(sv.x, sv.z);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#f0642d';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    const c = g.copter;
    const [cx, cy] = toMap(c.x, c.z);
    ctx.translate(cx, cy);
    ctx.rotate(c.heading);
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#1d1a2b';
    ctx.stroke();
    ctx.restore();
  }

  private updateFloating(dt: number, project: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean }): void {
    const LIFE = 1.5;
    for (let i = this.floating.length - 1; i >= 0; i--) {
      const f = this.floating[i];
      f.age += dt;
      const p = project(f.x, f.y + 30 + f.age * 48, f.z);
      f.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.max(0, 1 - f.age / LIFE).toFixed(2));
      f.el.style.display = p.visible ? '' : 'none';
      if (f.age > LIFE) {
        f.el.remove();
        this.floating.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const f of this.floating) f.el.remove();
    this.floating.length = 0;
  }
}

function buttons(list: [string, string][]): string {
  return `<div class="buttons">${list.map(([a, t]) => `<button data-action="${a}">${t}</button>`).join('')}</div>`;
}

function focusFirst(panel: HTMLElement): void {
  panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
}

/** The nine RescueBlade levels, as in the original menu (ChooseLevelButtons.ls). */
const LEVEL_NAMES = [
  'Helipads and bell buoys',
  'The cable guy',
  'Fire fighting',
  'Oil rig',
  'Storm rescue',
  'Fuel rods',
  'Snow fields',
  'Warheads',
  'The volcano',
];

/** Debrief line about the next level: open, still locked, or not built yet. */
function nextLevelHint(number: number): string {
  const next = LEVELS.find((l) => l.number > number);
  if (!next) return 'More levels are on the way.';
  const records = loadRecords();
  if (levelUnlocked(next.number, (id) => (records[id]?.score ?? 0) > 0, unlockAll)) return `Level ${next.number} is open in the menu.`;
  return `Complete levels 1 to ${Math.floor((next.number - 1) / 3) * 3} to open level ${next.number}.`;
}

function menuHtml(records: Record<string, LevelRecord>): string {
  let total = 0;
  const rows = LEVEL_NAMES.map((name, i) => {
    const id = `rb${i + 1}`;
    const rec = records[id];
    total += rec?.score ?? 0;
    const built = LEVELS.some((l) => l.number === i + 1);
    const open = built && levelUnlocked(i + 1, (lid) => (records[lid]?.score ?? 0) > 0, unlockAll);
    const score = String(rec?.score ?? 0).padStart(7, '0');
    return `<button class="level" data-action="level:${id}" ${open ? '' : 'disabled'}>
      <span class="num">${i + 1}</span><span class="name">${name}</span>
      <span class="medal-slot">${rec?.medal ? MEDAL_ICON[rec.medal] : ''}</span>
      <span class="score">${!built ? 'coming soon' : open ? score : 'locked'}</span></button>`;
  }).join('');
  return `<h1 class="logo"><img src="${import.meta.env.BASE_URL}logo.webp" alt="RescueBlade 3D" width="480" height="480"></h1>
    <div class="levels">${rows}</div>
    <p class="total">TOTAL <b>${String(total).padStart(7, '0')}</b></p>
    <p class="hint small">${
      unlockAll
        ? 'All levels are unlocked (Options).'
        : 'As in the original, levels 4 to 6 open once 1 to 3 are complete, and 7 to 9 after 4 to 6.'
    }</p>
    ${buttons([['free', 'Free flight'], ['options', 'Options'], ['controls', 'Controls']])}`;
}

const GAMEPAD_HELP = `<p class="pad">Gamepad: left stick flies, right stick turns and climbs, triggers climb / descend,
  A takes off, B brakes, X works the winch, Y changes camera, Start pauses, Select restarts.</p>`;

function keys(a: BindAction, fallback: string[]): string {
  const list = (bindings?.[a] ?? fallback).filter(Boolean);
  return list.length ? list.map((c) => `<kbd>${keyLabel(c)}</kbd>`).join('') : '<kbd>-</kbd>';
}

function controlsHelp(): string {
  const k = (a: BindAction) => keys(a, []);
  return `<table class="controls">
    <tr><td>${k('forward')}${k('back')}</td><td>fly forward / back</td><td>${k('climb')} ${k('descend')}</td><td>climb / descend</td></tr>
    <tr><td>${k('left')}${k('right')}</td><td>slide left / right</td><td>${k('turnLeft')} ${k('turnRight')}</td><td>turn</td></tr>
    <tr><td>${k('brake')}</td><td>brake</td><td>${k('camera')}</td><td>change camera</td></tr>
    <tr><td>${k('winch')}</td><td>winch: tap to lower / wind in</td><td>${k('pause')}</td><td>pause</td></tr>
    <tr><td>${k('mute')}</td><td>sound on / off</td><td>${k('help')}</td><td>this help (pauses)</td></tr>
    <tr><td>${k('restart')}${k('restart')}</td><td>restart (press twice)</td><td></td><td></td></tr>
  </table>
  ${GAMEPAD_HELP}`;
}
