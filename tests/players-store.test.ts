import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { forgetPlayer, recentPlayers, rememberPlayer } from '../src/pipeline';
import { getItem, keysWithPrefix, resetStoreForTests, setItem } from '../src/store';

beforeEach(() => {
  resetStoreForTests();
  globalThis.indexedDB = new IDBFactory();
});

describe('recent players in storage', () => {
  it('remembers players newest first', async () => {
    await rememberPlayer('lichess', 'alice', { games: [], fetchedAt: 1 });
    await rememberPlayer('chesscom', 'bob', { games: [], fetchedAt: 2 });
    expect((await recentPlayers()).map((p) => p.name)).toEqual(['bob', 'alice']);
  });

  it('shows the last player of an older build when their games are still cached', async () => {
    await setItem('lichess:carol', { games: [{ id: 'g' }], fetchedAt: 5 });
    const list = await recentPlayers({ site: 'lichess', name: 'Carol' });
    expect(list).toMatchObject([{ site: 'lichess', name: 'Carol', games: 1, fetchedAt: 5 }]);
    expect(await recentPlayers({ site: 'lichess', name: 'nobody' })).toEqual([]);
  });

  it('forgetPlayer deletes that player’s games, review, training and reviews, and nobody else’s', async () => {
    await rememberPlayer('lichess', 'bob', { games: [], fetchedAt: 1 });
    await rememberPlayer('lichess', 'bobby', { games: [], fetchedAt: 1 });
    for (const k of ['lichess:bob', 'lichess:bob:review', 'lichess:bob:train', 'lichess:bobby', 'lichess:bobby:train']) await setItem(k, 1);
    await setItem('lichess:bob:m:12:r1:g1', [], 'reviews');
    await setItem('lichess:bobby:m:12:r1:g2', [], 'reviews');
    await forgetPlayer('lichess', 'Bob');
    expect(await keysWithPrefix('lichess:')).toEqual(['lichess:bobby', 'lichess:bobby:train']);
    expect(await keysWithPrefix('lichess:', 'reviews')).toEqual(['lichess:bobby:m:12:r1:g2']);
    expect((await recentPlayers()).map((p) => p.name)).toEqual(['bobby']);
    expect(await getItem('players')).toHaveLength(1);
  });
});
