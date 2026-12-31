import './style.css';
import { Sound } from './audio/audio';
import { Input } from './input/input';
import { Governor } from './render/governor';
import { loadCopter } from './render/copter';
import { creaturesOf, loadCreatures } from './render/creature';
import { loadMechanic } from './render/models/workshop';
import { SceneView, snapshot, Snapshot } from './render/scene';
import { FeatTracker } from './sim/feats';
import { MISSION, TICK_SECONDS } from './sim/constants';
import { Game, GameEvent, GameMode, MissionStats } from './sim/game';
import { bank, buy, Career, closeShift, kitOf, money, rankOf, RANKS, ShiftReport, UPGRADES } from './sim/career';
import { betterOf, Daily, dailyFor, DailyResult, shareText, today } from './sim/daily';
import { LEVEL1, LevelDef, Medal, medalFor } from './sim/level';
import { missionById } from './sim/missions';
import { DutyScript } from './sim/missions/duty';
import { Radio } from './sim/radio';
import { openChest, skinById } from './sim/skins';
import { CHANGELOG, unseenNews } from './ui/changelog';
import { missionEvent, missionLoops } from './ui/events';
import { Hints } from './ui/hints';
import { Soundscape } from './ui/soundscape';
import { Hud } from './ui/hud';
import { isMenuPage, MenuPage, pageOf, setUnlockAll } from './ui/menu';
import {
  backupText, canWear, EMPTY_RECORD, LevelRecord, levelRecord, loadCareer, loadDaily, loadRecords, loadSeenNews, loadSkins, NewRecords, playedBefore, restoreBackup, sanitizeSkins, saveCareer, saveCompleted, saveDaily,
  saveSeenNews, saveSkins, winSkin,
} from './ui/save';
import { BindAction, DEFAULT_BINDINGS, loadSettings, loadTuning, saveSettings, saveTuning, Settings } from './ui/settings';
import { rangeFill, setHelpBindings } from './ui/hud';
import { Prize } from './ui/workshop';
import { registerServiceWorker } from './pwa';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
const input = new Input();
const sound = new Sound(import.meta.env.BASE_URL);
const soundscape = new Soundscape(sound);
registerServiceWorker(import.meta.env.BASE_URL);
/** How long to wait for models that are files, in ms: without them simpler ones stand in. */
const PATIENCE = 6000;

/** What is on screen besides the flight: the main menu, one of its pages, or a level. */
type Screen = 'menu' | 'controls' | 'options' | 'news' | 'workshop' | 'daily' | 'level';
let screen: Screen = 'menu';
let mode: GameMode = 'mission';
let level: LevelDef = LEVEL1;
let game = new Game(level, levelRecord(level.id).score, mode);
/** Rescue Control, and how many of its lines were shown. */
let radio = new Radio(game);
let aired = 0;
let onAir: Radio['line'] = null;
/** The challenge being flown, when the flight is today's. */
let daily: Daily | null = null;
/** The set of missions the main menu shows. */
let menuPage: MenuPage = 'levels';
const hints = new Hints();
const settings = loadSettings();
let skins = loadSkins();
/** The pilot of the archipelago: money, rank and what the workshop has built in. */
let career: Career = loadCareer();
/** The shift being flown, until it is closed. */
let shift: DutyScript | null = null;
/** Watches the mission for the deeds that earn a secret skin. */
let feats = new FeatTracker();
/** Where Back goes from the controls page: the menu, the options or the pause panel. */
let controlsFrom: Screen | 'pause' = 'menu';

/** The screen the game runs on: the graphics that suit one may not suit another. */
const screenKey = () => `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`;
const tuned = loadTuning(screenKey());

/**
 * What "auto" graphics resolve to. It starts from what the last visit settled
 * on, or a guess (phones and tablets at medium), and steps down when the game
 * runs slowly; it never steps back up by itself, so it cannot flip back and forth.
 */
let autoQuality: 'low' | 'medium' | 'high' = tuned?.auto ?? (input.touch.enabled ? 'medium' : 'high');
const quality = () => (settings.quality === 'auto' ? autoQuality : settings.quality);
/** Keeps the frame rate up, first by drawing fewer pixels (see governor.ts). */
const governor = new Governor();
/** Medium drops to low, without shadows and grass, only below this. */
const POOR_FPS = 42;

/** The governor starts over with other graphics or on another screen; to a new window size it adapts. */
let governed = '';
function resetGovernor(): void {
  const key = `${quality()} ${settings.adaptive} ${screenKey()}`;
  if (key === governed) return;
  const first = governed === '';
  governed = key;
  const floor = settings.adaptive ? view.smallest : 1;
  governor.reset(floor, first && tuned?.quality === quality() ? tuned.scale : 1);
  view.setScale(governor.scale);
}

function watchFrameRate(rawDt: number): void {
  // Only a flight in progress says how fast the game runs; a long gap is a tab switch.
  if (screen !== 'level' || paused || game.mission !== 'running' || rawDt > 0.3) {
    governor.pause();
    return;
  }
  const verdict = governor.frame(rawDt);
  if (!verdict) return;
  let { scale } = governor;
  view.setScale(scale);
  if (verdict === 'slow' && settings.quality === 'auto' && (autoQuality === 'high' || (autoQuality === 'medium' && governor.fps < POOR_FPS))) {
    autoQuality = autoQuality === 'high' ? 'medium' : 'low';
    scale = 1;
    getReady(applySettings);
    hud.toast(`Graphics set to ${autoQuality} for a smoother flight`);
  }
  saveTuning({ auto: autoQuality, quality: quality(), scale }, screenKey());
}

