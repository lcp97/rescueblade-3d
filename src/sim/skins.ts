/**
 * The helicopter's skins: what there is, how rare it is, and what a treasure
 * chest gives. Only names and odds here; the paint is in render/liveries.ts,
 * the secret deeds in feats.ts, and what the player owns in ui/save.ts.
 */
export type Rarity = 'standard' | 'common' | 'rare' | 'epic' | 'legendary' | 'secret';

/** The rarities a chest can hold, from the easiest to the hardest to find. */
export const CHEST_RARITIES = ['common', 'rare', 'epic', 'legendary'] as const;
export type ChestRarity = (typeof CHEST_RARITIES)[number];

export interface Skin {
  /** Kept in the players' saves: never change or reuse one. */
  id: string;
  name: string;
  rarity: Rarity;
  text: string;
}

export const DEFAULT_SKIN = 'rescue';

export const SKINS: Skin[] = [
  { id: 'rescue', name: 'Rescue', rarity: 'standard', text: 'The orange and white every survivor hopes to see.' },

  // Rescue and police services from around the world: Italy's first, as in Alessandro's 2D version.
  { id: 'guardiacostiera', name: 'Guardia Costiera', rarity: 'common', text: "The Italian Coast Guard's white, with its broad red band." },
  { id: 'vigilidelfuoco', name: 'Vigili del Fuoco', rarity: 'common', text: 'Red over white: the Italian fire service. Dial 115.' },
  { id: 'carabinieri', name: 'Carabinieri', rarity: 'common', text: 'Dark blue with a white roof and a red line.' },
  { id: 'polizia', name: 'Polizia di Stato', rarity: 'common', text: 'The light blue and white of the Italian State Police.' },
  { id: 'finanza', name: 'Guardia di Finanza', rarity: 'common', text: 'Grey and yellow. Smugglers know it well.' },
  { id: 'forestale', name: 'Corpo Forestale', rarity: 'common', text: 'White and green, from the old Italian forestry corps.' },
  { id: 'rega', name: 'Rega', rarity: 'common', text: 'Red and white with a cross: the Swiss air rescue.' },
  { id: 'hmcoastguard', name: 'HM Coastguard', rarity: 'common', text: 'Red and white, out of the British fog.' },
  { id: 'adac', name: 'ADAC Luftrettung', rarity: 'common', text: "Germany's yellow angel." },
  { id: 'nypd', name: 'NYPD Aviation', rarity: 'common', text: 'Blue and white, over New York City.' },
  { id: 'japan', name: 'Japan Coast Guard', rarity: 'common', text: 'White, with the blue S on its side.' },
  { id: 'canada', name: 'Canadian SAR', rarity: 'common', text: 'Yellow and red. That others may live.' },
  { id: 'lifesaver', name: 'Surf Life Saver', rarity: 'common', text: 'Red and yellow, straight from the Australian beaches.' },

  { id: 'taxi', name: 'Taxi', rarity: 'common', text: 'The meter is running.' },
  { id: 'cow', name: 'Cow', rarity: 'common', text: 'Moo.' },

  { id: 'elisoccorso', name: 'Elisoccorso 118', rarity: 'rare', text: 'The yellow air ambulance of Piedmont.' },
  { id: 'elisoccorsobianco', name: 'Elisoccorso White', rarity: 'rare', text: 'The air ambulance before it, white with a green line.' },
  { id: 'dolphin', name: 'Dolphin', rarity: 'rare', text: 'US Coast Guard red, as in the original game.' },
  { id: 'rafrescue', name: 'RAF Rescue', rarity: 'rare', text: 'The yellow of the old British Sea Kings.' },
  { id: 'dragon67', name: 'Sécurité Civile', rarity: 'rare', text: 'Red and yellow. The French call theirs Dragon.' },
  { id: 'helimer', name: 'Salvamento Marítimo', rarity: 'rare', text: "Spain's sea rescue, callsign Helimer." },
  { id: 'sandstorm', name: 'Sandstorm', rarity: 'rare', text: 'Desert camouflage. Very hard to spot on a beach.' },
  { id: 'tiger', name: 'Tiger', rarity: 'rare', text: 'It purrs at idle.' },
  { id: 'ladybird', name: 'Ladybird', rarity: 'rare', text: 'Seven spots for luck, and then a few more.' },
  { id: 'rally', name: 'Rally', rarity: 'rare', text: 'Checkered flag, start number, no speed limit.' },
  { id: 'duck', name: 'Rubber Duck', rarity: 'rare', text: 'Quack. Floats better than it looks.' },
  { id: 'pizza', name: 'Pizza', rarity: 'rare', text: 'Delivered in thirty minutes, or it is free.' },
  { id: 'cardboard', name: 'Cardboard Box', rarity: 'rare', text: 'The budget ran out. This side up.' },

  { id: 'shark', name: 'Shark', rarity: 'epic', text: 'The survivors swim to it all the same.' },
  { id: 'hotrod', name: 'Hot Rod', rarity: 'epic', text: 'Black, with flames from nose to tail.' },
  { id: 'tricolore', name: 'Tricolore', rarity: 'epic', text: 'Aerobatic team blue, with green, white and red.' },
  { id: 'dazzle', name: 'Dazzle', rarity: 'epic', text: 'Ships wore this so that nobody could tell where they were going.' },
  { id: 'sarang', name: 'Sarang', rarity: 'epic', text: "The peacock of India's helicopter display team." },
  { id: 'stonks', name: 'Stonks', rarity: 'epic', text: 'It only goes up. Mostly.' },
  { id: 'bluescreen', name: 'Blue Screen', rarity: 'epic', text: 'Your helicopter ran into a problem and needs to restart.' },
  { id: 'shiba', name: 'Such Rescue', rarity: 'epic', text: 'Much rotor. Very winch. Wow.' },

  { id: 'neon', name: 'Neon', rarity: 'legendary', text: 'Lines of light that shine in the dark.' },
  { id: 'galaxy', name: 'Galaxy', rarity: 'legendary', text: 'A few thousand stars, and one pilot who made it that far.' },
  { id: 'dragon', name: 'Dragon', rarity: 'legendary', text: 'Emerald scales and a golden belly.' },
  { id: 'missing', name: 'Missing Texture', rarity: 'legendary', text: 'ERROR: skin not found.' },

  { id: 'thunder', name: 'Thunderbolt', rarity: 'secret', text: 'Faster than the storm.' },
  { id: 'seagull', name: 'Seagull', rarity: 'secret', text: 'One of the flock.' },
  { id: 'phantom', name: 'Phantom', rarity: 'secret', text: 'It makes no sound when it lands.' },
  { id: 'orca', name: 'Orca', rarity: 'secret', text: 'A friend of the whale.' },
  { id: 'blackout', name: 'Blackout', rarity: 'secret', text: 'Taken from the other side.' },
  { id: 'gold', name: 'Solid Gold', rarity: 'secret', text: 'Nothing left to prove.' },
];

