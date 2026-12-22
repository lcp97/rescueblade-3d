import { FEAT_TEXT } from '../sim/feats';
import { Rarity, Skin, skinById, SKINS } from '../sim/skins';
import { buttons, escapeHtml, sheet } from './html';
import { icon } from './icons';
import { canWear, ownsSkin, SkinSave } from './save';

/** A skin handed out after a mission: from a chest, or earned by a secret deed. */
export interface Prize {
  skin: Skin;
  from: 'chest' | 'secret';
  /** False when the player already had it. */
  isNew: boolean;
}

const RARITY_NAME: Record<Rarity, string> = {
  standard: 'Standard',
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  secret: 'Secret',
};
const GROUPS: Rarity[] = ['standard', 'common', 'rare', 'epic', 'legendary', 'secret'];

const tag = (r: Rarity) => `<span class="rarity ${r}">${RARITY_NAME[r]}</span>`;

/** A secret skin the player may not see yet. */
const hidden = (save: SkinSave, s: Skin) => s.rarity === 'secret' && !canWear(save, s.id);

function card(save: SkinSave, s: Skin, shown: string): string {
  if (hidden(save, s)) return `<button class="skin secret" disabled aria-label="Secret skin, not found yet"><span class="unknown">?</span><span class="name">Secret</span></button>`;
  const open = canWear(save, s.id);
  const state = save.equipped === s.id ? ', worn now' : open ? '' : ', not found yet';
  return `<button class="skin ${s.rarity}${open ? '' : ' locked'}${save.equipped === s.id ? ' worn' : ''}${s.id === shown ? ' shown' : ''}" data-action="skin:${s.id}"${s.id === shown ? ' data-first' : ''} aria-label="${escapeHtml(s.name)}, ${RARITY_NAME[s.rarity]}${state}">
    <img src="${import.meta.env.BASE_URL}skins/${s.id}.webp" alt="" width="240" height="135" loading="lazy">
    ${open ? '' : icon('lock')}${save.fresh.includes(s.id) ? '<b class="new">New</b>' : ''}<span class="tick">${icon('check')}</span><span class="name">${escapeHtml(s.name)}</span></button>`;
}

/** What the workshop says about the skin on the copter. */
export function skinDetail(save: SkinSave, id: string): string {
  const s = skinById(id)!;
  const how = !ownsSkin(save, id)
    ? s.rarity === 'secret'
      ? ''
      : 'Not found yet. It hides in the treasure chests.'
    : (FEAT_TEXT[id] ?? '');
  return `${tag(s.rarity)}<p class="lead">${escapeHtml(s.name)}</p><p>${escapeHtml(s.text)}</p>${how ? `<p class="note">${escapeHtml(how)}</p>` : ''}`;
}

/** The workshop: every skin by rarity, next to the copter that wears the one picked. */
export function workshopHtml(save: SkinSave, shown: string): string {
  const groups = GROUPS.map((r) => {
    const list = SKINS.filter((s) => s.rarity === r);
    const count = r === 'standard' ? '' : `<span>${list.filter((s) => ownsSkin(save, s.id)).length} of ${list.length}</span>`;
    return `<section class="${r}"><h2>${RARITY_NAME[r]}${count}</h2><div class="skins">${list.map((s) => card(save, s, shown)).join('')}</div></section>`;
  }).join('');
  const total = SKINS.length - 1;
  return sheet(
    `<h1>Workshop</h1><p class="note count">${save.owned.length} of ${total} skins found. Bring treasure chests home to find more.</p>
    <div class="detail" aria-live="polite">${skinDetail(save, shown)}</div>`,
    groups,
    // Temporary: goes away when the game is ready.
    `<div class="foot-row">${buttons([['back', 'Back']])}<label class="opt switch unlock"><span>Unlock all skins</span><input type="checkbox" role="switch" data-unlock-skins ${save.all ? 'checked' : ''}></label></div>`,
  );
}

/** Shows another skin as picked, without touching the scroll or the focus. */
export function markSkin(root: HTMLElement, save: SkinSave, shown: string): void {
  root.querySelector('.detail')!.innerHTML = skinDetail(save, shown);
  for (const el of root.querySelectorAll<HTMLElement>('.skin[data-action]')) {
    const id = el.dataset.action!.slice(5);
    el.classList.toggle('shown', id === shown);
    el.classList.toggle('worn', id === save.equipped);
    if (!save.fresh.includes(id)) el.querySelector('.new')?.remove();
  }
}

const CHEST = `<svg class="chest" viewBox="0 0 120 104" aria-hidden="true">
  <g class="lid"><path class="wood" d="M10 48V38a26 26 0 0 1 26-26h48a26 26 0 0 1 26 26v10z"/><path class="band" d="M26 14a26 26 0 0 1 10-2v36H26zM84 12a26 26 0 0 1 10 2v34H84z"/><path class="line" d="M10 48V38a26 26 0 0 1 26-26h48a26 26 0 0 1 26 26v10z"/></g>
  <path class="glow" d="M14 50h92v8H14z"/>
  <path class="wood" d="M10 54h100v40H10z"/><path class="band" d="M26 54h10v40H26zM84 54h10v40H84z"/><path class="line" d="M10 54h100v40H10z"/>
  <path class="lock" d="M51 46h18v20a9 9 0 0 1-18 0z"/><path class="hole" d="M60 54a3.500 3.500 0 0 1 2 6.400V67h-4v-6.600a3.500 3.500 0 0 1 2-6.400z"/></svg>`;

/** The page of one prize: first closed and shaking, then `open` with the skin on the copter beside it. */
export function lootHtml(prize: Prize, index: number, count: number, open: boolean): string {
  const { skin, from, isNew } = prize;
  const last = index === count - 1;
  const chest = from === 'chest';
  const title = chest ? 'Treasure chest' : 'Secret skin';
  const step = count > 1 ? `<p class="level-number">${index + 1} of ${count}</p>` : '';
  if (!open) return sheet(`${step}<h1>${title}</h1>`, `<div class="opening ${chest ? '' : 'mystery'}">${chest ? CHEST : '<span class="unknown">?</span>'}</div>`, '');
  const next = last ? 'Done' : 'Next one';
  return sheet(
    `${step}<h1>${isNew ? (chest ? 'New skin!' : 'Secret skin!') : 'Same again'}</h1>`,
    `<div class="found ${skin.rarity}">${tag(skin.rarity)}<p class="lead">${escapeHtml(skin.name)}</p><p>${escapeHtml(skin.text)}</p>
    ${chest ? '' : `<p class="note">${escapeHtml(FEAT_TEXT[skin.id] ?? '')}</p>`}${isNew ? '' : '<p class="had">You already have this skin.</p>'}</div>`,
    buttons(isNew ? [['wear', 'Wear it'], ['nextloot', next]] : [['nextloot', next]]),
  );
}

/** The debrief's button that opens what the mission brought home. */
export function lootButton(prizes: Prize[]): string {
  const chests = prizes.filter((p) => p.from === 'chest').length;
  if (!chests) return 'You earned something';
  return chests === 1 ? 'Open the chest' : `Open ${chests} chests`;
}

