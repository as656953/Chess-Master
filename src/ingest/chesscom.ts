/** chess.com Published-Data API: read-only, public, CORS-enabled. Requests are sequential to stay polite. */
import type { Game } from '../types';
import { fromChesscom } from './normalize';
import { checkUsername, getWithRetry, SiteError, UserNotFoundError, type Fetcher } from './common';

export { UserNotFoundError };

const API = 'https://api.chess.com/pub/player';

export interface ChesscomProgress {
  /** 0..1 */
  done: number;
  months: number;
  totalMonths: number;
  games: number;
}

export interface ChesscomOptions {
  fetcher?: Fetcher;
  onProgress?: (p: ChesscomProgress) => void;
  /** "YYYY-MM": only fetch this month and later (for refreshes) */
  sinceMonth?: string;
}

export async function fetchChesscom(username: string, opts: ChesscomOptions = {}): Promise<Game[]> {
  const name = checkUsername(username);
  const fetcher = opts.fetcher ?? ((u, i) => fetch(u, i));
  const res = await getWithRetry(fetcher, `${API}/${name.toLowerCase()}/games/archives`);
  if (res.status === 404) throw new UserNotFoundError(name, 'chess.com');
  if (!res.ok) throw new SiteError('chess.com', res.status);
  const archives: string[] = ((await res.json()).archives ?? []).filter((u: unknown) => typeof u === 'string');
  const months = archives.filter((u) => !opts.sinceMonth || monthOf(u) >= opts.sinceMonth);

  const games: Game[] = [];
  opts.onProgress?.({ done: months.length ? 0 : 1, months: 0, totalMonths: months.length, games: 0 });
  for (let i = 0; i < months.length; i++) {
    if (!months[i].startsWith(API)) continue; // only ever call the API host we expect
    const r = await getWithRetry(fetcher, months[i]);
    if (!r.ok) throw new SiteError('chess.com', r.status);
    for (const raw of (await r.json()).games ?? []) {
      const g = fromChesscom(raw, name);
      if (g) games.push(g);
    }
    opts.onProgress?.({ done: (i + 1) / months.length, months: i + 1, totalMonths: months.length, games: games.length });
  }
  return games;
}

/** ".../games/2026/12" -> "2026-12" */
export function monthOf(url: string): string {
  const m = url.match(/(\d{4})\/(\d{2})$/);
  return m ? `${m[1]}-${m[2]}` : '';
}
