/**
 * Trust rule: before a mistake is shown to the player, re-check it with a deeper search.
 * A moment is kept only if the deeper search still calls it a blunder.
 */
import { Chess } from 'chess.js';
import type { Game } from '../types';
import type { Analyzer } from './uci';
import { labelFor, scoreToCp, uciLineToSan, winChance, type MoveRow } from './review';

export interface Candidate {
  game: Game;
  move: MoveRow;
}

export interface VerifiedMoment extends Candidate {
  cpBefore: number;
  cpAfter: number;
  best: string | null;
  /** engine's best move in UCI */
  bestUci: string | null;
  bestFrom: string | null;
  bestTo: string | null;
  /** what the opponent does after the played move, in SAN */
  refutation: string[];
}

export async function verifyMoments(
  cands: readonly Candidate[],
  an: Analyzer,
  opts: { depth: number; keep?: number; onCheck?: () => void; isCancelled?: () => boolean; minLabel?: 'mistake' | 'blunder' },
): Promise<VerifiedMoment[]> {
  const kept: VerifiedMoment[] = [];
  for (const c of cands) {
    if ((opts.keep && kept.length >= opts.keep) || opts.isCancelled?.()) break;
    const before = await an.analyse(c.move.fen, opts.depth);
    const board = new Chess(c.move.fen);
    board.move(c.move.san);
    let cpAfter: number;
    let refutation: string[] = [];
    if (board.isGameOver()) {
      cpAfter = board.isCheckmate() ? 10000 : 0;
    } else {
      const after = await an.analyse(board.fen(), opts.depth);
      cpAfter = 0 - scoreToCp(after);
      refutation = uciLineToSan(board.fen(), after.pv, 6);
    }
    opts.onCheck?.();
    const cpBefore = scoreToCp(before);
    const label = labelFor(Math.max(0, winChance(cpBefore) - winChance(cpAfter)));
    if (label !== 'blunder' && !(opts.minLabel === 'mistake' && label === 'mistake')) continue;
    const best = before.pv[0];
    kept.push({
      ...c,
      cpBefore,
      cpAfter,
      best: best ? uciLineToSan(c.move.fen, [best], 1)[0] ?? null : null,
      bestUci: best ?? null,
      bestFrom: best?.slice(0, 2) ?? null,
      bestTo: best?.slice(2, 4) ?? null,
      refutation,
    });
  }
  return kept;
}
