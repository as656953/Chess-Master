export type Source = 'chesscom' | 'lichess';
export type Color = 'white' | 'black';
export type Outcome = 'W' | 'D' | 'L';

/** One finished standard-chess game, seen from the player we are analysing. */
export interface Game {
  id: string;
  url: string;
  source: Source;
  /** Unix ms when the game ended. */
  end: number;
  color: Color;
  /** bullet | blitz | rapid | daily | classical | ultraBullet */
  timeClass: string;
  /** e.g. "180+2" */
  control: string;
  rated: boolean;
  outcome: Outcome;
  /** How it ended, in chess.com vocabulary: for W the loser's result, else ours. */
  how: string;
  rating: number;
  oppRating: number;
  opp: string;
  /** Short opening family used for grouping, e.g. "Caro Kann Defense Advance". */
  opening: string;
  /** Number of plies played. */
  plies: number;
  /** Seconds left after each ply (index 0 = after White's first move). Empty if unknown. */
  clocks: number[];
  /** Full PGN when available (needed for the engine review). */
  pgn: string;
}

export interface WDL {
  n: number;
  W: number;
  D: number;
  L: number;
  /** wins + half draws, as % with one decimal */
  score: number;
}
