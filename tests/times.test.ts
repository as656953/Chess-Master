import { describe, expect, it } from 'vitest';
import { forcedPlies, medianCritical, plyTimes, secsText, timeNote, type PlyTime } from '../src/review/times';
import type { MoveRow } from '../src/engine/review';

const think = (gap: number | null, legal = 30, recapture = false) => ({ think: { gap, legal, recapture, secs: null } }) as unknown as MoveRow;

describe('plyTimes', () => {
  // 3+2: clocks are each mover's time left after their move, increment included
  const game = { control: '180+2', clocks: [178, 175, 160, 172, 158, 171] };

  it('gives both players’ seconds per move from the clocks', () => {
    expect(plyTimes(game, [], 6).map((t) => t.secs)).toEqual([4, 7, 20, 5, 4, 3]);
  });

  it('marks your moves critical, normal or routine from the review, opponent moves stay unclassified', () => {
    const rows = [think(0.3), null, think(0.01), null, think(0.08, 1)];
    expect(plyTimes(game, rows, 6).map((t) => t.kind)).toEqual(['critical', null, 'routine', null, 'routine', null]);
  });

  it('has no times for daily games or missing clocks', () => {
    expect(plyTimes({ control: '1/86400', clocks: [86000, 86000] }, [], 2).map((t) => t.secs)).toEqual([null, null]);
    expect(plyTimes({ control: '180+2', clocks: [] }, [], 2).map((t) => t.secs)).toEqual([null, null]);
  });
});

describe('forcedPlies', () => {
  it('marks a move as forced when it was the only legal move', () => {
    // white king in check from the rook on a8 with one escape square
    const onlyMove = 'r6k/8/8/8/8/8/1P6/K7 w - - 0 1'; // pawn on b2: Kb1 is the only escape
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(forcedPlies([onlyMove, start])).toEqual([true, false]);
  });
});

describe('timeNote', () => {
  const t = (secs: number | null, kind: PlyTime['kind']): PlyTime => ({ secs, kind });

  it('flags a critical move played fast, with your usual for this game', () => {
    expect(timeNote(t(2, 'critical'), { fast: 5, label: 'blunder', medianCritical: 14 }))
      .toBe('Critical: only one move held here, and you used 2s. On the critical moves of this game you usually took 14s. This was the place to spend them.');
    expect(timeNote(t(2, 'critical'), { fast: 5, label: null, medianCritical: null }))
      .toBe('Critical: only one move held here, and you used 2s.');
  });

  it('credits time well spent on a critical move', () => {
    expect(timeNote(t(18, 'critical'), { fast: 5, label: null, medianCritical: 9 })).toBe('Critical: only one move held, and you took 18s. The right place to think.');
    expect(timeNote(t(18, 'critical'), { fast: 5, label: 'mistake', medianCritical: 9 })).toBe('Critical: only one move held. You took 18s here, but it still slipped.');
  });

  it('flags a routine move that took too long, and says nothing about ordinary ones', () => {
    expect(timeNote(t(41, 'routine'), { fast: 5, label: null, medianCritical: null }))
      .toBe('Routine: 41s here. A forced move, a recapture or one where almost anything works should take under 5s.');
    expect(timeNote(t(8, 'routine'), { fast: 5, label: null, medianCritical: null })).toBeNull();
    expect(timeNote(t(30, 'normal'), { fast: 5, label: null, medianCritical: null })).toBeNull();
    expect(timeNote(t(null, 'critical'), { fast: 5, label: null, medianCritical: null })).toBeNull();
  });
});

describe('helpers', () => {
  it('medianCritical over your timed critical moves only', () => {
    expect(medianCritical([{ secs: 4, kind: 'critical' }, { secs: 30, kind: 'routine' }, { secs: 10, kind: 'critical' }, { secs: null, kind: 'critical' }])).toBe(7);
    expect(medianCritical([{ secs: 4, kind: 'normal' }])).toBeNull();
  });

  it('secsText: seconds under a minute, m:ss above, tenths under 10', () => {
    expect(secsText(2.4)).toBe('2.4s');
    expect(secsText(3)).toBe('3s');
    expect(secsText(41)).toBe('41s');
    expect(secsText(72)).toBe('1:12');
  });
});
