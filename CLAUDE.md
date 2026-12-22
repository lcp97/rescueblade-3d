# RescueBlade 3D

`README.md` describes the game, the code layout and how to build and test it. Everything in the repository, and every text in the game, is in English.

## Tell the players: `src/ui/changelog.ts`

A push to `main` goes online at once, and at the next start the game shows each player the changes they have not seen. So every pull request that changes something a player can notice must add an entry at the top of `CHANGELOG` in `src/ui/changelog.ts`:

- `id`: a new, unique name in small letters and dashes. Never change or reuse an old one.
- `date`: the day it is published, `YYYY-MM-DD`.
- `title` and `text`: a few words, then one or two plain sentences on what the player will notice. No code names, file names or HTML.

One entry per pull request is usually enough. Leave out what no player would notice, such as refactoring, tests and documentation.
