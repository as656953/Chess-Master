/**
 * The example report (#demo): real games from one player (the owner's, with names removed), bundled with the app
 * and with the engine review precomputed, so someone without a username to hand can see what they'd get.
 * It never touches the network beyond its own files: no game downloads, no fair-play lookups, no sync.
 */
import type { Game, Source } from '../types';
import { getItem, setItem, type StoreName } from '../store';
import { DEMO_NAME, DEMO_SITE } from './demo-ids';

export { DEMO_NAME, DEMO_SITE };
/** Bump when public/demo changes, so browsers that opened an older example get the new review. */
export const DEMO_VERSION = 1;

const VERSION_KEY = 'demo:version';
const SESSION_KEY = 'cc:demo';

export function isDemo(site: Source, name: string): boolean {
  return site === DEMO_SITE && name.toLowerCase() === DEMO_NAME.toLowerCase();
}

/** One precomputed IndexedDB entry: [store, key, value]. */
export type DemoEntry = [StoreName, string, unknown];

/** Only entries that belong to the example player may be written (a bad file can't touch real players). */
export function validEntries(raw: unknown): DemoEntry[] {
  if (!Array.isArray(raw)) return [];
  const prefix = `${DEMO_SITE}:${DEMO_NAME.toLowerCase()}:`;
  return raw.filter((e): e is DemoEntry => Array.isArray(e) && e.length === 3
    && (e[0] === 'kv' || e[0] === 'reviews') && typeof e[1] === 'string' && e[1].startsWith(prefix));
}

export function validGames(raw: unknown): Game[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((g): g is Game => !!g && typeof g === 'object' && typeof g.id === 'string'
    && typeof g.end === 'number' && typeof g.pgn === 'string' && g.source === DEMO_SITE);
}

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetch(`${import.meta.env.BASE_URL}demo/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

/**
 * The example games, with the precomputed review written to this browser the first time (or after an update).
 * Without the review file the report still works: the engine reviews the games here, like for anyone.
 */
export async function loadDemo(): Promise<Game[]> {
  const games = validGames(await fetchJson('games.json'));
  if (!games.length) throw new Error('The example games are missing');
  if ((await getItem<number>(VERSION_KEY)) !== DEMO_VERSION) {
    try {
      for (const [store, key, value] of validEntries(await fetchJson('store.json'))) await setItem(key, value, store);
      await setItem(VERSION_KEY, DEMO_VERSION);
    } catch (e) {
      // tried again next time; meanwhile the engine reviews the example here
      console.warn('No precomputed example review; the engine will review it here', e);
    }
  }
  return games;
}

/** Remembered for this tab, so a reload (or a tab switch from Account/About) stays on the example. */
export function setDemoSession(on: boolean): void {
  try { if (on) sessionStorage.setItem(SESSION_KEY, '1'); else sessionStorage.removeItem(SESSION_KEY); } catch { /* storage unavailable */ }
}

export function inDemoSession(): boolean {
  try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch { return false; }
}

/** The strip under the header on every example screen. */
export function demoBanner(): string {
  return `<div class="band demo-band" role="note"><div class="wrap demo-bar">
    <p><strong>Example report.</strong> Real games from one chess.com player, names removed. Everything here is what you get for your own games.</p>
    <button type="button" class="ghost" id="demo-own">Analyze my games</button>
  </div></div>`;
}