function applySettings(): void {
  input.bindings = settings.bindings;
  input.invertClimb = settings.invertClimb;
  input.stickSensitivity = settings.stickSensitivity;
  sound.setVolume(settings.volume);
  sound.engineVolume = settings.engineVolume;
  sound.setMusicVolume(settings.musicVolume);
  sound.setAmbienceVolume(settings.ambienceVolume);
  hints.enabled = settings.hints && !input.touch.enabled;
  input.rumbleEnabled = settings.vibration;
  view.shakeEnabled = settings.shake;
  view.shotsEnabled = settings.shots;
  if (!daily) game.windScale = settings.wind;
  shown = quality();
  view.setQuality(shown);
  setHelpBindings(settings.bindings);
  setUnlockAll(settings.unlockAll);
  resize();
}

/** The graphics quality in use. */
let shown: 'low' | 'medium' | 'high' | null = null;

function changed(): void {
  saveSettings(settings);
  // Other graphics need other shaders.
  if (quality() !== shown) getReady(applySettings);
  else applySettings();
}
/** The helicopter itself: nothing flies without it, so a lost connection is tried again. */
async function fetchCopter(): Promise<void> {
  for (let wait = 1; ; wait = Math.min(8, wait * 2)) {
    try {
      return await loadCopter();
    } catch {
      loading.querySelector('span')!.textContent = 'No connection, trying again';
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}
// And the animals of the first island, unless the connection is slow.
await Promise.all([fetchCopter(), loadCreatures(creaturesOf(game.level), 2500)]);
const view = new SceneView(canvas, game, skins.equipped);
let hud = new Hud(game);
let prev: Snapshot = snapshot(game);
let cur: Snapshot = snapshot(game);
let paused = false;
/** Hard-landing hits repeat every tick the skids are on the ground: knock once. */
let knockedThisTick = false;
/** Time of the last restart press during a flight: a second press within RESTART_WINDOW restarts. */
let restartArmedAt = -Infinity;
const RESTART_WINDOW = 1500;
let completeShownNext = false;
/** Result of the mission just completed, saved at once and shown a little later. */
let debrief: { score: number; stats: MissionStats; old: LevelRecord; nr: NewRecords; medal: Medal; chests: number; shift?: ShiftReport } | null = null;
/** What the completed mission brought home, already saved, and the one on show (-1: none yet, count: all seen). */
let prizes: Prize[] = [];
let prizeAt = -1;
/** Counts the prizes shown, so that a late reveal of one already left behind does nothing. */
let reveals = 0;
/** The failure panel waits a moment, so the explosion can be seen. */
let failShown = false;
/** Tick (endTicks) of the next crackle of flames on the burning wreck. */
let nextFlames = Infinity;
let oofCount = 0;
let ouchCount = 0;

const GRAB_TEXT = {
  treasure: 'Treasure hooked! Wind it in',
  fuel: 'Fuel can hooked!',
  tools: 'Toolbox hooked!',
  coconuts: 'A sack of coconuts!',
  survivor: 'Survivor on the cable! Wind him in',
  gull: 'Caught a seagull!',
} as const;
const DELIVER_TEXT = {
  treasure: 'Treasure on board!',
  fuel: 'Tank refilled!',
  tools: 'Copter repaired!',
  coconuts: 'Coconuts on board: hold the winch key to throw',
  survivor: 'Survivor on board: land at the base',
  gull: 'Seagull on board!',
} as const;
const DELIVER_SOUND = {
  treasure: 'get-treasure',
  fuel: 'get-fuel',
  tools: 'get-tools',
  coconuts: 'get-tools',
  survivor: 'points',
  gull: 'grab-gull',
} as const;

function showMenu(): void {
  screen = 'menu';
  if (game.mission !== 'briefing' || game.mode !== 'mission' || daily) newGame('mission', level);
  hud.showMenu(menuPage, loadRecords(), skins.fresh.length, todayInfo(), career);
}

/** Today's challenge and the best result in it. */
function todayInfo(): { daily: Daily; best?: DailyResult } {
  const date = today();
  return { daily: dailyFor(date), best: loadDaily(date) };
}

function showDaily(): void {
  screen = 'daily';
  hud.showDaily(todayInfo());
}

/** Puts the day's result on the clipboard, or in a box to copy it from where the browser does not allow that. */
async function copyDaily(): Promise<void> {
  const info = todayInfo();
  if (!info.best) return;
  const text = shareText(info.daily, info.best, new URL(import.meta.env.BASE_URL, location.href).href);
  try {
    await navigator.clipboard.writeText(text);
    hud.toast('Result copied: paste it in a chat');
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.readOnly = true;
    box.className = 'copy-box';
    document.querySelector('#panel .body')?.append(box);
    box.select();
    hud.toast('Copy the text from the box');
  }
}

/** At the start: what was published since this player's last visit, if anything, before the menu. */
function showStart(): void {
  const news = unseenNews(loadSeenNews(), playedBefore());
  showMenu();
  if (news.length) {
    screen = 'news';
    hud.showNews(news, true);
  } else markNewsSeen();
}

function markNewsSeen(): void {
  saveSeenNews(CHANGELOG.map((e) => e.id));
}

function openLevel(m: GameMode, def: LevelDef, challenge: Daily | null = null): void {
  if (def.id === level.id) {
    screen = 'level';
    newGame(m, def, challenge);
    return;
  }
  // A new island takes a moment to build, and so do its animals: say so first.
  sound.stopAll();
  hud.hidePanel();
  loading.hidden = false;
  busy = true;
  void loadCreatures(creaturesOf(def), PATIENCE).then(() =>
    getReady(() => {
      screen = 'level';
      newGame(m, def, challenge);
    }),
  );
}

/** Nothing is played or drawn while a level is built and its shaders compile. */
let busy = false;
/** What to do once "Loading" is on the screen, and the frames left until it is. */
let work: (() => void) | null = null;
let workIn = 0;
/** Counts the loads: one that ends while a later one is on its way leaves "Loading" up. */
let loads = 0;

/** Shows "Loading", does `job` and waits until the scene can be drawn without a stutter. */
function getReady(job: () => void): void {
  busy = true;
  loads++;
  loading.hidden = false;
  const before = work;
  work = before
    ? () => {
        before();
        job();
      }
    : job;
  // The browser shows a frame only after its callback: give it one to do so.
  workIn = 2;
}

function runWork(): void {
  if (!work || --workIn > 0) return;
  const job = work;
  work = null;
  const load = loads;
  try {
    job();
  } finally {
    void view.ready().finally(() => {
      if (load !== loads) return;
      busy = false;
      loading.hidden = true;
    });
  }
}

function onAction(action: string): void {
  sound.unlock();
  if (action.startsWith('level:')) {
    const def = missionById(action.slice(6)) ?? LEVEL1;
    menuPage = pageOf(def);
    openLevel('mission', def);
  } else if (action.startsWith('page:')) {
    const page = action.slice(5);
    if (isMenuPage(page)) menuPage = page;
    hud.showMenu(menuPage, loadRecords(), skins.fresh.length, todayInfo(), career);
  } else if (action.startsWith('buy:')) fit(action.slice(4));
  else if (action === 'endshift') {
    shift?.finish();
    setPaused(false);
  } else if (action === 'daily') showDaily();
  else if (action === 'flydaily') {
    const info = todayInfo().daily;
    openLevel('mission', info.level, info);
  } else if (action === 'copydaily') void copyDaily();
  else if (action === 'free') openLevel('free', LEVEL1);
  else if (action === 'controls') {
    controlsFrom = screen === 'level' ? 'pause' : screen;
    screen = 'controls';
    hud.showControls(settings.bindings);
  } else if (action === 'options') {
    screen = 'options';
    hud.showOptions(settings, autoQuality);
  } else if (action === 'news') {
    screen = 'news';
    hud.showNews(CHANGELOG, false);
  } else if (action === 'workshop') openWorkshop();
  else if (action.startsWith('skin:')) pickSkin(action.slice(5));
  else if (action === 'loot') showPrize(0);
  else if (action === 'nextloot') showPrize(prizeAt + 1);
  else if (action === 'wear') {
    wearSkin(prizes[prizeAt].skin.id);
    showPrize(prizeAt + 1);
  } else if (action === 'back') back();
  else if (action.startsWith('bind:')) {
    const [a, i] = action.slice(5).split(':') as [BindAction, string];
    hud.showControls(settings.bindings, `${a}:${i}`);
    input.capture = (code) => {
      const list = [...settings.bindings[a]];
      if (code === 'Escape') list.splice(Number(i), 1);
      else {
        // A key does one thing: take it away from any other action.
        for (const k of Object.keys(settings.bindings) as BindAction[]) {
          settings.bindings[k] = settings.bindings[k].filter((c) => c !== code);
        }
        const own = settings.bindings[a].filter((c) => c !== code);
        list.length = 0;
        list.push(...own);
        list[Math.min(Number(i), list.length)] = code;
      }
      settings.bindings[a] = list.slice(0, 2);
      changed();
      hud.showControls(settings.bindings);
    };
  } else if (action === 'resetkeys') {
    settings.bindings = structuredClone(DEFAULT_BINDINGS);
    changed();
    hud.showControls(settings.bindings);
  } else if (action === 'resethints') {
    hints.reset();
    settings.hints = true;
    changed();
    hud.showOptions(settings, autoQuality);
    hud.toast('Tips will show again');
  }
  else if (action === 'savefile') void saveToFile();
  else if (action === 'loadfile') loadFromFile();
  else if (action === 'menu') {
    setPaused(false);
    showMenu();
  } else if (action === 'takeoff') handle(game.start());
  else if (action === 'resume') setPaused(false);
  else if (action === 'again') restart();
}

/** Buys the next step of an upgrade, on the menu's page or at the end of a shift. */
function fit(id: string): void {
  const u = UPGRADES.find((v) => v.id === id);
  if (!u || !buy(career, u.id)) return;
  saveCareer(career);
  sound.play('get-tools', 3);
  if (screen === 'menu') hud.showMenu(menuPage, loadRecords(), skins.fresh.length, todayInfo(), career);
  else showDebrief();
  // The focus stays where it was, for the next one.
  const list = [...document.querySelectorAll<HTMLButtonElement>('#panel .upgrade:not(:disabled)')];
  (list.find((b) => b.dataset.action === `buy:${id}`) ?? list[0])?.focus();
  hud.toast(`${u.name} fitted: ${u.show(u.steps[career.upgrades[u.id]])}`);
}

/** Closes the shift being flown, if any: its calls are in the bank already. */
function endShift(wrecked = false): ShiftReport | undefined {
  if (!shift) return undefined;
  const report = closeShift(career, { calls: shift.answered, people: shift.people, pay: shift.earned }, wrecked);
  shift = null;
  saveCareer(career);
  return report;
}

/** The player's progress as a file: shared on a phone, where a download is easily lost, saved elsewhere. */
async function saveToFile(): Promise<void> {
  const file = new File([backupText()], `rescueblade-3d-${today()}.json`, { type: 'application/json' });
  if (input.touch.enabled && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      // Closed by the player: that is an answer too.
      if ((err as Error).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  hud.toast('Progress saved to a file');
}

function loadFromFile(): void {
  const pick = document.createElement('input');
  pick.type = 'file';
  // By name as well: some phones do not know the type of a .json file.
  pick.accept = 'application/json,.json';
  pick.onchange = async () => {
    const file = pick.files?.[0];
    if (!file) return;
    // A save is a few kilobytes: anything large is something else.
    if (file.size > 1e6 || !restoreBackup(await file.text())) {
      hud.toast('That is not a RescueBlade 3D save');
      return;
    }
    skins = loadSkins();
    career = loadCareer();
    view.setSkin(skins.equipped);
    hud.toast('Progress added to this browser');
  };
  pick.click();
}

function openWorkshop(): void {
  toGarage(() => {
    screen = 'workshop';
    hud.showWorkshop(skins, skins.equipped);
  });
}

/** Goes to the workshop; the first time, it takes a moment to build. */
let garageBuilt = false;
function toGarage(then: () => void): void {
  const go = () => {
    view.openGarage(skins.equipped);
    // The hiss lasts as long as the gun is open.
    view.garage!.onSpray = (on) => (on ? sound.play('steam', 12, { volume: 0.45 }) : sound.stop(12));
    garageBuilt = true;
    then();
  };
  if (garageBuilt) {
    go();
    return;
  }
  hud.hidePanel();
  sound.stopAll();
  // Without the mechanic's files someone else stands in: never wait long for them.
  const mechanic = Promise.race([loadMechanic(), new Promise((r) => setTimeout(r, PATIENCE))]);
  void Promise.all([mechanic.catch(() => {}), loadCreatures(['gull'], PATIENCE)]).then(() => getReady(go));
}

/** Another skin on the helicopter in the workshop, sprayed on by the mechanic. */
function spray(id: string, mine: boolean): void {
  view.garage?.paint(id, true, mine);
}

/** A skin picked in the workshop: worn at once when it may be, else only looked at. */
function pickSkin(id: string): void {
  const mine = canWear(skins, id);
  if (mine) wearSkin(id);
  spray(id, mine);
  hud.markSkin(skins, id);
}

function wearSkin(id: string): void {
  skins.equipped = id;
  skins.fresh = skins.fresh.filter((f) => f !== id);
  saveSkins(skins);
}

/** Opens the mission's chests and what its deeds earned. Saved at once, shown later. */
function collectPrizes(chests: number): void {
  const golds = Object.entries(loadRecords()).filter(([id, r]) => /^rb[1-9]$/.test(id) && r.medal === 'gold').length;
  const found = [
    ...Array.from({ length: chests }, () => ({ skin: openChest(level.number, Math.random), from: 'chest' as const })),
    // A deed is news only the first time.
    ...(level.id.startsWith('s') ? [] : feats.earned(game, golds)).map((id) => ({ skin: skinById(id)!, from: 'secret' as const })).filter((p) => !skins.owned.includes(p.skin.id)),
  ];
  prizes = found.map((p) => ({ ...p, isNew: winSkin(skins, p.skin.id) }));
  if (prizes.length) saveSkins(skins);
}

/** Shows a prize: the closed chest for a moment, then the copter in the skin it held. After the last, the debrief again. */
function showPrize(i: number): void {
  if (!view.garage && prizes[i]) {
    toGarage(() => showPrize(i));
    return;
  }
  prizeAt = i;
  const turn = ++reveals;
  const prize = prizes[i];
  if (!prize) {
    leaveGarage();
    showDebrief();
    return;
  }
  hud.showLoot(prize, i, prizes.length, false);
  sound.play('grab-treasure', 4);
  setTimeout(() => {
    if (turn !== reveals) return;
    spray(prize.skin.id, true);
    hud.showLoot(prize, i, prizes.length, true);
    sound.play(prize.isNew ? 'get-treasure' : 'points', 3);
  }, 1100);
}

/** Back to the level, where the copter now wears the skin that was chosen. */
function leaveGarage(): void {
  view.closeGarage();
  sound.stop(12);
  view.setSkin(skins.equipped);
}

function showDebrief(): void {
  if (!debrief) return;
  if (debrief.shift) {
    hud.showShift(debrief.shift, career, game.mission === 'failed', debrief.shift.calls ? debrief.medal : null, prizes, prizeAt >= 0);
    return;
  }
  hud.showDebrief(debrief.score, debrief.stats, debrief.old, debrief.nr, debrief.medal, debrief.chests, prizes, prizeAt >= 0, !!daily);
}

function back(): void {
  if (screen === 'workshop') leaveGarage();
  // Noted when the page is closed, so news cut short by a reload shows again.
  if (screen === 'news') markNewsSeen();
  if (screen === 'controls' && controlsFrom === 'options') {
    screen = 'options';
    hud.showOptions(settings, autoQuality);
  } else if (screen === 'controls' && controlsFrom === 'pause') {
    screen = 'level';
    hud.showPause(true);
  } else showMenu();
}

// Options: sliders, check boxes and the quality list apply at once.
document.getElementById('panel')!.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if ('unlockSkins' in el.dataset) {
    // Off again: back to a skin that was really won.
    skins = sanitizeSkins({ ...skins, all: (el as HTMLInputElement).checked });
    saveSkins(skins);
    if (view.garage?.skin !== skins.equipped) spray(skins.equipped, true);
    hud.showWorkshop(skins, skins.equipped);
    document.querySelector<HTMLElement>('#panel [data-unlock-skins]')?.focus({ preventScroll: true });
    return;
  }
  const key = el.dataset.setting as keyof Settings | undefined;
  if (!key) return;
  const rec = settings as unknown as Record<string, unknown>;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') rec[key] = el.checked;
  else if (el instanceof HTMLInputElement) rec[key] = Number(el.value);
  else rec[key] = el.value;
  changed();
  const out = el.parentElement?.querySelector('output');
  if (out && el instanceof HTMLInputElement && el.type === 'range') {
    const v = Number(el.value);
    el.style.setProperty('--fill', rangeFill(v, Number(el.min), Number(el.max)));
    out.textContent = key === 'wind' && v === 0 ? 'calm' : `${Math.round(v * 100)}%`;
  }
  if (key === 'quality' && out) out.textContent = settings.quality === 'auto' ? `now: ${autoQuality}` : '';
});

document.getElementById('panel')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  if (b && !b.disabled) onAction(b.dataset.action!);
});

