import { CABIN, WINCH } from './constants';

/**
 * Remake: the career of a pilot of the archipelago. Every call answered pays,
 * the calls add up to ranks, and the money buys what makes the copter better
 * at the job. None of it counts in the other missions, whose records stay fair.
 */

/** What the workshop has built into the copter. */
export interface Kit {
  /** Length of the winch cable, px. */
  cable: number;
  /** Size of the tank: 1 is the standard one. */
  tank: number;
  /** Seats for survivors; the pilot and the cable guy have their own. */
  seats: number;
}

export const STANDARD_KIT: Kit = { cable: WINCH.maxLength, tank: 1, seats: CABIN.capacity };

export type UpgradeId = 'cable' | 'tank' | 'seat';

interface Upgrade {
  id: UpgradeId;
  name: string;
  /** Name of an icon (see ui/icons.ts). */
  icon: string;
  what: string;
  /** What it comes to at each level, the standard one first. */
  steps: readonly number[];
  show: (step: number) => string;
  /** Price of each level after the first. */
  prices: readonly number[];
}

export const UPGRADES: readonly Upgrade[] = [
  {
    id: 'cable',
    name: 'Longer cable',
    icon: 'winch',
    what: 'Winch people up from higher above, clear of trees, rocks and masts.',
    steps: [WINCH.maxLength, 130, 160, 200],
    show: (px) => `${px / 5} m`,
    prices: [600, 1500, 3000],
  },
  {
    id: 'tank',
    name: 'Bigger tank',
    icon: 'fuel',
    what: 'Fly further before the next refuelling stop.',
    steps: [1, 1.25, 1.5, 1.8],
    show: (n) => `${Math.round(n * 100)}%`,
    prices: [800, 1800, 3500],
  },
  {
    id: 'seat',
    name: 'One more seat',
    icon: 'cabin',
    what: 'A fifth seat in the cabin, for one more survivor on every trip.',
    steps: [CABIN.capacity, CABIN.capacity + 1],
    show: (n) => `${n} seats`,
    prices: [2500],
  },
];

/** By calls answered in all shifts together. */
export const RANKS = [
  { name: 'Cadet', calls: 0 },
  { name: 'Pilot', calls: 10 },
  { name: 'Senior pilot', calls: 30 },
  { name: 'Captain', calls: 70 },
  { name: 'Chief pilot', calls: 140 },
  { name: 'Legend of the isles', calls: 250 },
] as const;

/** Each rank adds this share to the pay. */
export const RANK_PAY = 0.1;
/** Share of the shift's pay that a wreck costs. */
export const WRECK_COST = 0.5;

export interface Career {
  money: number;
  /** Earned in all shifts together, wrecks taken off. */
  earned: number;
  calls: number;
  people: number;
  shifts: number;
  /** Most calls answered, and most earned, in one shift. */
  bestCalls: number;
  bestPay: number;
  upgrades: Record<UpgradeId, number>;
}

export const newCareer = (): Career => ({ money: 0, earned: 0, calls: 0, people: 0, shifts: 0, bestCalls: 0, bestPay: 0, upgrades: { cable: 0, tank: 0, seat: 0 } });

/** A career read back from storage, checked figure by figure. */
export function sanitizeCareer(raw: unknown): Career {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const int = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
  const u = (r.upgrades && typeof r.upgrades === 'object' ? r.upgrades : {}) as Record<string, unknown>;
  const c = newCareer();
  for (const key of ['money', 'earned', 'calls', 'people', 'shifts', 'bestCalls', 'bestPay'] as const) c[key] = int(r[key]);
  for (const { id, prices } of UPGRADES) c.upgrades[id] = int(u[id], prices.length);
  return c;
}

export function rankOf(calls: number): number {
  let i = 0;
  while (i + 1 < RANKS.length && calls >= RANKS[i + 1].calls) i++;
  return i;
}

export function kitOf(c: Career): Kit {
  const at = (id: UpgradeId) => UPGRADES.find((u) => u.id === id)!.steps[c.upgrades[id]];
  return { cable: at('cable'), tank: at('tank'), seats: at('seat') };
}

/** Price of the next level of an upgrade, or null when there is none left. */
export function priceOf(c: Career, id: UpgradeId): number | null {
  return UPGRADES.find((u) => u.id === id)!.prices[c.upgrades[id]] ?? null;
}

/** Buys the next level; false when the money is not there. */
export function buy(c: Career, id: UpgradeId): boolean {
  const price = priceOf(c, id);
  if (price === null || c.money < price) return false;
  c.money -= price;
  c.upgrades[id]++;
  return true;
}

/** Puts the pay of one call in the bank at once, so that leaving a shift loses nothing. */
export function bank(c: Career, amount: number, people: number): void {
  c.money += amount;
  c.earned += amount;
  c.calls++;
  c.people += people;
}

/** What a shift came to, for the page at its end. */
export interface ShiftReport {
  calls: number;
  people: number;
  pay: number;
  /** Taken back because of a wreck. */
  lost: number;
  /** Rank before and after. */
  from: number;
  to: number;
  bestCalls: boolean;
  bestPay: boolean;
}

/** Closes a shift whose calls were banked as they came: a wreck takes back its share. */
export function closeShift(c: Career, shift: { calls: number; people: number; pay: number }, wrecked: boolean): ShiftReport {
  const lost = wrecked ? Math.min(c.money, Math.round(shift.pay * WRECK_COST)) : 0;
  const pay = shift.pay - lost;
  const report = { ...shift, lost, from: rankOf(c.calls - shift.calls), to: rankOf(c.calls), bestCalls: shift.calls > c.bestCalls, bestPay: pay > c.bestPay };
  c.money -= lost;
  c.earned = Math.max(0, c.earned - lost);
  c.shifts++;
  c.bestCalls = Math.max(c.bestCalls, shift.calls);
  c.bestPay = Math.max(c.bestPay, pay);
  return report;
}

/** The further one of two careers, such as the one here and the one in a saved file. */
export function mergeCareer(a: Career, b: Career): Career {
  const best = b.calls > a.calls || (b.calls === a.calls && b.earned > a.earned) ? b : a;
  return { ...best, upgrades: { ...best.upgrades }, bestCalls: Math.max(a.bestCalls, b.bestCalls), bestPay: Math.max(a.bestPay, b.bestPay) };
}

export const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
