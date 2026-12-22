import { describe, expect, it } from 'vitest';
import { winPercent, moveAccuracy, gameAccuracy, whiteEvals } from '../src/engine/accuracy';
import type { MoveRow } from '../src/engine/review';

/** ply 0 = White. cpAfter from the mover's point of view, like reviewGame writes it. */
function moves(afterWhitePov: number[]): MoveRow[] {
  let prev = 15;
  return afterWhitePov.map((w, ply) => {
    const white = ply % 2 === 0;
    const row = { ply, mover: white ? 'user' : 'opp', cpBefore: white ? prev : -prev, cpAfter: white ? w : -w } as MoveRow;
    prev = w;
    return row;
  });
}

describe('winPercent (Lichess)', () => {
  it('is 50 at equality, symmetric, and clamps past ±1000', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100);
    expect(winPercent(1000)).toBeCloseTo(97.5, 1);
    expect(winPercent(9990)).toBe(winPercent(1000));
  });
});

describe('moveAccuracy (Lichess)', () => {
  it('is 100 when the win chance holds or improves', () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(40, 70)).toBe(100);
  });
  it('falls off exponentially with the drop', () => {
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.58, 1);
    expect(moveAccuracy(90, 10)).toBeCloseTo(1, 0);
  });
});

describe('gameAccuracy', () => {
  it('is 100 for both sides when nothing changes', () => {
    const a = gameAccuracy(moves(Array(20).fill(15)));
    expect(a.white).toBeCloseTo(100, 0);
    expect(a.black).toBeCloseTo(100, 0);
  });
  it('a side that blunders scores lower than the side that does not', () => {
    const evals = Array(30).fill(15);
    for (let i = 10; i < 30; i++) evals[i] = -600; // White blunders on ply 10 and stays lost
    const a = gameAccuracy(moves(evals));
    expect(a.white).toBeLessThan(a.black);
    expect(a.white).toBeLessThan(90);
    expect(a.black).toBeGreaterThan(95);
  });
  it('is null for a side with no moves', () => {
    expect(gameAccuracy(moves([20])).black).toBeNull();
  });
});

describe('whiteEvals', () => {
  it('turns mover-POV evals into White-POV, starting from the opening position', () => {
    expect(whiteEvals(moves([30, -40, 10]))).toEqual([15, 30, -40, 10]);
  });
});
