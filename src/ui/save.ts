import type { DailyResult } from '../sim/daily';
import { MissionStats } from '../sim/game';
import { Medal } from '../sim/level';
import { DEFAULT_SKIN, skinById, SKINS } from '../sim/skins';

const MEDAL_RANK: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };

/** Best results of one level, kept in localStorage. */
export interface LevelRecord {
  score: number;
  /** Fastest completion, in ticks (0 = never completed). */
  ticks: number;
  /** Least damage taken in a completed mission (-1 = never completed). */
  damage: number;
  survivors: number;
  completed: boolean;
  medal?: Medal;
  /** Bonus goals reached so far, one bit each. */
  goals?: number;
  /** Completed with the Pro controls. */
  pro?: boolean;
}

const RECORDS_KEY = 'rb3d_records';
const OLD_BEST_KEY = 'rb3d_best_rb1';
const FLAGS_KEY = 'rb3d_flags';
const NEWS_KEY = 'rb3d_news';
const DAILY_KEY = 'rb3d_daily';
const SKINS_KEY = 'rb3d_skins';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: ignore */
  }
}

export const EMPTY_RECORD: LevelRecord = { score: 0, ticks: 0, damage: -1, survivors: 0, completed: false };

/**
 * Records read back from storage, checked entry by entry, so a damaged or
 * hand-edited save shows as "no record" instead of breaking the menu.
 */
export function sanitizeRecords(raw: unknown): Record<string, LevelRecord> {
  const out: Record<string, LevelRecord> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const int = (v: unknown, min: number, def: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.round(v)) : def;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9_-]{1,16}$/i.test(id) || !value || typeof value !== 'object') continue;
    const r = value as Record<string, unknown>;
    const rec: LevelRecord = {
      score: int(r.score, 0, 0),
      ticks: int(r.ticks, 0, 0),
      damage: int(r.damage, -1, -1),
      survivors: int(r.survivors, 0, 0),
      completed: r.completed === true,
    };
    if (r.medal === 'gold' || r.medal === 'silver' || r.medal === 'bronze') rec.medal = r.medal;
    const goals = int(r.goals, 0, 0) & 7;
    if (goals) rec.goals = goals;
    if (r.pro === true) rec.pro = true;
    out[id] = rec;
  }
  return out;
}

export function loadRecords(): Record<string, LevelRecord> {
  const all = sanitizeRecords(read<Record<string, unknown>>(RECORDS_KEY, {}));
  // Builds before the records screen only saved the level 1 best score.
  if (!all.rb1) {
    let old = 0;
    try {
      old = Number(localStorage.getItem(OLD_BEST_KEY) ?? 0) || 0;
    } catch {
      /* ignore */
    }
    if (old > 0) all.rb1 = { ...EMPTY_RECORD, score: old, completed: true };
  }
  return all;
}

export function levelRecord(id: string): LevelRecord {
  return { ...EMPTY_RECORD, ...loadRecords()[id] };
}

/** Which figures beat the old record. */
export interface NewRecords {
  score: boolean;
  ticks: boolean;
  damage: boolean;
  survivors: boolean;
  medal: boolean;
  /** Bonus goals reached for the first time, one bit each. */
  goals: number;
}

/** Saves a completed mission; returns which records it broke. `goals`: the bonus goals reached, one bit each. */
export function saveCompleted(id: string, score: number, stats: MissionStats, medal: Medal, goals = 0, pro = false): NewRecords {
  const all = loadRecords();
  const old = { ...EMPTY_RECORD, ...all[id] };
  const damage = Math.round(stats.damageTaken);
  const nr: NewRecords = {
    score: score > old.score,
    ticks: !old.ticks || stats.ticks < old.ticks,
    damage: old.damage < 0 || damage < old.damage,
    survivors: stats.survivors > old.survivors,
    medal: !old.medal || MEDAL_RANK[medal] > MEDAL_RANK[old.medal],
    goals: goals & ~(old.goals ?? 0),
  };
  all[id] = {
    score: Math.max(old.score, score),
    ticks: nr.ticks ? stats.ticks : old.ticks,
    damage: nr.damage ? damage : old.damage,
    survivors: Math.max(old.survivors, stats.survivors),
    completed: true,
    medal: nr.medal ? medal : old.medal,
    goals: (old.goals ?? 0) | goals,
    pro: old.pro || pro,
  };
  write(RECORDS_KEY, all);
  return nr;
}

/** The player's best result in the challenge of `date`; an older one is forgotten. */
export function loadDaily(date: string): DailyResult | undefined {
  return sanitizeDaily(read<Record<string, unknown>>(DAILY_KEY, {}), date);
}

export function sanitizeDaily(raw: Record<string, unknown>, date: string): DailyResult | undefined {
  const { score, ticks, damage, medal, goals, tries } = raw;
  const ok = [score, ticks, damage, goals, tries].every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (raw.date !== date || !ok || !(medal === 'gold' || medal === 'silver' || medal === 'bronze')) return undefined;
  return { score, ticks, damage, medal, goals, tries } as DailyResult;
}

export function saveDaily(date: string, r: DailyResult): void {
  write(DAILY_KEY, { date, ...r });
}

/** One-off flags, such as the first-flight hints already shown. */
export function loadFlags(): Record<string, boolean> {
  return read<Record<string, boolean>>(FLAGS_KEY, {});
}

export function setFlag(name: string, value = true): void {
  write(FLAGS_KEY, { ...loadFlags(), [name]: value });
}

/** The changelog entries already read, or null when nothing was ever noted. */
export function loadSeenNews(): string[] | null {
  const { seen } = read<{ seen?: unknown }>(NEWS_KEY, {});
  return Array.isArray(seen) ? seen.filter((id): id is string => typeof id === 'string') : null;
}

export function saveSeenNews(seen: string[]): void {
  write(NEWS_KEY, { seen });
}

/** Whether an earlier visit left anything behind: records, settings, tips. */
export function playedBefore(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('rb3d_'));
  } catch {
    return false;
  }
}

/** The player's skins, kept in localStorage. */
export interface SkinSave {
  /** Won so far, the standard one aside. */
  owned: string[];
  equipped: string;
  /** Won but not looked at in the workshop yet. */
  fresh: string[];
  /** Temporary, while the game is being made: every skin can be worn. */
  all: boolean;
}

export function sanitizeSkins(raw: unknown): SkinSave {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) ? SKINS.map((s) => s.id).filter((id) => id !== DEFAULT_SKIN && v.includes(id)) : []);
  const save: SkinSave = { owned: ids(r.owned), equipped: DEFAULT_SKIN, fresh: [], all: r.all === true };
  save.fresh = ids(r.fresh).filter((id) => save.owned.includes(id));
  if (typeof r.equipped === 'string' && skinById(r.equipped) && canWear(save, r.equipped)) save.equipped = r.equipped;
  return save;
}

export function ownsSkin(save: SkinSave, id: string): boolean {
  return id === DEFAULT_SKIN || save.owned.includes(id);
}

export function canWear(save: SkinSave, id: string): boolean {
  return save.all || ownsSkin(save, id);
}

/** Adds a skin just won; false when the player already had it. */
export function winSkin(save: SkinSave, id: string): boolean {
  if (ownsSkin(save, id)) return false;
  save.owned.push(id);
  save.fresh.push(id);
  return true;
}

export function loadSkins(): SkinSave {
  return sanitizeSkins(read<Record<string, unknown>>(SKINS_KEY, {}));
}

export function saveSkins(save: SkinSave): void {
  write(SKINS_KEY, save);
}

export function formatTicks(ticks: number): string {
  const s = Math.round(ticks / 30);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
