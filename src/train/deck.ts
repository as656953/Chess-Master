/** Turn review candidates into verified, tagged mistake cards. Re-runs keep existing cards' schedules. */
import { Chess } from 'chess.js';
import type { Analyzer } from '../engine/uci';
import { verifyMoments } from '../engine/verify';
import { explainMoment } from '../report/explain';
import type { SlimCandidate } from '../pipeline';
import type { Game } from '../types';
import { cardId, type TrainCard } from './cards';
import { newSrsCard } from './srs';
import { tagMistake } from './tagger';

export const DECK_VERIFY_DEPTH = 16;

export async function buildMistakeDeck(
  cands: readonly SlimCandidate[],
  existing: readonly TrainCard[],
  an: Analyzer,
  opts: { onProgress?: (done: number, total: number) => void; isCancelled?: () => boolean; timeClass?: string } = {},
): Promise<TrainCard[]> {
  const have = new Map(existing.map((c) => [c.id, c]));
  const todo = cands.filter((c) => !have.has(cardId(c.punish ? 'punish' : 'mistake', c.game.id, c.move.ply)));
  let done = 0;
  const verified = await verifyMoments(
    todo.map((c) => ({ game: c.game as Game, move: c.move })),
    an,
    {
      depth: DECK_VERIFY_DEPTH, minLabel: 'mistake', isCancelled: opts.isCancelled,
      onCheck: () => opts.onProgress?.(++done, todo.length),
    },
  );
  const punishIds = new Set(todo.filter((c) => c.punish).map((c) => `${c.game.id}:${c.move.ply}`));
  const fresh: TrainCard[] = [];
  for (const v of verified) {
    if (!v.bestUci) continue;
    const punish = punishIds.has(`${v.game.id}:${v.move.ply}`);
    const kind = punish ? 'punish' : 'mistake';
    const themes = [...tagMistake(v.move.fen, v.move.san, v.refutation), ...(punish ? ['punish'] : [])];
    fresh.push({
      id: cardId(kind, v.game.id, v.move.ply),
      kind,
      fen: v.move.fen,
      orientation: v.game.color,
      solution: [v.bestUci],
      prompt: punish
        ? `Your opponent just blundered. In the game you played ${v.move.san}. Find the move that punishes it.`
        : `In the game you played ${v.move.san} here. Find a better move.`,
      played: {
        san: v.move.san, refutation: v.refutation, explanation: explainMoment(v),
        cpBefore: v.cpBefore, cpAfter: v.cpAfter, clock: v.move.clock,
      },
      themes,
      gameUrl: v.game.url,
      ...(opts.timeClass ? { timeClass: opts.timeClass } : {}),
      srs: await newSrsCard(),
      createdAt: Date.now(),
    });
  }
  return [...existing, ...fresh];
}

/** Side to move in a FEN, as the card's player color. */
export function sideToMove(fen: string): 'white' | 'black' {
  return new Chess(fen).turn() === 'w' ? 'white' : 'black';
}
