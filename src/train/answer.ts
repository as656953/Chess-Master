/** Is the player's move good enough? Engine evals are centipawns from the mover's point of view. */
import { Chess } from 'chess.js';
import type { Analyzer } from '../engine/uci';
import { scoreToCp } from '../engine/review';

export const ANSWER_DEPTH = 14;
const TOLERANCE = 50;

export type OutcomeClass = 'win' | 'draw' | 'loss';

export function outcomeClass(cp: number): OutcomeClass {
  if (cp >= 200) return 'win';
  if (cp <= -200) return 'loss';
  return 'draw';
}

/** Accept a move that loses at most half a pawn against the best and keeps the same outcome class. */
export function judgeAnswer(bestCp: number, userCp: number): boolean {
  return bestCp - userCp <= TOLERANCE && outcomeClass(userCp) === outcomeClass(bestCp);
}

export interface Verdict {
  correct: boolean;
  /** eval after the player's move, mover POV */
  userCp: number;
  bestCp: number;
}

/**
 * Check `uci` in `fen`. The engine's top move (`bestUci`) is accepted at once;
 * anything else is evaluated and compared with the best line.
 */
export async function checkMove(fen: string, uci: string, bestUci: string | null, an: Analyzer): Promise<Verdict> {
  const board = new Chess(fen);
  board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const before = await an.analyse(fen, ANSWER_DEPTH);
  const bestCp = scoreToCp(before);
  if (bestUci && uci === bestUci) return { correct: true, userCp: bestCp, bestCp };
  const userCp = board.isCheckmate() ? 10000 : board.isGameOver() ? 0 : 0 - scoreToCp(await an.analyse(board.fen(), ANSWER_DEPTH));
  return { correct: judgeAnswer(bestCp, userCp), userCp, bestCp };
}
