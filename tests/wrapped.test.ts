import { describe, expect, it } from 'vitest';
import type { Game } from '../src/types';
import { buildWrapped, wrappedCards, wrappedSeason, MIN_WRAPPED_GAMES } from '../src/wrapped/stats';

let seq = 0;
/** A game ending on a local date; everything else defaulted. */
function g(month: number, day: number, over: Partial<Game> = {}): Game {
  seq++;
  return {
    id: `g${seq}`, url: `https://lichess.org/g${seq}`, source: 'lichess', end: new Date(2026, month - 1, day, 12, seq % 60).getTime(),
    color: seq % 2 ? 'white' : 'black', timeClass: 'blitz', control: '180+2', rated: true, outcome: 'W', how: 'resigned',
    rating: 1500, oppRating: 1500, opp: `opp${seq}`, opening: 'Italian Game', plies: 60, clocks: [], pgn: '', ...over,
  };
}

/** n games in one month, alternating results by the pattern string (W/D/L). */
function month(m: number, pattern: string, over: Partial<Game> = {}): Game[] {
  return [...pattern].map((o, i) => g(m, 1 + (i % 27), { outcome: o as Game['outcome'], ...over }));
}

describe('buildWrapped', () => {
  it('needs enough games in the year', () => {
    expect(buildWrapped(month(3, 'WWWWW'), 2026)).toBeNull();
    expect(MIN_WRAPPED_GAMES).toBeGreaterThan(5);
  });

  it('only counts games that ended in that calendar year', () => {
    const old = [g(1, 1, { end: new Date(2025, 11, 31, 23, 0).getTime() })];
    const d = buildWrapped([...old, ...month(2, 'WWWWWLLLLLDD')], 2026)!;
    expect(d.games).toBe(12);
    expect(d.record).toMatchObject({ W: 5, L: 5, D: 2 });
  });

  it('tracks the rating in the main time control: start, end and peak with its month', () => {
    const games = [
      ...month(1, 'WWWWW', { rating: 1400 }),
      ...month(5, 'WWWWW', { rating: 1650 }),
      ...month(11, 'WWWWW', { rating: 1600 }),
      ...month(6, 'WW', { timeClass: 'rapid', rating: 2000 }),
    ];
    const d = buildWrapped(games, 2026)!;
    expect(d.rating).toEqual({ timeClass: 'blitz', start: 1400, end: 1600, peak: 1650, peakMonth: '2026-05' });
  });

  it('ignores unrated games for the rating', () => {
    const games = [...month(1, 'WWWWW', { rating: 1400 }), ...month(2, 'WWWWW', { rating: 3000, rated: false }), ...month(3, 'W', { rating: 1450 })];
    expect(buildWrapped(games, 2026)!.rating?.peak).toBe(1450);
  });

  it('picks the best-scoring month with enough games, and the busiest month', () => {
    const games = [...month(3, 'WWWWWWWWWL'), ...month(4, 'WWWWWWWWWWLLLLLLLLLLLL'), ...month(8, 'WWW')];
    const d = buildWrapped(games, 2026)!;
    expect(d.bestMonth).toEqual({ month: '2026-03', games: 10, score: 90 });
    expect(d.busiestMonth).toEqual({ month: '2026-04', games: 22 });
  });

  it('finds the most played opening per color', () => {
    const games = [
      ...month(1, 'WWWL', { color: 'white', opening: 'London System' }),
      ...month(1, 'WW', { color: 'white', opening: 'Italian Game' }),
      ...month(2, 'WLLL', { color: 'black', opening: 'Sicilian Defense' }),
      ...month(2, 'W', { color: 'black', opening: 'French Defense' }),
    ];
    const d = buildWrapped(games, 2026)!;
    expect(d.openings.white).toEqual({ name: 'London System', n: 4, score: 75 });
    expect(d.openings.black).toEqual({ name: 'Sicilian Defense', n: 4, score: 25 });
  });

  it('finds the longest win streak in game order', () => {
    const d = buildWrapped(month(6, 'WWLWWWWDWWL'), 2026)!;
    expect(d.winStreak).toBe(4);
  });

  it('finds the biggest upset win in a rated game', () => {
    const games = [
      ...month(2, 'LLLLLLLLLL', { oppRating: 1900 }),
      g(3, 3, { outcome: 'W', oppRating: 1720, opp: 'strong1' }),
      g(3, 4, { outcome: 'W', oppRating: 1850, opp: 'casual', rated: false }),
      g(3, 5, { outcome: 'W', oppRating: 1790, opp: 'strong2' }),
    ];
    expect(buildWrapped(games, 2026)!.upset).toMatchObject({ opp: 'strong2', oppRating: 1790, rating: 1500, gap: 290 });
  });

  it('has no upset when no win beat a higher-rated player', () => {
    expect(buildWrapped(month(1, 'WWWWWWWWWWWW', { oppRating: 1400 }), 2026)!.upset).toBeNull();
  });

  it('counts losses on time and the clock score in the main time control', () => {
    const low = [100, 100, 30, 30, 8, 5]; // white's clocks at even plies: 100, 30, 8 -> went under 10s
    const ok = [100, 100, 60, 60, 40, 40];
    const games = [
      ...month(1, 'LLLLLLLLLLLL', { clocks: low, how: 'timeout', color: 'white' }),
      ...month(2, 'WWWWWWWWWWWW', { clocks: ok, color: 'white' }),
    ];
    const d = buildWrapped(games, 2026)!;
    expect(d.clock).toEqual({ timeClass: 'blitz', timeoutLosses: 12, games: 24, lowScore: 0, notLowScore: 100 });
  });

  it('has no clock card for daily-only players', () => {
    expect(buildWrapped(month(1, 'WWWWWWWWWWWW', { timeClass: 'daily' }), 2026)!.clock).toBeNull();
  });
});

