import { describe, expect, it } from 'vitest';
import { buildLine } from '../src/review/line';

describe('buildLine: the engine line as steps to play on the board', () => {
  // doubled rooks on the back rank: ...Rd1+ Rxd1 Rxd1#
  const fen = '3r2k1/3r1ppp/8/8/8/8/5PPP/2R3K1 b - - 0 1';
  const steps = buildLine(fen, ['Rd1+', 'Rxd1', 'Rxd1#']);

  it('one step per move, with its squares and the position after it', () => {
    expect(steps.map((s) => [s.san, s.from, s.to, s.color])).toEqual([['Rd1+', 'd7', 'd1', 'b'], ['Rxd1', 'c1', 'd1', 'w'], ['Rxd1#', 'd8', 'd1', 'b']]);
    expect(steps[0].before).toBe(fen);
    expect(steps[1].before).toBe(steps[0].after);
  });

  it('a sentence per move from the rest of the line, and none when no fact fits', () => {
    expect(steps[0].idea).toBe('Rd1+ starts a forced mate in 2.');
    expect(steps[2].idea).toBe('Rxd1# is checkmate.');
    expect(buildLine('k7/8/8/8/8/8/P7/K7 w - - 0 1', ['Kb1', 'Kb8'])[0].idea).toBeNull();
  });

  it('stops at the first move it can’t play', () => {
    expect(buildLine(fen, ['Rd1+', 'Qh5', 'Rxd1#']).map((s) => s.san)).toEqual(['Rd1+']);
    expect(buildLine(fen, [])).toEqual([]);
  });
});
