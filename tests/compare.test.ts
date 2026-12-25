import { describe, expect, it } from 'vitest';
import { compareRows, compareSection, MIN_COMPARE_GAMES } from '../src/report/compare';
import { gameAccuracy } from '../src/engine/accuracy';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { History } from '../src/stats/history';
import type { Game } from '../src/types';

/** A 20-ply game where the user (white) plays even moves; `blunderAt` makes one user move drop 3 pawns. */
function review(id: string, timeClass: string, opts: { secs?: number; gap?: number; blunderAt?: number } = {}): GameReview {
  let cp = 20;
  const moves = Array.from({ length: 20 }, (_, ply): MoveRow => {
    const user = ply % 2 === 0;
    const drop = user && ply === opts.blunderAt ? 300 : 0;
    const before = user ? cp : -cp;
    const after = before - drop;
    cp = user ? after : -after;
    return {
      ply, moveNo: Math.floor(ply / 2) + 1, mover: user ? 'user' : 'opp', fen: '', san: 'x', from: 'a1', to: 'a2',
      best: null, bestFrom: null, bestTo: null, pv: [], cpBefore: before, cpAfter: after, cpl: drop,
      winDrop: drop ? 0.3 : 0, label: drop ? 'blunder' : null, clock: null, phase: 'middlegame', replyCaptures: null,
      think: user ? { gap: opts.gap ?? 0.2, legal: 30, recapture: false, secs: opts.secs ?? 10 } : undefined,
    };
  });
  return { game: { id, color: 'white', timeClass, url: '' } as Game, moves };
}

const reviews = (n: number, timeClass: string, opts: Parameters<typeof review>[2] = {}) =>
  Array.from({ length: n }, (_, i) => review(`${timeClass}${i}`, timeClass, opts));

function hist(timeClass: string, extra: Partial<History> = {}): History {
  return {
    mainTimeClass: timeClass,
    timeTrouble: { [timeClass]: { games: 100, hitUnder10s: 30, share: 0.3, scoreWhenLow: 35, scoreWhenNot: 60 } },
    openings: [
      { name: 'Sicilian Defense', color: 'black', n: 40, W: 20, D: 0, L: 20, score: 50 },
      { name: 'Italian Game', color: 'white', n: 60, W: 39, D: 0, L: 21, score: 65 },
    ],
    ...extra,
  } as unknown as History;
}

describe('compareRows', () => {
  it('one row per time control with enough reviewed games, in the order given', () => {
    const rows = compareRows([
      { timeClass: 'blitz', reviews: reviews(25, 'blitz', { secs: 2, blunderAt: 10 }), h: hist('blitz') },
      { timeClass: 'rapid', reviews: reviews(MIN_COMPARE_GAMES, 'rapid', { secs: 40 }), h: hist('rapid') },
    ]);
    expect(rows.map((r) => r.timeClass)).toEqual(['blitz', 'rapid']);
    const [blitz, rapid] = rows;
    expect(blitz.games).toBe(25);
    expect(blitz.accuracy).toBeCloseTo(gameAccuracy(reviews(1, 'blitz', { blunderAt: 10 })[0].moves).white!, 5);
    expect(rapid.accuracy).toBeGreaterThan(blitz.accuracy!);
    // every user move here is critical (gap 0.2); blitz plays them in 2 s (< 5 s fast), rapid in 40 s
    expect(blitz.fastCriticalErrorPct).toBe(10); // 1 blunder in 10 fast critical moves per game
    expect(rapid.fastCriticalErrorPct).toBeNull(); // none played fast
    expect(blitz.medianCritical).toBe(2);
    expect(rapid.medianCritical).toBe(40);
    expect(blitz.scoreUnder10).toBe(35);
    expect(blitz.topOpening).toEqual({ name: 'Italian Game', color: 'white', score: 65 }); // the most played
  });

  it('skips time controls under the minimum, and shows nothing with fewer than two left', () => {
    const rows = compareRows([
      { timeClass: 'blitz', reviews: reviews(25, 'blitz'), h: hist('blitz') },
      { timeClass: 'rapid', reviews: reviews(MIN_COMPARE_GAMES - 1, 'rapid'), h: hist('rapid') },
    ]);
    expect(rows).toEqual([]);
  });

  it('daily has no clock columns', () => {
    const rows = compareRows([
      { timeClass: 'blitz', reviews: reviews(25, 'blitz'), h: hist('blitz') },
      { timeClass: 'daily', reviews: reviews(25, 'daily'), h: hist('daily') },
    ]);
    const daily = rows[1];
    expect(daily.accuracy).not.toBeNull();
    expect([daily.fastCriticalErrorPct, daily.medianCritical, daily.medianRoutine, daily.scoreUnder10]).toEqual([null, null, null, null]);
  });

  it('no score under 10 s when the clock rarely got that low', () => {
    const quiet = hist('rapid', { timeTrouble: { rapid: { games: 100, hitUnder10s: 4, share: 0.04, scoreWhenLow: 0, scoreWhenNot: 55 } } } as Partial<History>);
    const rows = compareRows([
      { timeClass: 'blitz', reviews: reviews(25, 'blitz'), h: hist('blitz') },
      { timeClass: 'rapid', reviews: reviews(25, 'rapid'), h: quiet },
    ]);
    expect(rows[1].scoreUnder10).toBeNull();
  });
});

describe('compareSection', () => {
  it('marks the time control on screen, shows a dash for missing numbers, and nothing without rows', () => {
    const rows = compareRows([
      { timeClass: 'blitz', reviews: reviews(25, 'blitz'), h: hist('blitz') },
      { timeClass: 'daily', reviews: reviews(25, 'daily'), h: hist('daily') },
    ]);
    const html = compareSection(rows, 'daily');
    expect(html).toContain('How you play by time control');
    expect(html.match(/class="cmp-cur"/g)).toHaveLength(7); // header + 6 measures
    expect(html).toContain('<td class="cmp-cur">–</td>');
    expect(compareSection([], 'blitz')).toBe('');
  });
});
