import { describe, expect, it } from 'vitest';
import { reviewWithCache, verifyWithCache, type MoveCache, type Verdict, type VerdictCache } from '../src/engine/review-cache';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { Game } from '../src/types';

const game = (id: string): Game => ({
  id, url: `u/${id}`, source: 'lichess', end: Number(id.slice(1)), color: 'white', timeClass: 'blitz', control: '180+2',
  rated: true, outcome: 'W', how: 'resigned', rating: 1500, oppRating: 1500, opp: 'x', opening: 'x', plies: 40, clocks: [], pgn: 'pgn',
});
const rows = (id: string) => [{ ply: 1, san: `move-${id}` }] as unknown as MoveRow[];

function memCache(): MoveCache & { data: Map<string, MoveRow[]> } {
  const data = new Map<string, MoveRow[]>();
  return {
    data,
    async getMany(ids) { return new Map(ids.filter((i) => data.has(i)).map((i) => [i, data.get(i)!])); },
    async put(id, moves) { data.set(id, moves); },
  };
}

function counter() {
  const seen: string[] = [];
  const reviewOne = async (g: Game): Promise<GameReview> => { seen.push(g.id); return { game: g, moves: rows(g.id) }; };
  return { seen, reviewOne };
}

const opts = { onProgress: () => {}, isCancelled: () => false };

describe('reviewWithCache', () => {
  it('analyses every game the first time and caches each one', async () => {
    const cache = memCache();
    const c = counter();
    const out = await reviewWithCache([game('g1'), game('g2')], c.reviewOne, cache, opts);
    expect(c.seen).toEqual(['g1', 'g2']);
    expect(out?.map((r) => r.game.id)).toEqual(['g1', 'g2']);
    expect([...cache.data.keys()]).toEqual(['g1', 'g2']);
  });

  it('after one new game, sends only that game to the engine and returns the same result as a full run', async () => {
    const cache = memCache();
    await reviewWithCache([game('g1'), game('g2')], counter().reviewOne, cache, opts);
    const c = counter();
    const games = [game('g2'), game('g3')];
    const out = await reviewWithCache(games, c.reviewOne, cache, opts);
    expect(c.seen).toEqual(['g3']);
    const full = await reviewWithCache(games, counter().reviewOne, memCache(), opts);
    expect(out).toEqual(full);
  });

  it('rebuilds reviews from the in-memory games, so cached entries carry no PGN', async () => {
    const cache = memCache();
    await reviewWithCache([game('g1')], counter().reviewOne, cache, opts);
    expect(JSON.stringify([...cache.data.values()])).not.toContain('pgn');
  });

  it('skips a game the engine cannot read and does not cache it', async () => {
    const cache = memCache();
    const reviewOne = async (g: Game): Promise<GameReview> => {
      if (g.id === 'g2') throw new Error('bad pgn');
      return { game: g, moves: rows(g.id) };
    };
    const out = await reviewWithCache([game('g1'), game('g2')], reviewOne, cache, opts);
    expect(out?.map((r) => r.game.id)).toEqual(['g1']);
    expect(cache.data.has('g2')).toBe(false);
  });

  it('returns null when cancelled, keeping what it already finished', async () => {
    const cache = memCache();
    let n = 0;
    const out = await reviewWithCache([game('g1'), game('g2')], counter().reviewOne, cache, {
      onProgress: () => {}, isCancelled: () => n++ > 0,
    });
    expect(out).toBeNull();
    expect([...cache.data.keys()]).toEqual(['g1']);
  });

  it('reports progress over the games that need the engine only', async () => {
    const cache = memCache();
    await reviewWithCache([game('g1')], counter().reviewOne, cache, opts);
    const ticks: [number, number][] = [];
    await reviewWithCache([game('g1'), game('g2')], counter().reviewOne, cache, {
      ...opts, onProgress: (done, total) => ticks.push([done, total]),
    });
    expect(ticks).toEqual([[0, 1], [1, 1]]);
  });
});

describe('verifyWithCache', () => {
  const cand = (id: string, ply: number) => ({ game: game(id), move: { ply } as MoveRow });
  const moment = (c: ReturnType<typeof cand>) => ({ ...c, cpBefore: 0, cpAfter: -500, best: 'e4', bestUci: 'e2e4', bestFrom: 'e2', bestTo: 'e4', refutation: [] });

  function memVerdicts(): VerdictCache & { data: Map<string, Verdict> } {
    const data = new Map<string, Verdict>();
    return {
      data,
      async getMany(keys) { return new Map(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)!])); },
      async put(k, v) { data.set(k, v); },
    };
  }

  it('re-checks only positions it has not judged before, and remembers rejections too', async () => {
    const cache = memVerdicts();
    const checked: string[] = [];
    const verifyOne = async (c: ReturnType<typeof cand>) => { checked.push(`${c.game.id}:${c.move.ply}`); return c.move.ply === 2 ? null : moment(c); };
    const cands = [cand('g1', 1), cand('g1', 2), cand('g2', 5)];
    const first = await verifyWithCache(cands, verifyOne, cache, { keep: 6 });
    expect(first.map((m) => m.move.ply)).toEqual([1, 5]);
    checked.length = 0;
    const again = await verifyWithCache([...cands, cand('g3', 7)], verifyOne, cache, { keep: 6 });
    expect(checked).toEqual(['g3:7']);
    expect(again.map((m) => m.move.ply)).toEqual([1, 5, 7]);
  });

  it('stops at keep and stores moments without the PGN', async () => {
    const cache = memVerdicts();
    const out = await verifyWithCache([cand('g1', 1), cand('g2', 1), cand('g3', 1)], async (c) => moment(c), cache, { keep: 2 });
    expect(out).toHaveLength(2);
    expect(cache.data.size).toBe(2);
    expect(JSON.stringify([...cache.data.values()])).not.toContain('pgn');
    expect(out[0].game.pgn).toBe('pgn');
  });
});
