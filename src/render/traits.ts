import type { CreatureName } from './creature';

/** What one animal looks like. Only for show: the simulation knows nothing of it. */
export interface Look {
  /** Which of its painted textures it has. */
  coat: string;
  /** Groups of its model that it shows besides the body. */
  wears: string[];
  /** Its size, 1 being the usual. */
  scale: number;
}

interface Wardrobe {
  /** Coats with their share. The rare ones are a few in a hundred. */
  coats: [name: string, share: number][];
  /** Of each list at most one is worn, each with its own chance (0 .. 1). */
  wears: [name: string, chance: number][][];
  /** The smallest and the largest. */
  scale: [number, number];
}

/** Kinds of fish, and the king of the reef that seldom shows himself. */
export const SHOALS = ['clown', 'tang', 'butterfly', 'silver', 'angel'] as const;
export const KING_CHANCE = 0.15;

export const WARDROBE: Record<CreatureName, Wardrobe> = {
  gull: {
    coats: [['adult', 58], ['dark', 20], ['young', 17], ['rose', 3], ['gold', 2]],
    wears: [[['herring', 0.1], ['captain', 0.02], ['shades', 0.02]]],
    scale: [0.86, 1.12],
  },
  whale: {
    coats: [['blue', 46], ['slate', 29], ['orca', 20], ['white', 5]],
    wears: [[['star', 0.25], ['captain', 0.05]]],
    scale: [1, 1],
  },
  cow: {
    coats: [['holstein', 49], ['jersey', 23], ['red', 23], ['strawberry', 5]],
    wears: [[['bell', 0.5]], [['daisies', 0.1], ['shades', 0.05]]],
    scale: [1, 1],
  },
  marlin: {
    coats: [['blue', 50], ['striped', 28], ['black', 17], ['gold', 5]],
    wears: [[['lure', 0.12]], [['patch', 0.07]]],
    scale: [0.92, 1.08],
  },
  squid: {
    coats: [['crimson', 50], ['violet', 22], ['amber', 18], ['ghost', 5], ['abyss', 5]],
    wears: [[['captain', 0.06]]],
    scale: [1, 1],
  },
  // An arm takes after its squid.
  tentacle: { coats: [['crimson', 1], ['violet', 0], ['amber', 0], ['ghost', 0], ['abyss', 0]], wears: [], scale: [1, 1] },
  alien: {
    coats: [['green', 58], ['grey', 26], ['violet', 12], ['gold', 4]],
    wears: [[['eye3', 0.08]], [['bow', 0.12]]],
    scale: [1, 1],
  },
  // The four of them are told apart by their colours, so those are dealt out, not drawn.
  bodzilla: {
    coats: [['green', 1], ['violet', 1], ['orange', 1], ['teal', 1]],
    wears: [[['lifebuoy', 0.1], ['shades', 0.05]]],
    scale: [1, 1],
  },
  reeffish: { coats: [['plain', 1]], wears: [], scale: [1, 1] },
  starfish: { coats: [['plain', 1]], wears: [[['smile', 0.03], ['sun', 0.17], ['slim', 0.32], ['plump', 0.48]]], scale: [1, 1] },
};

/** Draws a look. `random` gives numbers from 0 to 1, as Math.random does. */
export function pickLook(name: CreatureName, random: () => number = Math.random): Look {
  const { coats, wears, scale } = WARDROBE[name];
  let at = random() * coats.reduce((sum, [, share]) => sum + share, 0);
  const coat = coats.find(([, share]) => (at -= share) < 0) ?? coats[0];
  const worn = wears.flatMap((slot) => {
    let r = random();
    const hit = slot.find(([, chance]) => (r -= chance) < 0);
    return hit ? [hit[0]] : [];
  });
  return { coat: coat[0], wears: worn, scale: scale[0] + (scale[1] - scale[0]) * random() };
}
