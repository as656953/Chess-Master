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
}

export const DEFAULT_FILTER: GameFilter = { timeClass: 'all', result: 'all', color: 'all', query: '', flagged: false };

/** Newest first; games without moves (no PGN) can't be opened, so they're left out. */
export function filterGames(games: readonly Game[], f: GameFilter, flaggedOpps: ReadonlySet<string> = new Set()): Game[] {
  const q = f.query.trim().toLowerCase();
  return games
    .filter((g) => g.pgn
      && (f.timeClass === 'all' || g.timeClass === f.timeClass)
      && (f.result === 'all' || g.outcome === f.result)
      && (f.color === 'all' || g.color === f.color)
      && (!q || g.opening.toLowerCase().includes(q) || g.opp.toLowerCase().includes(q))
      && (!f.flagged || flaggedOpps.has(g.opp.toLowerCase())))
    .sort((a, b) => b.end - a.end);
}
