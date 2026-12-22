import { describe, expect, it } from 'vitest';
import { upsertPlayer, removePlayer, isStale, timeAgo, parsePlayers, MAX_PLAYERS, STALE_MS, type PlayerEntry } from '../src/players';

const p = (name: string, lastOpened: number, site: PlayerEntry['site'] = 'lichess'): PlayerEntry =>
  ({ site, name, games: 10, fetchedAt: lastOpened, lastOpened });

describe('recent players', () => {
  it('puts the latest player first and replaces an existing entry (name case ignored)', () => {
    const list = upsertPlayer([p('alice', 1), p('Bob', 2)], { ...p('bob', 3), games: 99 });
    expect(list.map((x) => [x.name, x.games])).toEqual([['bob', 99], ['alice', 10]]);
  });
  it('keeps the same name on two sites apart', () => {
    expect(upsertPlayer([p('bob', 1, 'chesscom')], p('bob', 2, 'lichess'))).toHaveLength(2);
  });
  it(`keeps at most ${MAX_PLAYERS}`, () => {
    let list: PlayerEntry[] = [];
    for (let i = 0; i < MAX_PLAYERS + 3; i++) list = upsertPlayer(list, p(`p${i}`, i));
    expect(list).toHaveLength(MAX_PLAYERS);
    expect(list[0].name).toBe(`p${MAX_PLAYERS + 2}`);
  });
  it('does not change the list it was given', () => {
    const list = [p('a', 1)];
    upsertPlayer(list, p('b', 2));
    removePlayer(list, 'lichess', 'a');
    expect(list.map((x) => x.name)).toEqual(['a']);
  });
  it('removes one player', () => {
    expect(removePlayer([p('a', 1), p('b', 2)], 'lichess', 'A').map((x) => x.name)).toEqual(['b']);
  });
  it('drops malformed stored entries instead of crashing', () => {
    expect(parsePlayers([p('ok', 1), { site: 'x', name: 3 }, null, 'junk'])).toEqual([p('ok', 1)]);
    expect(parsePlayers(undefined)).toEqual([]);
  });
});

describe('staleness', () => {
  it('refreshes in the background only after the window', () => {
    expect(isStale(1000, 1000 + STALE_MS - 1)).toBe(false);
    expect(isStale(1000, 1000 + STALE_MS)).toBe(true);
    expect(isStale(0, 5)).toBe(true);
  });
});

describe('timeAgo', () => {
  const now = Date.UTC(2026, 11, 22, 12);
  it.each([
    [now - 20_000, 'just now'],
    [now - 5 * 60_000, '5 min ago'],
    [now - 2 * 3600_000, '2 h ago'],
    [now - 26 * 3600_000, 'yesterday'],
    [now - 4 * 86400_000, '4 days ago'],
  ])('%s → %s', (t, s) => expect(timeAgo(t, now)).toBe(s));
});
