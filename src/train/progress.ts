/** Week-over-week progress: one snapshot per day the player refreshes or trains. */

export interface Snapshot {
  /** local day key, e.g. "2026-12-21" */
  day: string;
  /** games in the deep review */
  games: number;
  blundersPerGame: number;
  /** share of reviewed games with a piece left hanging */
  hungPieceGames: number;
  /** share of reviewed games that were won positions not won */
  thrownRate: number;
  /** share of main-time-class games where the clock fell under 10s */
  under10Share: number;
  puzzleRating: number;
  /** share of card answers right, all time */
  cardsRight: number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function snapshot(i: {
  day: string;
  patterns: { games: number; blundersTotal: number; gamesWithHungPiece: number; thrown: number };
  under10Share: number;
  puzzleRating: number;
  cardsRight: number;
}): Snapshot {
  const g = Math.max(1, i.patterns.games);
  return {
    day: i.day,
    games: i.patterns.games,
    blundersPerGame: r2(i.patterns.blundersTotal / g),
    hungPieceGames: r2(i.patterns.gamesWithHungPiece / g),
    thrownRate: r2(i.patterns.thrown / g),
    under10Share: r2(i.under10Share),
    puzzleRating: i.puzzleRating,
    cardsRight: r2(i.cardsRight),
  };
}

/** Same day replaces; otherwise append, sorted by day. */
export function mergeSnapshot(list: readonly Snapshot[], s: Snapshot): Snapshot[] {
  return [...list.filter((x) => x.day !== s.day), s].sort((a, b) => a.day.localeCompare(b.day));
}
