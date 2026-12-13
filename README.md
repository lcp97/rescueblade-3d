# rescueblade-3d
Experimental 3D remake of RescueBlade.

This project is fully vibecoded by [@lcp97](https://github.com/lcp97).

**Play it in the browser:** https://lcp97.github.io/rescueblade-3d/ (desktop with keyboard or gamepad for now).

## What is in this first build

Level 1 of RescueBlade, rebuilt as a free-flight 3D game in a cartoon style:

- The original 34-tile level strip is wrapped into an island: every tile becomes a stretch of coastline, sea tiles become bays, and the base helipad sits on the strip's middle tile as in the original.
- Mission as in `Mission.ls`: touch down on every helipad and ring each bell buoy, 500 points needed, time bonus from 2200, fail on 100% damage or empty fuel tank.
- Flight at a fixed 30 ticks per second with the per-tick coefficients of `Copter.ls` (tilt 1.2° per tick up to 30°, damping 0.95, fuel use, hard landings, sea and shore damage, refuelling on helipads), extended from one horizontal axis to two.
- Bell buoys rock under the rotor wash and ring past 20°, as in `Bell Buoy.ls`.
- Cartoon models built in code from smooth shapes (helicopter, buoys, Rescue Control, palms, trees), a lighthouse, a pier with boats, beach umbrellas, flowers and grass, seagulls and sailing boats.
- Fly into a seagull and it is killed: a burst of feathers, the original hit-gull sound, and it drops out of the sky for the rest of the attempt.
- The rescue winch from the original (CableGuy.ls and Pickups.ls): tap F to lower the winch man on a 100 px cable, tap again to wind him in. He swings like a pendulum, lands on the ground, floats on the sea and hooks what he touches with at least half the cable out. Level 1 has no survivors, so a few test props wait around the base: two treasure chests (1234 points each), a fuel can (refills the tank), a toolbox (repairs the copter) and a chest floating off the pier. They are not part of the mission.
- Scenery is placed with a footprint per model, so palms, rocks and beach umbrellas never overlap each other, the helipads, the buildings or the pier.
- HUD with rolling score, flashing fuel and damage bars, compass arrow to the next goal and a mini-map.
- The original sounds (engine, bell, splash, refuel, warnings, mission jingles).

## Controls

| Keyboard | Action |
| --- | --- |
| W / S | fly forward / back |
| A / D | slide left / right |
| ← → or Q / E | turn |
| ↑ ↓ or Space / Shift | climb / descend |
| B | brake |
| F | winch: tap to lower the cable, tap again to wind it in |
| C | change camera (chase, high, classic side view) |
| P or Esc | pause (R to restart from the pause menu) |
| M | sound on / off |

Gamepad (standard mapping): left stick flies, right stick turns and climbs, triggers climb and descend, B brakes, X works the winch, A starts.

## Development

Needs Node 20 or newer.

```sh
npm install
npm run dev        # local server with hot reload
npm test           # simulation tests (Vitest)
npm run build      # production build in dist/
```

Every push to `main` is built, tested and published to GitHub Pages by `.github/workflows/ci.yml`.

## Layout

- `src/sim/`: pure game state, no Three.js and no DOM. `constants.ts` holds the numbers from the Lingo scripts, `island.ts` turns a level strip into terrain, `copter.ts` is the flight model, `game.ts` the mission rules. Tested in `src/sim/__tests__/`.
- `src/render/`: Three.js scene. Toon materials with outlines, low-poly models built in code, faceted animated sea, chase camera.
- `src/ui/`: HTML HUD and mini-map.
- `src/audio/`, `src/input/`: Web Audio and keyboard/gamepad input.
- `public/sounds/`, `public/levels/`: sounds and the Level 1 map taken from the original game via [rescueblade-recomp](https://github.com/lcp97/rescueblade-recomp).

## Differences from the original, on purpose

- Free flight on two horizontal axes plus turning, so the tilt returns to level when no direction is held (the original kept its tilt).
- The world is an island, not an endless loop: a soft wind pushes you back past the edge of the play area.
- Only the Simplified controls of the original are implemented.
- Bell buoys are solid: the copter bounces off them and can ring them by bumping.
- Staying in the water for 1.5 s, or diving more than 12 px under the surface, wrecks the copter ("DITCHED IN THE SEA!"), on top of the original 1% damage per tick.

## Credits

RescueBlade is an abandonware Shockwave game. Level data, game rules and sounds come from the decompiled original, extracted by [rescueblade-recomp](https://github.com/AlessandroBerrone/rescueblade-recomp), the browser port by @AlessandroBerrone.
