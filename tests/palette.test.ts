import { describe, expect, it } from 'vitest';
import { parseQuery, searchCommands, searchGames, type Command } from '../src/palette/search';
import type { Game } from '../src/types';

const g = (over: Partial<Game>): Game => ({
  id: 'x', url: '', source: 'lichess', end: Date.UTC(2026, 11, 1), color: 'white', timeClass: 'blitz', control: '180+2',
  rated: true, outcome: 'W', how: 'resigned', rating: 1500, oppRating: 1500, opp: 'someone', opening: 'Italian Game',
  plies: 40, clocks: [], pgn: '1. e4', ...over,
} as Game);

describe('parseQuery', () => {
  it('pulls result, color, time class and month words out of free text', () => {
    expect(parseQuery('loss caro black blitz')).toEqual({ result: 'L', color: 'black', timeClass: 'blitz', month: null, words: ['caro'] });
    expect(parseQuery('won vs magnus').result).toBe('W');
    expect(parseQuery('draws').result).toBe('D');
    expect(parseQuery('dec sicilian').month).toBe(11);
  });
});

describe('searchGames', () => {
  const games = [
    g({ id: 'a', opp: 'alice', opening: 'Caro Kann Defense', outcome: 'L', end: 3 }),
    g({ id: 'b', opp: 'bob', opening: 'Caro Kann Defense', outcome: 'W', end: 2 }),
    g({ id: 'c', opp: 'carlos', opening: 'Sicilian Defense', outcome: 'L', end: 1 }),
    g({ id: 'd', opp: 'dave', opening: 'Italian Game', outcome: 'L', end: 4, pgn: '' }),
  ];
  it('"loss caro" finds Caro-Kann losses, newest first', () => {
    expect(searchGames(games, 'loss caro').map((x) => x.id)).toEqual(['a']);
  });
  it('matches the opponent name', () => {
    expect(searchGames(games, 'car').map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(searchGames(games, 'carlos').map((x) => x.id)).toEqual(['c']);
  });
  it('needs at least one real filter, and skips games without moves', () => {
    expect(searchGames(games, '')).toEqual([]);
    expect(searchGames(games, 'loss').map((x) => x.id)).toEqual(['a', 'c']);
  });
  it('caps the list', () => {
    const many = Array.from({ length: 30 }, (_, i) => g({ id: `g${i}`, end: i }));
    expect(searchGames(many, 'italian', 8)).toHaveLength(8);
  });
});

describe('searchCommands', () => {
  const cmds: Command[] = [
    { id: 'train', label: 'Go to Train', keywords: ['practice', 'drill'], run: () => {} },
    { id: 'today', label: 'Go to Today', keywords: ['home'], run: () => {} },
    { id: 'scout', label: 'Scout an opponent', keywords: ['prepare'], run: () => {} },
  ];
  it('shows every command for an empty query', () => {
    expect(searchCommands(cmds, '')).toHaveLength(3);
  });
  it('ranks label prefix matches above keyword matches', () => {
    expect(searchCommands(cmds, 'pr').map((c) => c.id)).toEqual(['train', 'scout']);
    expect(searchCommands(cmds, 'scout').map((c) => c.id)).toEqual(['scout']);
  });
  it('matches every word, in any order', () => {
    expect(searchCommands(cmds, 'train go').map((c) => c.id)).toEqual(['train']);
    expect(searchCommands(cmds, 'zzz')).toEqual([]);
  });
});
