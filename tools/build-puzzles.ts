/**
 * Build the in-app puzzle shards from the Lichess puzzle database (CC0).
 *   node tools/build-puzzles.ts [.tmp/lichess_db_puzzle.csv.zst]
 * Writes public/puzzles/themes/<theme>/<band>.json and public/puzzles/openings/<tag>.json,
 * plus public/puzzles/index.json listing what exists.
 */
import { createReadStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parsePuzzleLine, isQuality, PuzzleSelector } from './puzzles-lib.ts';

const SRC = process.argv[2] ?? '.tmp/lichess_db_puzzle.csv.zst';
const OUT = 'public/puzzles';
const PER_THEME_BAND = 60;
const PER_OPENING = 80;

const sel = new PuzzleSelector({ perThemeBand: PER_THEME_BAND, perOpening: PER_OPENING });
let rows = 0, quality = 0;
const t0 = Date.now();
// Prefer the zstd CLI: Node 24's zstd stream rejects the Lichess file (ZSTD_error_prefix_unknown).
const hasCli = spawnSync('zstd', ['--version']).status === 0;
const input = hasCli
  ? spawn('zstd', ['-dc', SRC], { stdio: ['ignore', 'pipe', 'inherit'] }).stdout
  : createReadStream(SRC).pipe(createZstdDecompress());
const rl = createInterface({ input, crlfDelay: Infinity });
for await (const line of rl) {
  rows++;
  const p = parsePuzzleLine(line);
  if (!p || !isQuality(p)) continue;
  quality++;
  sel.add(p);
  if (rows % 1_000_000 === 0) console.log(`${(rows / 1e6).toFixed(0)}M rows, ${quality} pass quality, ${sel.kept} kept`);
}

const { themes, openings } = sel.result({ minOpeningPuzzles: 30, maxOpenings: 300 });
rmSync(OUT, { recursive: true, force: true });
let files = 0, bytes = 0, puzzles = 0;
const write = (path: string, data: unknown) => {
  mkdirSync(join(path, '..'), { recursive: true });
  const s = JSON.stringify(data);
  writeFileSync(path, s);
  files++; bytes += s.length;
};
const index: { themes: Record<string, string[]>; openings: string[] } = { themes: {}, openings: [] };
for (const [t, byBand] of Object.entries(themes)) {
  index.themes[t] = Object.keys(byBand).sort((a, b) => Number(a) - Number(b));
  for (const [band, list] of Object.entries(byBand)) { write(join(OUT, 'themes', t, `${band}.json`), list); puzzles += list.length; }
}
for (const [tag, list] of Object.entries(openings)) {
  if (!/^[A-Za-z0-9_'-]+$/.test(tag)) continue; // tags become file names
  index.openings.push(tag);
  write(join(OUT, 'openings', `${tag}.json`), list);
  puzzles += list.length;
}
write(join(OUT, 'index.json'), index);
console.log(JSON.stringify({ rows, quality, files, puzzleEntries: puzzles, megabytes: +(bytes / 1e6).toFixed(2), seconds: Math.round((Date.now() - t0) / 1000) }));
