import { describe, expect, it } from 'vitest';
import { cardId, deckBuiltFor, deckForTc, type TrainCard } from '../src/train/cards';
import type { SlimCandidate } from '../src/pipeline';
import type { Game } from '../src/types';

const card = (id: string, kind: TrainCard['kind'], timeClass?: string): TrainCard =>
  ({ id, kind, timeClass, fen: '', orientation: 'white', solution: [], prompt: '', themes: [], srs: {} as TrainCard['srs'], createdAt: 0 });
const game = (id: string, timeClass: string) => ({ id, timeClass }) as Game;

describe('deckForTc', () => {
  const games = [game('g1', 'blitz'), game('g2', 'rapid')];
  const deck = [
    card(cardId('mistake', 'g9', 12), 'mistake', 'blitz'), // tagged
    card(cardId('mistake', 'g2', 20), 'mistake'), // older card: time control from its game
    card(cardId('punish', 'g1', 7), 'punish'),
    card('puzzle:abc', 'puzzle'), // not from a game: always shown
    card(cardId('mistake', 'gone', 3), 'mistake'), // its game is no longer loaded: never hidden
  ];

  it('keeps the cards of one time control, puzzles, and cards it can’t place', () => {
    expect(deckForTc(deck, 'blitz', games).map((c) => c.id)).toEqual(['mistake:g9:12', 'punish:g1:7', 'puzzle:abc', 'mistake:gone:3']);
    expect(deckForTc(deck, 'rapid', games).map((c) => c.id)).toEqual(['mistake:g2:20', 'puzzle:abc', 'mistake:gone:3']);
  });

  it('All keeps every card', () => {
    expect(deckForTc(deck, 'all', games)).toHaveLength(5);
  });
});

describe('deckBuiltFor', () => {
  const cand = (gameId: string, ply: number, punish = false) => ({ game: { id: gameId }, move: { ply }, punish }) as unknown as SlimCandidate;

  it('a review whose candidates already became cards was built before (decks made before the split count)', () => {
    const deck = [card(cardId('punish', 'g1', 7), 'punish')];
    expect(deckBuiltFor(deck, [cand('g5', 3), cand('g1', 7, true)])).toBe(true);
  });

  it('a new time control’s candidates still need building', () => {
    const deck = [card(cardId('mistake', 'g1', 7), 'mistake')];
    expect(deckBuiltFor(deck, [cand('g5', 3), cand('g1', 7, true)])).toBe(false);
    expect(deckBuiltFor(deck, [])).toBe(false);
  });
});