/**
 * Moves the focus between the panel's buttons, sliders and lists (arrows,
 * d-pad): to the nearest one in that direction on the screen, or round to the
 * other end of the page when there is none.
 */
function moveFocus(dx: number, dy: number): void {
  const list = [...document.querySelectorAll<HTMLElement>('#panel:not([hidden]) :is(button:not([disabled]), input, select)')];
  if (list.length === 0) return;
  const active = document.activeElement as HTMLElement;
  const i = list.indexOf(active);
  let best: HTMLElement | null = null;
  if (i >= 0) {
    const from = active.getBoundingClientRect();
    let bestCost = Infinity;
    for (const el of list) {
      if (el === active) continue;
      const to = el.getBoundingClientRect();
      // Gap along the way to go, and how far off to the side it lies.
      const ahead = dx ? (dx > 0 ? to.left - from.right : from.left - to.right) : dy > 0 ? to.top - from.bottom : from.top - to.bottom;
      if (ahead < -6) continue;
      const side = dx
        ? Math.max(0, to.top - from.bottom + 1, from.top - to.bottom + 1)
        : Math.max(0, to.left - from.right + 1, from.left - to.right + 1);
      const off = dx ? Math.abs(to.top + to.bottom - from.top - from.bottom) : Math.abs(to.left - from.left);
      const cost = Math.max(0, ahead) + side * 3 + off * 0.2;
      if (cost < bestCost) {
        bestCost = cost;
        best = el;
      }
    }
  }
  // Nothing further that way: come back in from the other end, in line with here.
  if (!best && i >= 0) {
    const from = active.getBoundingClientRect();
    const end = (r: DOMRect) => (dx ? r.left * dx : r.top * dy);
    const off = (r: DOMRect) => (dx ? Math.abs(r.top - from.top) : Math.abs(r.left - from.left));
    const cost = (el: HTMLElement) => end(el.getBoundingClientRect()) + off(el.getBoundingClientRect()) * 4;
    best = list.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  }
  (best ?? list[0]).focus();
}

