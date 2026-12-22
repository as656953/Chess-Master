/** The players opened in this browser, newest first, for the "Continue" cards and background refresh. */
import type { Source } from './types';

export interface PlayerEntry {
  site: Source;
  name: string;
  games: number;
  /** when games were last fetched from the site */
  fetchedAt: number;
  /** when the report was last opened here */
  lastOpened: number;
}

export const MAX_PLAYERS = 6;
/** Older than this, a cached player is shown at once and then topped up with new games in the background. */
export const STALE_MS = 10 * 60_000;

const same = (a: Pick<PlayerEntry, 'site' | 'name'>, site: Source, name: string) =>
  a.site === site && a.name.toLowerCase() === name.toLowerCase();

export function upsertPlayer(list: readonly PlayerEntry[], e: PlayerEntry): PlayerEntry[] {
  return [e, ...list.filter((x) => !same(x, e.site, e.name))].slice(0, MAX_PLAYERS);
}

export function removePlayer(list: readonly PlayerEntry[], site: Source, name: string): PlayerEntry[] {
  return list.filter((x) => !same(x, site, name));
}

export function isStale(fetchedAt: number, now = Date.now()): boolean {
  return fetchedAt <= 0 || now - fetchedAt >= STALE_MS;
}

/** Validate what comes back from storage: it may be from an older build or hand-edited. */
export function parsePlayers(raw: unknown): PlayerEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is PlayerEntry =>
    !!x && typeof x === 'object'
    && (x.site === 'chesscom' || x.site === 'lichess')
    && typeof x.name === 'string'
    && [x.games, x.fetchedAt, x.lastOpened].every((n) => typeof n === 'number' && Number.isFinite(n)));
}

export function timeAgo(t: number, now = Date.now()): string {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 2 * 86400) return 'yesterday';
  return `${Math.floor(s / 86400)} days ago`;
}
