/** One published change, told to the player. */
export interface NewsEntry {
  /**
   * Its own name, in small letters and dashes. The game remembers the ids each
   * player has read: never change or reuse one, or it shows as new again.
   */
  id: string;
  /** The day it is published, YYYY-MM-DD. */
  date: string;
  title: string;
  /** One or two plain sentences on what the player will notice. No HTML. */
  text: string;
}

/**
 * What the game tells its players about each release, newest first. Every
 * change a player can notice adds an entry AT THE TOP, in the same pull
 * request. On the next start the game shows whatever is new to that player.
 */
export const CHANGELOG: NewsEntry[] = [
  {
    id: 'new-mechanic',
    date: '2026-12-23',
    title: 'A new mechanic in the workshop',
    text: 'The man who paints your helicopter has been modelled again from head to toe, with real hands, folds in his dungarees and arms and legs that bend. He waves better, too.',
  },
  {
    id: 'sea-lanes',
    date: '2026-12-22',
    title: 'A livelier sea on every level',
    text: 'The wind now draws light and dark lanes on the water all the way to the horizon: gentle on a sunny day, strong in the storm.',
  },
  {
    id: 'level6-city',
    date: '2026-12-22',
    title: 'A real city across the water',
    text: 'On level 6 the towns on the horizon now stand on a solid shore, with their lights mirrored in the water, and the sea is no longer flat all the way out to them.',
  },
  {
    id: 'skins',
    date: '2026-12-22',
    title: 'Skins and a workshop',
    text: 'Bring treasure chests home and open them after the mission: each one holds a skin for your helicopter, from common to legendary. Try them on in the new Workshop. A few skins are secret, and finding out how to earn them is up to you.',
  },
  {
    id: 'whats-new',
    date: '2026-12-22',
    title: "What's new",
    text: "When the game has changed since you last played, it tells you here. The whole list is always in the main menu, under What's new.",
  },
  {
    id: 'gale',
    date: '2026-12-22',
    title: 'A gale at the end of the map',
    text: 'The strong wind that turns you back now blows in gusts you can see, hear and feel, and the copter rocks and bucks in them.',
  },
  {
    id: 'horizons',
    date: '2026-12-22',
    title: 'A horizon for every level',
    text: 'Distant coasts, ice mountains, volcanoes and banks of cloud, different on every level.',
  },
  {
    id: 'smoother',
    date: '2026-12-22',
    title: 'Smoother flying',
    text: 'Faster at every graphics quality, with smooth motion on 120 and 144 Hz screens. The resolution adapts to hold 60 frames per second; you can turn that off in Options.',
  },
  {
    id: 'new-hud',
    date: '2026-12-22',
    title: 'New HUD and menus',
    text: 'Clearer gauges, a pointer to the next goal and a picture of every level. The briefing now lists the medal targets.',
  },
  {
    id: 'particles',
    date: '2026-12-22',
    title: 'Fire, smoke, storms and explosions',
    text: 'Every effect is new: living flames, forked lightning, rain, splashes and lava. Snow falls on level 7 and ash on level 9.',
  },
  {
    id: 'textures',
    date: '2026-12-22',
    title: 'Hand-painted surfaces',
    text: 'Grass, sand, rock, wood, steel, sea and sky all have painted textures.',
  },
  {
    id: 'models',
    date: '2026-12-22',
    title: 'New 3D models',
    text: 'The helicopter, the people, the buildings and the scenery are rebuilt with far more detail.',
  },
  {
    id: 'shore',
    date: '2026-12-20',
    title: 'A better sea',
    text: 'Clear, calm shallows, surf on the beach and water that deepens in colour away from the shore.',
  },
  {
    id: 'collisions',
    date: '2026-12-20',
    title: 'Solid trees, rocks and walls',
    text: 'The whole copter now collides with the scenery, rotor included, and it tilts when it lands on a slope. The camera keeps it in view.',
  },
  {
    id: 'medal-balance',
    date: '2026-12-20',
    title: 'Fairer medals',
    text: 'The time and damage targets are balanced again on all nine levels.',
  },
  {
    id: 'levels-7-9',
    date: '2026-12-20',
    title: 'Levels 7, 8 and 9',
    text: 'Snow fields, Warheads and The volcano: all nine original levels can now be played.',
  },
  {
    id: 'levels-3-6',
    date: '2026-12-19',
    title: 'Levels 3 to 6',
    text: 'Fire fighting, Oil rig, Storm rescue and Fuel rods. An option unlocks every level at once.',
  },
  {
    id: 'install',
    date: '2026-12-19',
    title: 'Install it on your phone',
    text: 'Add the game to your home screen to play it full screen, even offline.',
  },
  {
    id: 'damage-medals',
    date: '2026-12-16',
    title: 'Medals, autorotation and explosions',
    text: 'Bronze, silver and gold on every level, damage you can see, a siren when it gets critical, and a chance to glide down when the tank runs dry.',
  },
  {
    id: 'level-2-touch',
    date: '2026-12-15',
    title: 'Level 2, touch controls and free flight',
    text: 'The cable guy joins the missions. Records, options and keys you can change arrive too.',
  },
  {
    id: 'wind-survivors',
    date: '2026-12-14',
    title: 'Wind, survivors and seagulls',
    text: 'Loads on the cable pull the copter, the wind pushes it, and survivors wait to be brought home.',
  },
  {
    id: 'first-flight',
    date: '2026-12-13',
    title: 'First flight',
    text: 'RescueBlade takes off in 3D with level 1, Helipads and bell buoys, and the rescue winch.',
  },
];

/**
 * What to tell a player at the start. `seen` holds the ids they have read, or
 * is null when the game has never kept track for them: then someone who has
 * played before gets the latest day's news, and a newcomer none.
 */
export function unseenNews(seen: string[] | null, playedBefore: boolean, all: NewsEntry[] = CHANGELOG): NewsEntry[] {
  if (seen) return all.filter((e) => !seen.includes(e.id));
  return playedBefore ? all.filter((e) => e.date === all[0].date) : [];
}

/** "22 December 2026" */
export function newsDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
