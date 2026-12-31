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
    id: 'helicopter-rebuilt',
    date: '2026-12-31',
    title: 'A new helicopter',
    text: 'The rescue helicopter has been rebuilt from nose to tail, inside and out, and all its skins are repainted to match, now on the tail too. The cabin doors slide open for the winch and for the people who climb in.',
  },
  {
    id: 'open-archipelago',
    date: '2026-12-31',
    title: 'The open archipelago',
    text: 'A large new map with nine isles, three bases and an oil rig, on its own page of the menu. Answer calls from everywhere, earn money and ranks, and spend it on a longer cable, a bigger tank and one more seat.',
  },
  {
    id: 'rescue-calls',
    date: '2026-12-31',
    title: 'Rescue calls',
    text: 'A new mode under More flying: emergencies keep coming in, faster and faster, on land and at sea. The shift lasts until your copter gives out or five calls go unanswered. How many can you save?',
  },
  {
    id: 'take-the-seat',
    date: '2026-12-31',
    title: "Take the pilot's seat",
    text: 'Change camera to look out of the cabin, and lean out of the door when the winch goes down. The view also widens as you speed up, and short film shots open and close each mission; Options turns those off.',
  },
  {
    id: 'light-and-dark',
    date: '2026-12-31',
    title: 'Sunsets, mornings and a searchlight',
    text: 'Levels now have their own time of day, and fires light up what is around them. In the storm and at night your copter has a searchlight that finds people for you: press L, or the left stick on a gamepad.',
  },
  {
    id: 'music-and-sea',
    date: '2026-12-31',
    title: 'Music and the sound of the sea',
    text: 'Every level has its music, and you can hear waves, birds, wind and rain around you. The rotor now sounds different when it works hard or is far away. Music and surroundings each have a volume in Options.',
  },
  {
    id: 'keep-your-progress',
    date: '2026-12-31',
    title: 'Keep your progress safe',
    text: 'In Options you can save your records, medals and skins to a file, and load them on another phone or computer. The game also runs lighter on high graphics, and updates download only what changed.',
  },
  {
    id: 'wild-things',
    date: '2026-12-23',
    title: 'New animals and monsters',
    text: 'Seagulls, whale, cow, marlins, reef fish, squid, alien and Bodzillas have all been modelled again and move much more naturally. No two flights meet the same ones: they come in different colours, some with a hat or sunglasses, and a few are very rare. Keep your eyes open!',
  },
  {
    id: 'everybody-anew',
    date: '2026-12-23',
    title: 'New people to rescue',
    text: 'Everybody has been modelled again: islanders, rig workers and sailors, tall and short, heavy and slight, each with a face of their own. The cable guy, the soldiers and your pilots are new too, and now they really hold on to the cable, the bazooka and the controls.',
  },
  {
    id: 'mechanic-takes-aim',
    date: '2026-12-23',
    title: 'The mechanic gets ready to paint',
    text: 'Pick a skin and the mechanic now turns to the helicopter, swaps his spanner for the spray gun and takes aim before he starts, instead of jumping straight into it. When he is done he puts the gun away again.',
  },
  {
    id: 'new-mechanic',
    date: '2026-12-23',
    title: 'A new mechanic in the workshop',
    text: 'The man who paints your helicopter has been modelled again from head to toe, with real hands, folds in his dungarees and arms and legs that bend. He waves better, too.',
  },
  {
    id: 'steady-hose',
    date: '2026-12-23',
    title: 'A water hose you can aim',
    text: 'While you spray, the helicopter now hovers on the spot and the direction controls only move the jet, as in the original game. The camera moves aside to show the fire, and a ring marks where the water lands, green when it is on target.',
  },
  {
    id: 'submarine-black-screen',
    date: '2026-12-23',
    title: 'No more black screen under the sea',
    text: 'In Submarine cash dash the view could turn black as soon as the submarine left the pad on high graphics. Now you see the reef all the way.',
  },
  {
    id: 'tornado-voice-once',
    date: '2026-12-23',
    title: 'The cable guy calms down',
    text: 'In Tornado of terror he now complains only once, at the start, instead of over and over. In its place you hear the wind of the tornado, louder as you get closer.',
  },
  {
    id: 'bermuda-triangle',
    date: '2026-12-23',
    title: 'Four days in the Bermuda Triangle',
    text: 'A new page of missions in the menu: pluck holiday guests out of a tornado, fight off UFOs with coconuts, face fire-breathing Bodzillas and explore the sea bed in a submarine.',
  },
  {
    id: 'flying-school',
    date: '2026-12-23',
    title: 'Flying school and air lift',
    text: 'Four short lessons teach buoy slalom, precise landings, a swinging load and gliding down with the engine off. Then carry medicine, a generator and a whole bridge section on the cable. You find them under More flying.',
  },
  {
    id: 'daily-challenge',
    date: '2026-12-23',
    title: 'Challenge of the day',
    text: 'Every day one mission is the same for everybody, wind and surprises included. Fly it as often as you like and copy your result to send it to a friend.',
  },
  {
    id: 'mission-surprises',
    date: '2026-12-23',
    title: 'Missions that never go quite the same',
    text: 'The wind can turn, a life raft can break loose, the wreck can sink and the engine can cough, so no two flights are the same. Rescue Control tells you on the radio. You can turn both off in Options.',
  },
  {
    id: 'bonus-goals',
    date: '2026-12-23',
    title: 'Three bonus goals in every mission',
    text: 'Outside the flying school, every mission now has three stars to earn on top of its medal. Some survivors are hurt as well: bring them home in time for extra points.',
  },
  {
    id: 'pro-controls',
    date: '2026-12-23',
    title: 'Pro controls',
    text: 'For those who want the real thing: hold the throttle and the tilt yourself, with nobody levelling the helicopter for you. Turn it on in Options.',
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
