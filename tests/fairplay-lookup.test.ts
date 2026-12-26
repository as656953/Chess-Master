import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { resetStoreForTests } from '../src/store';
import { checkOpponents, knownFlags } from '../src/fairplay/lookup';
import { FLAG_TTL } from '../src/fairplay/status';
import type { Game } from '../src/types';

beforeEach(() => {
  resetStoreForTests();
  globalThis.indexedDB = new IDBFactory();
});

const game = (id: string, opp: string, end: number): Game => ({ id, opp, end, outcome: 'L' } as Game);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('checkOpponents: chess.com', () => {
  it('asks once per opponent, one at a time, and caches the answers', async () => {
    const calls: string[] = [];
    let inFlight = 0, maxInFlight = 0;
    const fetcher = async (url: string) => {
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      calls.push(url);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
      return url.endsWith('/cheat') ? json({ status: 'closed:fair_play_violations' }) : url.endsWith('/gone') ? json({}, 404) : json({ status: 'basic' });
    };
    const games = [game('1', 'Cheat', 3), game('2', 'fine', 2), game('3', 'gone', 1)];
    const flagged = await checkOpponents('chesscom', games, { fetcher, now: 1000 });
    expect(flagged).toEqual(new Set(['cheat']));
    expect(calls).toEqual(['https://api.chess.com/pub/player/cheat', 'https://api.chess.com/pub/player/fine', 'https://api.chess.com/pub/player/gone']);
    expect(maxInFlight).toBe(1);
    // cached: a second run asks nothing, and the flag is known offline
    calls.length = 0;
    await checkOpponents('chesscom', games, { fetcher, now: 2000 });
    expect(calls).toEqual([]);
    expect(await knownFlags('chesscom', games)).toEqual(new Set(['cheat']));
    // a clear answer is asked again after its time, a flag never
    await checkOpponents('chesscom', games, { fetcher, now: 1000 + FLAG_TTL.clear + 1 });
    expect(calls).toEqual(['https://api.chess.com/pub/player/fine', 'https://api.chess.com/pub/player/gone']);
  });

  it('stops when the player leaves', async () => {
    const calls: string[] = [];
    let alive = true;
    const fetcher = async (url: string) => { calls.push(url); alive = false; return json({ status: 'basic' }); };
    await checkOpponents('chesscom', [game('1', 'a1', 2), game('2', 'b1', 1)], { fetcher, isCurrent: () => alive });
    expect(calls).toHaveLength(1);
  });
});

describe('checkOpponents: Lichess', () => {
  it('sends one POST with the names, and flags tosViolation only', async () => {
    const reqs: { url: string; body: unknown }[] = [];
    const fetcher = async (url: string, init?: RequestInit) => {
      reqs.push({ url, body: init?.body });
      return json([{ id: 'cheat', username: 'Cheat', tosViolation: true }, { id: 'closed', username: 'Closed', disabled: true }]);
    };
    const flagged = await checkOpponents('lichess', [game('1', 'Cheat', 3), game('2', 'closed', 2), game('3', 'missing', 1)], { fetcher });
    expect(reqs).toEqual([{ url: 'https://lichess.org/api/users', body: 'cheat,closed,missing' }]);
    expect(flagged).toEqual(new Set(['cheat']));
  });

  it('a failed request flags nobody', async () => {
    const fetcher = async () => json({ error: 'nope' }, 400);
    expect(await checkOpponents('lichess', [game('1', 'x1', 1)], { fetcher })).toEqual(new Set());
  });
});
