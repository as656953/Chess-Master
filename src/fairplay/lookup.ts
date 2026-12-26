/**
 * Looks up opponents' official standing and keeps it in this browser. chess.com asks for serial requests (one
 * profile at a time, which its docs say is never rate limited); Lichess takes up to 300 ids in one POST and asks
 * for one request at a time. Every failure is soft: an opponent we couldn't read is "unknown", never flagged.
 */
import type { Game, Source } from '../types';
import { getMany, setItem } from '../store';
import { checkUsername, getWithRetry, type Fetcher } from '../ingest/common';
import { needsCheck, opponentsToCheck, parseChesscomPlayer, parseLichessUsers, type Standing, type StandingEntry } from './status';

/** Opponents from this many of the most recent games are checked. */
export const MAX_OPPONENTS = 300;
const LICHESS_BATCH = 300;

const key = (site: Source, opp: string) => `fp:${site}:${opp.toLowerCase()}`;

const valid = (n: string) => { try { checkUsername(n); return true; } catch { return false; } };

/** The flagged opponents already known in this browser (lowercase names); no network. */
export async function knownFlags(site: Source, games: readonly Game[]): Promise<Set<string>> {
  const names = opponentsToCheck(games, MAX_OPPONENTS);
  const cached = await getMany<StandingEntry>(names.map((n) => key(site, n)));
  return new Set(names.filter((n) => cached.get(key(site, n))?.v === 'flagged'));
}

export interface CheckOptions {
  fetcher?: Fetcher;
  /** stop early when the player leaves (the next visit carries on from the cache) */
  isCurrent?: () => boolean;
  now?: number;
}

/**
 * Ask the sites about every opponent whose cached answer is missing or stale. Resolves with the flagged set
 * (cached and new), so the caller can redraw only if it changed.
 */
export async function checkOpponents(site: Source, games: readonly Game[], opts: CheckOptions = {}): Promise<Set<string>> {
  const fetcher = opts.fetcher ?? ((u, i) => fetch(u, i));
  const now = opts.now ?? Date.now();
  const live = opts.isCurrent ?? (() => true);
  const names = opponentsToCheck(games, MAX_OPPONENTS).filter(valid);
  const cached = await getMany<StandingEntry>(names.map((n) => key(site, n)));
  const flagged = new Set(names.filter((n) => cached.get(key(site, n))?.v === 'flagged'));
  const todo = names.filter((n) => needsCheck(cached.get(key(site, n)), now));
  const save = async (n: string, v: Standing) => {
    await setItem(key(site, n), { v, at: now } satisfies StandingEntry);
    if (v === 'flagged') flagged.add(n);
  };

  if (site === 'lichess') {
    for (let i = 0; i < todo.length && live(); i += LICHESS_BATCH) {
      const batch = todo.slice(i, i + LICHESS_BATCH);
      let res: Response;
      try {
        res = await getWithRetry(fetcher, 'https://lichess.org/api/users', { method: 'POST', body: batch.join(','), headers: { 'Content-Type': 'text/plain' } });
      } catch (e) {
        console.warn('Lichess account check failed', e);
        break;
      }
      if (!res.ok) { console.warn('Lichess account check answered', res.status); break; }
      const standings = parseLichessUsers(await res.json().catch(() => null), batch);
      for (const [n, v] of standings) await save(n, v);
    }
    return flagged;
  }

  for (const n of todo) {
    if (!live()) break;
    let res: Response;
    try {
      res = await getWithRetry(fetcher, `https://api.chess.com/pub/player/${encodeURIComponent(n)}`);
    } catch (e) {
      console.warn('chess.com account check failed', e);
      break;
    }
    // rate limited even after retries: stop and carry on another time
    if (res.status === 429 || res.status >= 500) break;
    await save(n, res.ok ? parseChesscomPlayer(await res.json().catch(() => null)) : 'unknown');
  }
  return flagged;
}