export function skinById(id: string): Skin | undefined {
  return SKINS.find((s) => s.id === id);
}

/** Chances in 100 for each rarity: the later the level, the better its chests. */
export const CHEST_ODDS: Record<ChestRarity, number>[] = [
  { common: 55, rare: 30, epic: 12, legendary: 3 },
  { common: 42, rare: 34, epic: 18, legendary: 6 },
  { common: 30, rare: 35, epic: 25, legendary: 10 },
];

/** The odds on a level: levels 1 to 3, 4 to 6 and 7 to 9. */
export function chestOdds(level: number): Record<ChestRarity, number> {
  return CHEST_ODDS[Math.min(CHEST_ODDS.length, Math.max(1, Math.ceil(level / 3))) - 1];
}

/**
 * What a chest from this level holds: always a skin, first its rarity and then
 * any one of that rarity. It may well be one the player already has.
 */
export function openChest(level: number, rand: () => number): Skin {
  const odds = chestOdds(level);
  let roll = rand() * CHEST_RARITIES.reduce((sum, r) => sum + odds[r], 0);
  let rarity: ChestRarity = 'common';
  for (const r of CHEST_RARITIES) {
    rarity = r;
    roll -= odds[r];
    if (roll < 0) break;
  }
  const pool = SKINS.filter((s) => s.rarity === rarity);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
