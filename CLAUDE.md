# Notes for agents

A personal site for a physical game collection (React + Vite, no backend), published to
GitHub Pages at collection.stevan.co.rs. The README is only the cards described below; don't add docs to it.

## Data and publishing
- All data is JSON in `public/data/`; images are in `public/images/`. There is no database.
- Editing only works under `npm run dev`: `server/api.ts` mounts a local API that writes straight to those
  files. The built site is read-only. Publishing is a push to `main`; `.github/workflows/deploy.yml` builds and deploys.
- `public/data/casting-a-dream.json` is written by the Casting a Dream launcher (a separate repo). Never edit it
  by hand; the launcher overwrites it.
- `npm run import:awards` would overwrite `gotm.json`/`gotc.json` from old spreadsheet exports (it refuses
  without `--force`); the JSON files are the source of truth now. `npm run import:tsv` rebuilds `games.json`.
- Image names: `<id>-<hash>.<ext>` for games; `gallery-`, `console-`, `vinyl-`, `blog-` and `officer-` prefixes for the rest,
  and `trophies/<set id>/` for the trophy pictures, which only the importer writes.
- Game of the Month, awards, gallery and launcher entries point to games by title and platform, not by id
  (`createLinker` in `src/lib/links.ts`, `matchLauncherGames` in `src/lib/castingADream.ts`). Renaming a game
  can quietly unlink it.
- `trophies.json` and `trophy-lists.json` are written by `npm run import:psn` (PSN's own trophy lists; the login and
  cache are in `private/`). Never edit them by hand: a set that isn't matched to its game goes in `scripts/psn-matches.json`.
- `dylan-dog.json` is the checklist; `dylan-dog-issues.json` and `images/dylan-dog/` (covers and story details from the
  publisher) are written by `npm run import:dylan-dog`, to run after adding issues. It only fetches covers it doesn't have.
- The Console of the Year award is the exception: it stores a console's id from `consoles.json` (`{"console": 4}`).
- The game status `Null` means a game with no ending (sports, party, arcade); `Built-in Console` in a game's
  condition means it's built into a console like the SNES Classic.

## Build steps
- `plugins/readmeCards.ts` writes the README's cards to `dist/cards/*.svg` on every build: now playing (this
  month's in-progress Game of the Month games, up to 4, ignoring any listed above a completed one; else the
  latest Game of the Month), latest vinyl (as many records as Now playing shows games), recently purchased (6 games), recently completed (3), recently listened (3 records)
  and totals. Pictures are embedded, scaled down with `sharp` (a dev dependency) but not cropped: the owner
  wants the photos as taken, white backdrop included. Cards side by side in the README share a height.

- `plugins/reviewPages.ts` writes `dist/review/<year>/index.html` for every awards year: the Year in Review on a
  page of its own, for sharing, with its own link preview. The picture leaves out the top three on purpose.

## The owner's preferences
- Stats, Timeline and Year in Review cover games only; Vinyl and Dylan Dog are separate collections.
- Shelf view: no cover art. Spines are dark with white titles; the band on top is the platform's real box colour
  (`src/lib/bands.ts`), one colour per platform whether a copy is boxed or loose.
- Year in Review is built only from the Awards data (`gotc.json`).
- Buttons that sit together should be the same size.
