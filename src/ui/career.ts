import './career.css';
import { Career, kitOf, money, priceOf, RANK_PAY, rankOf, RANKS, ShiftReport, UPGRADES } from '../sim/career';
import { ARCHIPELAGO } from '../sim/missions/archipelagoMap';
import { icon, IconName, medalIcon } from './icons';
import type { LevelRecord } from './save';

/** The career in the archipelago: its page in the main menu, and what a shift came to. */

/** Name, pay and how far it is to the next rank. */
function rankHtml(c: Career, from?: number): string {
  const r = rankOf(c.calls);
  const next = RANKS[r + 1];
  const share = next ? (c.calls - RANKS[r].calls) / (next.calls - RANKS[r].calls) : 1;
  const up = from !== undefined && from < r;
  return `<div class="rank"><p class="label">${up ? 'Promoted' : 'Rank'}</p>
    <p class="lead">${RANKS[r].name}${up ? ' <b class="new">New</b>' : ''}</p>
    <div class="track" role="img" aria-label="${Math.round(share * 100)}% of the way to the next rank"><div class="fill" style="transform: scaleX(${share.toFixed(3)})"></div></div>
    <p class="note">${next ? `${c.calls} of ${next.calls} calls to ${next.name}` : `${c.calls} calls answered`}${r ? ` · pay +${Math.round(r * RANK_PAY * 100)}%` : ''}</p></div>`;
}

/** What the workshop can build in: press one to buy its next step. */
export function upgradesHtml(c: Career): string {
  return `<div class="upgrades">${UPGRADES.map((u) => {
    const at = c.upgrades[u.id];
    const price = priceOf(c, u.id);
    const pips = u.prices.map((_, i) => `<i${i < at ? ' class="on"' : ''}></i>`).join('');
    const now = u.show(u.steps[at]);
    const change = price === null ? now : `${parseInt(now, 10)} <span aria-hidden="true">›</span><span class="sr"> to </span> ${u.show(u.steps[at + 1])}`;
    const short = price !== null && c.money < price;
    const foot = price === null ? `${icon('check')}Fully fitted` : short ? `${money(price)}<small>${money(price - c.money)} short</small>` : `Buy for ${money(price)}`;
    return `<button class="upgrade${price === null ? ' full' : short ? ' short' : ''}" data-action="buy:${u.id}" ${price === null || short ? 'disabled' : ''}>
      ${icon(u.icon as IconName)}<span class="name">${u.name}</span><span class="pips" role="img" aria-label="${at} of ${u.prices.length} fitted">${pips}</span>
      <span class="what">${u.what}</span><span class="change">${change}</span><span class="price">${foot}</span></button>`;
  }).join('')}</div>`;
}

/** The archipelago's page of the main menu. */
export function careerPage(c: Career, rec: LevelRecord | undefined): string {
  const kit = kitOf(c);
  return `<button class="level duty" data-action="level:${ARCHIPELAGO.id}">
      <img src="${import.meta.env.BASE_URL}shots/${ARCHIPELAGO.id}.webp" alt="" width="960" height="540"><span class="num">${c.shifts ? 'Next shift' : 'First shift'}</span>${rec?.medal ? medalIcon(rec.medal) : ''}
      <span class="text"><span class="name">Go on duty in the archipelago</span><span class="foot">Nine isles, three bases, an oil rig. Calls from everywhere, and every one of them pays.</span></span></button>
    <div class="pilot">
      <p class="purse">${icon('coin')}<b>${money(c.money)}</b></p>
      ${rankHtml(c)}
      <dl><div><dt>Shifts</dt><dd>${c.shifts}</dd></div><div><dt>People saved</dt><dd>${c.people}</dd></div><div><dt>Most calls in a shift</dt><dd>${c.bestCalls}</dd></div><div><dt>Best pay in a shift</dt><dd>${money(c.bestPay)}</dd></div></dl>
      <p class="note">On board: ${kit.cable / 5} m of cable, ${Math.round(kit.tank * 100)}% tank, ${kit.seats} seats for survivors.</p>
    </div>
    ${upgradesHtml(c)}`;
}

/** What a shift came to, against the best so far. */
export function shiftHtml(r: ShiftReport, c: Career, missed: number): string {
  const best = (on: boolean) => (on ? ' <b class="new">Best yet</b>' : '');
  const rows = [
    ['Calls answered', `${r.calls}${best(r.bestCalls && r.calls > 0)}`],
    ['Calls missed', String(missed)],
    ['People brought home', String(r.people)],
    ['Earned', money(r.pay)],
    ...(r.lost ? [['Repairs after the crash', `−${money(r.lost)}`]] : []),
    ['In the bank', `${money(c.money)}${best(r.bestPay && r.pay - r.lost > 0)}`],
  ];
  return `<table class="stats shift"><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
    ${rankHtml(c, r.from)}
    <h2>Workshop</h2>${upgradesHtml(c)}`;
}
