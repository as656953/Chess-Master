import { describe, expect, it } from 'vitest';
import { parseGamesRoute, gameHref } from '../src/review/route';
import { filterGames, DEFAULT_FILTER, filterToQuery, filterFromQuery } from '../src/review/filters';
import type { Game } from '../src/types';

describe('games routes', () => {
  it('parses the list and a game, with an optional move', () => {
    expect(parseGamesRoute('#games')).toEqual({ view: 'list' });
    expect(parseGamesRoute('#games/6cb19adc-fddb-11f1')).toEqual({ view: 'game', id: '6cb19adc-fddb-11f1', ply: null });
    expect(parseGamesRoute('#games/AbCd1234?ply=23')).toEqual({ view: 'game', id: 'AbCd1234', ply: 23 });
  });
  it('round-trips gameHref', () => {
    expect(parseGamesRoute(gameHref('AbCd1234', 7))).toEqual({ view: 'game', id: 'AbCd1234', ply: 7 });
    expect(parseGamesRoute(gameHref('AbCd1234'))).toEqual({ view: 'game', id: 'AbCd1234', ply: null });
  });
  it('rejects other tabs and malformed ids or plies', () => {
    for (const h of ['', '#report', '#train', '#gamesx', '#games/', '#games/a', '#games/<x>', '#games/AbCd1234?ply=-1', '#games/AbCd1234?ply=abc', `#games/${'a'.repeat(80)}`]) {
      expect(parseGamesRoute(h), h).toBeNull();
    }
  });
});

const g = (id: string, o: Partial<Game> = {}): Game => ({
  id, url: '', source: 'chesscom', end: Number(id), color: 'white', timeClass: 'blitz', control: '180', rated: true, outcome: 'W', how: '',
  rating: 1200, oppRating: 1200, opp: 'someone', opening: 'Italian Game', plies: 60, clocks: [], pgn: '1. e4', ...o,
});

describe('filterGames', () => {
  const games = [
    g('1', { outcome: 'L', opening: 'Sicilian Defense', color: 'black' }),
    g('2', { timeClass: 'rapid' }),
    g('3', { outcome: 'D', opp: 'Magnus' }),
    g('4', { outcome: 'L', opening: 'Sicilian Defense Najdorf', color: 'black' }),
    g('5', { pgn: '' }),
  ];
  it('lists newest first and leaves out games with no moves', () => {
    expect(filterGames(games, DEFAULT_FILTER).map((x) => x.id)).toEqual(['4', '3', '2', '1']);
  });
  it('filters by result, colour and time class together', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, result: 'L', color: 'black' }).map((x) => x.id)).toEqual(['4', '1']);
    expect(filterGames(games, { ...DEFAULT_FILTER, timeClass: 'rapid' }).map((x) => x.id)).toEqual(['2']);
  });
  it('searches opening and opponent, case-insensitive', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, query: 'sicil' }).map((x) => x.id)).toEqual(['4', '1']);
    expect(filterGames(games, { ...DEFAULT_FILTER, query: 'MAGNUS' }).map((x) => x.id)).toEqual(['3']);
  });
  it('keeps only games against opponents with an official verdict', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, flagged: true }, new Set(['magnus'])).map((x) => x.id)).toEqual(['3']);
    expect(filterGames(games, { ...DEFAULT_FILTER, flagged: true }).map((x) => x.id)).toEqual([]);
  });
});

describe('more filters (v0.8)', () => {
  const DAY = 86_400_000;
  const now = 400 * DAY;
  const games = [
    g('a', { end: now - 5 * DAY, oppRating: 1300 }),
    g('b', { end: now - 60 * DAY, oppRating: 1210 }),
    g('c', { end: now - 200 * DAY, oppRating: 1100 }),
  ];
  const extra = { now, reviewed: new Set(['a', 'b']), blunders: new Set(['b']) };
  it('period: last 30 days, last 90 days', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, period: '30d' }, new Set(), extra).map((x) => x.id)).toEqual(['a']);
    expect(filterGames(games, { ...DEFAULT_FILTER, period: '90d' }, new Set(), extra).map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('opponent strength, by the report’s 50-point band', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, opp: 'higher' }, new Set(), extra).map((x) => x.id)).toEqual(['a']);
    expect(filterGames(games, { ...DEFAULT_FILTER, opp: 'similar' }, new Set(), extra).map((x) => x.id)).toEqual(['b']);
    expect(filterGames(games, { ...DEFAULT_FILTER, opp: 'lower' }, new Set(), extra).map((x) => x.id)).toEqual(['c']);
  });
  it('reviewed games, and games with a blunder of yours', () => {
    expect(filterGames(games, { ...DEFAULT_FILTER, review: 'reviewed' }, new Set(), extra).map((x) => x.id)).toEqual(['a', 'b']);
    expect(filterGames(games, { ...DEFAULT_FILTER, review: 'blunder' }, new Set(), extra).map((x) => x.id)).toEqual(['b']);
  });
});

describe('filter in the address', () => {
  it('round-trips through the query string and leaves defaults out', () => {
    const f = { ...DEFAULT_FILTER, result: 'L' as const, query: 'caro kann', period: '90d' as const };
    const q = filterToQuery(f);
    expect(q).toBe('r=L&q=caro+kann&p=90d');
    expect(filterFromQuery(q, ['blitz'])).toEqual(f);
    expect(filterToQuery(DEFAULT_FILTER)).toBe('');
  });
  it('drops anything invalid', () => {
    expect(filterFromQuery('r=X&c=green&tc=hyper&p=1y&o=gm&v=all&q=' + 'x'.repeat(100), ['blitz']))
      .toEqual({ ...DEFAULT_FILTER, query: 'x'.repeat(60) });
  });
  it('the games route accepts a filtered list', () => {
    expect(parseGamesRoute('#games?r=L')).toEqual({ view: 'list', query: 'r=L' });
  });
});