/** Up / down on a page that is only text scrolls it. */
function scrollPage(dy: number): void {
  document.querySelector('#panel .body')?.scrollBy({ top: dy * 140, behavior: 'smooth' });
}

/**
 * Left / right on a focused slider or list changes its value, so the options
 * work from the keyboard and the gamepad. Returns false when the focus is on
 * something else.
 */
function adjustFocused(step: number): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement && el.type === 'range') {
    if (step > 0) el.stepUp();
    else el.stepDown();
  } else if (el instanceof HTMLSelectElement) {
    el.selectedIndex = Math.min(el.options.length - 1, Math.max(0, el.selectedIndex + step));
  } else return false;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

function resize(): void {
  view.resize(window.innerWidth, window.innerHeight);
  resetGovernor();
}
window.addEventListener('resize', resize);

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

function newGame(m: GameMode, def: LevelDef = level, challenge: Daily | null = null): void {
  // Left halfway: what was earned stays earned.
  endShift();
  mode = m;
  level = def;
  daily = challenge;
  sound.setPaused(false);
  sound.stopAll();
  restartArmedAt = -Infinity;
  hud.dispose();
  // A new flight, a new draw of who is hurt and what goes wrong; the challenge is the same for everyone.
  game = new Game(level, daily ? (loadDaily(daily.date)?.score ?? 0) : levelRecord(level.id).score, m, {
    seed: daily?.seed ?? Math.floor(Math.random() * 2 ** 31),
    surprises: !!daily || settings.surprises,
    pro: settings.pro,
    windAngle: daily?.windAngle,
    // The career counts in the archipelago only.
    ...(level.script === 'duty' ? { kit: kitOf(career), rank: rankOf(career.calls) } : {}),
  });
  radio = new Radio(game);
  aired = 0;
  onAir = null;
  view.setGame(game);
  hud = new Hud(game);
  document.getElementById('hud')!.classList.toggle('free', m === 'free');
  game.windScale = daily?.windScale ?? settings.wind;
  prev = cur = snapshot(game);
  paused = false;
  completeShownNext = false;
  debrief = null;
  feats = new FeatTracker();
  prizes = [];
  prizeAt = -1;
  reveals++;
  leaveGarage();
  failShown = false;
  nextFlames = Infinity;
  if (screen === 'level') hud.showBriefing(level.missionText, daily ? { ...EMPTY_RECORD, ...loadDaily(daily.date) } : levelRecord(level.id), !!daily);
}

