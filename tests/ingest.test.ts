import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fetchChesscom, UserNotFoundError } from '../src/ingest/chesscom';
import { fetchLichess } from '../src/ingest/lichess';

// one real player's recent chess.com games: gitignored, so these tests run locally and skip in CI
const RECENT = new URL('./fixtures/golden/recent.json', import.meta.url);
const hasRecent = existsSync(RECENT);
const recent = hasRecent ? JSON.parse(readFileSync(RECENT, 'utf8')) : [];
const ndjson = readFileSync(new URL('./fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe.runIf(hasRecent)('fetchChesscom', () => {
  it('walks the archives in order, reports progress, and skips months before `since`', async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith('/games/archives')) {
        return jsonRes({ archives: ['https://api.chess.com/pub/player/me/games/2026/10', 'https://api.chess.com/pub/player/me/games/2026/12'] });
      }
      return jsonRes({ games: recent.slice(0, 3) });
    });
    const progress: number[] = [];
    const games = await fetchChesscom('magmuscarlsun', {
      fetcher, onProgress: (p) => progress.push(p.done), sinceMonth: '2026-11',
    });
    expect(calls.some((u) => u.endsWith('2026/10'))).toBe(false);
    expect(calls.at(-1)).toContain('2026/12');
    expect(games).toHaveLength(3);
    expect(progress.at(-1)).toBe(1);
  });

  it('throws UserNotFoundError on 404', async () => {
    const fetcher = vi.fn(async () => jsonRes({ code: 0, message: 'not found' }, 404));
    await expect(fetchChesscom('nobody-xyz', { fetcher })).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('rejects usernames with unsafe characters before any request', async () => {
    const fetcher = vi.fn();
    await expect(fetchChesscom('../etc', { fetcher })).rejects.toThrow(/username/i);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('fetchLichess', () => {
  it('parses an ndjson stream into games and reports counts', async () => {
    const fetcher = vi.fn(async (url: string) => {
      expect(url).toContain('/api/games/user/EricRosen');
      expect(url).toContain('clocks=true');
      return new Response(ndjson, { status: 200 });
    });
    const counts: number[] = [];
    const games = await fetchLichess('EricRosen', { fetcher, onProgress: (p) => counts.push(p.games) });
    expect(games.length).toBe(6);
    expect(counts.at(-1)).toBe(6);
  });

  it('throws UserNotFoundError on 404', async () => {
    const fetcher = vi.fn(async () => new Response('{"error":"Not found"}', { status: 404 }));
    await expect(fetchLichess('nobody-xyz', { fetcher })).rejects.toBeInstanceOf(UserNotFoundError);
  });
  it('asks for games before a time with until (fetching older history for Pro)', async () => {
    let seen = '';
    const fetcher = vi.fn(async (url: string) => { seen = url; return new Response('', { status: 200 }); });
    await fetchLichess('EricRosen', { fetcher, until: 1797800000000 });
    expect(new URL(seen).searchParams.get('until')).toBe('1797800000000');
    expect(new URL(seen).searchParams.get('max')).toBeNull();
  });
});
