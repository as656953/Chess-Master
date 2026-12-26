/**
 * Official fair-play verdicts, never our own: chess.com's `status: "closed:fair_play_violations"` on the
 * player profile, and Lichess's `tosViolation: true` on its user objects. A plain closed account is not a
 * verdict (people close accounts for many reasons), and anything we can't read is "unknown", never a flag.
 * Pure: the fetching and caching live in lookup.ts.
 */
import type { Game } from '../types';

export type Standing = 'flagged' | 'clear' | 'unknown';

/** What the cache keeps per opponent. */
export interface StandingEntry { v: Standing; at: number }

const DAY = 86_400_000;
/** How long a result holds before it is asked again; a flag never changes back. */
export const FLAG_TTL = { clear: 30 * DAY, unknown: 7 * DAY } as const;

/** chess.com https://api.chess.com/pub/player/{username} */
export function parseChesscomPlayer(json: unknown): Standing {
  const status = (json as { status?: unknown } | null)?.status;
  if (typeof status !== 'string') return 'unknown';
  return status === 'closed:fair_play_violations' ? 'flagged' : 'clear';
}

/** Lichess POST /api/users: an array of users in the order asked; anyone not in it stays unknown. */
export function parseLichessUsers(json: unknown, asked: readonly string[]): Map<string, Standing> {
  const out = new Map<string, Standing>(asked.map((n) => [n.toLowerCase(), 'unknown']));
  if (!Array.isArray(json)) return out;
  for (const u of json as unknown[]) {
    const id = (u as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || !out.has(id.toLowerCase())) continue;
    out.set(id.toLowerCase(), (u as { tosViolation?: unknown }).tosViolation === true ? 'flagged' : 'clear');
  }
  return out;
}

export function needsCheck(e: StandingEntry | undefined, now: number): boolean {
  if (!e) return true;
  if (e.v === 'flagged') return false;
  return now - e.at > FLAG_TTL[e.v];
}

/** Distinct opponents, lowercase, most recent game first, at most `max`. */
export function opponentsToCheck(games: readonly Game[], max: number): string[] {
  const seen = new Set<string>();
  for (const g of [...games].sort((a, b) => b.end - a.end)) {
    const n = g.opp.toLowerCase();
    if (!n || seen.has(n)) continue;
    seen.add(n);
    if (seen.size >= max) break;
  }
  return [...seen];
}

export interface FairPlaySummary { games: number; losses: number; ids: Set<string> }

/** Games (and losses) against opponents with an official verdict. `flagged` holds lowercase usernames. */
export function fairPlaySummary(games: readonly Game[], flagged: ReadonlySet<string>): FairPlaySummary {
  const hit = games.filter((g) => flagged.has(g.opp.toLowerCase()));
  return { games: hit.length, losses: hit.filter((g) => g.outcome === 'L').length, ids: new Set(hit.map((g) => g.id)) };
}
