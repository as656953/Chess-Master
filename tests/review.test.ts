import { describe, expect, it } from 'vitest';
import { winChance, labelFor, scoreToCp, reviewGame } from '../src/engine/review';
import type { Analyzer, Eval } from '../src/engine/uci';
import type { Game } from '../src/types';

describe('scoring helpers', () => {
  it('winChance is 0 at equality and saturates', () => {
    expect(winChance(0)).toBeCloseTo(0);
    expect(winChance(10000)).toBeCloseTo(1, 3);
    expect(winChance(-300)).toBeLessThan(-0.5);
  });
  it('labels by drop in win chance (0.1 / 0.2 / 0.3)', () => {
    expect(labelFor(0.05)).toBeNull();
    expect(labelFor(0.12)).toBe('inaccuracy');
    expect(labelFor(0.25)).toBe('mistake');
    expect(labelFor(0.31)).toBe('blunder');
  });
  it('maps mate scores like python-chess mate_score=10000', () => {
    expect(scoreToCp({ cp: null, mate: 3 })).toBe(9997);
    expect(scoreToCp({ cp: null, mate: -2 })).toBe(-9998);
    expect(scoreToCp({ cp: null, mate: 0 })).toBe(-10000);
    expect(scoreToCp({ cp: 42, mate: null })).toBe(42);
  });
});

/** Fake engine: evals keyed by FEN prefix (board + side), side-to-move POV. */
function fakeAnalyzer(table: Record<string, Partial<Eval>>): Analyzer {
  return {
    async analyse(fen) {
      const key = fen.split(' ').slice(0, 2).join(' ');
      const e = table[key] ?? {};
      return { cp: e.cp ?? 0, mate: e.mate ?? null, pv: e.pv ?? [], depth: 1 };
    },
  };
}

const base: Omit<Game, 'pgn' | 'color'> = {
  id: 't', url: 'u', source: 'chesscom', end: 0, timeClass: 'blitz', control: '180+2', rated: true,
  outcome: 'L', how: 'resigned', rating: 1000, oppRating: 1000, opp: 'x', opening: 'x', plies: 3, clocks: [],
};

describe('reviewGame', () => {
  it('flags a move that throws away a winning position as a blunder for the user only', async () => {
    // 1. e4 e5 2. Qh5 — pretend 2.Qh5 drops White from +3 to -3.
    const pgn = '[Event "t"]\n\n1. e4 {[%clk 0:03:00]} 1... e5 {[%clk 0:02:58]} 2. Qh5 {[%clk 0:02:40]} *';
    const an = fakeAnalyzer({
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w': { cp: 30, pv: ['e2e4'] },
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b': { cp: -30, pv: ['e7e5'] },
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w': { cp: 300, pv: ['g1f3'] },
      'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b': { cp: 300, pv: ['g8f6'] },
    });
    const r = await reviewGame({ ...base, color: 'white', pgn }, an, { depth: 1 });
    expect(r.moves).toHaveLength(3);
    const qh5 = r.moves[2];
    expect(qh5.san).toBe('Qh5');
    expect(qh5.mover).toBe('user');
    expect(qh5.best).toBe('Nf3');
    expect(qh5.label).toBe('blunder');
    expect(qh5.cpBefore).toBe(300);
    expect(qh5.cpAfter).toBe(-300);
    expect(qh5.clock).toBe(160);
    expect(qh5.phase).toBe('opening');
    expect(r.moves[1].mover).toBe('opp');
  });

  it('never labels the engine’s own best move', async () => {
    const pgn = '[Event "t"]\n\n1. e4 *';
    const an = fakeAnalyzer({
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w': { cp: 500, pv: ['e2e4'] },
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b': { cp: 0, pv: ['e7e5'] },
    });
    const r = await reviewGame({ ...base, color: 'white', pgn, plies: 1 }, an, { depth: 1 });
    expect(r.moves[0].label).toBeNull();
    expect(r.moves[0].cpl).toBe(0);
  });
});
