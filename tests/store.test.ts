import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { getItem, setItem, getMany, deletePrefix, keysWithPrefix, resetStoreForTests } from '../src/store';

/** Write a key the way v0.3 did: database version 1, one "kv" store. */
function seedV1(key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('chess-coach', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

beforeEach(() => {
  resetStoreForTests();
  globalThis.indexedDB = new IDBFactory();
});

describe('store v2', () => {
  it('keeps data written by v1 (training progress survives the upgrade)', async () => {
    await seedV1('lichess:bob:train', { days: ['2026-12-20'] });
    expect(await getItem('lichess:bob:train')).toEqual({ days: ['2026-12-20'] });
  });

  it('has a separate reviews store', async () => {
    await setItem('chesscom:g1', [1, 2], 'reviews');
    expect(await getItem('chesscom:g1', 'reviews')).toEqual([1, 2]);
    expect(await getItem('chesscom:g1')).toBeUndefined();
  });

  it('getMany returns only the keys that exist', async () => {
    await setItem('a', 1, 'reviews');
    await setItem('c', 3, 'reviews');
    const m = await getMany<number>(['a', 'b', 'c'], 'reviews');
    expect([...m]).toEqual([['a', 1], ['c', 3]]);
  });

  it('deletePrefix removes one player and leaves the others', async () => {
    await setItem('lichess:bob', 1);
    await setItem('lichess:bob:train', 2);
    await setItem('lichess:bobby', 3);
    await deletePrefix('lichess:bob:');
    await deletePrefix('lichess:bob', { exact: true });
    expect(await keysWithPrefix('lichess:')).toEqual(['lichess:bobby']);
  });
});
