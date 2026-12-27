/** Games tab routes: "#games" (the list) and "#games/<id>?ply=N" (one game in the viewer). */

/** `query`: the list's filters, as in `#games?r=L&q=caro` (see filters.ts) */
export type GamesRoute = { view: 'list'; query?: string } | { view: 'game'; id: string; ply: number | null };

/** chess.com ids are UUIDs, Lichess ids 8 letters; both go into the URL, so validate at the boundary. */
const ID = /^[A-Za-z0-9_-]{4,64}$/;
const MAX_PLY = 1200;

export function parseGamesRoute(hash: string): GamesRoute | null {
  if (hash === '#games') return { view: 'list' };
  const list = /^#games\?([^/]{1,400})$/.exec(hash);
  if (list) return { view: 'list', query: list[1] };
  const m = /^#games\/([^?]+)(?:\?ply=(\d+))?$/.exec(hash);
  if (!m || !ID.test(m[1])) return null;
  const ply = m[2] === undefined ? null : Number(m[2]);
  if (ply !== null && ply > MAX_PLY) return null;
  return { view: 'game', id: m[1], ply };
}

export function gameHref(id: string, ply?: number | null): string {
  return `#games/${id}${ply != null ? `?ply=${ply}` : ''}`;
}
