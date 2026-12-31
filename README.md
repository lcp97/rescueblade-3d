<p align="center"><img src="docs/banner.jpg" alt="RescueBlade 3D" width="100%"></p>

# rescueblade-3d
Experimental 3D remake of RescueBlade.

This project is fully vibecoded by [@lcp97](https://github.com/lcp97).

**Play it in the browser:** https://lcp97.github.io/rescueblade-3d/ (keyboard, gamepad, or on-screen sticks on phones and tablets; add `?touch=1` to force them).

**Install it on a phone:** open the link above, then on Android choose *Install app* (or *Add to Home screen*) from Chrome's menu; on iPhone or iPad tap Share in Safari, then *Add to Home Screen*. The installed game opens full screen and works offline. On iPhone, turn the phone sideways yourself: iOS does not let web apps lock the orientation or vibrate.

## What is in the game

RescueBlade rebuilt as a free-flight 3D game in a cartoon style. Eight of the nine original levels are playable, each built from its original map, mission rules and score, plus the four days of its sequel *Bermuda Triangle*, an endless shift of rescue calls, an open archipelago with a career, an air lift, a flying school, a challenge of the day and a free flight mode.

| # | Level | Mission |
| --- | --- | --- |
| 1 | Helipads and bell buoys | Touch down on every helipad and ring every bell buoy |
| 2 | The cable guy | Winch up the treasure, two fuel cans and a toolbox, starting with 50% damage |
| 3 | Fire fighting | Put out five burning palm trees with the water hose |
| 4 | Oil rig | Rescue the seven rig workers from life rafts and the yellow helicopter's rope ladder |
| 5 | Storm rescue | Rescue twelve survivors from a shipwreck, rafts and a rope ladder in a storm |
| 6 | Fuel rods | Save eight workers at a burning power plant, pull out and cool three fuel rods |
| 7 | Snow fields | Dig out three researchers, stand up two radio masts and smother four fires with a snowball |
| 8 | Warheads | Rescue six sailors and lower three nuclear warheads into the ship's hold, away from the black helicopter |
| 9 | The volcano | Chase the black helicopter until it drops the cable guy, dodging its homing missiles |

| Archipelago | Mission |
| --- | --- |
| Open archipelago | Answer calls all over nine isles, earn your pay, climb the ranks and have the copter improved |

| Bermuda Triangle | Mission |
| --- | --- |
| Day 1, Tornado of terror | Pluck eight holiday guests out of a tornado |
| Day 2, Alien abductathon | Free six guests from the mother ships, put out three fires and abduct the alien |
| Day 3, Monster movie mayhem | Put out two burning ships and save ten people from a giant squid and four Bodzillas |
| Day 4, Submarine cash dash | Photograph the five lost bombers of Flight 19 and bring up five treasures, by submarine |

| More flying | Mission |
| --- | --- |
| Daily challenge | One of the nine levels, the same for everybody that day |
| Rescue calls | Answer one emergency after another, ever faster, until the copter gives out or five calls are missed |
| Special delivery | Carry medicine, a crate, a generator and a bridge section to their marks |
| Lessons 1 to 4 | Buoy slalom, spot landing, swinging load, engine off |

### Levels

- **Level 1, "Helipads and bell buoys".** The original 34-tile level strip is wrapped into an island: every tile becomes a stretch of coastline, sea tiles become bays, and the base helipad sits on the strip's middle tile as in the original. Mission as in `Mission.ls`: touch down on every helipad and ring each bell buoy (all three buoys are required, since chests, gulls and survivors also give points here), 500 points needed, time bonus from 2200. Bell buoys rock under the rotor wash and ring past 20°, as in `Bell Buoy.ls`. Level 1 has no survivors in the original, so the remake adds a few extras that are not part of the mission: test props around the base for the winch (two treasure chests worth 1234 points each, a fuel can that refills the tank, a toolbox that repairs the copter and a chest floating off the pier), and three bonus survivors far from the base, on a beach, on a hilltop and on a life raft (shown in white on the mini-map).
- **Level 2, "The cable guy".** From the original map: winch up a treasure chest, two fuel cans floating at sea and a toolbox, starting with 50% damage as in `Mission.ls`, then land at the base.
- **Level 3, "Fire fighting".** From the original map: five palm trees burn where the map has them (`Flames.ls` on scenery 7). Hold the winch key for half a second to spray from the hose under the copter (`WaterNozzle.ls`: the cable winds up, a drop leaves every 3 ticks and falls with the original gravity and drag); while it sprays the copter hovers on the spot, as in `Copter.ls`, and the stick only swings the jet towards where it pushes. The chase camera moves over the copter's shoulder, and a ring marks where the water lands, green when it reaches a fire. A splash near a fire knocks it down, it springs back, and it goes out below 40 px or after 50 hits (500 points). Flying near a fire fans it and burns the copter, 1% per tick. The mission ends with the last fire out.
- **Level 4, "Oil rig".** From the original map and score: the rig crew escaped on three life rafts (two, three and two workers, at their original strip positions), and one more hangs from a rope ladder under a yellow helicopter that laps the island (`YellowCopter.ls`: touching it is 100% damage at once, and it spins down into the sea). Seven workers must reach Rescue Control, as in `Mission.ls`; the cabin holds four, so it takes at least two trips. The rig itself (`OilRig.ls` only scrolls it in the background) stands far out at sea behind the rafts, with a derrick, crane, flare and a deck you can land on.
- **Level 5, "Storm rescue".** From the original map and score: a storm (`Lightning.ls` flashes, rain, dark sky) and a long swell (`SeaSwell.ls`, 15 px) that lifts the sea, rafts, buoys and floating fuel cans. A ship has run aground out at sea with seven survivors on deck (`ShipWreck.ls`): it rocks, and every few seconds a wave crashes along its side, pushing down and tipping a copter that hovers too low (the "crumpus"). Two rafts carry five more and the yellow helicopter's rope ladder one; twelve must reach Rescue Control, as in `Mission.ls`.
- **Level 6, "Fuel rods".** From the original map and score: a power plant at night under a red moon, with eight cooling towers, two reactors and the fuel rod test lab where the map has them. Eight workers wait on the roofs and at the foot of the buildings, seven fires burn (`Flames.ls`), four transformers arc at the cable guy or the copter when he comes within 120 px (`Transformer.ls`, 0.5% a tick) and two steam valves scald him (`SteamValve.ls`, 2% a tick) until a splash from the hose knocks them shut for 70 ticks. Hook each of the three fuel rods with the cable guy and climb to pull it 65 px out of its pod, then spray it until it stops glowing (`FuelRod.ls`, 500 points). As in `Mission.ls`, seven fires out or rods cooled are needed; the original has no helipad and ends with all eight workers in the cabin, so the remake adds the base pad where the HQ sprite stands and asks for the eight workers at Rescue Control.
- **Level 7, "Snow fields".** From the original map and score: a snowy island with research cabins, a transformer, three weather balloons drifting past and no hostile traffic. Three researchers are buried in lumps of snow: hover the cable guy over one to blow the lump away (`SnowSurvivor.ls`, 0.25 px a tick down to 6), then hook them and pull up for 40 ticks to break them free of the ice. Two radio masts lean over (`CommTower.ls`): hook the mast 100 px up and pull from the far side, above the hook, to stand it up (500 points). Four fires burn and there is no hose: push the SnowBall with the rotor wash (`SnowBall.ls`), it grows as it rolls and smothers a fire like a splash every 4 ticks, shrinking as it melts. As in `Mission.ls`, the mission ends at nine: three researchers aboard, two masts up and four fires out. The original has no helipad, so the remake adds a base where the HQ sprite stands.
- **Level 8, "Warheads".** From the original map and score: open sea to the horizon in the Arctic, with the decontamination ship DECON 01 as the base (`ShipGreenPace.ls`). A surfaced submarine carries three sailors and three nuclear warheads, and three more sailors drift on a life raft. Hook a warhead and climb for 40 ticks to unscrew it (`WarHead.ls`); it then hangs on the cable, which cannot be wound in, until you lower it into the ship's hold (500 points). The black helicopter (`BlackCopter.ls`) shadows the cable guy and lowers its claw onto a carried warhead; if it gets one it flies off, and the cable guy can snatch it back after a second. Three icebergs carry soldiers (`IceBerg.ls`, `BergEnemy.ls`): hover over one and the rotor wash tilts it until they slide into the sea, before the gunner's homing missiles hit (`Missile.ls`, 19% damage). Touch the whale's spout and it rolls over and slaps the cable guy away (`Whale.ls`, 500 points). As in `Mission.ls`, the mission ends with the six sailors landed and the three warheads in the hold.
- **Level 9, "The volcano".** From the original map and score: a volcanic island under a red sky, with a smoking crater, a lava pool that burns a copter flying too low over it, and lightning flashes (`VolcanoLightning.ls`). The black helicopter has the cable guy in its claw (`VolcanoCopter.ls`). It fires a homing missile only while you chase it fast, the first after 80 ticks and then every 50 to 100 (`VolcanoMissile.ls`, 34% damage per hit). After ten missiles it gives up, flees low over the island and drops the cable guy, who lands and jumps for joy (`VolcanoGuy.ls`). There is no winch in this level. As in `Mission.ls`, the mission ends when the cable guy is free.
- **Bermuda Triangle, day 1.** The tornado crosses the island and carries guests, cows and beach furniture round with it (`src/sim/missions/tornado.ts`). Fly round with the wind until a guest hangs still beside the copter, then winch.
- **Bermuda Triangle, day 2.** Two mother ships hold guests in their beams (`MotherShip.ls`) and a small UFO hunts the copter (`UFO.ls`, `UFOGun.ls`). Sacks of coconuts take the place of the water in the hose: seven hits crack the dome, and the cable guy can abduct the alien (`Gray.ls`).
- **Bermuda Triangle, day 3.** A liner and a catamaran burn, a squid holds five swimmers (`Squid.ls`, `SquidArm.ls`: hook one and pull until the arm lets go) and Bodzillas breathe fire (`Bodzilla.ls`, `FireBall.ls`) until water in the mouth or coconuts send them under.
- **Bermuda Triangle, day 4.** Under the sea, in a submarine (`Submarine.ls`): hold the winch key near a plane to take its picture, with twelve shots on the film (`Camera.ls`, `Avenger.ls`), and mind the marlins (`BlueMarlin.ls`).
- **Rescue calls** (remake, `src/sim/missions/calls.ts`). An endless shift on the level 1 island: people on land and at sea, injured ones, groups and fires call in at random, first every 30 seconds and in the end every 11, and each waits a little less than the one before. Bringing people home mends the copter a little. The shift ends with the copter or with the fifth missed call; eight calls answered are worth silver and sixteen gold.
- **Open archipelago** (remake, `src/sim/missions/duty.ts`). One large map, about 2.5 km across, with nine isles (green, snow, volcano, industrial), an oil rig, three bases and a fuel pad on every other isle. Calls come in from everywhere, up to five at a time, each with a clock and a reward that shrinks while they wait; survivors may be landed at any of the bases. The pointer names the place to go to, or the nearest pad once the tank only just reaches it, and the pause page shows the whole map. The pilot ends the shift from there; five missed calls end it too.
  - Career (`src/sim/career.ts`): pay goes into the bank call by call, and calls answered raise the rank, from Cadet to Legend of the isles, each worth 10% more pay. A wreck costs half of what that shift earned.
  - Upgrades: a longer cable (three steps), a bigger tank (three steps) and a fifth seat for survivors. They are bought on the Archipelago page of the menu or after a shift, and only count here: the other missions, their medals and their records are flown with the standard copter.
- **Special delivery** (remake). Loads too big for the cabin hang on the cable, swing, pull, and break when dropped too hard; another one then waits where the first came from.
- **Flying school** (remake). Four short lessons, with medals for time or for distance from the mark.
- **Free flight.** The level 1 island with no goals, no clock and no fuel use.

Every mission fails on 100% damage or when the copter is stranded on the ground with an empty tank.

### Flying

- Flight at a fixed 30 ticks per second with the per-tick coefficients of `Copter.ls` (tilt 1.2° per tick up to 30°, damping 0.95, fuel use, hard landings, sea and shore damage, refuelling on helipads), extended from one horizontal axis to two.
- Remake physics: what hangs on the cable pulls the copter (a chest or a survivor makes it sink and sway), ground effect cushions hovering and touchdowns, and a breeze with gusts slowly turns (windsock on the base pad, wind arrow in the HUD).
- Translational lift: past about 1.5 px per tick of forward speed the rotor bites clean air, so the copter climbs better and burns less fuel ("Translational lift" in the HUD); hovering high above the ground, out of ground effect, sinks slowly and costs a little more fuel.
- Pro controls (off by default, in Options): climb and descend move a throttle that stays where you leave it, and the copter keeps the tilt you give it instead of levelling itself. Records flown that way carry a Pro mark.
- Autorotation: when the tank runs dry the engine stops but the rotor keeps turning in the airflow. The copter glides down (gliding forward sinks slower), the HUD shows the rotor speed, and holding climb just before touchdown flares the landing by trading the rotor's spin for lift. Land on a helipad to refuel and carry on; stranded on the ground with an empty tank, the mission fails.
- Landing aids: the skids' suspension compresses on touchdown, and a descent meter with a green, a yellow and a red band shows how hard the touchdown would be: yellow is close to the hard-landing limit, red is past it ("Too fast").
- Strong wind at the end of the map (`src/sim/gale.ts`, `src/render/gale.ts`): it blows back towards the island in gusts, on average as hard as a steady wind, so it turns the copter back at the same place. The copter leans, rocks and bucks in each gust and the winch man swings on his cable; drawn lines of wind rush past and curl over, spray and foam are torn off the sea, leaves, snow or ash fly by, the rain slants, the wind howls and the gamepad shakes. The wind gauge shows it.
- Rotor wash: rings of spray and foam on the water, clouds of sand, snow or ash off the ground and blades of grass thrown up, a rippling ring of flattened grass under a low copter, palms, trees, bushes, grass and umbrellas bending away from the rotor and swaying in the wind.
- A copter with a shape: the hull, the tail boom and the rotor disc collide with tree trunks, rocks, umbrella poles, buildings, rigs, ships and hillsides. Bumps bounce the copter back and cost damage by the closing speed; the rotor hitting something hard is a strike ("Rotor strike!", 6%); cutting into a tree crown showers leaves and slows the copter. Roofs, decks and pads are landing spots only from above: from the side they are walls.
- Landing on slopes: the skids touch the ground at their ends and middles, so the copter sits tilted on a slope. Past 24° it slides downhill; set down across a slope steeper than 32° (or 38° nose up or down) and it tips over.

### Winch, survivors and pickups

- The rescue winch from the original (`CableGuy.ls` and `Pickups.ls`): tap F to lower the winch man on a 100 px cable, tap again to wind him in. He swings like a pendulum, lands on the ground, floats on the sea and hooks what he touches with at least half the cable out.
- Survivors (`Survivor.ls`): hold the winch man on one for a moment and he grabs on (500 points once wound in); land at the base and they climb out one at a time, every 16 ticks as in the original, and walk to Rescue Control (1000 points each).
- Survivors run to the copter: land within about 170 px of waiting survivors and they run aboard by themselves (500 points each), as many as there are free seats, walking around trunks, rocks and buildings. Survivors on a raft still need the winch.
- Cabin with four seats: survivors on the cable and aboard count against it ("Cabin x/4" in the objectives); with a full cabin the winch man cannot grab anyone until you unload at the base.
- Seagulls as in `SeaGull.ls`: fly into one and it is killed (a burst of feathers, the original hit-gull sound, it drops out of the sky for the rest of the attempt) and the copter takes 20% damage and loses its speed. The winch man can catch a live gull instead, worth 1000 points once wound in.

### Skins and treasure chests

<p align="center"><img src="docs/workshop.jpg" alt="The workshop: a mechanic next to the helicopter in Carabinieri colours" width="80%"></p>

- The helicopter has 47 skins: liveries of rescue, police and fire services from around the world, and plenty that no service would ever approve. They only change the paint, never the flight.
- Every treasure chest wound in on a mission is opened after it, once the mission is complete, and holds one skin: common, rare, epic or legendary, with better odds on later levels (`CHEST_ODDS` in `src/sim/skins.ts`). A chest can hold a skin you already have, and says so. Levels whose original map has no chest get one, far from the base, and the volcano gives one for finishing.
- Some skins are secret and are not in the chests. The game does not say how to earn them, and neither does this page.
- The Workshop, in the main menu, is a 3D hangar where a mechanic sprays the helicopter with the skin you pick. Drag to turn it round. "Unlock all skins" is there only while the game is being made: it lets you wear everything without marking it as found.

### Bonus goals, surprises and radio

- Every mission outside the flying school has three bonus goals on top of its medal, kept as stars in the menu (`src/sim/bonus.ts`).
- Surprises: on most flights one or two things go wrong halfway, drawn at random: the wind turns and freshens, a life raft breaks loose, the wreck sinks and leaves its people afloat, the engine coughs. None can make a mission impossible, and Options turns them off (`src/sim/surprises.ts`).
- Injured survivors: on some levels up to three of them are hurt, marked with a cross and a countdown. Home in time they are worth up to 2000 points more; once they faint they can still be saved, but take longer to strap in (`src/sim/injured.ts`).
- Radio: Rescue Control calls with the mission, the surprises and the way home, one line at a time (`src/sim/radio.ts`). Options turns it off.
- Challenge of the day: the date draws one of the nine levels, its wind, its injured and its surprises, so everybody flies the same mission. The best result of the day is kept apart from the level records, and can be copied as a line of text for a chat. There is no server (`src/sim/daily.ts`).

### Damage

- Visible damage: soot and dents appear on the hull as damage grows, the windscreen cracks past 45%, grey smoke trails from 40% and thick black smoke from 70% (as in `Smoke.ls`), and the tail fin rattles past 60%.
- Critical damage: from 80% a cockpit siren whoops until the copter is repaired or lost, and thick black smoke and flames pour out of the exhausts.
- Destruction: at 100% damage the copter blows up with a flash, a fireball and a shock wave. The hull breaks behind the cabin, the four blades, the tail rotor and the skids fly off with burning debris, and the cabin burns where it lands, with a scorch mark and a column of smoke (the explosion is the original missile blast, `Missile.ls`, and the crackle is the original flames sound). Wrecked in the sea, the turning blades snap on the water and the copter rolls over and sinks in a stream of bubbles. The camera circles the wreck, and the failure panel waits two seconds and sits low on the screen so the wreck stays in view.
- Knocks are felt: hits, gulls and buoy bumps shake the camera and throw sparks, and rumble the gamepad (or vibrate a phone). Both can be turned off in Options.

### Look and sound

- Detailed, soft cartoon models, built in code or sculpted in Blender, with rounded edges, painted colours, contact shade baked into corners and undersides, glossy paint and glass, glowing lamps and ink outlines:
  - a rescue helicopter sculpted in Blender: panels, rivets and louvres in relief, a shrouded tail rotor, cabin doors that slide open for the winch and for whoever climbs in, seats, stretcher and first-aid kit behind them, a cockpit with lit screens and two pilots, hoist, floats and a livery with lettering;
  - thirty people sculpted in Blender, each with a face, a weight, a height and clothes of their own: thirteen islanders, seven rig workers and six sailors, enough that nobody appears twice in a level, the winch man, the soldiers, the pilots and the mechanic;
  - ten kinds of animals and monsters sculpted in Blender (seagulls, whale, cow, marlins, reef fish, starfish, giant squid, alien, Bodzillas), each drawn by lot: several coats, things to wear and a few rare looks;
  - palms with real fronds, leafy trees, flowering bushes, mossy rocks, billowing clouds;
  - Rescue Control, the lighthouse, helipads, pier, boats and buoys; the oil rig, the shipwreck, the power plant, the snow cabins and radio masts, the DECON ship, submarine and icebergs; and the smaller props to fetch.
- Terrain with sand, wet sand, grass, dirt and rock blended by slope and noise, dirt footpaths from the base to the buildings and the pier, and beach decor (shells, starfish, driftwood, pebbles).
- Every surface has a hand-painted look: grass, rippled sand, rock, dirt paths, snow and cracked lava on the ground, and planks, bark, bricks, concrete, steel plates with rivets and rust, corrugated walls, cloth, leaves and ice on the models, with a relief that catches the light. High clouds are painted on the sky.
- The sea knows how deep it is (the seabed is baked into a texture when the level loads): the waves and the swell die down in the shallows, the water turns turquoise and clear over the sand, laps slowly up and down the beach and draws its own broken surf at the shore and round rocks and pier piles. The mesh is fine round the coast and coarser towards the horizon. Ripples, light dancing on the sandy bottom and a lace of foam are painted on top. The wind draws lanes of light and dark on it all the way to the horizon, stronger or gentler with the level's weather (`lanes` in `sky.ts`).
- The sea runs on to a clean horizon, with distant coasts in the haze and banks of cloud over them, different on every level: green islands, a squally cape, lit-up port towns mirrored in the water under a red moon, ice mountains, smouldering volcanoes. It is all painted on the sky (`sky.ts`, from outlines worked out in `horizon.ts`), so it never gets closer; the sea turns into the colour painted there before its mesh ends. The wind at the end of the map still turns the copter back.
- Scenery is placed with a footprint per model, so palms, rocks and beach umbrellas never overlap each other, the helipads, the buildings or the pier.
- Light beams and floating markers over the goals still to do (the base once it is the last goal), fading out as you get close.
- The camera never hides the copter: a hill, building or rock between them pulls the camera in, and foliage in between (or right in front of the lens) fades out with a dither.
- Particle effects: billowing smoke lit by the sun, the sky and the fire below it, living flames that sway, split and tear off at the top, embers, steam, splashes, foam and ripples, dust, sparks and fireballs. Forked lightning strikes from the clouds down to the sea, with a farther bolt in view; rain hangs in the air as you fly through it and bursts on the ground and the sea; light snow falls on level 7 and ash on level 9, where the lava churns under a drifting crust and throws up fountains.
- Light by the hour (`daylight.ts`): morning, day, afternoon, sunset, a low winter sun and an overcast sky, each with its own sun, sky and shadows. Fires light up what is around them on medium and high quality.
- A searchlight in the storm, at night and at the volcano (`searchlight.ts`): it turns to the nearest person waiting, or lights the way ahead.
- Four cameras: chase, the pilot's seat, high and the classic side view. From the seat, the view leans out of the door while the winch is out, with a ring that turns green when the winch man is over somebody. The view widens with speed, and short shots open the briefing and close the mission (Options turns them off).
- Shadows of the scenery are thrown by its simple shapes, in big merged pieces the camera never draws (`merge.ts`), which saves about a quarter of the triangles on high quality.
- High quality adds ambient occlusion (contact shading), a soft glow on the brightest lights, a light colour grade and cascaded shadow maps, so scenery keeps its shadows all the way to the fog. Add `?fx=0` to the address to turn these off.
- The original sounds (engine, bell, splash, refuel, warnings, mission jingles), restored, with a rotor that follows its effort and its distance.
- Music for every level and the menu, and surroundings that follow the place: sea, birds, wind, rain and more (`src/ui/soundscape.ts`). Each has its own volume in Options. A piece of music is downloaded when it is first played, then kept for offline.

### Menus, HUD and options

- Main menu in four pages, RescueBlade, Archipelago (the career and its upgrades), Bermuda Triangle and More flying. The first has the nine levels of the original (levels 1 to 8 playable so far) and the original lock-out: levels 4 to 6 open once 1 to 3 are complete, and 7 to 9 once 4 to 6 are, counting only levels already built. An option in Options unlocks every level.
- Best score per level and the total; briefing with Take off / Back; a debrief after each completed mission with time, damage taken, survivors, chests and gulls against the level's records.
- Medals per level: bronze for finishing, silver and gold for beating the level's time and damage targets. The debrief shows the medal and the targets for the next one, and the menu shows the best medal for each level. The targets are balanced against a par time per level (`src/sim/__tests__/medals.test.ts`): the copter flies a nearest-first route through the objectives in the sim, plus a fixed time per task, and gold is about 1.8 times par and silver about 3 times. Gold allows 10% damage, or 15-34% where the level deals damage you can hardly avoid (fires, storm, missiles).
- Options: volume, engine, music and surroundings volume, radio calls, Pro controls, surprises, wind strength (0 is the calm of the original), gamepad stick sensitivity and climb inversion, graphics quality (auto by default: it starts from a guess for the device and steps down by itself if the game runs slowly), lowering the resolution when needed to hold 60 frames per second (on by default), vibration, camera shake, film shots, first-flight tips, unlock all levels. Every keyboard action can be remapped (two keys each).
- Save file: Options writes records, medals, stars, skins and the career to a file and reads it back, on this device or another. Loading only adds: the better result of the two stays, and the career that got further. Options themselves are not in it.
- What's new: when changes were published since the player's last visit, the game lists them before the main menu. The whole list is in the menu.
- First-flight tips at the bottom of the screen, each shown until you have done what it says.
- HUD with rolling score, objectives with an icon each, fuel and damage gauges that turn red and flash, a pointer to the next goal with its distance, and a mini-map with the wind on its rim. On phones it is laid out around the thumbs, clear of the notch; held upright, the objectives shrink to icons and counts, and the pause page spells them out.
- The look comes from the logo and Coast Guard paint: navy pages edged with a slanted orange, white and light blue stripe, set in Barlow and Barlow Condensed. The main menu shows a picture of every level, taken from the game. Menus work with mouse, touch, arrow keys and gamepad: the focus moves to the nearest item in the direction pressed.

## Controls

| Keyboard | Action |
| --- | --- |
| W / S | fly forward / back |
| A / D | slide left / right |
| ← → or Q / E | turn |
| ↑ ↓ or Space / Shift | climb / descend |
| B | brake |
| F | winch: tap to lower the cable, tap again to wind it in; hold to hover and spray water on the levels with a hose (3 and 6), aiming with W A S D |
| C | change camera (chase, pilot's seat, high, classic side view) |
| L | searchlight on / off (storm, night and volcano) |
| P or Esc | pause (R to restart from the pause menu); the game also pauses, sounds included, when the window loses focus |
| H or F1 | show the controls (pauses) |
| R twice | restart the level during a flight; R or Enter retries at once after a failure |
| M | sound on / off |

All keys can be changed from Controls in the main menu or the pause panel.

Touch screens: the left stick flies, the right stick turns and climbs, with buttons for the winch, brake, camera and pause.

Gamepad (standard mapping): left stick flies, right stick turns and climbs, triggers climb and descend, B brakes, X works the winch, pressing the left stick turns the searchlight on and off, A starts.

## Development

Needs Node 20 or newer.

```sh
npm install
npm run dev        # local server with hot reload
npm test           # simulation, merging and saved-data tests (Vitest)
npm run build      # production build in dist/
```

Every push to `main` is built, tested and published to GitHub Pages by `.github/workflows/ci.yml`.

### Telling the players what changed

Every pull request that changes something a player can notice adds an entry at the top of `CHANGELOG` in `src/ui/changelog.ts`: a unique `id`, the `date` it is published, a short `title` and one or two plain sentences. At the next start the game shows each player the entries they have not read yet (the ids they have read are kept in the browser). Newcomers are not shown any.

## Layout

- Installable web app: `public/manifest.webmanifest`, icons in `public/icons/` (made by `scripts/make-icons.py` with Pillow), iOS meta tags in `index.html`. `vite build` also writes `sw.js`, a service worker that stores every built and public file, except the music, with a fingerprint of each: a deploy downloads only the files that changed and copies the rest from the old cache (`scripts/service-worker.ts`, registered by `src/pwa.ts` in production only).

- `src/sim/`: pure game state, no Three.js and no DOM. `constants.ts` holds the numbers from the Lingo scripts, `island.ts` turns a level strip into terrain, `copter.ts` is the flight model, `collide.ts` the scenery solids and the copter's shape against them, `winch.ts` the winch and what it can grab, `game.ts` the mission rules, wind, gulls and survivors, `missions.ts` and `missions/` the levels beyond the first nine, each with a script (`script.ts`), `skins.ts` the skins and what the chests hold, `feats.ts` how the secret ones are earned (spoilers). Tested in `src/sim/__tests__/`.
- `src/audio/`: `audio.ts` plays the sounds, `music.ts` the music of each level and `ambience.ts` the surroundings. `scripts/make-sounds.py` and `scripts/make-ambience.py` make the files.
- `src/render/`: Three.js scene. Toon materials with outlines, most models built in code (`copter.ts` the helicopter: `airframe.ts` loads its shapes, modelled in Blender, `skin.ts` is the sheet its paint goes on and `liveries.ts` the paint of each skin, `figure.ts` the people modelled in Blender: loading them, and putting their hands on a cable or a grip; `people.ts` who appears where, and the simpler people in code who stand in until the files are there; `creature.ts` loads the animals and monsters modelled in Blender, `traits.ts` says what they may look like and how rare it is, `animals.ts` moves them; `models/` everything else by subject: `nature`, `coast`, `base`, `props`, `industry`, `snow`, `arctic`, `workshop`), animated sea, chase camera, `post.ts` the high-quality post-processing and cascaded shadows, `governor.ts` the resolution that adapts to the frame rate. `kit.ts` is the modelling kit they share (lofts, lathes, tubes, rounded boxes, blobs, painting, baked shade) `toon.ts` the material, `surfaces.ts` the painted textures of the models and `ground.ts` those of the terrain. `particles.ts` draws every particle of the game in one call, `effects.ts` says what each effect is made of, `bolt.ts` draws lightning and arcs and `weather.ts` rain, snow and ash. `missions/` draws what belongs to the scripted missions (tornado, UFOs, Bodzillas, squid, sea bed, loads, gates). `garage.ts` is the workshop, a scene of its own, and `spray.ts` its paint: the mist and the soft edge of the new coat. `sky.ts` paints the sky and the horizon of each level. `merge.ts` keeps the drawing cheap: see Performance below.
- `scripts/make-people.py`: makes the files of the people in `public/models/` (skinned mesh with skeleton, colour and relief texture) with Blender as a Python module; no Blender application is needed. In `scripts/blender/`, `cast.py` lists who there is, `person.py` is the body, face and hands they share, `build.py` makes one heavy, tall or long-faced and the next slight, and `wardrobe.py` holds the hair, hats and clothes. For somebody new: an entry in `cast.py`, the name in `src/render/figure.ts`, and `make-people.py <name>`. The game does not need the script to build.
- `scripts/make-copter.py`: the same for the helicopter: one file with its shapes, one image with the relief of its panels and one with its contact shade (half a minute; `--draft` is quicker). In `scripts/blender/copter/`, `shape.py` holds the fuselage, the cowling, the tail fin and the outlines of windows and doors, `fittings.py` everything screwed on and inside, `relief.py` the seams and rivets, and `shell.py` cuts the skin. It carries no colours: `copter.ts` paints it. Move a window, and the paint of the skins that go round it wants a look: `make-skin-shots.mjs` takes their pictures.
- `scripts/make-creatures.py`: the same for the animals and monsters: one file per creature with its skeleton and all it can wear, one texture per coat. The sculpts are in `scripts/blender/creatures/`. For a new coat: a line in the creature's `COATS`, its share in `src/render/traits.ts`, and `make-creatures.py <name>`.
- `src/ui/`: HTML HUD, menus and mini-map (markup in `index.html` and `hud.ts`, look in `src/style.css`, icons in `icons.ts`). The level pictures in `public/shots/` are taken by `scripts/make-level-shots.mjs` (needs Playwright and Pillow), and those of the skins in `public/skins/` by `scripts/make-skin-shots.mjs`.
- `src/audio/`, `src/input/`: Web Audio and keyboard/gamepad input.
- `src/sim/level.ts`: the level definitions, with each level's original map text, mission, score positions and medal targets.
- `public/sounds/`, `public/levels/`: sounds and the Level 1 map file taken from the original game via [rescueblade-recomp](https://github.com/lcp97/rescueblade-recomp).

## Performance

The models are detailed and built from many small parts, so the renderer works to keep the cost down:

- Parts that never move against each other are merged when a model is built (`mergeRigid` in `src/render/merge.ts`), with their toon colours baked into vertex colours. The helicopter, the people, the buildings, the boats and the props are a few meshes each instead of dozens.
- Vegetation, rocks and beach clutter are merged per map cell, and the terrain and the sea are cut into tiles, so what is behind the camera or outside the shadow map is not drawn.
- Each cell of vegetation and rocks exists twice, detailed and simple (`mergeInLods`): the simple one takes over at about 300, 550 or 850 px from the camera on `low`, `medium` and `high`. The terrain has three levels of detail that share their border points, so no gaps show between tiles, at the same distances for every quality, and far clouds are simpler too. Grass and flowers dissolve with the distance, once they are smaller than a pixel or so. The distances are in `LOD_REACH` and next to it in `src/render/world.ts`.
- Repeated models (cooling towers, reactors, transformers, gulls, clouds) are built once and copied. Those that every level has (buildings, boats, plants, people) are kept from one level to the next.
- Post-processing on `high` (`post.ts`) draws the scene once, with multisampling, and takes everything else from that: contact shade at half size from the depth of that same drawing, glow at a quarter, and one last pass that puts it all together. The nearest shadow cascade is drawn every frame, the two far ones in turns.
- The size of the drawing adapts to the frame rate (`Governor` in `governor.ts`): below 60 frames per second it shrinks in small steps, down to 72% per side on `high` and 50% at worst, and it tries a step up now and then, less often when that did not hold. When even that is not enough, `auto` steps down a quality. What it settled on is remembered for that screen for two weeks. The HUD always stays at full size.
- A level is built behind a "Loading" note, and its shaders are compiled before the first frame is shown, explosion and all, so nothing stutters in flight.
- The textures are grey tiles in one texture array, coloured by the models and projected on them in the shader, so parts of any surface still merge into one draw call. Tiles are 512 px on `high` and 256 px below it; `low` also drops the relief and samples each point once. They are painted by `scripts/make-textures.py` (Python, numpy, Pillow) into `public/textures/`, about 1.4 MB in all; the game does not need the script to build.
- The HUD only touches the page when a value changes, moves its gauges with transforms, and uses no background blur.
- Particles share one pool, one painted atlas (`scripts/make-particles.py`) and one draw call. Graphics quality sets how many are made, and far fires make fewer, bigger ones. A flame is a single quad with the fire drawn in it by moving noise. Rain, snow and ash move on the GPU.
- Graphics quality: `high` is everything (with post-processing and cascaded shadows), `medium` has a smaller shadow map and 1x resolution, `low` has no shadows, 3/4 resolution and no grass, flowers or shells. `auto` picks for you.

Seen from above the base, a frame has roughly 0.5 to 1.3 million triangles on `medium` and 0.5 to 1.9 million on `high`, shadow cascades included. `window.rb3d.view.renderer.info` shows the live numbers in the browser console.

## Differences from the original, on purpose

- Free flight on two horizontal axes plus turning, so the tilt returns to level when no direction is held (the original kept its tilt).
- The world is an island, not an endless loop: a strong wind pushes you back past the edge of the play area.
- Only the Simplified controls of the original are implemented.
- Bell buoys are solid: the copter bounces off them and can ring them by bumping.
- The copter is more than a point: hull, tail and rotor collide with scenery and buildings, and it sits tilted on slopes (the original only tested the ground under its centre).
- Wind, ground effect and the pull of the load on the cable are not in the original.
- Translational lift, the hover penalty out of ground effect, autorotation, the four-seat cabin, survivors running aboard, medals, visible damage marks and the camera shake are remake additions.
- The explosion and the wreck, the sinking copter and the critical-damage siren are remake additions. The siren replaces the original warning beep for high damage; the beep is kept for low fuel.
- An empty tank no longer fails the mission at once as in `Mission.ls`: the copter autorotates, and the mission fails only if it ends up on the ground with no fuel and no helipad under it.
- The swell of `SeaSwell.ls` fades out over the last stretch of shallows instead of lifting the sea onto the beach.
- In the sea the winch man floats; in the original he sank slowly.
- Staying in the water for 1.5 s, or diving more than 12 px under the surface, wrecks the copter ("DITCHED IN THE SEA!"), on top of the original 1% damage per tick.

## Credits

RescueBlade is an abandonware Shockwave game. Level data, game rules and sounds come from the decompiled original, extracted by [rescueblade-recomp](https://github.com/AlessandroBerrone/rescueblade-recomp), the browser port by @AlessandroBerrone. The restored recordings, the rotor loops and the music come from there too (MIT license, © Alessandro Berrone and lcp97); the music is made by its scripts.