describe('wrappedCards', () => {
  const games = [
    ...month(1, 'WWWWWLLLLL', { rating: 1400, oppRating: 1450 }),
    ...month(5, 'WWWWWWWWWL', { rating: 1650, color: 'white', opening: 'London System' }),
    g(5, 20, { outcome: 'W', oppRating: 1800, opp: 'bigfish' }),
  ];

  it('opens with the year and ends with an invitation, cards in between', () => {
    const cards = wrappedCards(buildWrapped(games, 2026)!);
    expect(cards[0].id).toBe('year');
    expect(cards[0].big).toBe('21');
    expect(cards.map((c) => c.id)).toContain('rating');
    expect(cards.map((c) => c.id)).toContain('upset');
    expect(cards.at(-1)!.id).toBe('next');
  });

  it('leaves out cards with no data', () => {
    const cards = wrappedCards(buildWrapped(month(1, 'WWWWWWWWWWWW', { timeClass: 'daily', oppRating: 1400 }), 2026)!);
    const ids = cards.map((c) => c.id);
    expect(ids).not.toContain('clock');
    expect(ids).not.toContain('upset');
  });

  it('writes plural words correctly', () => {
    const one = wrappedCards(buildWrapped([...month(1, 'LLLLLLLLLLL'), g(2, 1, { outcome: 'W' })], 2026)!);
    expect(one.find((c) => c.id === 'streak')!.line).toMatch(/\b1 win\b/);
    expect(one[0].sub).toMatch(/1 win, 0 draws, 11 losses/);
  });
});

describe('wrappedSeason', () => {
  it('runs from December 1 through January of the next year', () => {
    expect(wrappedSeason(new Date(2026, 10, 30))).toBeNull();
    expect(wrappedSeason(new Date(2026, 11, 1))).toBe(2026);
    expect(wrappedSeason(new Date(2027, 0, 31))).toBe(2026);
    expect(wrappedSeason(new Date(2027, 1, 1))).toBeNull();
  });
});
