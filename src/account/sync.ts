/**
 * Pro sync of training progress across devices. On load (and on sign-in) the server copy is merged into the
 * local one; on save, Pro users push (debounced). Reading your own copy works on any plan, so progress synced
 * while Pro is never stranded; writing is Pro-only, which the database enforces too.
 */
import type { Source } from '../types';
import { isDemo } from '../demo/demo';
import { saveTrain, setTrainSync, type TrainState } from '../train/state';
import { mergeTrainState, fromJson } from './merge';
import { ACCOUNTS, currentAccount, onAccount, supabase } from './session';

const PUSH_DELAY_MS = 3000;
const known = new Map<string, { site: Source; name: string; state: TrainState }>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
export type SyncStatus = { state: 'idle' | 'syncing' | 'synced' | 'error'; at: number | null; message?: string };
let status: SyncStatus = { state: 'idle', at: null };
const statusListeners = new Set<(s: SyncStatus) => void>();

const keyOf = (site: Source, name: string) => `${site}:${name.toLowerCase()}`;

function setStatus(s: SyncStatus) {
  status = s;
  statusListeners.forEach((fn) => fn(s));
}

export function onSyncStatus(fn: (s: SyncStatus) => void): () => void {
  statusListeners.add(fn);
  fn(status);
  return () => statusListeners.delete(fn);
}

async function pullMerge(site: Source, name: string, local: TrainState): Promise<void> {
  const user = currentAccount().user;
  if (!user) return;
  try {
    const sb = await supabase();
    const { data, error } = await sb.from('train_state').select('state')
      .eq('user_id', user.id).eq('site', site).eq('name', name.toLowerCase()).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      // merge into the shared live object, so every screen sees the merged progress
      Object.assign(local, mergeTrainState(local, fromJson(data.state)));
      await saveTrain(site, name, local); // pushes the merged copy if Pro
      // a screen drawn before the merge arrived can redraw with it
      window.dispatchEvent(new CustomEvent('cc:train-merged', { detail: { site, name } }));
    } else if (currentAccount().pro) {
      schedulePush(site, name, local, 0);
    }
  } catch (e) {
    console.warn('Sync: could not read your saved progress', e);
    setStatus({ state: 'error', at: Date.now(), message: 'Couldn’t reach your saved progress. It will retry next time.' });
  }
}

async function push(site: Source, name: string, state: TrainState): Promise<void> {
  const a = currentAccount();
  if (!a.user || !a.pro) return;
  setStatus({ state: 'syncing', at: status.at });
  try {
    const sb = await supabase();
    const { error } = await sb.from('train_state').upsert(
      { user_id: a.user.id, site, name: name.toLowerCase(), state: JSON.parse(JSON.stringify(state)), updated_at: new Date().toISOString() },
      { onConflict: 'user_id,site,name' },
    );
    if (error) throw new Error(error.message);
    setStatus({ state: 'synced', at: Date.now() });
  } catch (e) {
    console.warn('Sync: upload failed', e);
    setStatus({ state: 'error', at: Date.now(), message: 'Your latest progress isn’t synced yet. It will retry on your next session.' });
  }
}

function schedulePush(site: Source, name: string, state: TrainState, delay = PUSH_DELAY_MS) {
  const k = keyOf(site, name);
  clearTimeout(timers.get(k));
  timers.set(k, setTimeout(() => { timers.delete(k); void push(site, name, state); }, delay));
}

export function installSync(): void {
  if (!ACCOUNTS) return;
  setTrainSync({
    loaded(site, name, state) {
      if (isDemo(site, name)) return; // the example report's training stays in this browser
      known.set(keyOf(site, name), { site, name, state });
      void pullMerge(site, name, state);
    },
    saved(site, name, state) {
      if (isDemo(site, name)) return;
      known.set(keyOf(site, name), { site, name, state });
      if (currentAccount().pro) schedulePush(site, name, state);
    },
  });
  // signing in (or becoming Pro) pulls and merges every player already open
  let last = '';
  onAccount((a) => {
    const sig = `${a.user?.id ?? ''}|${a.pro}`;
    if (sig === last) return;
    last = sig;
    if (a.user) for (const { site, name, state } of known.values()) void pullMerge(site, name, state);
  });
}
