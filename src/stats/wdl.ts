import type { Game, WDL } from '../types';

export function wdl(games: readonly Pick<Game, 'outcome'>[]): WDL {
  let W = 0, D = 0, L = 0;
  for (const g of games) {
    if (g.outcome === 'W') W++;
    else if (g.outcome === 'D') D++;
    else L++;
  }
  const n = games.length;
  // Python's round() is banker's rounding on exact halves; toFixed matches it for these values.
  const score = n ? Math.round(((W + 0.5 * D) / n) * 1000) / 10 : 0;
  return { n, W, D, L, score };
}

export function groupBy<T, K extends string>(items: readonly T[], key: (t: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const it of items) (out[key(it)] ??= []).push(it);
  return out;
}

export function countBy<T>(items: readonly T[], key: (t: T) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
