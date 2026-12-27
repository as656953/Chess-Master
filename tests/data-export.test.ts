import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { appLocalKeys, deleteAllLocalData, exportAllData, exportFilename } from '../src/account/data';
import { getItem, resetStoreForTests, setItem } from '../src/store';

class MemStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

beforeEach(() => {
  resetStoreForTests();
  Object.assign(globalThis, { localStorage: new MemStorage(), sessionStorage: new MemStorage() });
});

describe('your data', () => {
  it('finds only the app’s localStorage keys', () => {
    localStorage.setItem('cc:board', '{}');
    localStorage.setItem('other-site', 'x');
    expect(appLocalKeys(localStorage)).toEqual(['cc:board']);
  });

  it('exports everything saved, then deletes it all', async () => {
    localStorage.setItem('cc:goal:lichess:bob', '{"target":1500}');
    localStorage.setItem('other', 'keep');
    await setItem('lichess:bob:train', { days: ['2026-12-27'] });
    await setItem('lichess:bob:g1', [{ ply: 0 }], 'reviews');
    const out = await exportAllData(new Date('2026-12-27T10:00:00Z'));
    expect(out.app).toBe('chess-coach');
    expect(out.localStorage).toEqual({ 'cc:goal:lichess:bob': '{"target":1500}' });
    expect(out.kv['lichess:bob:train']).toEqual({ days: ['2026-12-27'] });
    expect(out.reviews['lichess:bob:g1']).toEqual([{ ply: 0 }]);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);

    await deleteAllLocalData();
    expect(await getItem('lichess:bob:train')).toBeUndefined();
    expect(await getItem('lichess:bob:g1', 'reviews')).toBeUndefined();
    expect(localStorage.getItem('cc:goal:lichess:bob')).toBeNull();
    expect(localStorage.getItem('other')).toBe('keep');
  });

  it('names the file by date', () => {
    expect(exportFilename(new Date('2026-12-27T10:00:00Z'))).toBe('chess-coach-data-2026-12-27.json');
  });
});

describe('your data: failures are reported (regression)', () => {
  it('delete throws when IndexedDB fails instead of claiming success', async () => {
    const real = globalThis.indexedDB;
    resetStoreForTests();
    Object.assign(globalThis, { indexedDB: { open: () => { throw new Error('blocked'); } } });
    try {
      await expect(deleteAllLocalData()).rejects.toThrow();
      await expect(exportAllData()).rejects.toThrow();
    } finally {
      Object.assign(globalThis, { indexedDB: real });
      resetStoreForTests();
    }
  });
});
