/**
 * Bundle lichess-org/chess-openings (CC0) as public/openings/book.json:
 *   { "<san path joined by space>": ["ECO", "Name"] }
 * Run: node tools/build-openings.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { pgnToSanPath } from '../src/openings/san.ts';

const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';
const book: Record<string, [string, string]> = {};
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${BASE}/${f}.tsv`);
  if (!res.ok) throw new Error(`Failed to fetch ${f}.tsv: ${res.status}`);
  const lines = (await res.text()).trim().split('\n').slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t');
    if (!eco || !name || !pgn) continue;
    book[pgnToSanPath(pgn)] = [eco, name];
  }
}
mkdirSync('public/openings', { recursive: true });
const s = JSON.stringify(book);
writeFileSync('public/openings/book.json', s);
console.log(JSON.stringify({ lines: Object.keys(book).length, kilobytes: Math.round(s.length / 1024) }));
