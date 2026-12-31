import { BonusGoal, BonusState } from '../sim/bonus';
import { Daily, DailyResult } from '../sim/daily';
import { LevelDef, LEVELS, levelUnlocked } from '../sim/level';
import { BERMUDA, EXTRA, missionAfter, missionTag } from '../sim/missions';
import type { Career } from '../sim/career';
import { ARCHIPELAGO } from '../sim/missions/archipelagoMap';
import { careerPage } from './career';
import { buttons, escapeHtml, sheet } from './html';
import { icon, medalIcon } from './icons';
import { formatTicks, LevelRecord, loadRecords } from './save';

let unlockAll = false;
/** The options toggle that opens every level in the menu. */
export function setUnlockAll(on: boolean): void {
  unlockAll = on;
}

/** The sets of missions, and the career in the archipelago: one page of the main menu each. */
export type MenuPage = 'levels' | 'career' | 'bermuda' | 'extra';
const PAGES: [MenuPage, string][] = [
  ['levels', 'RescueBlade'],
  ['career', 'Archipelago'],
  ['bermuda', 'Bermuda Triangle'],
  ['extra', 'More flying'],
];

export const isMenuPage = (s: string): s is MenuPage => PAGES.some(([id]) => id === s);

/** The page a mission is on. */
export function pageOf(level: LevelDef): MenuPage {
  return level === ARCHIPELAGO ? 'career' : BERMUDA.includes(level) ? 'bermuda' : EXTRA.includes(level) ? 'extra' : 'levels';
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

const scored = (records: Record<string, LevelRecord>) => (id: string) => (records[id]?.score ?? 0) > 0;

/** The mission after `level` if it can be flown now, or a line on what opens it. */
export function nextMission(level: LevelDef): { open: LevelDef | null; text: string } {
  const next = missionAfter(level.id);
  if (!next) return { open: null, text: level.tag ? '' : 'That was the last level.' };
  if (next.tag || levelUnlocked(next.number, scored(loadRecords()), unlockAll)) return { open: next, text: '' };
  return { open: null, text: `Complete levels 1 to ${Math.floor((next.number - 1) / 3) * 3} to open level ${next.number}.` };
}

const shot = (id: string) => `<img src="${import.meta.env.BASE_URL}shots/${id}.webp" alt="" width="480" height="270">`;

/** The bonus goals reached so far, as three small stars. */
export function starsHtml(goals = 0): string {
  const n = [0, 1, 2].filter((i) => goals & (1 << i)).length;
  return `<span class="stars" role="img" aria-label="${n} of 3 bonus goals">${[0, 1, 2].map((i) => `<svg class="i${goals & (1 << i) ? ' on' : ''}"><use href="#i-star"></use></svg>`).join('')}</span>`;
}

interface Card {
  action: string;
  shot: string;
  num: string;
  name: string;
  foot: string;
  rec?: LevelRecord;
  stars?: boolean;
  open: boolean;
  first: boolean;
}

function card(c: Card): string {
  return `<button class="level" data-action="${c.action}" ${c.open ? '' : 'disabled'}${c.first ? ' data-first' : ''}>
    ${shot(c.shot)}<span class="num">${c.num}</span>${c.rec?.medal ? medalIcon(c.rec.medal) : ''}
    <span class="text"><span class="name">${c.name}</span><span class="foot">${c.foot}${c.rec?.pro ? '<span class="pro-badge">Pro</span>' : ''}${c.stars && c.open ? starsHtml(c.rec?.goals) : ''}</span></span></button>`;
}

const points = (rec?: LevelRecord) => (rec?.score ? `<span class="points">${rec.score}</span>` : rec?.completed ? 'Passed' : 'Not flown yet');

function levelCards(records: Record<string, LevelRecord>, focus: boolean): string {
  const done = scored(records);
  const open = (n: number) => LEVELS.some((l) => l.number === n) && levelUnlocked(n, done, unlockAll);
  // The first level still to complete gets the focus.
  const first = LEVEL_NAMES.findIndex((_, i) => open(i + 1) && !done(`rb${i + 1}`));
  return LEVEL_NAMES.map((name, i) => {
    const id = `rb${i + 1}`;
    // As in the original, levels open three at a time (Mission.ls gLockOut).
    const from = Math.floor(i / 3) * 3;
    const foot = open(i + 1) ? points(records[id]) : `${icon('lock')}Complete ${from - 2} to ${from}`;
    return card({ action: `level:${id}`, shot: id, num: String(i + 1), name, foot, rec: records[id], stars: true, open: open(i + 1), first: focus && i === Math.max(0, first) });
  }).join('');
}

function missionCards(list: LevelDef[], records: Record<string, LevelRecord>): string {
  return list
    .map((m) => card({ action: `level:${m.id}`, shot: m.id, num: missionTag(m), name: m.name, foot: points(records[m.id]), rec: records[m.id], stars: !m.id.startsWith('s'), open: true, first: false }))
    .join('');
}

/** Today's challenge and the best result so far, if it was flown. */
export interface Today {
  daily: Daily;
  best?: DailyResult;
}

export function menuHtml(page: MenuPage, records: Record<string, LevelRecord>, freshSkins: number, today: Today, career: Career, turned: boolean): string {
  const total = Object.values(records).reduce((sum, r) => sum + r.score, 0);
  const cards =
    page === 'levels'
      ? levelCards(records, !turned)
      : page === 'career'
        ? careerPage(career, records[ARCHIPELAGO.id])
        : page === 'bermuda'
        ? missionCards(BERMUDA, records)
        : card({
            action: 'daily',
            shot: today.daily.level.id,
            num: 'Today',
            name: 'Daily challenge',
            foot: today.best ? `<span class="points">${today.best.score}</span>` : today.daily.level.name,
            rec: today.best && { ...today.best, survivors: 0, completed: true },
            stars: !!today.best,
            open: true,
            first: false,
          }) + missionCards(EXTRA, records);
  const tabs = PAGES.map(
    ([id, name]) => `<button class="tab" role="tab" aria-selected="${id === page}" data-action="page:${id}"${id === page && (turned || page !== 'levels') ? ' data-first' : ''}>${name}</button>`,
  ).join('');
  return `<div class="sheet">
      <header><h1 class="logo"><img src="${import.meta.env.BASE_URL}logo.webp" alt="RescueBlade 3D" width="480" height="480"></h1></header>
      <nav><button class="btn" data-action="free">Free flight</button><button class="btn" data-action="workshop">Workshop${freshSkins ? `<b class="new" aria-label="${freshSkins} new">${freshSkins}</b>` : ''}</button><button class="btn" data-action="options">Options</button><button
        class="btn" data-action="controls">Controls</button><button class="btn" data-action="news">What's new</button></nav>
      <p class="total">Total score <b>${total}</b>${unlockAll ? '<small>All levels are unlocked in Options</small>' : ''}</p>
    </div>
    <div class="board"><div class="tabs" role="tablist">${tabs}</div><div class="levels ${page}">${cards}</div></div>`;
}

const breeze = (scale: number) => (scale < 1.1 ? 'a light breeze' : scale < 1.6 ? 'a fresh wind' : 'a strong wind');

export function dailyHtml({ daily, best }: Today): string {
  const L = daily.level;
  const [y, m, d] = daily.date.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return sheet(
    `<p class="level-number">${day}</p><h1>Daily challenge</h1>`,
    `<div class="today">${shot(L.id)}<p class="lead">${L.name}</p></div>
    <p>One mission a day, the same for everybody: the same people hurt, the same surprises, and today ${breeze(daily.windScale)}.
    Fly it as often as you like, the best score of the day counts. It is open even if you have not reached level ${L.number} yet.</p>
    ${
      best
        ? `<ul class="medal-goals"><li class="best"><span>Your best today: ${best.score} points</span><b>${formatTicks(best.ticks)}</b><b>${best.damage}%</b></li></ul>
          <p class="note">${best.tries === 1 ? 'Flown once' : `Flown ${best.tries} times`}. Copy your result and challenge a friend.</p>`
        : ''
    }`,
    buttons([['flydaily', best ? 'Fly again' : 'Fly'], ...((best ? [['copydaily', 'Copy result']] : []) as [string, string][]), ['back', 'Back']]),
  );
}

const STATE_TEXT: Record<BonusState, string> = { open: '', done: 'Done', lost: 'Missed' };

/** The bonus goals, with how each stands: in this flight, or `had` from earlier ones. */
export function bonusHtml(goals: readonly BonusGoal[], states: readonly BonusState[] | null, had = 0): string {
  if (!goals.length) return '';
  const rows = goals.map((g, i) => {
    const state = states?.[i] ?? 'open';
    const before = !!(had & (1 << i));
    const note = states ? STATE_TEXT[state] : before ? 'Done' : '';
    return `<li class="${state === 'open' && !states && before ? 'done' : state}"><svg class="i"><use href="#i-star"></use></svg><span>${escapeHtml(g.text)}</span><b>${note}</b></li>`;
  });
  return `<ul class="bonus-goals"><li class="head">Bonus goals</li>${rows.join('')}</ul>`;
}
