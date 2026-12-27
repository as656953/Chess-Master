/** Today screen: the pure parts (what changed since the last visit, the post-game check, sparklines). */
import type { Game } from '../types';

export interface Since {
  games: number;
  W: number;
  D: number;
  L: number;
  ratingFrom: number | null;
  ratingTo: number | null;
}

/** Games in one time control that ended after the previous visit, their results and the rating change. */
export function sinceVisit(games: readonly Game[], prevAt: number | null, tc: string): Since {
  const all = games.filter((g) => g.timeClass === tc).sort((a, b) => a.end - b.end);
  const fresh = prevAt === null ? [] : all.filter((g) => g.end > prevAt);
  if (!fresh.length) return { games: 0, W: 0, D: 0, L: 0, ratingFrom: null, ratingTo: null };
  const before = all.filter((g) => g.end <= (prevAt as number)).at(-1);
  const count = (o: Game['outcome']) => fresh.filter((g) => g.outcome === o).length;
  return {
    games: fresh.length, W: count('W'), D: count('D'), L: count('L'),
    ratingFrom: before?.rating ?? fresh[0].rating, ratingTo: fresh.at(-1)!.rating,
  };
}

export interface Visit {
  /** when the visit before this one started; null on a first visit */
  prevAt: number | null;
  /** the latest time the player was seen */
  seenAt: number;
}

/** A new session moves "last seen" into "previous visit"; within a session only "last seen" moves. */
export function rollVisit(v: Visit | null, now: number, newSession: boolean): Visit {
  if (!v) return { prevAt: null, seenAt: now };
  return newSession ? { prevAt: v.seenAt, seenAt: now } : { prevAt: v.prevAt, seenAt: now };
}

/** A game that ended within the last hour: Today leads with reviewing it. */
export function justPlayed(g: Game | undefined, now = Date.now(), windowMs = 3600_000): boolean {
  return !!g && now - g.end >= 0 && now - g.end <= windowMs;
}

/** SVG polyline points for a small trend line, 2px padding top and bottom. Needs two values. */
export function sparkPoints(values: readonly number[], w: number, h: number): string {
  if (values.length < 2) return '';
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = 2;
  const y = (v: number) => (hi === lo ? h / 2 : h - pad - ((v - lo) / (hi - lo)) * (h - 2 * pad));
  const r = (x: number) => Math.round(x * 10) / 10;
  return values.map((v, i) => `${r((i / (values.length - 1)) * w)},${r(y(v))}`).join(' ');
}
