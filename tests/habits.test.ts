import { describe, expect, it } from 'vitest';
import { pickHabits } from '../src/report/habits';
import type { History } from '../src/stats/history';
import type { Patterns } from '../src/engine/patterns';

const wdl = (n: number, score: number) => ({ n, W: 0, D: 0, L: 0, score });

function history(over: Partial<History> = {}): History {
  return {
    total: 1000, first: 0, last: 0, byTimeClass: { blitz: wdl(1000, 50) }, mainTimeClass: 'blitz',
    byColor: { white: wdl(500, 50), black: wdl(500, 50) }, lossHow: [], timeTrouble: {},
    avgClockAfter15: 130, ratingGap: { vsHigher: wdl(100, 20), vsSimilar: wdl(800, 50), vsLower: wdl(100, 80) },
    tilt: { afterLoss: wdl(300, 50), afterWin: wdl(300, 50) }, openings: [], monthly: [], ...over,
  };
}

function patterns(over: Partial<Patterns> = {}): Patterns {
  return {
    games: 50, userMoves: 2000, acpl: 60, labels: {}, byPhase: {}, byClock: {}, avgClockAfterMove15: 130,
    blundersAllowingCapture: {}, blundersTotal: 0, oppBlunders: 0, missedPunish: 0, thrown: 0, thrownHow: {},
    gamesWithHungPiece: 0, worst: [], ...over,
  };
}

describe('pickHabits', () => {
  it('puts the clock first when time trouble costs the most', () => {
    const h = history({
      timeTrouble: { blitz: { games: 1000, hitUnder10s: 400, share: 0.4, scoreWhenLow: 25, scoreWhenNot: 65, low: wdl(400, 25), notLow: wdl(600, 65) } },
    });
    const habits = pickHabits(h, patterns({ thrown: 3, gamesWithHungPiece: 2 }));
    expect(habits[0].id).toBe('clock');
    expect(habits[0].body).toContain('25%');
    expect(habits[0].body).toContain('65%');
  });

  it('keeps a strong clock effect first even when recent engine habits look bigger', () => {
    // Real case: 34% of blitz games under 10s, 30.5% vs 60.8%, plus a busy engine review.
    const h = history({
      timeTrouble: { blitz: { games: 2577, hitUnder10s: 866, share: 0.336, scoreWhenLow: 30.5, scoreWhenNot: 60.8, low: wdl(866, 30.5), notLow: wdl(1711, 60.8) } },
    });
    const p = patterns({ games: 50, oppBlunders: 128, missedPunish: 45, gamesWithHungPiece: 11, thrown: 11, blundersAllowingCapture: { queen: 5, rook: 7 } });
    const ids = pickHabits(h, p).map((x) => x.id);
    expect(ids[0]).toBe('clock');
    expect(ids).toContain('hanging');
    expect(ids).toContain('conversion');
  });

  it('gives a time-control-specific clock rule', () => {
    const h = history({
      mainTimeClass: 'bullet',
      timeTrouble: { bullet: { games: 1000, hitUnder10s: 500, share: 0.5, scoreWhenLow: 43, scoreWhenNot: 79, low: wdl(500, 43), notLow: wdl(500, 79) } },
    });
    const clock = pickHabits(h, null).find((x) => x.id === 'clock')!;
    expect(clock.body).toContain('3 seconds');
    expect(clock.body).not.toContain('Below one minute');
  });

  it('suggests a stop rule only when results really drop after a loss', () => {
    const tilted = history({ tilt: { afterLoss: wdl(300, 38), afterWin: wdl(300, 55) } });
    expect(pickHabits(tilted, patterns()).map((x) => x.id)).toContain('tilt');
    expect(pickHabits(history(), patterns()).map((x) => x.id)).not.toContain('tilt');
  });

  it('flags a weak opening only with enough games', () => {
    const h = history({ openings: [
      { color: 'black', name: 'Sicilian Defense', n: 60, W: 0, D: 0, L: 0, score: 38 },
      { color: 'white', name: 'Italian Game', n: 10, W: 0, D: 0, L: 0, score: 20 },
    ] });
    const op = pickHabits(h, patterns()).find((x) => x.id === 'opening');
    expect(op?.body).toContain('Sicilian Defense');
    expect(op?.body).not.toContain('Italian');
  });

  it('works without an engine review (history only) and returns at most 3', () => {
    const h = history({
      timeTrouble: { blitz: { games: 1000, hitUnder10s: 300, share: 0.3, scoreWhenLow: 30, scoreWhenNot: 60, low: wdl(300, 30), notLow: wdl(700, 60) } },
      tilt: { afterLoss: wdl(300, 38), afterWin: wdl(300, 55) },
      openings: [{ color: 'black', name: 'French Defense', n: 80, W: 0, D: 0, L: 0, score: 40 }],
    });
    const habits = pickHabits(h, null);
    expect(habits.length).toBeLessThanOrEqual(3);
    expect(habits.length).toBeGreaterThan(0);
  });
});

