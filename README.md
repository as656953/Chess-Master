# Chess Coach (v0)

A free "enter your username" chess improvement report for chess.com and Lichess players.
Everything runs in the browser: there's no server and no per-user cost.

- **Full history, no engine:** results, clock "panic line" (score when under 10s vs not), openings,
  rating gap and tilt. All 3,202 games of one test account load in about 9s.
- **Deep review:** Stockfish 19 (lite, single-threaded WASM, in a Web Worker) checks every move of
  the last 50 games at depth 12, in about 90s.
- **Trust rule:** a mistake is shown only if a depth-18 re-check still calls it a blunder.
- **Three habits + a two-week plan:** rule-based, built from the player's own numbers
  (`src/report/habits.ts`).

**Train tab** (`src/train/`, `src/openings/`): turns the report into practice.
- Mistake deck: verified mistakes from your own games, tagged by tactic, on FSRS spaced repetition (ts-fsrs).
- Puzzles matched to your weak themes, speed rounds (15s), and puzzles from your own openings (Lichess puzzle DB, CC0).
- A coach line before each position plus three-step hints (idea, piece, move), conversion trainer and endgame essentials
  (play-outs against a strength-limited Stockfish, judged with the Lichess tablebase), opening repertoire
  (tree from your games + engine check), lessons, a progress tracker and a clock curve.

**Per time control** (`src/report/timecontrol.ts`, `tc-view.ts`, `compare.ts`): a switch for Bullet, Blitz, Rapid,
Daily and All. The report, the deep review and Train follow the chosen time control (it's in the address and remembered per
player); "How you play by time control" compares them side by side. Daily hides clock coaching.

**Games tab and game viewer** (`src/review/`): every game, filterable, opens in a viewer with an eval bar, eval graph and
move grades, and:
- time spent on every move with a move-times chart (Lichess style) and a coach line about time (`times.ts`, `movelist.ts`);
- key moments to step through, yours, your opponent's or both (`moments.ts`), each with the idea behind the move in plain
  words built only from board facts and the engine's own line (`ideas.ts`, `coach-panel.ts`), and "Learn from your mistakes";
- Explain: the engine line played on the board move by move (`line.ts`, `line-view.ts`);
- free analysis: move any piece and see Stockfish's top three lines live, in its own engine worker (`analysis.ts`,
  `analysis-view.ts`).

**Year in chess** (`src/wrapped/`): in December and January, a banner on the report opens "Your 2026 in chess" at `#wrapped`:
swipeable cards (games, rating arc, best month, signature openings, win streak, biggest upset, clock), built from game records
only, each shareable as a 1080×1350 image; `#p/<site>/<name>/wrapped` links open a player's year.

**Fair play** (`src/fairplay/`): official verdicts only, never a score of our own. Opponents from the last 300 games are looked
up after the report loads (chess.com profiles one at a time, `status: "closed:fair_play_violations"`; Lichess `POST /api/users`
in batches of 300, `tosViolation: true`) and cached in IndexedDB (`fp:<site>:<opp>`; flags kept, clear answers re-asked after 30
days). Flagged games get a tag and a filter in Games, and a note under "Your record" can leave them out of the history numbers.

**Landing and example report** (`src/landing.ts`, `src/demo/`, `src/tour/`): the start screen shows what you get (screenshots
in `public/landing/`), how it works and the FAQ. `#demo` opens an example report from 300 of the owner's own chess.com games
with every name replaced (`public/demo/games.json`) and the engine review precomputed (`public/demo/store.json`); it fetches
nothing from a chess site and is never saved as a player. Pasted profile links fill the username and site
(`src/ingest/profile.ts`). The first report shows a three-tip tour once (`cc:tour` in localStorage).

**Today** (`src/today/`): a new visit by a returning player opens on Today: what changed since the last visit, today's
session, the last game (or "review the game you just played" within an hour of it), the #1 habit and its trend, and
sparklines from Train's snapshots. The streak has one freeze a week (`streakInfo`), at most 20 cards are due a day
(`todaysCards`), and opening a game in the viewer counts toward the streak.

**Pro** (behind `ACCOUNTS`): $6/month or $48/year with a 7-day trial for first-time subscribers. "Explain more" in the
viewer asks the `explain-more` Edge Function for a short explanation written by Claude from our own engine line and
board facts (3 a week free, 30 a day on Pro, metered by `use_meter`). Scout an opponent (`#scout`, `src/scout/`) is
free without accounts; with accounts on, free players get one new opponent a month. Funnel events go to Plausible
through `track()` in `src/observe.ts` (a fixed list; no usernames or game ids).

**Growth**: "Challenge a friend" on the report, a share card for any key moment (`src/review/moment-card.ts`), and
static guides in `public/learn/` built by `npm run seo` (set `SITE_URL=https://your.domain` to add canonical links,
`sitemap.xml` and `robots.txt`).

**Board and navigation (v0.8)**: right-drag arrows and right-click circles on every board (Shift red, Alt blue), a
touch Draw mode, marks kept per move in the viewer (`src/train/annotate.ts`); your analysis lines saved per game under
their move (`src/review/variations.ts`); Guess the move; copy PGN/FEN, download PGN, open on Lichess
(`src/review/export.ts`); board size and a screen-reader move form. ⌘K / Ctrl+K / `/` opens a palette that finds games
("loss caro") and commands (`src/palette/`). The report has a sticky "On this page" row (`src/report/toc.ts`); Games
filters (period, opponent strength, reviewed, with a blunder) live in the address (`#games?r=L&o=higher`).

**Habit loop**: a broken streak can be won back with a double goal within a week (`earnBackOffer` in
`src/train/state.ts`); personal records get a PR tag (`src/stats/records.ts`); Monday's Today shows last week
(`src/today/recap.ts`); an optional rating goal with an honest trend projection (`src/today/goal.ts`).

