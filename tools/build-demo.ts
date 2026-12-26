/**
 * Build the example report's games from a local chess.com archive (the owner's own games, with consent).
 *   node tools/build-demo.ts [tests/fixtures/golden/chesscom] [username] [count]
 * Writes public/demo/games.json. Then run `node tools/build-demo-store.ts` to precompute the engine review.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromChesscom } from '../src/ingest/normalize.ts';
import type { Game } from '../src/types';
import { anonymizeGames, DEMO_PLAYER } from './demo-lib.ts';

const DIR = process.argv[2] ?? 'tests/fixtures/golden/chesscom';
const USER = process.argv[3] ?? 'magmuscarlsun';
const COUNT = Number(process.argv[4] ?? 300);
const OUT = 'public/demo';

const games: Game[] = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  for (const r of JSON.parse(readFileSync(join(DIR, f), 'utf8')).games) {
    const g = fromChesscom(r, USER);
    if (g) games.push(g);
  }
}
const demo = anonymizeGames(games, COUNT);
const text = JSON.stringify(demo);
// the whole point: nothing in the output may name the real player or an opponent
const leaks = [USER, ...new Set(games.map((g) => g.opp))].filter((n) => n.length > 2 && text.toLowerCase().includes(`"${n.toLowerCase()}"`));
if (leaks.length || text.toLowerCase().includes(USER.toLowerCase()) || text.includes('chess.com/game')) {
  throw new Error(`Names or links leaked into the demo: ${leaks.slice(0, 5).join(', ')}`);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'games.json'), text);
console.log(`${demo.length} games for ${DEMO_PLAYER} → ${OUT}/games.json (${(text.length / 1024).toFixed(0)} KB)`);
