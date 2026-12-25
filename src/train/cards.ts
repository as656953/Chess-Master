/** Training cards: one position, one task, a spaced-repetition state. */
import type { Color, Game } from '../types';
import type { GameReview, MoveRow } from '../engine/review';
import type { SrsCard } from './srs';
import type { SlimCandidate } from '../pipeline';

export type CardKind = 'mistake' | 'punish' | 'puzzle' | 'conversion' | 'opening';

export interface TrainCard {
  id: string;
  kind: CardKind;
  /** position the player must move in */
  fen: string;
  orientation: Color;
  /** expected line in UCI: [answer, reply, answer, …]; [0] is the engine's best for single-move cards */
  solution: string[];
  prompt: string;
  /** what happened in the game, shown after answering */
  played?: { san: string; refutation: string[]; explanation: string; cpBefore: number; cpAfter: number; clock: number | null };
  themes: string[];
  gameUrl?: string;
  rating?: number;
  /** time control of the game it came from (cards made before reviews were split by time control have none) */
  timeClass?: string;
  srs: SrsCard;
  createdAt: number;
}

export interface DeckCandidate {
  game: Game;
  move: MoveRow;
  /** the opponent had just blundered: the player missed a chance to punish it */
  punish: boolean;
}

/** User mistakes/blunders from positions that weren't already lost, worst first, capped. */
export function deckCandidates(reviews: readonly GameReview[], max: number): DeckCandidate[] {
  const out: DeckCandidate[] = [];
  for (const r of reviews) {
    r.moves.forEach((m, i) => {
      if (m.mover !== 'user' || (m.label !== 'mistake' && m.label !== 'blunder') || m.cpBefore <= -150) return;
      const prev = r.moves[i - 1];
      out.push({ game: r.game, move: m, punish: prev?.mover === 'opp' && prev.label === 'blunder' });
    });
  }
  return out.sort((a, b) => b.move.winDrop - a.move.winDrop).slice(0, max);
}

export function cardId(kind: CardKind, gameId: string, ply: number | string): string {
  return `${kind}:${gameId}:${ply}`;
}

/** Cards that come from one of the player's games: their id is `${kind}:${gameId}:${ply}`. */
const FROM_GAME: readonly CardKind[] = ['mistake', 'punish', 'conversion'];

/**
 * The deck for one time control: cards from that time control's games, plus cards from no game (puzzles,
 * openings). A card whose game isn't loaded any more stays in, so nothing quietly disappears. "all" keeps all.
 */
export function deckForTc(deck: readonly TrainCard[], timeClass: string, games: readonly Pick<Game, 'id' | 'timeClass'>[]): TrainCard[] {
  if (timeClass === 'all') return [...deck];
  const tcOf = new Map(games.map((g) => [g.id, g.timeClass]));
  return deck.filter((c) => {
    if (!FROM_GAME.includes(c.kind)) return true;
    const tc = c.timeClass ?? tcOf.get(c.id.split(':')[1]);
    return tc === undefined || tc === timeClass;
  });
}

/** Has this review's mistake deck been built? Yes if any of its candidates is already a card. */
export function deckBuiltFor(deck: readonly TrainCard[], cands: readonly SlimCandidate[]): boolean {
  const have = new Set(deck.map((c) => c.id));
  return cands.some((c) => have.has(cardId(c.punish ? 'punish' : 'mistake', c.game.id, c.move.ply)));
}
