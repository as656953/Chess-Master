/**
 * Your data, in your hands: download everything this site saved in this browser as one JSON file, or delete all of
 * it. Works without an account; with one, deleting the account itself is on the account page.
 */
import { clearStoreStrict, dumpStoreStrict, type StoreName } from '../store';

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
  // strict reads: a failure throws, so the page reports it instead of saving an empty file
  const [kv, reviews] = await Promise.all(STORES.map(dumpStoreStrict));
  return { app: 'chess-coach', exportedAt: now.toISOString(), localStorage: local, kv, reviews };
}

/** Throws if IndexedDB couldn't clear, so the page never says everything is gone when it isn't. */
export async function deleteAllLocalData(): Promise<void> {
  await Promise.all(STORES.map(clearStoreStrict));
  try {
    for (const k of appLocalKeys(localStorage)) localStorage.removeItem(k);
    // only this app's session keys: other code on the same origin keeps its own
    for (const k of appLocalKeys(sessionStorage)) sessionStorage.removeItem(k);
  } catch { /* storage unavailable */ }
}

export function exportFilename(now = new Date()): string {
  return `chess-coach-data-${now.toISOString().slice(0, 10)}.json`;
}
