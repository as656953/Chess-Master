import { describe, expect, it } from 'vitest';
import { streakInfo, todayKey, todaysCards, DAILY_CARD_CAP } from '../src/train/state';
import { justPlayed, rollVisit, sinceVisit, sparkPoints } from '../src/today/logic';
import type { Game } from '../src/types';

const now = new Date(2026, 11, 21, 12);
const d = (n: number) => todayKey(new Date(2026, 11, 21 - n));

describe('streak with a weekly freeze', () => {
  it('counts consecutive days like before', () => {
    expect(streakInfo([d(0), d(1), d(2)], now)).toEqual({ n: 3, frozen: [] });
    expect(streakInfo([d(1), d(2)], now)).toEqual({ n: 2, frozen: [] });
    expect(streakInfo([], now)).toEqual({ n: 0, frozen: [] });
  });

  it('bridges one missed day with the freeze', () => {
    expect(streakInfo([d(0), d(2), d(3)], now)).toEqual({ n: 3, frozen: [d(1)] });
  });

  it('covers yesterday when today is not trained yet', () => {
    expect(streakInfo([d(2), d(3)], now)).toEqual({ n: 2, frozen: [d(1)] });
  });

  it('never bridges two missed days in a row', () => {
    expect(streakInfo([d(0), d(3)], now)).toEqual({ n: 1, frozen: [] });
  });

  it('allows one freeze a week, not two', () => {
    // missed d(1) and d(3): the second gap is inside the same week
    expect(streakInfo([d(0), d(2), d(4), d(5)], now)).toEqual({ n: 2, frozen: [d(1)] });
    // missed d(1) and d(9): a week apart, both bridged
    const days = [0, 2, 3, 4, 5, 6, 7, 8, 10].map(d);
    expect(streakInfo(days, now)).toEqual({ n: 9, frozen: [d(1), d(9)] });
  });
});

describe('daily card cap', () => {
  it('shows at most the cap and says how many wait', () => {
    const due = Array.from({ length: 34 }, (_, i) => i);
    expect(todaysCards(due)).toEqual({ today: due.slice(0, DAILY_CARD_CAP), waiting: 34 - DAILY_CARD_CAP });
    expect(todaysCards([1, 2])).toEqual({ today: [1, 2], waiting: 0 });
  });
});

const game = (end: number, outcome: 'W' | 'D' | 'L', rating: number, timeClass = 'blitz'): Game => ({
  id: String(end), url: '', source: 'chesscom', end, color: 'white', timeClass, control: '180+2', rated: true,
  outcome, how: 'resigned', rating, oppRating: 1200, opp: 'x', opening: 'x', plies: 40, clocks: [], pgn: '',
});

describe('since your last visit', () => {
  it('counts games, results and the rating change after the previous visit', () => {
    const games = [game(100, 'W', 1200), game(200, 'L', 1210), game(300, 'W', 1205), game(400, 'D', 1215), game(500, 'W', 1300, 'bullet')];
    expect(sinceVisit(games, 150, 'blitz')).toEqual({ games: 3, W: 1, D: 1, L: 1, ratingFrom: 1200, ratingTo: 1215 });
  });

  it('is empty on a first visit or with nothing new', () => {
    expect(sinceVisit([game(100, 'W', 1200)], null, 'blitz')).toEqual({ games: 0, W: 0, D: 0, L: 0, ratingFrom: null, ratingTo: null });
    expect(sinceVisit([game(100, 'W', 1200)], 200, 'blitz').games).toBe(0);
  });

  it('moves the visit marker only when a new session starts', () => {
    expect(rollVisit(null, 1000, true)).toEqual({ prevAt: null, seenAt: 1000 });
    expect(rollVisit({ prevAt: null, seenAt: 1000 }, 5000, true)).toEqual({ prevAt: 1000, seenAt: 5000 });
    expect(rollVisit({ prevAt: 1000, seenAt: 5000 }, 6000, false)).toEqual({ prevAt: 1000, seenAt: 6000 });
  });
});

describe('just played', () => {
  it('is true within the last hour only', () => {
    const t = Date.now();
    expect(justPlayed(game(t - 30 * 60_000, 'W', 1), t)).toBe(true);
    expect(justPlayed(game(t - 2 * 3600_000, 'W', 1), t)).toBe(false);
  });
});

describe('sparkline', () => {
  it('maps values into the box, higher values higher up', () => {
    expect(sparkPoints([0, 10], 100, 20)).toBe('0,18 100,2');
    expect(sparkPoints([5, 5, 5], 100, 20)).toBe('0,10 50,10 100,10');
    expect(sparkPoints([7], 100, 20)).toBe('');
  });
});
