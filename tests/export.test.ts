import { describe, expect, it } from 'vitest';
import { lichessAnalysisUrl, pgnFilename, guessMatches } from '../src/review/export';
import type { Game } from '../src/types';

describe('lichessAnalysisUrl', () => {
  it('opens a position on Lichess’s analysis board, spaces as underscores', () => {
    expect(lichessAnalysisUrl('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'))
      .toBe('https://lichess.org/analysis/standard/rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR_b_KQkq_-_0_1');
  });
});

describe('pgnFilename', () => {
  it('names the file after the date and opponent, safe for any file system', () => {
    const g = { opp: 'Some/Body:1', end: Date.UTC(2026, 11, 3), color: 'white' } as Game;
    expect(pgnFilename(g)).toBe('2026-12-03-vs-Some-Body-1.pgn');
  });
});

describe('guessMatches', () => {
  it('matches from/to and the promotion piece', () => {
    expect(guessMatches('e2e4', { from: 'e2', to: 'e4' })).toBe(true);
    expect(guessMatches('e2e3', { from: 'e2', to: 'e4' })).toBe(false);
    expect(guessMatches('e7e8q', { from: 'e7', to: 'e8', promotion: 'q' })).toBe(true);
    expect(guessMatches('e7e8n', { from: 'e7', to: 'e8', promotion: 'q' })).toBe(false);
  });
});
