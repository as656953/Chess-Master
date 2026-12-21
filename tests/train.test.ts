import { describe, expect, it } from 'vitest';
import { gradeFor, newSrsCard, reviewSrs, isDue, GRADE } from '../src/train/srs';
import { judgeAnswer, outcomeClass } from '../src/train/answer';
import { deckCandidates } from '../src/train/cards';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { Game } from '../src/types';

describe('srs', () => {
  it('grades by correctness and speed', () => {
    expect(gradeFor(false, 5)).toBe(GRADE.Again);
    expect(gradeFor(true, 4)).toBe(GRADE.Easy);
    expect(gradeFor(true, 20)).toBe(GRADE.Good);
    expect(gradeFor(true, 90)).toBe(GRADE.Hard);
  });

  it('a missed card comes back sooner than a solved one', async () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const c = await newSrsCard(now);
    expect(isDue(c, now)).toBe(true);
    const missed = await reviewSrs(c, GRADE.Again, now);
    const solved = await reviewSrs(c, GRADE.Good, now);
    expect(missed.dueAt.getTime()).toBeLessThan(solved.dueAt.getTime());
    expect(isDue(solved, now)).toBe(false);
  });
});

describe('judgeAnswer', () => {
  it('classifies outcomes', () => {
    expect(outcomeClass(250)).toBe('win');
    expect(outcomeClass(-250)).toBe('loss');
    expect(outcomeClass(40)).toBe('draw');
  });
  it('accepts moves within half a pawn that keep the outcome', () => {
    expect(judgeAnswer(320, 290)).toBe(true);
    expect(judgeAnswer(320, 250)).toBe(false); // lost more than 0.5
    expect(judgeAnswer(230, 190)).toBe(false); // still close but dropped from win to draw class
    expect(judgeAnswer(9990, 9985)).toBe(true); // a slower mate is still a mate
  });
});

const game = (id: string, outcome: Game['outcome'] = 'L'): Game => ({
  id, url: `https://x/${id}`, source: 'chesscom', end: 0, color: 'white', timeClass: 'blitz', control: '180+2',
  rated: true, outcome, how: 'resigned', rating: 1000, oppRating: 1000, opp: 'o', opening: 'x', plies: 0, clocks: [], pgn: '',
});
const mv = (o: Partial<MoveRow>): MoveRow => ({
  ply: 0, moveNo: 1, mover: 'user', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', san: 'Ka2', from: 'a1', to: 'a2', best: 'Kb1',
  bestFrom: 'a1', bestTo: 'b1', pv: ['Kb1'], cpBefore: 0, cpAfter: -400, cpl: 400, winDrop: 0.4, label: 'blunder',
  clock: 30, phase: 'middlegame', replyCaptures: null, ...o,
});

describe('deckCandidates', () => {
  it('keeps user mistakes and blunders from live positions, worst first, and flags punish chances', () => {
    const reviews: GameReview[] = [
      { game: game('a'), moves: [
        mv({ ply: 10, mover: 'opp', label: 'blunder', winDrop: 0.5 }),
        mv({ ply: 11, label: 'mistake', winDrop: 0.22 }),
        mv({ ply: 13, label: 'blunder', winDrop: 0.6 }),
        mv({ ply: 15, label: 'inaccuracy', winDrop: 0.12 }),
        mv({ ply: 17, label: 'blunder', winDrop: 0.5, cpBefore: -600 }),
      ] },
      { game: game('b', 'W'), moves: [mv({ ply: 20, label: 'blunder', winDrop: 0.45 })] },
    ];
    const c = deckCandidates(reviews, 10);
    expect(c.map((x) => [x.game.id, x.move.ply])).toEqual([['a', 13], ['b', 20], ['a', 11]]);
    expect(c[2].punish).toBe(true);
    expect(c[0].punish).toBe(false);
  });

  it('caps the number of candidates', () => {
    const moves = Array.from({ length: 30 }, (_, i) => mv({ ply: i * 2 + 1, winDrop: 0.3 + i / 100 }));
    expect(deckCandidates([{ game: game('c'), moves }], 12)).toHaveLength(12);
  });
});

describe('train state helpers', async () => {
  const { weakThemes, streak, todayKey, dueCards } = await import('../src/train/state');
  const { newSrsCard } = await import('../src/train/srs');
  const card = async (id: string, themes: string[], lapses = 0) => ({
    id, kind: 'mistake' as const, fen: '', orientation: 'white' as const, solution: [], prompt: '', themes,
    srs: { ...(await newSrsCard(new Date('2026-12-01'))), lapses }, createdAt: 0,
  });

  it('weights themes by count and by how often the card was failed', async () => {
    const deck = [await card('a', ['hangingPiece']), await card('b', ['hangingPiece', 'punish']), await card('c', ['fork'], 3)];
    expect(weakThemes(deck)).toEqual([{ theme: 'fork', weight: 4 }, { theme: 'hangingPiece', weight: 2 }]);
  });

  it('counts a streak of consecutive training days', () => {
    const now = new Date(2026, 11, 21, 12);
    const d = (n: number) => todayKey(new Date(2026, 11, 21 - n));
    expect(streak([d(0), d(1), d(2)], now)).toBe(3);
    expect(streak([d(1), d(2)], now)).toBe(2); // not trained yet today still counts
    expect(streak([d(0), d(2)], now)).toBe(1);
    expect(streak([], now)).toBe(0);
  });

  it('lists due cards oldest first', async () => {
    const deck = [await card('x', []), await card('y', [])];
    expect(dueCards(deck, new Date('2026-12-22')).length).toBe(2);
  });
});
