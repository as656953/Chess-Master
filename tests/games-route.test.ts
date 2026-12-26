import { describe, expect, it } from 'vitest';
import { parseGamesRoute, gameHref } from '../src/review/route';
import { filterGames, DEFAULT_FILTER } from '../src/review/filters';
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
