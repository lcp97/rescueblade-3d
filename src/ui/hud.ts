import { MISSION, PRO, VOLCANO_COPTER } from '../sim/constants';
import { Archipelago } from '../sim/archipelago';
import type { Career, ShiftReport } from '../sim/career';
import { FailReason, Game, MissionStats, TargetKind } from '../sim/game';
import { Island } from '../sim/island';
import { Medal } from '../sim/level';
import { missionTag } from '../sim/missions';
import { AlienScript } from '../sim/missions/aliens';
import { CargoScript } from '../sim/missions/cargo';
import type { DutyScript } from '../sim/missions/duty';
import { MonsterScript } from '../sim/missions/monsters';
import { SlalomScript, MarksScript } from '../sim/missions/school';
import { SubmarineScript } from '../sim/missions/submarine';
import { TornadoScript } from '../sim/missions/tornado';
import { RadioLine } from '../sim/radio';
import { ATLAS_HTML, drawAtlas, drawRim, layChart } from './atlas';
import { shiftHtml } from './career';
import { buttons, escapeHtml, sheet } from './html';
import { installIcons, medalIcon } from './icons';
import { NewsEntry, newsDate } from './changelog';
import { bonusHtml, dailyHtml, MenuPage, menuHtml, nextMission, Today } from './menu';
import { formatTicks, LevelRecord, NewRecords, SkinSave } from './save';
import { BIND_LABELS, BindAction, keyLabel, Settings } from './settings';
import { lootButton, lootHtml, markSkin, Prize, workshopHtml } from './workshop';

installIcons();

let bindings: Record<BindAction, string[]> | null = null;
/** Lets the help tables show the player's own keys. */
export function setHelpBindings(b: Record<BindAction, string[]>): void {
  bindings = b;
}


const TARGET_NAME: Record<Exclude<TargetKind, 'survivor' | 'script'>, string> = {
  buoy: 'Bell buoy',
  pad: 'Helipad',
  pickup: 'Pickup',
  base: 'Back to base',
  injured: 'Injured survivor',
  fire: 'Fire',
  rod: 'Fuel rod',
  tower: 'Radio mast',
  warhead: 'Warhead',
  hold: "Ship's hold",
  claw: 'Stolen warhead',
  black: 'Black helicopter',
  guy: 'Cable guy',
};

/** How far the mini-map of an archipelago reaches round the copter, px. */
const NEARBY = 2600;

/** Lines of the objectives list that a mission script fills in. */
const SCRIPT_ROWS = 4;

