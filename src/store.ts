/** Tiny IndexedDB key-value store. Every call fails soft: the app works without a cache. */
const DB = 'chess-coach';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getItem<T>(key: string): Promise<T | undefined> {
  try {
    return await tx<T>('readonly', (s) => s.get(key) as IDBRequest<T>);
  } catch (e) {
    console.warn('Cache read failed', e);
    return undefined;
  }
}

export async function setItem(key: string, value: unknown): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put(value, key));
  } catch (e) {
    console.warn('Cache write failed', e);
  }
}
