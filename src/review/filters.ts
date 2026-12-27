/** Games list filters: pure, so the list and its counts can't disagree. */
import type { Game } from '../types';

export interface GameFilter {
  timeClass: string;
  result: 'all' | 'W' | 'D' | 'L';
  color: 'all' | 'white' | 'black';
  /** matches opening or opponent, case-insensitive */
  query: string;
  /** only games against opponents with an official fair-play verdict */
  flagged: boolean;
  period: 'all' | '30d' | '90d' | 'year';
  /** opponent rating against yours, by the report's 50-point band */
  opp: 'all' | 'higher' | 'similar' | 'lower';
  review: 'all' | 'reviewed' | 'blunder';
}

export const DEFAULT_FILTER: GameFilter = {
  timeClass: 'all', result: 'all', color: 'all', query: '', flagged: false, period: 'all', opp: 'all', review: 'all',
};

/** What the filters need beyond the games themselves. */
export interface FilterExtra {
  now: number;
  /** ids of games Stockfish has reviewed */
  reviewed: ReadonlySet<string>;
  /** ids of reviewed games with a blunder of the player's */
  blunders: ReadonlySet<string>;
}

const DAY = 86_400_000;
const GAP = 50;
const NO_EXTRA: FilterExtra = { now: 0, reviewed: new Set(), blunders: new Set() };

function inPeriod(g: Game, p: GameFilter['period'], now: number): boolean {
  if (p === 'all') return true;
  if (p === 'year') return new Date(g.end).getFullYear() === new Date(now).getFullYear();
  return now - g.end <= (p === '30d' ? 30 : 90) * DAY;
}

function oppBand(g: Game, o: GameFilter['opp']): boolean {
  const d = g.oppRating - g.rating;
  return o === 'all' || (o === 'higher' ? d >= GAP : o === 'lower' ? d <= -GAP : Math.abs(d) < GAP);
}

/** Newest first; games without moves (no PGN) can't be opened, so they're left out. */
export function filterGames(games: readonly Game[], f: GameFilter, flaggedOpps: ReadonlySet<string> = new Set(), extra: FilterExtra = NO_EXTRA): Game[] {
  const q = f.query.trim().toLowerCase();
  const now = extra.now || Date.now();
  return games
    .filter((g) => g.pgn
      && (f.timeClass === 'all' || g.timeClass === f.timeClass)
      && (f.result === 'all' || g.outcome === f.result)
      && (f.color === 'all' || g.color === f.color)
      && (!q || g.opening.toLowerCase().includes(q) || g.opp.toLowerCase().includes(q))
      && (!f.flagged || flaggedOpps.has(g.opp.toLowerCase()))
      && inPeriod(g, f.period, now)
      && oppBand(g, f.opp)
      && (f.review === 'all' || (f.review === 'reviewed' ? extra.reviewed.has(g.id) : extra.blunders.has(g.id))))
    .sort((a, b) => b.end - a.end);
}

/* ---------------- the filter in the address: #games?r=L&q=caro ---------------- */

const KEYS = { timeClass: 'tc', result: 'r', color: 'c', query: 'q', period: 'p', opp: 'o', review: 'v' } as const;
const OK = {
  result: ['W', 'D', 'L'], color: ['white', 'black'], period: ['30d', '90d', 'year'], opp: ['higher', 'similar', 'lower'], review: ['reviewed', 'blunder'],
} as const;

/** Only what differs from the defaults, in a fixed order. The fair-play toggle stays out (it depends on lookups). */
export function filterToQuery(f: GameFilter): string {
  const p = new URLSearchParams();
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, string][]) {
    const v = String(f[field]);
    if (v && v !== String(DEFAULT_FILTER[field])) p.set(key, v);
  }
  return p.toString();
}

/** Parse an address's filter; anything unknown falls back to the default (it came from a URL). */
export function filterFromQuery(q: string, timeClasses: readonly string[]): GameFilter {
  const p = new URLSearchParams(q);
  const pick = <K extends keyof typeof OK>(k: K): GameFilter[K] => {
    const v = p.get(KEYS[k]);
    return ((OK[k] as readonly string[]).includes(v ?? '') ? v : DEFAULT_FILTER[k]) as GameFilter[K];
  };
  const tc = p.get(KEYS.timeClass);
  return {
    ...DEFAULT_FILTER,
    timeClass: tc && timeClasses.includes(tc) ? tc : 'all',
    result: pick('result'),
    color: pick('color'),
    query: (p.get(KEYS.query) ?? '').slice(0, 60),
    period: pick('period'),
    opp: pick('opp'),
    review: pick('review'),
  };
}