const MEDAL_NAME: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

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
      let r = 24, gg = 88, b = 130, a = 235;
      if (island.level.underwater) {
        // Sand, darker in the hollows, with the rocks standing out.
        const k = Math.min(1, Math.max(0, h / 60));
        [r, gg, b] = [52 + 128 * k, 104 + 82 * k, 128 + 6 * k];
        if (Math.hypot(x, z) > island.playRadius) a = 150;
        img.data.set([r, gg, b, a], (j * size + i) * 4);
        continue;
      }
      const snow = island.level.theme === 'snow';
      if (h > 7) [r, gg, b] = snow ? (h > 120 ? [214, 222, 240] : [238, 242, 250]) : h > 120 ? [168, 156, 134] : [96, 172, 70];
      else if (h > 0) [r, gg, b] = snow ? [206, 220, 232] : [240, 214, 140];
      else if (h > -16) [r, gg, b] = [58, 152, 178];
      if (island.level.theme === 'volcanic' && h > 0) {
        // Dark rock, with the lava glowing in the crater.
        [r, gg, b] = h > 120 ? [92, 80, 76] : h > 7 ? [120, 108, 102] : [70, 64, 62];
        if (Math.hypot(x, z) < island.lavaPool().radius) [r, gg, b] = [255, 120, 30];
      }
      if (Math.hypot(x, z) > island.playRadius) a = 150;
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

  icon(id: string, name: string): void {
    if (this.changed(`i:${id}`, name)) this.el(id).setAttribute('href', `#i-${name}`);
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
 * fuel and damage bars that flash, the menus and mission panels, the pointer to
 * the next target and the mini-map. The markup is in index.html, the look in
 * style.css.
 */
export class Hud {
  private displayScore = 0;
  private displayFuel = 100;
  private displayDamage = 0;
  /** Seconds since this HUD was made, for flashing and the mini-map refresh. */
  private time = 0;
  private mapDrawn = -1;
  private readonly dom = new Dom();
  /** The island from above; an archipelago has a chart of its own (see atlas.ts), laid out round the copter. */
  private readonly mapBg: HTMLCanvasElement | null;
  private readonly mapCtx: CanvasRenderingContext2D;
  private readonly mapSize = 168;
  private readonly mapRange: number;
  /** Mini-map pixels per unit: sharp on high-density screens. */
  private readonly mapScale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  readonly floating: FloatingText[] = [];

  constructor(private readonly game: Game) {
    const wide = game.island instanceof Archipelago;
    this.mapRange = wide ? NEARBY : game.island.playRadius * 1.05;
    this.mapBg = wide ? null : islandImage(game.island, this.mapSize, this.mapRange);
    $('border-warning-text').textContent = wide ? 'Strong winds: turn back to the isles!' : 'Strong winds: turn back to the island!';
    const canvas = $<HTMLCanvasElement>('minimap');
    canvas.width = canvas.height = Math.round(this.mapSize * this.mapScale);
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
    $('bonus-line').hidden = !L.timeBonus;
    $('obj-base').hidden = rescue || L.goal === 'fires' || L.goal === 'volcano';
    $('obj-survivors-row').classList.toggle('bonus', !rescue);
    $('obj-survivors-label').textContent = rescue ? `${L.peopleName ?? 'Survivors'} saved` : 'Bonus: survivors';
    this.displayDamage = game.copter.damage;
    if (rescue || L.goal === 'script') $('obj-base').hidden = true;
    if (L.goal === 'script') {
      $('obj-survivors-row').hidden = game.survivors.length === 0 || !!L.endless;
      $('obj-survivors-row').classList.remove('bonus');
      $('obj-survivors-label').textContent = `${L.peopleName ?? 'Survivors'} saved`;
    }
    for (let i = 0; i < SCRIPT_ROWS; i++) $(`obj-script-${i}-row`).hidden = !game.script?.goals()[i];
    $('obj-nuts-row').hidden = !game.pickups.some((p) => p.kind === 'coconuts');
    $('obj-injured-row').hidden = !game.survivors.some((s) => s.injury);
    $('obj-bonus-row').hidden = game.bonus.goals.length === 0;
    $('throttle-gauge').hidden = !game.copter.pro;
    document.body.classList.toggle('pro', !!game.copter.pro);
    $('wind-label').textContent = L.underwater ? 'Current' : 'Wind';
    this.setRadio(null);
  }

  private panel(cls: string, html: string): void {
    const panel = $('panel');
    // Slide in when the panel opens or changes, not when it is only redrawn.
    const fresh = panel.hidden || panel.dataset.kind !== cls;
    panel.dataset.kind = cls;
    panel.className = `panel ${cls}${fresh ? ' enter' : ''}`;
    panel.innerHTML = html;
    panel.hidden = false;
    focusFirst(panel);
  }

  /** `freshSkins`: skins won and not looked at in the workshop yet. */
  showMenu(page: MenuPage, records: Record<string, LevelRecord>, freshSkins: number, today: Today, career: Career): void {
    // Turning from one set of missions to another keeps the focus on the tabs.
    const turned = !$('panel').hidden && $('panel').dataset.kind === 'menu';
    this.panel('menu', menuHtml(page, records, freshSkins, today, career, turned));
  }

  showDaily(today: Today): void {
    this.panel('daily', dailyHtml(today));
  }

  /** Where skins are chosen; `shown` is the one on the copter. */
  showWorkshop(save: SkinSave, shown: string): void {
    this.panel('workshop', workshopHtml(save, shown));
    document.querySelector('#panel .skin.shown')?.scrollIntoView({ block: 'center' });
  }

  markSkin(save: SkinSave, shown: string): void {
    markSkin($('panel'), save, shown);
  }

  /** One prize of the mission: closed at first, then with the skin that was in it. */
  showLoot(prize: Prize, index: number, count: number, open: boolean): void {
    this.panel('loot', lootHtml(prize, index, count, open));
  }

  /** The part of the screen the open page leaves free, as shares of its width and height. */
  freeArea(): { x: number; y: number; w: number; h: number } {
    const r = document.querySelector('#panel .sheet')?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0, w: 1, h: 1 };
    const { innerWidth: w, innerHeight: h } = window;
    // Held upright, the page rises from the bottom; else it stands on the left.
    if (r.width > w * 0.9) return { x: 0, y: 0, w: 1, h: Math.max(0.2, r.top / h) };
    const x = Math.min(0.7, Math.max(0, r.right) / w);
    return { x, y: 0, w: 1 - x, h: 1 };
  }

  /** The changelog: at the start only what is `fresh` to the player, from the menu all of it. */
  showNews(entries: NewsEntry[], fresh: boolean): void {
    const days = [...new Set(entries.map((e) => e.date))];
    const item = (e: NewsEntry) => `<li><h3>${escapeHtml(e.title)}</h3><p>${escapeHtml(e.text)}</p></li>`;
    this.panel(
      'news',
      sheet(
        `<h1>What's new</h1>${fresh ? '<p class="lead">Since you last played</p>' : ''}`,
        days.map((d) => `<section><h2>${newsDate(d)}</h2><ul>${entries.filter((e) => e.date === d).map(item).join('')}</ul></section>`).join(''),
        buttons([['back', fresh ? 'Continue' : 'Back']]),
      ),
    );
  }

  /** Key remapping: click a key, then press the new one. `waiting` is the slot being changed. */
  showControls(b: Record<BindAction, string[]>, waiting: string | null = null): void {
    const rows = (Object.keys(BIND_LABELS) as BindAction[])
      .map((a) => {
        const slot = (i: number) => {
          const id = `${a}:${i}`;
          const label = waiting === id ? 'Press a key' : b[a][i] ? keyLabel(b[a][i]) : '+';
          const name = `${BIND_LABELS[a]}, key ${i + 1}`;
          return `<button class="key${waiting === id ? ' waiting' : ''}${b[a][i] ? '' : ' empty'}" data-action="bind:${id}" aria-label="${name}: ${label}">${label}</button>`;
        };
        return `<li><span>${BIND_LABELS[a]}</span>${slot(0)}${slot(1)}</li>`;
      })
      .join('');
    this.panel(
      'controls-screen',
      sheet(
        `<h1>Controls</h1>`,
        `<p class="note">Click a key and press the new one. Esc while waiting clears that slot.</p>
        <ul class="bind">${rows}</ul>
        <h2>Gamepad</h2>${GAMEPAD_HELP}`,
        buttons([['back', 'Back'], ['resetkeys', 'Default keys']]),
      ),
    );
    if (waiting) document.querySelector<HTMLButtonElement>('button.key.waiting')?.focus();
  }

  /** `autoQuality` is what "auto" graphics currently resolve to. */
  showOptions(s: Settings, autoQuality = ''): void {
    const range = (id: keyof Settings, label: string, min: number, max: number, step: number, fmt: (v: number) => string) =>
      `<label class="opt"><span>${label}</span><input type="range" data-setting="${id}" min="${min}" max="${max}" step="${step}" value="${s[id]}"
      style="--fill: ${rangeFill(s[id] as number, min, max)}"><output>${fmt(s[id] as number)}</output></label>`;
    const check = (id: keyof Settings, label: string) =>
      `<label class="opt switch"><span>${label}</span><input type="checkbox" role="switch" data-setting="${id}" ${s[id] ? 'checked' : ''}></label>`;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    this.panel(
      'options',
      sheet(
        `<h1>Options</h1>`,
        `<section><h2>Sound</h2>
        <div class="opts">
          ${range('volume', 'Volume', 0, 1, 0.05, pct)}
          ${range('engineVolume', 'Engine', 0, 1.5, 0.05, pct)}
          ${range('musicVolume', 'Music', 0, 1, 0.05, pct)}
          ${range('ambienceVolume', 'Sea, birds and weather', 0, 1.5, 0.05, pct)}
          ${check('radio', 'Radio calls from Rescue Control')}
        </div></section>
        <section><h2>Flying</h2>
        <div class="opts">
          ${range('wind', 'Wind', 0, 2, 0.1, (v) => (v === 0 ? 'calm' : pct(v)))}
          ${range('stickSensitivity', 'Stick sensitivity', 0.5, 1.5, 0.1, pct)}
          ${check('pro', 'Pro controls: hold the throttle and the tilt yourself')}
          ${check('surprises', 'Surprises during a mission')}
          ${check('invertClimb', 'Invert climb on the right stick')}
          ${check('vibration', 'Vibration (gamepad, phone)')}
        </div></section>
        <section><h2>Picture</h2>
        <div class="opts">
          <label class="opt"><span>Graphics</span><select data-setting="quality">
            ${(['auto', 'low', 'medium', 'high'] as const).map((q) => `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${q[0].toUpperCase()}${q.slice(1)}</option>`).join('')}
          </select><output id="quality-now">${s.quality === 'auto' ? `now: ${autoQuality}` : ''}</output></label>
          ${check('adaptive', 'Lower the resolution to keep it smooth')}
          ${check('shake', 'Camera shake')}
          ${check('shots', 'Circle the copter before and after a mission')}
        </div></section>
        <section><h2>Help</h2>
        <div class="opts">
          ${check('hints', 'First-flight tips')}
          ${check('unlockAll', 'Unlock all levels')}
        </div></section>
        <section><h2>Your progress</h2>
        <p class="note">Records, medals and skins live in this browser. Keep a copy, or take them to another device: loading a file adds to what is here and never takes anything away.</p>
        <div class="row"><button class="btn" data-action="savefile">Save to a file</button><button class="btn" data-action="loadfile">Load from a file</button></div></section>`,
        buttons([['back', 'Back'], ['controls', 'Controls'], ['resethints', 'Show tips again']]),
      ),
    );
  }

  /** `daily`: today's challenge, whose best result is kept apart. */
  showBriefing(text: string, record: LevelRecord, daily = false): void {
    const L = this.game.level;
    const start = '<p class="start">Press <kbd>↑</kbd> <kbd>Space</kbd> or <kbd>Enter</kbd> to take off</p>';
    const actions = buttons([['takeoff', 'Take off'], ['menu', 'Back']]);
    if (this.game.mode === 'free') {
      this.panel(
        'briefing',
        sheet(
          `<h1>Free flight</h1>`,
          `<p class="lead">Fly anywhere you like.</p>
          <p>No goals, no clock and a tank that never runs dry. Crashes still count, so mind the landings.
          The winch, the props and the survivors are all there to play with.</p>`,
          start + actions,
        ),
      );
      return;
    }
    const goal = (m: 'gold' | 'silver') =>
      L.medalText
        ? `<li class="words">${medalIcon(m)}<span>${L.medalText[m]}</span></li>`
        : `<li>${medalIcon(m)}<span>${MEDAL_NAME[m]}</span><b>${formatTicks(L.medals[m].ticks)}</b><b>${L.medals[m].damage}%</b></li>`;
    this.panel(
      'briefing',
      sheet(
        `<p class="level-number">${daily ? 'Daily challenge' : missionTag(L)}</p><h1>${L.name}</h1>`,
        `<p class="lead">${text.replace(/\n/g, ' <br>')}</p>
        <p>${L.briefingHint}</p>
        <ul class="medal-goals">
          <li class="head"><span>Medals</span>${L.medalText ? '' : '<span>Time</span><span>Damage</span>'}</li>
          ${goal('gold')}${goal('silver')}
          ${record.completed ? `<li class="best"><span>Your best: ${record.score} points</span><b>${record.ticks ? formatTicks(record.ticks) : '-'}</b><b>${record.damage >= 0 ? `${record.damage}%` : '-'}</b></li>` : ''}
        </ul>
        ${bonusHtml(this.game.bonus.goals, null, record.goals)}
        ${this.game.copter.pro ? '<p class="note">Pro controls are on: climb and descend move the throttle, and the copter keeps the tilt you give it.</p>' : ''}`,
        start + actions,
      ),
    );
  }

  showComplete(bonus: number, newBest: boolean): void {
    const panel = $('panel');
    panel.dataset.kind = 'complete';
    panel.className = 'panel complete enter';
    panel.innerHTML = `<div class="banner"><h1>${this.game.level.endless ? 'Shift over' : 'Mission complete'}</h1><p class="lead">${this.game.level.completeText}</p>
      <p>${this.game.level.timeBonus ? `Time bonus <b>${bonus}</b>` : ''}${newBest ? '<b class="new">New hi-score</b>' : ''}</p></div>`;
    panel.hidden = false;
  }

  /** Mission debrief: what was done, against the level's records. */
  showDebrief(score: number, stats: MissionStats, old: LevelRecord, nr: NewRecords, medal: Medal, chests: number, prizes: Prize[], opened: boolean, daily = false): void {
    const g = this.game;
    const words = g.level.medalText;
    const m = g.level.medals;
    const target = (t: { ticks: number; damage: number }) => `${formatTicks(t.ticks)} and ${t.damage}% damage or less`;
    const next =
      medal === 'gold'
        ? 'Top marks!'
        : medal === 'silver'
          ? `Gold: ${words?.gold ?? `${target(m.gold)}.`}`
          : `Silver: ${words?.silver ?? target(m.silver)} · Gold: ${words?.gold ?? `${target(m.gold)}.`}`;
    const badge = (on: boolean) => (on ? ' <b class="new">New record</b>' : '');
    const rows: [string, string, string][] = [
      ['Score', String(score) + badge(nr.score), old.score ? String(old.score) : '-'],
      ['Time', formatTicks(stats.ticks) + badge(nr.ticks), old.ticks ? formatTicks(old.ticks) : '-'],
      ...((g.level.endless ? [] : [['Damage taken', `${Math.round(stats.damageTaken)}%` + badge(nr.damage), old.damage >= 0 ? `${old.damage}%` : '-']]) as [string, string, string][]),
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
                : g.script
                ? g.script.goals().map((o) => [o.label, g.level.endless ? String(o.have) : `${o.have}/${o.of}`, ''])
                : []) as [string, string, string][]),
      ...((g.survivors.length
        ? [[`${g.level.peopleName ?? 'Survivors'} saved`, (g.level.endless ? String(stats.survivors) : `${stats.survivors}/${g.survivors.length}`) + badge(nr.survivors), String(old.survivors)]]
        : []) as [string, string, string][]),
      ...((g.survivors.some((s) => s.injury) && !g.level.endless
        ? [['Injured home in time', `${stats.inTime}/${g.survivors.filter((s) => s.injury).length}`, '']]
        : []) as [string, string, string][]),
      ...((g.level.tag && !chests ? [] : [['Treasure chests', `${chests}/${Math.max(chests, g.pickups.filter((p) => p.kind === 'treasure').length)}`, '']]) as [string, string, string][]),
      ...((g.gulls.length ? [['Seagulls caught / hit', `${stats.gullsCaught} / ${stats.gullsHit}`, '']] : []) as [string, string, string][]),
    ];
    const up = daily ? { open: null, text: '' } : nextMission(g.level);
    this.panel(
      'debrief',
      sheet(
        `<div class="award">${medalIcon(medal)}<div><h1>${g.level.endless ? 'Shift over' : 'Mission complete'}</h1>
        <p class="lead">${MEDAL_NAME[medal]} medal${nr.medal && old.medal ? ' <b class="new">New best</b>' : ''}</p>
        <p class="note">${next}</p></div></div>`,
        `<table class="stats"><thead><tr><th></th><th>This flight</th><th>Record</th></tr></thead><tbody>
        ${rows.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>
        ${bonusHtml(g.bonus.goals, g.bonus.states)}
        ${up.text ? `<p class="note">${up.text}</p>` : ''}`,
        buttons([
          ...((prizes.length && !opened ? [['loot', lootButton(prizes)]] : []) as [string, string][]),
          ...((up.open ? [[`level:${up.open.id}`, up.open.tag ? `Fly ${up.open.tag.toLowerCase()}` : `Fly level ${up.open.number}`]] : []) as [string, string][]),
          ...((daily ? [['copydaily', 'Copy result']] : []) as [string, string][]),
          ['again', 'Fly again'],
          ['menu', 'Menu'],
        ]),
      ),
    );
  }

  /** The end of a shift in the archipelago: what it paid, the rank, and the workshop. */
  showShift(report: ShiftReport, career: Career, wrecked: boolean, medal: Medal | null, prizes: Prize[], opened: boolean): void {
    const g = this.game;
    const why = !wrecked ? g.level.completeText : { damage: 'The copter is a wreck.', fuel: 'Out of fuel, far from any pad.', water: 'Ditched in the sea.', missed: '' }[g.failReason ?? 'damage'];
    this.panel(
      'debrief',
      sheet(
        `<div class="award">${medal ? medalIcon(medal) : ''}<div><h1>Shift over</h1><p class="lead">${why}</p><p class="note">${medal === 'gold' ? 'Top marks!' : medal ? `Next medal: ${g.level.medalText![medal === 'silver' ? 'gold' : 'silver'].replace(/^A/, 'a')}` : 'No calls answered this time.'}</p></div></div>`,
        shiftHtml(report, career, (g.script as DutyScript).missed) + bonusHtml(g.bonus.goals, g.bonus.states),
        buttons([
          ...((prizes.length && !opened ? [['loot', lootButton(prizes)]] : []) as [string, string][]),
          ['again', 'Next shift'],
          ['menu', 'Menu'],
        ]),
      ),
    );
  }

  showFailed(reason: FailReason): void {
    const text = { damage: 'Extreme damage!', fuel: 'Out of fuel!', water: 'Ditched in the sea!', missed: 'You missed the pad!' }[reason];
    this.panel(
      'failed',
      sheet(
        `<h1>Mission failed</h1><p class="lead">${text}</p>`,
        '',
        `<p class="start">Press <kbd>Enter</kbd> or <kbd>R</kbd> to try again</p>
        ${buttons([['again', 'Try again'], ['menu', 'Menu']])}`,
      ),
    );
  }

  showPause(paused: boolean): void {
    if (!paused) {
      $('panel').hidden = true;
      return;
    }
    if (this.game.level.script === 'duty') {
      this.panel(
        'pause duty',
        sheet(
          `<h1>Paused</h1>`,
          ATLAS_HTML + missionList() + bonusHtml(this.game.bonus.goals, this.game.bonus.states),
          buttons([['resume', 'Resume'], ['endshift', 'End shift'], ['controls', 'Controls'], ['menu', 'Menu']]),
        ),
      );
      drawAtlas($<HTMLCanvasElement>('atlas'), this.game);
      return;
    }
    this.panel(
      'pause',
      sheet(
        `<h1>Paused</h1>`,
        `${this.game.mode === 'free' ? '' : missionList() + bonusHtml(this.game.bonus.goals, this.game.bonus.states)}${controlsHelp(!!this.game.copter.pro)}`,
        buttons([['resume', 'Resume'], ['again', 'Restart'], ['controls', 'Controls'], ['menu', 'Menu']]),
      ),
    );
  }

  hidePanel(): void {
    $('panel').hidden = true;
  }

  /** What Rescue Control is saying, or nothing. */
  setRadio(line: RadioLine | null): void {
    const box = $('radio');
    box.classList.toggle('show', !!line);
    box.classList.toggle('urgent', line?.weight === 2);
    if (line) $('radio-text').textContent = line.text;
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
    const score = String(Math.round(this.displayScore));
    d.text('score', score);
    d.text('score-zeros', '0'.repeat(Math.max(0, 7 - score.length)));
    d.text('timebonus', String(g.timeBonus));

    const ease = 1 - Math.exp(-dt * 3);
    this.displayFuel += (c.fuel - this.displayFuel) * ease;
    this.displayDamage += (c.damage - this.displayDamage) * ease;
    d.style('fuel', 'transform', `scaleX(${(Math.max(0, this.displayFuel) / 100).toFixed(3)})`);
    d.text('fuel-value', String(Math.ceil(Math.max(0, c.fuel))));
    d.cls('fuel-gauge', 'low', this.displayFuel < MISSION.lowFuelPercent);
    d.style('damage', 'transform', `scaleX(${(Math.min(100, this.displayDamage) / 100).toFixed(3)})`);
    d.text('damage-value', String(Math.round(Math.min(100, c.damage))));
    d.cls('damage-gauge', 'worn', c.damage > 40);
    d.cls('damage-gauge', 'low', c.damage > MISSION.highDamagePercent);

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
    d.text('obj-cabin', `${g.cabinCount}/${g.kit.seats}`);
    d.cls('obj-cabin-row', 'full', g.cabinFree <= 0);

    g.script?.goals().forEach((o, i) => {
      if (i >= SCRIPT_ROWS) return;
      d.icon(`obj-script-${i}-icon`, o.icon);
      d.text(`obj-script-${i}-label`, o.label);
      d.text(`obj-script-${i}`, o.text ?? (o.of > 1 ? `${o.have}/${o.of}` : ''));
      // The film is a stock that runs out, not a goal to reach.
      d.cls(`obj-script-${i}-row`, 'done', o.icon !== 'film' && !g.level.endless && o.have >= o.of);
      d.cls(`obj-script-${i}-row`, 'full', (o.icon === 'film' && o.have <= 2) || (o.icon === 'clock' && o.of > 1 && o.of - o.have <= 2));
    });
    d.text('obj-nuts', String(g.hose.nuts));
    d.cls('obj-nuts-row', 'full', g.hose.nuts > 0);
    const hurt = g.survivors.filter((s) => s.injury && s.state !== 'home' && s.injury.left > 0);
    const soonest = Math.min(...hurt.map((s) => s.injury!.left));
    d.text('obj-injured', hurt.length ? formatTicks(soonest) : '');
    d.cls('obj-injured-row', 'full', hurt.length > 0 && soonest < 45 * 30);
    d.cls('obj-injured-row', 'done', hurt.length === 0 && g.survivors.every((s) => !s.injury || s.injury.left > 0));
    d.cls('obj-injured-row', 'lost', hurt.length === 0 && g.survivors.some((s) => s.injury && s.injury.left <= 0));
    const lost = g.bonus.states.filter((s) => s === 'lost').length;
    d.text('obj-bonus', `${g.bonus.states.length - lost}/${g.bonus.states.length}`);
    if (c.pro) {
      d.style('throttle', 'transform', `scaleX(${((c.throttle - PRO.min) / (PRO.max - PRO.min)).toFixed(3)})`);
      d.text('throttle-value', c.throttle.toFixed(2));
      d.cls('throttle-gauge', 'even', Math.abs(c.throttle - 1) < 0.03);
    }

    // Autorotation: engine out, rotor speed and when to flare.
    const auto = c.autorotating && c.contact === 'none' && g.mission === 'running';
    d.hidden('autorot', !auto);
    if (auto) {
      d.style('rotor-fill', 'transform', `scaleX(${c.rotor.toFixed(2)})`);
      const aglNow = c.y - 16 - c.groundY;
      d.text('autorot-tip', aglNow < 45 && c.vy < -1.2 ? 'Flare now: hold climb!' : 'Glide to a helipad, flare just before touchdown');
    }
    d.cls('etl', 'on', c.etl > 0.6 && c.contact === 'none' && !c.autorotating);

    // Altitude and vertical speed, coloured when a touchdown would be hard.
    const agl = Math.max(0, c.y - 16 - c.groundY);
    d.text('alt', String(Math.round(agl)));
    d.cls('alt-block', 'danger', agl < 40 && (-c.vy > 2 || Math.hypot(c.vx, c.vz) > 2.5));

    // Descent meter: a needle over a green band (soft touchdown), a yellow one
    // (close to the limit) and a red one, where the landing would damage the
    // copter (more than 2 px/tick). The bands are painted in style.css.
    const sinkRate = Math.max(0, -c.vy);
    d.style('sink-needle', 'transform', `translateX(${Math.round(Math.min(100, (sinkRate / 4) * 100))}%)`);
    d.text('sink-value', sinkRate.toFixed(1));
    const near = agl < 120 && c.contact === 'none';
    d.cls('sink', 'danger', near && sinkRate > 2);
    d.cls('sink', 'caution', near && sinkRate > 1.3 && sinkRate <= 2);
    d.cls('sink', 'idle', !near);
    d.text('sink-label', near && sinkRate > 2 ? 'Too fast' : 'Descent');

    // Wind: arrow relative to the camera, speed in knots for flavour.
    // Out at the end of the map the gale takes over.
    const w = g.wind;
    const gale = g.gale();
    const blow = gale.strength * 0.1;
    const angle = blow > 0 ? Math.atan2(w.z + gale.z * blow, w.x + gale.x * blow) : w.angle;
    d.style('wind-arrow', 'transform', `rotate(${Math.round(((angle - cameraYaw - Math.PI / 2) * 180) / Math.PI)}deg)`);
    d.text('wind-speed', `${Math.round(4 + w.strength * 14 + gale.strength * (22 + 24 * gale.gust))} kn`);

    // Compass arrow towards the next target, relative to the camera.
    const target = g.nextTarget();
    const showCompass = !!target && g.mission === 'running';
    if (target && showCompass) {
      const bearing = Math.atan2(target.z - c.z, target.x - c.x);
      const rel = bearing - cameraYaw;
      d.style('compass-arrow', 'transform', `rotate(${Math.round((rel * 180) / Math.PI)}deg)`);
      const dist = Math.hypot(target.x - c.x, target.z - c.z);
      const label = target.kind === 'survivor' || target.kind === 'script' ? (g.level.peopleName?.replace(/s$/, '') ?? 'Survivor') : TARGET_NAME[target.kind];
      d.text('compass-label', target.label ?? label);
      d.text('compass-distance', `${Math.round(dist / 5)} m`);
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
    // An archipelago is too wide for so small a map: it goes along with the copter.
    const mid = this.mapBg ? { x: 0, z: 0 } : g.copter;
    const toMap = (x: number, z: number): [number, number] => [
      ((x - mid.x) / this.mapRange / 2 + 0.5) * s,
      ((z - mid.z) / this.mapRange / 2 + 0.5) * s,
    ];
    ctx.setTransform(this.mapScale, 0, 0, this.mapScale, 0, 0);
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    // Rotate so the camera's forward direction points up.
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-cameraYaw - Math.PI / 2);
    ctx.translate(-s / 2, -s / 2);
    if (this.mapBg) ctx.drawImage(this.mapBg, 0, 0);
    else {
      ctx.fillStyle = '#18588a';
      ctx.fillRect(-s, -s, s * 3, s * 3);
      layChart(ctx, g.island as Archipelago, toMap);
    }
    for (const p of g.island.helipads) {
      const [x, y] = toMap(p.x, p.z);
      const todo = g.padsToVisit.includes(p.tile) || (!p.isBase && g.padWanted(p));
      ctx.fillStyle = p.isBase ? '#f2541b' : todo ? '#ffc83d' : '#5fdc93';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.strokeStyle = '#0a1a36';
      ctx.strokeRect(x - 4, y - 4, 8, 8);
    }
    for (const b of g.buoys) {
      const [x, y] = toMap(b.x, b.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = b.rung ? '#5fdc93' : '#e8262b';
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
        ctx.fillStyle = '#ffc83d';
        ctx.fill();
        ctx.strokeStyle = '#0a1a36';
        ctx.stroke();
      }
    }
    // Treasure chests, wherever they are not the mission itself.
    if (g.level.goal !== 'pickups') {
      for (const p of g.pickups) {
        if (p.kind !== 'treasure' || p.state !== 'waiting') continue;
        const [x, y] = toMap(p.x, p.z);
        ctx.fillStyle = '#ffc83d';
        ctx.fillRect(x - 4, y - 3, 8, 6);
        ctx.strokeStyle = '#0a1a36';
        ctx.strokeRect(x - 4, y - 3, 8, 6);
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
      ctx.strokeStyle = '#0a1a36';
      ctx.stroke();
    }
    for (const r of g.rods) {
      if (r.state === 'cooled') continue;
      const [x, y] = toMap(r.x, r.z);
      ctx.fillStyle = r.state === 'out' ? '#ff9a2a' : '#d8ff3a';
      ctx.fillRect(x - 2, y - 5, 4, 10);
      ctx.strokeStyle = '#0a1a36';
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
      ctx.strokeStyle = '#0a1a36';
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
      ctx.strokeStyle = '#0a1a36';
      ctx.stroke();
    }
    const bc = g.blackCopter;
    if (bc) {
      const [x, y] = toMap(bc.x, bc.z);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#0a1a36';
      ctx.fill();
      ctx.strokeStyle = '#ff4d4d';
      ctx.stroke();
    }
    const vg = g.volcanoGuy;
    if (vg && vg.state !== 'claw') {
      const [x, y] = toMap(vg.x, vg.z);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f2541b';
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
      ctx.strokeStyle = '#0a1a36';
      ctx.stroke();
    }
    for (const sv of g.survivors) {
      if (sv.state !== 'waiting') continue;
      const [x, y] = toMap(sv.x, sv.z);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#f2541b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
      if (sv.injury && sv.injury.left > 0) {
        ctx.fillStyle = '#e8262b';
        ctx.fillRect(x - 6, y - 2, 12, 4);
        ctx.fillRect(x - 2, y - 6, 4, 12);
      }
    }
    this.drawScript(ctx, toMap);
    // A ring round the target the pointer at the top leads to.
    const target = g.mission === 'running' ? g.nextTarget() : null;
    if (target) {
      const [x, y] = toMap(target.x, target.z);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    if (!this.mapBg) drawRim(ctx, g, s / 2, this.mapRange);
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
    ctx.strokeStyle = '#0a1a36';
    ctx.stroke();
    ctx.restore();
  }

  /** What only one mission has: loads and their marks, gates, the funnel, ships in the sky, monsters. */
  private drawScript(ctx: CanvasRenderingContext2D, toMap: (x: number, z: number) => [number, number]): void {
    const { script: s, pickups } = this.game;
    const px = this.mapSize / 2 / this.mapRange;
    const dot = (x: number, z: number, r: number, fill: string, stroke: string) => {
      const [a, b] = toMap(x, z);
      ctx.beginPath();
      ctx.arc(a, b, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };
    const box = (x: number, z: number, r: number, fill: string, stroke: string) => {
      const [a, b] = toMap(x, z);
      ctx.fillStyle = fill;
      ctx.fillRect(a - r, b - r, r * 2, r * 2);
      ctx.strokeStyle = stroke;
      ctx.strokeRect(a - r, b - r, r * 2, r * 2);
    };
    const bar = (x: number, z: number, angle: number, half: number, width: number, colour: string) => {
      const [x0, y0] = toMap(x - Math.cos(angle) * half, z - Math.sin(angle) * half);
      const [x1, y1] = toMap(x + Math.cos(angle) * half, z + Math.sin(angle) * half);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineWidth = width;
      ctx.strokeStyle = colour;
      ctx.stroke();
      ctx.lineWidth = 1;
    };
    for (const p of pickups) if (p.kind === 'coconuts' && p.state === 'waiting') dot(p.x, p.z, 3.5, '#7a4a24', '#ffffff');
    if (s instanceof CargoScript) {
      s.sites.forEach((p, i) => s.loads[i].state !== 'placed' && dot(p.x, p.z, 5, 'rgba(255, 200, 61, 0.35)', '#ffc83d'));
      for (const l of s.loads) if (l.state !== 'placed') box(l.x, l.z, 3, '#c98a45', '#0a1a36');
    } else if (s instanceof SlalomScript) {
      s.gates.forEach((p, i) => bar(p.x, p.z, p.angle, 62, i === s.next ? 4 : 2, i < s.next ? '#5fdc93' : i === s.next ? '#ffffff' : '#ffc83d'));
    } else if (s instanceof MarksScript) {
      s.marks.forEach((p, i) => dot(p.x, p.z, 4, i < s.next ? '#5fdc93' : '#ffc83d', '#0a1a36'));
    } else if (s instanceof TornadoScript) {
      dot(s.eye.x, s.eye.z, 7, 'rgba(120, 128, 150, 0.85)', '#ffffff');
    } else if (s instanceof AlienScript) {
      for (const m of s.ships) dot(m.x, m.z, 98 * px, 'rgba(150, 110, 220, 0.55)', '#d9c5ff');
      if (s.ufo.state !== 'gone') dot(s.ufo.x, s.ufo.z, 4, '#7dff6a', '#0a1a36');
    } else if (s instanceof MonsterScript) {
      for (const h of s.ships) bar(h.x, h.z, h.angle, h.kind === 'liner' ? 150 : 50, h.kind === 'liner' ? 6 : 5, '#f0f2f6');
      for (const b of s.bodzillas) if (b.mode !== 'gone') dot(b.x, b.z, 4.5, '#3fae4a', '#0a1a36');
      dot(s.squid.x, s.squid.z, 4, '#c0508e', '#ffffff');
    } else if (s instanceof SubmarineScript) {
      for (const p of s.planes) bar(p.x, p.z, p.angle, 50, 4, p.done ? '#5fdc93' : '#ffc83d');
      dot(s.squid.x, s.squid.z, 4, '#c0508e', '#ffffff');
      for (const m of s.marlins) if (m.mode === 'chase') dot(m.x, m.z, 3, '#ff4d4d', '#ffffff');
      for (const p of pickups) if (p.kind === 'treasure' && p.state === 'waiting') box(p.x, p.z, 3, '#ffc83d', '#0a1a36');
    }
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

/** How much of a slider is filled, for its painted track. */
export function rangeFill(value: number, min: number, max: number): string {
  return `${Math.round(((value - min) / (max - min)) * 100)}%`;
}

/** The objectives as they stand, copied from the HUD (without the ids). */
function missionList(): string {
  return `<ul class="mission-list">${$('objectives').innerHTML.replace(/ id="[^"]*"/g, '')}</ul>`;
}

function focusFirst(panel: HTMLElement): void {
  const el = panel.querySelector<HTMLButtonElement>('[data-first]') ?? panel.querySelector<HTMLButtonElement>('footer button:not([disabled])');
  el?.focus({ preventScroll: true });
}

const GAMEPAD_HELP = `<ul class="pad-help">${[
  ['Left stick', 'fly'],
  ['Right stick', 'turn and climb'],
  ['Triggers', 'climb / descend'],
  ['A', 'take off'],
  ['B', 'brake'],
  ['X', 'winch'],
  ['Y', 'change camera'],
  ['Left stick press', 'searchlight'],
  ['Start', 'pause'],
  ['Select', 'restart'],
]
  .map(([b, t]) => `<li><kbd>${b}</kbd><span>${t}</span></li>`)
  .join('')}</ul>`;

function keys(a: BindAction, fallback: string[]): string {
  const list = (bindings?.[a] ?? fallback).filter(Boolean);
  return list.length ? list.map((c) => `<kbd>${keyLabel(c)}</kbd>`).join('') : '<kbd>-</kbd>';
}

function controlsHelp(pro: boolean): string {
  const k = (a: BindAction) => keys(a, []);
  const rows: [string, string][] = [
    [k('forward') + k('back'), 'fly forward / back'],
    [k('left') + k('right'), 'slide left / right'],
    [k('turnLeft') + k('turnRight'), 'turn'],
    [k('climb') + k('descend'), pro ? 'throttle up / down' : 'climb / descend'],
    [k('winch'), 'winch: tap to lower / wind in; hold to hover and spray'],
    [k('brake'), 'brake'],
    [k('camera'), 'change camera'],
    [k('light'), 'searchlight, when it is dark'],
    [k('mute'), 'sound on / off'],
    [k('pause'), 'pause'],
    [k('help'), 'this help (pauses)'],
    [k('restart') + k('restart'), 'restart (press twice)'],
  ];
  return `<div class="controls"><h2>Keyboard</h2>
    <ul class="key-help">${rows.map(([keysHtml, t]) => `<li><span class="keys">${keysHtml}</span><span>${t}</span></li>`).join('')}</ul>
    <h2>Gamepad</h2>${GAMEPAD_HELP}</div>`;
}