function restart(): void {
  screen = 'level';
  newGame(mode, level, daily);
}

/** The mission is over: saves the result right away, as closing the page during the fanfare must not lose the record. */
function settle(): void {
  const medal = game.script?.medal() ?? medalFor(level, game.stats.ticks, game.stats.damageTaken);
  const goals = game.bonus.bits;
  let old = levelRecord(level.id);
  let nr: NewRecords;
  if (daily) {
    // The challenge has its own weather and its own table: it leaves the records alone.
    const before = loadDaily(daily.date);
    const result: DailyResult = { score: game.score, ticks: game.stats.ticks, damage: Math.round(game.stats.damageTaken), medal, goals, tries: 1 };
    saveDaily(daily.date, betterOf(before, result));
    old = before ? { ...EMPTY_RECORD, ...before, completed: true } : EMPTY_RECORD;
    const best = !before || result.score > before.score;
    nr = { score: best, ticks: false, damage: false, survivors: false, medal: best, goals: 0 };
  } else if (shift && !shift.answered) nr = { score: false, ticks: false, damage: false, survivors: false, medal: false, goals: 0 }; // A shift without a call is none.
  else nr = saveCompleted(level.id, game.score, game.stats, medal, goals, settings.pro, level.endless);
  const chests = game.stats.treasures + (level.gift ?? 0);
  debrief = { score: game.score, stats: { ...game.stats }, old, nr, medal, chests, shift: endShift(game.mission === 'failed') };
  collectPrizes(chests);
}

