/**
 * Small IndexedDB store. Every call fails soft: the app works without a cache.
 *
 * v1: one "kv" store (games, the review summary, training state).
 * v2: adds "reviews", one engine review per game, so a new game costs one engine run instead of fifty.
 *     kv keys are unchanged, so v1 data (training progress included) carries over as it is.
 */
const DB = 'chess-coach';
const VERSION = 2;
export type StoreName = 'kv' | 'reviews';

let conn: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('reviews')) db.createObjectStore('reviews');
    };
    req.onsuccess = () => {
      const db = req.result;
      // another tab upgrading the schema: let it, and reopen on the next call
      db.onversionchange = () => { db.close(); conn = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked by another open tab'));
  }).catch((e) => {
    conn = null;
    throw e;
  });
  return conn;
}

/**
 * For "Your data": every key and value of a store, and clearing one, without the soft failure, so the page never
 * says "downloaded" or "deleted" when IndexedDB didn't do it.
 */
export async function dumpStoreStrict(store: StoreName): Promise<Record<string, unknown>> {
  const [keys, values] = await Promise.all([
    tx(store, 'readonly', (s) => s.getAllKeys()),
    tx(store, 'readonly', (s) => s.getAll()),
  ]);
  return Object.fromEntries(keys.map((k, i) => [String(k), values[i]]));
}

export async function clearStoreStrict(store: StoreName): Promise<void> {
  await tx(store, 'readwrite', (s) => s.clear());
}

/** Test hook: forget the cached connection (tests swap the IndexedDB factory between cases). */
export function resetStoreForTests(): void {
  conn = null;
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getItem<T>(key: string, store: StoreName = 'kv'): Promise<T | undefined> {
  try {
    return await tx<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>);
  } catch (e) {
    console.warn('Cache read failed', e);
    return undefined;
  }
}

export async function setItem(key: string, value: unknown, store: StoreName = 'kv'): Promise<void> {
  try {
    await tx(store, 'readwrite', (s) => s.put(value, key));
  } catch (e) {
    console.warn('Cache write failed', e);
  }
}

export async function deleteItem(key: string, store: StoreName = 'kv'): Promise<void> {
  try {
    await tx(store, 'readwrite', (s) => s.delete(key));
  } catch (e) {
    console.warn('Cache delete failed', e);
  }
}

/** Read several keys in one transaction; missing keys are left out of the map. */
export async function getMany<T>(keys: readonly string[], store: StoreName = 'kv'): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  if (!keys.length) return out;
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(store, 'readonly');
      const s = t.objectStore(store);
      for (const k of keys) {
        const req = s.get(k);
        req.onsuccess = () => { if (req.result !== undefined) out.set(k, req.result as T); };
      }
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } catch (e) {
    console.warn('Cache read failed', e);
    out.clear();
  }
  // keep the caller's key order
  return new Map(keys.filter((k) => out.has(k)).map((k) => [k, out.get(k) as T]));
}

const range = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

export async function keysWithPrefix(prefix: string, store: StoreName = 'kv'): Promise<string[]> {
  try {
    const keys = await tx(store, 'readonly', (s) => s.getAllKeys(range(prefix)));
    return keys.map(String);
  } catch (e) {
    console.warn('Cache read failed', e);
    return [];
  }
}

/** Delete every key that starts with prefix (or, with exact, only the key itself). */
export async function deletePrefix(prefix: string, opts: { exact?: boolean; store?: StoreName } = {}): Promise<void> {
  try {
    await tx(opts.store ?? 'kv', 'readwrite', (s) => s.delete(opts.exact ? prefix : range(prefix)));
  } catch (e) {
    console.warn('Cache delete failed', e);
  }
}

/** Ask the browser not to evict our data under storage pressure. Best effort; returns whether it is granted. */
export async function persistStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