describe('think habit (Clock Sense)', async () => {
  const { pickHabits } = await import('../src/report/habits');
  const { thinkProfile } = await import('../src/stats/think');
  const mv = (o: object, n: number) => Array.from({ length: n }, (_, i) => ({ gap: 0.3, legal: 30, recapture: false, secs: 2, winDrop: 0, label: null, moveNo: i + 1, ...o }));
  const h = { timeTrouble: {}, mainTimeClass: 'blitz', lossHow: [], openings: [], total: 100, tilt: { afterLoss: { n: 0, score: 50 }, afterWin: { n: 0, score: 50 } } } as never;
  const p = { games: 10, gamesWithHungPiece: 0, thrown: 0, oppBlunders: 0, missedPunish: 0, byPhase: {}, blundersAllowingCapture: {} } as never;

  it('appears when fast critical moves go wrong much more often than slow ones', () => {
    const think = thinkProfile([{ id: 'g', url: 'u', moves: [...mv({ label: 'blunder' }, 6), ...mv({}, 10), ...mv({ secs: 20 }, 10)] }]);
    const habits = pickHabits(h, p, 3, think);
    expect(habits[0]?.id).toBe('think');
    expect(habits[0].body).toMatch(/less than 5 seconds/);
  });

  it('stays away when slow thinking doesn’t help', () => {
    const think = thinkProfile([{ id: 'g', url: 'u', moves: [...mv({ label: 'blunder' }, 6), ...mv({}, 10), ...mv({ secs: 20, label: 'blunder' }, 6), ...mv({ secs: 20 }, 4)] }]);
    expect(pickHabits(h, p, 3, think).some((x) => x.id === 'think')).toBe(false);
  });
});

describe('habit figures (the big number on each report row)', () => {
  it('every habit carries a figure, and the opening habit names its line', () => {
    const h = history({
      timeTrouble: { blitz: { games: 1000, hitUnder10s: 400, share: 0.4, scoreWhenLow: 25, scoreWhenNot: 65, low: wdl(400, 25), notLow: wdl(600, 65) } },
      openings: [{ color: 'black', name: 'Sicilian Defense', n: 80, W: 0, D: 0, L: 0, score: 38 }],
      tilt: { afterLoss: wdl(300, 40), afterWin: wdl(300, 55) },
    });
    const p = patterns({
      thrown: 9, gamesWithHungPiece: 12, oppBlunders: 40, missedPunish: 20,
      byPhase: { middlegame: { moves: 900, acpl: 50, blunders: 9, blunderRate: 1 }, endgame: { moves: 300, acpl: 70, blunders: 9, blunderRate: 3 } },
    });
    const all = pickHabits(h, p, 99);
    expect(all.map((x) => x.id).sort()).toEqual(['clock', 'conversion', 'endgame', 'hanging', 'opening', 'punish', 'tilt']);
    for (const x of all) expect(x.figure?.value, x.id).toBeTruthy();
    expect(all.find((x) => x.id === 'clock')!.figure!.value).toBe('−40');
    expect(all.find((x) => x.id === 'opening')!.opening).toEqual({ name: 'Sicilian Defense', color: 'black' });
  });
});