/** Camera shake, sparks and vibration for a knock (0 nudge .. 1 crash). */
function knock(strength: number, sparks = true, at?: { x: number; y: number; z: number }): void {
  if (sparks) view.impact(strength, at);
  else if (settings.shake) view.impact(strength * 0.5);
  input.rumble(strength);
}

/** What Rescue Control has to say about it, shown and heard as each line comes on the air. */
function callIn(events: GameEvent[]): void {
  radio.step(events);
  if (!settings.radio) return;
  if (radio.count !== aired) {
    aired = radio.count;
    sound.radio();
  }
  if (radio.line !== onAir) {
    onAir = radio.line;
    hud.setRadio(onAir);
  }
}

function handle(events: GameEvent[]): void {
  for (const e of events) {
    missionEvent(e, { game, hud, sound, knock });
    view.missionEvent(e);
    switch (e.type) {
      case 'sprayStart':
        sound.play('hose', 8);
        break;
      case 'sprayStop':
        sound.stop(8);
        break;
      case 'crumpus':
        sound.play('crumpus', 2, { pan: { x: e.x, y: 0, z: e.z } });
        break;
      case 'lightning':
        sound.play('thunder', 9, { volume: 0.9 });
        break;
      case 'fireOut':
        sound.play('points', 3);
        break;
      // Level 6 (Transformer.ls, SteamValve.ls, FuelRod.ls channels).
      case 'arc':
        if (e.on) sound.play('zap', 11, { pan: { x: e.x, y: 40, z: e.z } });
        else if (!game.transformers.some((t) => t.arc)) sound.stop(11);
        break;
      case 'ouch':
        sound.play(`ouch-${((ouchCount++ % 4) + 1) as 1 | 2 | 3 | 4}`, 4, { ifFree: true });
        break;
      case 'rodHooked':
        sound.play('heave', 4);
        break;
      case 'rodOut':
        sound.play('heave-out', 4);
        break;
      case 'rodCooled':
        sound.play('points', 3);
        break;
      case 'valveShut':
        sound.play('valve-shut', 2, { pan: { x: e.x, y: 20, z: e.z } });
        break;
      case 'steamOn':
        sound.play('steam', 12, { pan: { x: e.x, y: 40, z: e.z } });
        break;
      // Level 7 (SnowSurvivor.ls, CommTower.ls, SnowBall.ls channels).
      case 'dugOut':
        sound.play('dug-out', 4);
        hud.toast('Researcher dug out! Winch them up');
        break;
      case 'freed':
        sound.play('heave-out', 4);
        break;
      case 'towerHooked':
        sound.play('heave', 4);
        break;
      case 'towerUp':
        sound.play('heave-out', 4);
        sound.play('points', 3);
        hud.toast('Radio mast back up!');
        break;
      case 'snowHiss':
        sound.play('hose', 3, { ifFree: true, pan: { x: e.x, y: 20, z: e.z } });
        break;
      case 'snowballLost':
        hud.toast('The SnowBall rolled into the sea');
        break;
      // Level 8 (WarHead.ls, BlackCopter.ls, BergEnemy.ls, Missile.ls, Whale.ls channels).
      case 'warheadHooked':
        hud.toast('Climb to unscrew the warhead');
        break;
      case 'warheadLoose':
        sound.play('unscrewed', 4);
        hud.toast("Warhead loose! Drop it in the ship's hold");
        break;
      case 'warheadHome':
        sound.play('points', 3);
        hud.toast('Warhead in the hold!');
        break;
      case 'warheadStolen':
        sound.play('claw-steal', 4);
        hud.toast('The black helicopter grabbed the warhead!');
        break;
      case 'warheadBack':
        sound.play('claw-back', 4);
        hud.toast('Got it back!');
        break;
      case 'enemyPlop':
        sound.play('enemy-plop', 4, { ifFree: true, pan: { x: e.x, y: 0, z: e.z } });
        view.splash(e.x, e.z);
        break;
      case 'missileLaunch':
        sound.play(e.voice ? 'missile-2' : 'missile-1', 4, { ifFree: true, pan: { x: e.x, y: e.y, z: e.z } });
        // VolcanoCopter.ls: a taunt with its second missile.
        if (e.voice === 2) sound.play('taunt', 3);
        break;
      case 'volcanoFlee':
        sound.play('flee', 3);
        hud.toast('Out of missiles! It is getting away');
        break;
      case 'guyDropped':
        hud.toast('It dropped the cable guy!');
        break;
      case 'guyFree':
        sound.play('guy-free', 4);
        break;
      case 'lava':
        sound.play('hit', 3, { ifFree: true });
        hud.toast('Lava! Climb!');
        break;
      case 'missileHit':
        sound.play('missile-hit', 2);
        knock(1);
        hud.toast(`Missile hit! −${game.missile.damage}% damage`);
        break;
      case 'whaleSlap':
        sound.play(e.voice ? 'slap-2' : 'slap-1', 4);
        break;
      case 'whaleSpout':
        sound.play('whale', 2, { ifFree: true, pan: { x: e.x, y: 0, z: e.z } });
        break;
      case 'start':
        if (game.level.volcano) sound.play('help-me', 4);
        shift = game.script instanceof DutyScript ? game.script : null;
        callIn([e]);
        hud.hidePanel();
        (document.activeElement as HTMLElement | null)?.blur();
        break;
      case 'paid': {
        const before = rankOf(career.calls);
        bank(career, e.amount, e.people);
        saveCareer(career);
        const rank = rankOf(career.calls);
        hud.addFloating(`+${money(e.amount)}`, e.x, e.y, e.z);
        if (rank > before) {
          sound.play('get-treasure', 5);
          hud.toast(`Promoted to ${RANKS[rank].name}!`);
        }
        break;
      }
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
        knock(Math.min(0.6, e.speed / 8), e.speed > 2);
        break;
      case 'splash':
        sound.play('splash', 3, { ifFree: true });
        view.dip();
        break;
      case 'hit':
        sound.play('hit', 3, { ifFree: true });
        if (!knockedThisTick) knock(Math.min(1, 0.25 + Math.max(game.copter.impact, game.copter.bump) / 4));
        knockedThisTick = true;
        break;
      case 'rotorStrike':
        sound.play('hit', 3, { volume: 1 });
        knock(0.8, true, e);
        knockedThisTick = true;
        hud.toast('Rotor strike!');
        break;
      case 'leaves':
        view.leaves(e.x, e.y, e.z);
        input.rumble(0.15);
        break;
      case 'rolledOver':
        hud.toast('Rolled over: too steep to land');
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
        view.splash(e.x, e.z, 0.8);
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
        hud.toast(e.kind === 'treasure' && mode === 'mission' ? 'Treasure on board! Open it after the mission' : DELIVER_TEXT[e.kind]);
        break;
      case 'gullHit':
        sound.play('hit-gull', 3, { pan: { x: e.x, y: e.y, z: e.z } });
        knock(0.6);
        hud.toast('Seagull strike! −20% damage');
        break;
      case 'boarded':
        sound.play('points', 3);
        hud.toast(game.cabinFree > 0 ? 'Survivor on board!' : 'Cabin full: back to base!');
        break;
      case 'cabinFull':
        hud.toast(`Cabin full (${game.cabinCount}/${game.kit.seats}): land at the base first`);
        break;
      case 'survivorsHome':
        sound.play('points', 3);
        hud.toast('Survivor safe at Rescue Control!');
        break;
      case 'refuel':
        sound.play('refuel', 3, { ifFree: true, volume: 0.6 });
        break;
      case 'warning':
        // Score&Bars.ls beeps for low fuel and for high damage; the remake has
        // a siren for critical damage instead, so the beep is for fuel only.
        if (game.copter.fuel < MISSION.lowFuelPercent) sound.play('fuel-low', 3, { ifFree: true, volume: 0.7 });
        break;
      case 'complete': {
        sound.play('mission-complete', 1);
        hud.showComplete(e.bonus, e.newBest);
        settle();
        break;
      }
      case 'failed':
        // However a shift ends, what was done in it counts.
        if (level.endless) settle();
        sound.play('mission-failed', 1);
        sound.setAlarm(false);
        if (e.reason === 'damage') {
          // Remake: the copter blows up.
          view.destroy('explode');
          input.rumble(1, 700);
          sound.play('explosion', 5);
          sound.play('crash', 4);
          nextFlames = 12;
        } else if (e.reason === 'water') {
          // Remake: the blades snap on the water and the copter rolls over and sinks.
          view.destroy('ditch');
          knock(0.8, false);
          sound.play('crash', 4);
          sound.play('splash', 5);
        } else {
          if (level.endless) showDebrief();
          else hud.showFailed(e.reason);
          failShown = true;
        }
        break;
    }
  }
}

