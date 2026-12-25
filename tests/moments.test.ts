import { describe, expect, it } from 'vitest';
import { keyMoments, momentLabel, type MomentPly } from '../src/review/moments';

const m = (ply: number, over: Partial<MomentPly> = {}): MomentPly =>
  ({ ply, mine: ply % 2 === 0, grade: 'good', time: { secs: 8, kind: 'normal' }, ...over });

describe('keyMoments', () => {
  const plies = [
    m(0), m(1),
    m(10, { grade: 'mistake' }),
    m(14, { time: { secs: 2, kind: 'critical' } }), // a critical move rushed, but fine
    m(15, { grade: 'blunder' }), // theirs
    m(20, { grade: 'blunder', time: { secs: 1, kind: 'critical' } }), // rushed and wrong
    m(24, { time: { secs: 40, kind: 'routine' } }), // routine move that ate the clock
    m(30, { grade: 'miss' }),
    m(33, { grade: 'mistake' }),
  ];

  it('your moments, in move order, with why each matters', () => {
    expect(keyMoments(plies, 'you', 5)).toEqual([
      { ply: 10, kind: 'mistake', rushed: false },
      { ply: 14, kind: 'rushed', rushed: true },
      { ply: 20, kind: 'blunder', rushed: true },
      { ply: 24, kind: 'slow', rushed: false },
      { ply: 30, kind: 'miss', rushed: false },
    ]);
  });

  it('keeps the most important when there are too many', () => {
    expect(keyMoments(plies, 'you', 3).map((k) => k.ply)).toEqual([10, 20, 30]);
  });

  it('the opponent’s errors, or both sides', () => {
    expect(keyMoments(plies, 'opp', 6).map((k) => [k.ply, k.kind])).toEqual([[15, 'theirs'], [33, 'theirs']]);
    expect(keyMoments(plies, 'both', 4).map((k) => k.ply)).toEqual([10, 15, 20, 30]);
  });

  it('a clean game has none', () => {
    expect(keyMoments([m(0), m(1), m(2)], 'both', 6)).toEqual([]);
  });

  it('uses the time control’s “fast”', () => {
    const p = [m(4, { time: { secs: 8, kind: 'critical' } })];
    expect(keyMoments(p, 'you', 6, 15)).toEqual([{ ply: 4, kind: 'rushed', rushed: true }]);
    expect(keyMoments(p, 'you', 6, 5)).toEqual([]);
  });
});

describe('momentLabel', () => {
  it('says why the moment is key', () => {
    expect(momentLabel({ ply: 20, kind: 'blunder', rushed: true })).toBe('A blunder, played fast on a critical move');
    expect(momentLabel({ ply: 14, kind: 'rushed', rushed: true })).toBe('Only one move held, and you played fast');
    expect(momentLabel({ ply: 24, kind: 'slow', rushed: false })).toBe('A routine move that used a lot of clock');
    expect(momentLabel({ ply: 15, kind: 'theirs', rushed: false })).toBe('Your opponent went wrong');
  });
});
