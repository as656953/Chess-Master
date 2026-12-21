import { describe, expect, it } from 'vitest';
import { conversionStarts, judgeConversion, playStrengthElo, tablebaseVerdict } from '../src/train/conversion';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { Game } from '../src/types';

const g = (id: string, outcome: 'W' | 'D' | 'L') => ({
  id, url: `u/${id}`, source: 'chesscom', end: 1, color: 'white', timeClass: 'blitz', control: '180+2', rated: true,
  outcome, how: 'resigned', rating: 1000, oppRating: 1000, opp: 'o', opening: 'x', plies: 0, clocks: [], pgn: '',
}) as unknown as Game;
const m = (o: Partial<MoveRow>): MoveRow => ({
  ply: 0, moveNo: 1, mover: 'user', fen: `fen${o.ply}`, san: 'x', from: 'a1', to: 'a2', best: null, bestFrom: null, bestTo: null,
  pv: [], cpBefore: 0, cpAfter: 0, cpl: 0, winDrop: 0, label: null, clock: null, phase: 'middlegame', replyCaptures: null, ...o,
});

describe('conversionStarts', () => {
  it('starts at the worst slip while winning, only in games not won', () => {
    const reviews: GameReview[] = [
      { game: g('lost', 'L'), moves: [m({ ply: 20, cpBefore: 350, winDrop: 0.1 }), m({ ply: 22, cpBefore: 420, winDrop: 0.5 }), m({ ply: 24, cpBefore: -300, winDrop: 0.2 })] },
      { game: g('won', 'W'), moves: [m({ ply: 30, cpBefore: 500, winDrop: 0.4 })] },
      { game: g('level', 'D'), moves: [m({ ply: 10, cpBefore: 120, winDrop: 0.5 })] },
    ];
    const s = conversionStarts(reviews);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ fen: 'fen22', cp: 420, gameId: 'lost' });
  });
});

describe('judgeConversion', () => {
  it('wins on mate or a stable big edge, fails on a draw or a lost edge', () => {
    expect(judgeConversion({ evals: [400], over: 'userMates' })).toBe('won');
    expect(judgeConversion({ evals: [400], over: 'draw' })).toBe('failed');
    expect(judgeConversion({ evals: [400], over: 'userMated' })).toBe('failed');
    expect(judgeConversion({ evals: [400, 300, 80] })).toBe('failed');
    expect(judgeConversion({ evals: Array(10).fill(650) })).toBe('won');
    expect(judgeConversion({ evals: [400, 450, 600] })).toBe('continue');
  });
});

describe('helpers', () => {
  it('maps rating to a sparring strength within Stockfish limits', () => {
    expect(playStrengthElo(1000)).toBe(1320);
    expect(playStrengthElo(1500)).toBe(1800);
    expect(playStrengthElo(3200)).toBe(3190);
  });
  it('reads tablebase categories from the side to move', () => {
    expect(tablebaseVerdict('win', true)).toBe('won');   // user to move and winning
    expect(tablebaseVerdict('loss', false)).toBe('won'); // opponent to move and losing
    expect(tablebaseVerdict('draw', true)).toBe('failed');
    expect(tablebaseVerdict('cursed-win', true)).toBe('failed'); // 50-move rule saves them
    expect(tablebaseVerdict('unknown', true)).toBeNull();
  });
});

describe('playoutStatus by goal', async () => {
  const { playoutStatus } = await import('../src/train/conversion');
  it('mate goal: a tablebase win is not enough, only mate counts; a tablebase draw fails', () => {
    expect(playoutStatus({ goal: 'mate', evals: [600], tb: 'won' })).toBe('continue');
    expect(playoutStatus({ goal: 'mate', evals: [600], over: 'userMates' })).toBe('won');
    expect(playoutStatus({ goal: 'mate', evals: [600], over: 'draw' })).toBe('failed'); // stalemate
    expect(playoutStatus({ goal: 'mate', evals: [600], tb: 'failed' })).toBe('failed');
    expect(playoutStatus({ goal: 'mate', evals: Array(12).fill(900) })).toBe('continue'); // no stable-edge shortcut
  });
  it('promote goal: wins once promoted while still winning', () => {
    expect(playoutStatus({ goal: 'promote', evals: [500], tb: 'won', promoted: false })).toBe('continue');
    expect(playoutStatus({ goal: 'promote', evals: [900], tb: 'won', promoted: true })).toBe('won');
    expect(playoutStatus({ goal: 'promote', evals: [0], tb: 'failed', promoted: false })).toBe('failed');
  });
  it('convert goal keeps the tablebase and stable-edge shortcuts', () => {
    expect(playoutStatus({ goal: 'convert', evals: [400], tb: 'won' })).toBe('won');
    expect(playoutStatus({ goal: 'convert', evals: Array(10).fill(650) })).toBe('won');
  });
});
