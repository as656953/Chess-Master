/** In-app puzzles: shard loading, picking for a player's weak themes, and a simple puzzle rating. */
import { Chess } from 'chess.js';

export interface Puzzle {
  id: string;
  /** position before the opponent's first move */
  fen: string;
  /** [opponent move, solution, reply, solution, …] in UCI */
  moves: string[];
  rating: number;
  themes: string[];
}

type Shipped = [string, string, string, number, string];

export const fromShipped = ([id, fen, moves, rating, themes]: Shipped): Puzzle => ({
  id, fen, moves: moves.split(' '), rating, themes: themes ? themes.split(' ') : [],
});

/** The player solves for the side that moves after the opponent's first move. */
export function puzzleSide(fen: string): 'white' | 'black' {
  return new Chess(fen).turn() === 'w' ? 'black' : 'white';
}

const BASE = `${import.meta.env?.BASE_URL ?? '/'}puzzles`;

export function bandOf(r: number): number {
  return Math.min(2600, Math.max(400, Math.floor(r / 200) * 200));
}

const cache = new Map<string, Puzzle[]>();

/** Load the theme shards for the bands around a rating (lazy, cached). Missing shards are skipped. */
export async function loadThemePool(themes: readonly string[], rating: number): Promise<Record<string, Puzzle[]>> {
  const bands = [bandOf(rating - 200), bandOf(rating), bandOf(rating + 200)];
  const out: Record<string, Puzzle[]> = {};
  for (const t of themes) {
    const lists = await Promise.all([...new Set(bands)].map((b) => loadShard(`${BASE}/themes/${t}/${b}.json`)));
    out[t] = lists.flat();
  }
  return out;
}

export async function loadOpeningPuzzles(tag: string): Promise<Puzzle[]> {
  return loadShard(`${BASE}/openings/${encodeURIComponent(tag)}.json`);
}

async function loadShard(url: string): Promise<Puzzle[]> {
  const hit = cache.get(url);
  if (hit) return hit;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const list = ((await res.json()) as Shipped[]).map(fromShipped);
    cache.set(url, list);
    return list;
  } catch (e) {
    console.warn('Puzzle shard failed to load', url, e);
    return [];
  }
}

/**
 * Choose `n` unseen puzzles near `rating`, split across themes by weight (heaviest first),
 * closest rating first. Falls back to a wider window if a theme runs short.
 */
export function pickPuzzles(
  pool: Record<string, Puzzle[]>, weights: readonly { theme: string; weight: number }[],
  rating: number, n: number, seen: ReadonlySet<string>,
): Puzzle[] {
  const total = weights.reduce((a, w) => a + w.weight, 0) || 1;
  const picked: Puzzle[] = [];
  const used = new Set<string>(seen);
  const take = (theme: string, k: number) => {
    const cands = (pool[theme] ?? []).filter((p) => !used.has(p.id))
      .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating));
    for (const p of cands.slice(0, k)) { picked.push(p); used.add(p.id); }
  };
  const sorted = [...weights].sort((a, b) => b.weight - a.weight);
  for (const w of sorted) take(w.theme, Math.round((w.weight / total) * n));
  for (const w of sorted) if (picked.length < n) take(w.theme, n - picked.length);
  return picked.slice(0, n);
}

/** Elo-style update with a fixed K: enough for a local practice rating. */
export function updatePuzzleRating(player: number, puzzle: number, solved: boolean, k = 32): number {
  const expected = 1 / (1 + 10 ** ((puzzle - player) / 400));
  return Math.round(player + k * ((solved ? 1 : 0) - expected));
}
