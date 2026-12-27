import { describe, expect, it } from 'vitest';
import { personalRecords, recordsByGame, newRecords } from '../src/stats/records';
import { weekRecap } from '../src/today/recap';
import { projectGoal, parseGoal } from '../src/today/goal';
import type { Game } from '../src/types';

const DAY = 86_400_000;
let n = 0;
const g = (over: Partial<Game>): Game => ({
  id: `g${++n}`, url: '', source: 'lichess', end: 0, color: 'white', timeClass: 'blitz', control: '180+2', rated: true,
  outcome: 'W', how: 'resigned', rating: 1500, oppRating: 1500, opp: 'x', opening: 'Italian Game', plies: 60, clocks: [], pgn: '1. e4',
  ...over,
} as Game);

describe('personalRecords', () => {
  const games = [
    g({ id: 'a', end: 1, outcome: 'W', rating: 1500, plies: 80 }),
    g({ id: 'b', end: 2, outcome: 'W', rating: 1510, oppRating: 1700, plies: 50 }),
    g({ id: 'c', end: 3, outcome: 'W', rating: 1520, plies: 21 }),
    g({ id: 'd', end: 4, outcome: 'L', rating: 1560 }),
    g({ id: 'e', end: 5, outcome: 'W', rating: 1530, how: 'abandoned', plies: 4 }),
    g({ id: 'r', end: 6, outcome: 'W', rating: 1900, timeClass: 'rapid' }),
  ];
  const acc = new Map([['a', 81.2], ['b', 93.4]]);
  const recs = personalRecords(games, 'blitz', acc);
  const by = (k: string) => recs.find((r) => r.kind === k);
  it('finds each record in the main time control only', () => {
    expect(by('peak')?.gameId).toBe('d');
    expect(by('peak')?.value).toBe(1560);
    expect(by('streak')).toMatchObject({ gameId: 'c', value: 3 });
    expect(by('upset')).toMatchObject({ gameId: 'b', value: 190 }); // 1700 vs your 1510 then
    expect(by('accuracy')).toMatchObject({ gameId: 'b', value: 93.4 });
  });
  it('a fastest win ignores abandoned games, and counts full moves', () => {
    expect(by('fastest')).toMatchObject({ gameId: 'c', value: 11 });
  });
  it('skips records that need more than one game to mean anything', () => {
    expect(personalRecords([g({ outcome: 'W' })], 'blitz', new Map())).toEqual([]);
  });
  it('groups by game, and lists the ones set after a time', () => {
    expect(recordsByGame(recs).get('b')?.map((r) => r.kind).sort()).toEqual(['accuracy', 'upset']);
    expect(newRecords(recs, 3).map((r) => r.gameId).sort()).toEqual(['d']);
  });
});

describe('weekRecap', () => {
  const now = new Date(2026, 11, 28, 9).getTime(); // a Monday
  const lastWeek = (d: number, over: Partial<Game> = {}) => g({ end: new Date(2026, 11, 21 + d, 20).getTime(), ...over });
  it('sums last Monday–Sunday and compares with the week before', () => {
    const games = [
      lastWeek(0, { outcome: 'W', rating: 1500 }), lastWeek(2, { outcome: 'L', rating: 1492 }), lastWeek(6, { outcome: 'W', rating: 1510 }),
      g({ end: new Date(2026, 11, 16, 20).getTime(), rating: 1490 }),
    ];
    const r = weekRecap(games, 'blitz', now, new Map([[games[0].id, 80], [games[3].id, 70]]))!;
    expect(r).toMatchObject({ games: 3, W: 2, D: 0, L: 1, ratingFrom: 1490, ratingTo: 1510, prevGames: 1 });
    expect(r.accuracy).toBe(80);
    expect(r.prevAccuracy).toBe(70);
    expect(r.label).toBe('Dec 21 – Dec 27');
  });
  it('is null without games last week', () => {
    expect(weekRecap([], 'blitz', now, new Map())).toBeNull();
  });
});

describe('goal projection', () => {
  const now = Date.UTC(2026, 11, 27);
  const pts = (perDay: number) => Array.from({ length: 30 }, (_, i) => ({ t: now - (29 - i) * DAY, rating: 1400 + i * perDay }));
  it('on pace: the trend reaches the target before the date', () => {
    const p = projectGoal(pts(2), { target: 1500, by: now + 60 * DAY }, now);
    expect(p.status).toBe('on-pace');
    expect(p.perWeek).toBe(14);
  });
  it('behind: says so, with the pace it would need', () => {
    const p = projectGoal(pts(0.5), { target: 1600, by: now + 30 * DAY }, now);
    expect(p.status).toBe('behind');
    expect(p.neededPerWeek).toBeGreaterThan(p.perWeek);
  });
  it('reached, and too little data', () => {
    expect(projectGoal(pts(2), { target: 1450, by: now + DAY }, now).status).toBe('reached');
    expect(projectGoal(pts(2).slice(0, 3), { target: 1600, by: now + DAY }, now).status).toBe('unknown');
  });
  it('parseGoal keeps only a sane stored goal', () => {
    expect(parseGoal('{"target":1500,"by":1800000000000,"tc":"blitz"}')).toEqual({ target: 1500, by: 1800000000000, tc: 'blitz' });
    expect(parseGoal('{"target":"1500"}')).toBeNull();
    expect(parseGoal('{"target":99999,"by":1,"tc":"blitz"}')).toBeNull();
    expect(parseGoal('nope')).toBeNull();
  });
});

describe('fastest win (regression)', () => {
  it('ignores a resignation after a move or two, and wins on time', () => {
    const games = [
      g({ id: 'quit', end: 1, plies: 2, how: 'resigned' }),
      g({ id: 'flag', end: 2, plies: 24, how: 'timeout' }),
      g({ id: 'real', end: 3, plies: 41, how: 'checkmated' }),
    ];
    expect(personalRecords(games, 'blitz', new Map()).find((r) => r.kind === 'fastest')).toMatchObject({ gameId: 'real', value: 21 });
  });
});
