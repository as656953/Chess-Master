/** Lichess game export, streamed as ndjson (anonymous limit is about 20 games/second). */
import type { Game } from '../types';
import { fromLichess } from './normalize';
import { checkUsername, getWithRetry, SiteError, UserNotFoundError, type Fetcher } from './common';

export interface LichessProgress {
  games: number;
}

export interface LichessOptions {
  fetcher?: Fetcher;
  onProgress?: (p: LichessProgress) => void;
  /** unix ms: only games since then (for refreshes) */
  since?: number;
  /** unix ms: only games before then (to fetch older history) */
  until?: number;
  max?: number;
  signal?: AbortSignal;
}

export async function fetchLichess(username: string, opts: LichessOptions = {}): Promise<Game[]> {
  const name = checkUsername(username);
  const fetcher = opts.fetcher ?? ((u, i) => fetch(u, i));
  const q = new URLSearchParams({ clocks: 'true', opening: 'true', pgnInJson: 'true', moves: 'true', finished: 'true' });
  if (opts.since) q.set('since', String(opts.since));
  if (opts.until) q.set('until', String(opts.until));
  if (opts.max) q.set('max', String(opts.max));
  const res = await getWithRetry(fetcher, `https://lichess.org/api/games/user/${encodeURIComponent(name)}?${q}`, {
    headers: { Accept: 'application/x-ndjson' },
    signal: opts.signal,
  });
  if (res.status === 404) throw new UserNotFoundError(name, 'Lichess');
  if (!res.ok || !res.body) throw new SiteError('Lichess', res.status);

  const games: Game[] = [];
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  const take = (line: string) => {
    if (!line.trim()) return;
    try {
      const g = fromLichess(JSON.parse(line), name);
      if (g) games.push(g);
    } catch (e) {
      console.warn('Skipping a Lichess line that did not parse', e);
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      take(buf.slice(0, i));
      buf = buf.slice(i + 1);
    }
    opts.onProgress?.({ games: games.length });
  }
  take(buf);
  opts.onProgress?.({ games: games.length });
  return games;
}