const CAMERA_NAME = { chase: 'Chase camera', cabin: 'Cabin view', high: 'High camera', side: 'Side camera (classic)' } as const;

let last = performance.now();
let acc = 0;
let panelWasOpen = false;
let wasGusting = false;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000;
  const dt = Math.min(0.1, rawDt);
  last = now;
  if (busy) {
    runWork();
    return;
  }
  watchFrameRate(rawDt);

  const a = input.actions();
  if (a.start || a.camera || a.pause || a.mute || a.restart) sound.unlock();
  if (a.mute) hud.toast(sound.toggleMute() ? 'Sound off' : 'Sound on');
  if (a.camera) hud.toast(CAMERA_NAME[view.nextCamera()]);
  if (a.light && screen === 'level' && !panelWasOpen) {
    const lit = view.toggleSearchlight();
    hud.toast(lit === null ? 'The searchlight is for the dark' : lit ? 'Searchlight on' : 'Searchlight off');
  }

  document.getElementById('hud')!.classList.toggle('menu', screen !== 'level' || !!view.garage);
  const panelOpen = !document.getElementById('panel')!.hidden;
  document.body.classList.toggle('panel-open', panelOpen);
  // A panel hides the touch controls: let go of the sticks, or they stay pushed.
  if (panelOpen && !panelWasOpen) input.touch.reset();
  panelWasOpen = panelOpen;
  if (a.navSide || a.navPrev || a.navNext || a.confirm) document.body.classList.remove('pointer');
  if (panelOpen && a.navSide && !input.capture && !adjustFocused(a.navSide)) moveFocus(a.navSide, 0);
  if (panelOpen && (a.navPrev || a.navNext) && !(game.mission === 'briefing' && screen === 'level' && a.start)) {
    if (screen === 'news') scrollPage(a.navNext ? 1 : -1);
    else moveFocus(0, a.navNext ? 1 : -1);
  }
  if (panelOpen && a.confirm) (document.activeElement as HTMLElement | null)?.click();

  if (screen === 'menu') {
    // Main menu over the idle copter.
  } else if (screen === 'controls' || screen === 'options' || screen === 'news' || screen === 'workshop' || screen === 'daily') {
    if (a.back && !input.capture) back();
  } else if (game.mission === 'briefing') {
    if (a.start && !a.confirm) handle(game.start());
    else if (a.back) showMenu();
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
    if (!completeShownNext && game.endTicks >= MISSION.completeHoldTicks && debrief) {
      completeShownNext = true;
      showDebrief();
    }
    if (completeShownNext && a.restart) restart();
  } else if (game.mission === 'failed') {
    if (!failShown && game.endTicks >= 60 && game.failReason) {
      failShown = true;
      if (level.endless) showDebrief();
      else hud.showFailed(game.failReason);
    }
    if (game.endTicks >= nextFlames) {
      sound.play('flames', 6, { volume: 0.55 });
      nextFlames += 80;
    }
    // Mission.ls goes back to the briefing 200 ticks after a failure.
    if (a.restart || (!level.endless && ((a.start && !a.confirm) || game.endTicks >= 200))) restart();
  }

  if (!paused) {
    acc += dt;
    while (acc >= TICK_SECONDS) {
      acc -= TICK_SECONDS;
      prev = cur;
      knockedThisTick = false;
      const events = game.step(input.controls());
      feats.watch(game, events);
      handle(events);
      callIn(events);
      cur = snapshot(game);
      // Put somewhere else at once: nothing to draw in between.
      if (events.some((e) => e.type === 'moved')) prev = cur;
    }
  }

  const c = game.copter;
  // Remake: a siren while the damage is critical.
  sound.setAlarm(screen === 'level' && game.mission === 'running' && c.damage >= MISSION.highDamagePercent && c.damage < 100);
  soundscape.update({ game, playing: screen === 'level' && !view.garage, garage: !!view.garage, inside: view.inside, camera: view.camera.position }, paused ? 0 : dt);
  // Remake: the gale at the end of the map howls, and each gust shakes the gamepad or the phone.
  const gale = game.gale();
  const blown = screen === 'level' && !view.garage && game.mission !== 'briefing';
  sound.setGale(blown ? gale.strength : 0, gale.gust);
  const gusting = gale.gust > 0.45;
  if (gusting && !wasGusting && blown && !paused && gale.strength > 0.25 && c.damage < 100) input.rumble(0.3 * gale.strength, 450);
  wasGusting = gusting;
  const l = view.listener();
  sound.setListener(l.pos, l.forward);
  // Hose loop while spraying, and the crackle of the nearest fire (Flames.ls channel 2).
  if (screen === 'level' && !view.garage && !paused) {
    if (game.hose.spraying) sound.play('hose', 8, { ifFree: true });
    // Lightning.ls keeps the storm wind howling on its channel.
    if (game.level.storm) sound.play('storm-wind', 10, { ifFree: true, volume: 0.5 });
    // VolcanoLightning.ls keeps the wind howling on channel 2.
    if (game.level.volcano) sound.play('storm-wind', 10, { ifFree: true, volume: 0.35 });
    let near: (typeof game.fires)[number] | null = null;
    for (const f of game.fires) {
      if (f.state !== 'burning') continue;
      if (!near || Math.hypot(f.x - c.x, f.z - c.z) < Math.hypot(near.x - c.x, near.z - c.z)) near = f;
    }
    // Steam hisses from the nearest open valve; the arc buzzes while it lasts.
    if (game.transformers.some((t) => t.arc)) sound.play('zap', 11, { ifFree: true });
    const steam = game.island.valves.find((v, i) => game.valves[i].state === 'steam' && Math.hypot(v.x - c.x, v.z - c.z) < 600);
    if (steam) sound.play('steam', 12, { ifFree: true, volume: 0.7, pan: { x: steam.x, y: 40, z: steam.z } });
    else sound.stop(12);
    // A rod on the cable strains (HEAVEP_1 while #GRABBED).
    const strain = game.winch.item?.kind;
    if (strain === 'warhead' && game.warheads[game.winch.item!.index].state === 'stuck') sound.play('unscrew', 4, { ifFree: true });
    missionLoops(game, sound);
    if (strain === 'rod' || strain === 'stuck' || strain === 'tower') sound.play('heave', 4, { ifFree: true, volume: 0.8 });
    if (near && Math.hypot(near.x - c.x, near.z - c.z) < 700) {
      sound.play('flames', 7, { ifFree: true, volume: 0.8, pan: { x: near.x, y: near.y + 40, z: near.z } });
    }
  }

  // The workshop shows the helicopter beside the page.
  (view.garage ?? view).free = hud.freeArea();
  hints.update(game, paused ? 0 : dt);
  view.render(prev, cur, acc / TICK_SECONDS, paused ? 0 : dt);
  hud.update(dt, view.cameraYaw, (x, y, z) => view.project(x, y, z));
}

// The helicopter in the workshop turns under the mouse or a finger.
let dragX: number | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!view.garage) return;
  dragX = e.clientX;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  view.garage?.drag(((e.clientX - dragX) / Math.min(window.innerWidth, 900)) * 5);
  dragX = e.clientX;
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(type, () => {
    dragX = null;
    view.garage?.release();
  });
}

document.addEventListener('pointerdown', () => {
  sound.unlock();
  // The focus ring is for keys and gamepads: hide it while a mouse or finger is used.
  document.body.classList.add('pointer');
});
document.addEventListener('keydown', () => document.body.classList.remove('pointer'));
getReady(() => {
  applySettings();
  showStart();
});
requestAnimationFrame(frame);

// Handy for debugging from the browser console.
(window as unknown as { rb3d: unknown }).rb3d = { get game() { return game; }, view };

// Development only: lets scripted browser checks reach the running game.
if (import.meta.env.DEV) (window as unknown as { __rb: unknown }).__rb = { get game() { return game; } };