**Your data**: the Privacy page downloads everything saved in this browser as JSON or deletes it all
(`src/account/data.ts`); the account page deletes the account and cancels any subscription (`delete-account`).

Product context and research: the "Chess coach app brief" artifact.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # vitest unit tests, including the real WASM engine under Node
npm run lint       # oxlint (see below)
npm run typecheck  # tsc --noEmit
npm run e2e        # Playwright smoke tests on the production build (chess-site APIs mocked)
npm run build      # tsc + vite build -> dist/ (static; any host works; includes the service worker)
```

## Layout

```
src/ingest/    chess.com + Lichess fetchers, normalize to one Game type
src/stats/     engine-free history stats
src/engine/    UCI client, per-move review, cross-game patterns, deep re-check
src/report/    habits, explanations, board, HTML rendering, time controls
src/review/    Games tab and game viewer: times, key moments, ideas, Explain, free analysis
src/pipeline.ts  fetch -> cache (IndexedDB) -> stats -> review
src/store.ts     IndexedDB v2: 'kv' (games, summaries, training) + 'reviews' (one engine review per game)
src/players.ts   recent players, background-refresh window
public/engine/   stockfish-19-lite-single.{js,wasm} (copied from the `stockfish` npm package)
reference/       the Python prototype the TS port was checked against
```

## Data build steps (run once; outputs are in `public/`)

```bash
node tools/build-openings.ts            # lichess-org/chess-openings (CC0) -> public/openings/book.json
# download https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0, ~311 MB) into .tmp/, then:
node tools/build-puzzles.ts             # -> public/puzzles/ (~42k puzzles, 611 files, ~7 MB). Needs the zstd CLI.
# example report (needs the local, gitignored archive in tests/fixtures/golden/chesscom/):
node tools/build-demo.ts                # -> public/demo/games.json (300 games, names replaced; fails on any leak)
npm run build && node tools/build-demo-store.ts   # -> public/demo/store.json (headless Chromium runs the review)
npm run build && node tools/landing-shots.ts      # -> public/landing/*.jpg; bump DEMO_VERSION when demo data changes
```

## Golden tests

`tests/stats.golden.test.ts` and `tests/patterns.golden.test.ts` check the TS port against the
Python prototype's output (`reference/*.json`) on a real account's games. The fixtures live in
`tests/fixtures/golden/`, which is gitignored (it's one player's full history). Without the
fixtures these tests skip.

## Deploy

Static site; `vercel.json` sets the build, long-lived caching for `/assets`, `/engine`, `/puzzles`, `/cm`,
`/fonts`, no-cache for the service worker, security headers and a Content Security Policy. The e2e suite runs
the app under that exact policy (`npm run e2e`), so a CSP change that breaks the engine fails CI.

Build settings (`.env`, all public, all optional; set real values in the host's environment):
- `VITE_SITE_URL`: public address, for absolute link-preview images.
- `VITE_SENTRY_DSN`: turns on error reports (usernames, game ids, headers and query strings scrubbed; `src/observe.ts`).
- `VITE_PLAUSIBLE_SCRIPT`: Plausible's site-specific script URL; turns on cookieless page counts (hash routing, scrubbed URLs).
The privacy page states what the running build sends, from the same flags.

Installable and offline (vite-plugin-pwa): shell, fonts, board art, opening book and Stockfish are precached;
puzzle shards are cached on first use. Icons: `npm run icons` regenerates them from `public/favicon.svg`.

## Lint

ESLint's TypeScript rules (typescript-eslint) don't support TypeScript 7 yet, so linting uses **oxlint**, which
parses TypeScript itself. `.oxlintrc.json`: correctness rules are errors, suspicious ones warnings. Turned off on
purpose: `no-array-sort` (every sort is on a freshly built array), `consistent-function-scoping` (style),
`no-unassigned-import` (CSS and font imports), `prefer-add-event-listener` and
`require-post-message-target-origin` (Web Worker messaging), `no-underscore-dangle` (a test hook).

## Caching

- A returning visitor goes straight to their last report from the browser cache; the start screen lists saved players with Continue / Remove.
- Games older than 10 minutes are topped up in the background (only games since the last fetch), with a toast when new ones arrive.
- Each game's engine review and each depth-18 re-check is stored on its own, so one new game costs one engine run, not fifty.

## Known limits (v0)

- Lichess sends anonymous exports at about 20 games/second, so the first Lichess load takes only
  the most recent 1,000 games (about 45s). Refresh fetches only new games.
- The email sign-up is stored only in this browser (`saveSignup` in `src/main.ts` is where a real
  form endpoint plugs in).
- Lichess returns 404 to requests with no browser user-agent (e.g. bare curl). Browsers are fine.
- The Lichess opening explorer now requires a token, so there's no masters-database comparison yet (needs a backend).
- Training progress lives in this browser's IndexedDB; syncing across devices needs accounts (planned Pro feature).

## Licenses
- Stockfish (in `public/engine/`) is GPL-3.0; its license and source links ship with it
  (`COPYING.txt`, `NOTICE.txt`). It runs as a separate worker file, but check the GPL terms
  before selling the app.
- cm-chessboard is MIT (`public/cm/LICENSE`). Lichess puzzles and chess-openings data are CC0.
- Pieces: the Standard set (Cburnett / Rfc1394, Wikimedia Commons), CC BY-SA 3.0, credited on the About page.
  Staunty was removed because its licence (CC BY-NC-SA 4.0) doesn't allow commercial use; any new set must allow it.
- Fonts (Archivo, Atkinson Hyperlegible Next, JetBrains Mono, DSEG7) are OFL-1.1. Credits are on the About page.
