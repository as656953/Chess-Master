/**
 * Your data, in your hands: download everything this site saved in this browser as one JSON file, or delete all of
 * it. Works without an account; with one, deleting the account itself is on the account page.
 */
import { getMany, keysWithPrefix, deletePrefix, type StoreName } from '../store';

/** localStorage keys that belong to this app */
export const LOCAL_PREFIX = 'cc:';
const STORES: readonly StoreName[] = ['kv', 'reviews'];

export interface DataExport {
  app: 'chess-coach';
  exportedAt: string;
  localStorage: Record<string, string>;
  kv: Record<string, unknown>;
  reviews: Record<string, unknown>;
}

export function appLocalKeys(storage: Pick<Storage, 'length' | 'key'>): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k?.startsWith(LOCAL_PREFIX)) out.push(k);
  }
  return out;
}

export async function exportAllData(now = new Date()): Promise<DataExport> {
  const local: Record<string, string> = {};
  try {
    for (const k of appLocalKeys(localStorage)) local[k] = localStorage.getItem(k) ?? '';
  } catch { /* storage unavailable */ }
  const dump = async (store: StoreName) => {
    const keys = await keysWithPrefix('', store);
    return Object.fromEntries(await getMany<unknown>(keys, store));
  };
  const [kv, reviews] = await Promise.all(STORES.map(dump));
  return { app: 'chess-coach', exportedAt: now.toISOString(), localStorage: local, kv, reviews };
}

export async function deleteAllLocalData(): Promise<void> {
  await Promise.all(STORES.map((store) => deletePrefix('', { store })));
  try {
    for (const k of appLocalKeys(localStorage)) localStorage.removeItem(k);
    sessionStorage.clear();
  } catch { /* storage unavailable */ }
}

export function exportFilename(now = new Date()): string {
  return `chess-coach-data-${now.toISOString().slice(0, 10)}.json`;
}
