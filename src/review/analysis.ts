/**
 * Free analysis, the pure part: your own moves off the game (one side line, with going back) and the engine's
 * live top lines made readable (SAN, eval from White's side). analysis-view.ts runs the board and engine.
 */
import { Chess } from 'chess.js';
import type { Eval } from '../engine/uci';
import { scoreToCp, uciLineToSan } from '../engine/review';

export interface SideMove {
  san: string;
  uci: string;
  /** FEN after the move */
  fen: string;
}

export interface SideLine {
  /** where analysis started (a game position) */
  startFen: string;
  moves: SideMove[];
  /** index of the move on the board; -1 = the starting position */
  cursor: number;
}

export function sideLineStart(fen: string): SideLine {
  return { startFen: fen, moves: [], cursor: -1 };
}

export function fenAt(s: SideLine): string {
  return s.cursor < 0 ? s.startFen : s.moves[s.cursor].fen;
}

/** Play a move (UCI) where the cursor is; anything after the cursor is replaced. Null if illegal. */
export function addMove(s: SideLine, uci: string): SideLine | null {
  const c = new Chess(fenAt(s));
  let m;
  try {
    m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  const moves = [...s.moves.slice(0, s.cursor + 1), { san: m.san, uci, fen: c.fen() }];
  return { ...s, moves, cursor: moves.length - 1 };
}

/** Move the cursor back (or forward) within the line, keeping its moves. */
export function cutTo(s: SideLine, cursor: number): SideLine {
  return { ...s, cursor: Math.max(-1, Math.min(s.moves.length - 1, cursor)) };
}

export interface LiveLine {
  /** eval in centipawns from White's side (mate as ±(10000 − n)) */
  white: number;
  text: string;
  /** the first five moves, SAN */
  sans: string[];
  /** first move, UCI, to play it */
  first: string;
  depth: number;
}

/** "+0.3", "−1.3", "M3", "−M2" (White's side). */
export function evalText(white: number): string {
  if (Math.abs(white) >= 9000) return `${white < 0 ? '−' : ''}M${10000 - Math.abs(white)}`;
  const v = Math.round(Math.abs(white) / 10) / 10;
  return v === 0 ? '0.0' : `${white < 0 ? '−' : '+'}${v.toFixed(1)}`;
}

/** The engine's lines for `fen`, readable. Lines whose moves can't be played are dropped. */
export function liveLines(fen: string, evals: readonly Eval[]): LiveLine[] {
  const blackToMove = fen.split(' ')[1] === 'b';
  return evals.flatMap((e) => {
    const sans = uciLineToSan(fen, e.pv, 5);
    if (!sans.length) return [];
    const white = (blackToMove ? -1 : 1) * scoreToCp(e);
    return [{ white, text: evalText(white), sans, first: e.pv[0], depth: e.depth }];
  });
}
