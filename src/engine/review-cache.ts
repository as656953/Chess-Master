/**
 * Incremental deep review: each game's engine review is cached on its own (moves only, no PGN),
 * so when a player has played one new game since the last visit, only that game goes to Stockfish.
 * The cross-game summaries (patterns, deck, Clock Sense…) are cheap and are rebuilt from these.
 */
import type { Game } from '../types';
import type { GameReview, MoveRow } from './review';
import type { Candidate, VerifiedMoment } from './verify';

export interface MoveCache {
  getMany(ids: readonly string[]): Promise<Map<string, MoveRow[]>>;
  put(id: string, moves: MoveRow[]): Promise<void>;
}

export interface ReviewRunOpts {
  /** done / total count only the games that need the engine */
  onProgress: (done: number, total: number) => void;
  isCancelled: () => boolean;
}

/** Reviews in the order of `games`; null if cancelled. Games the engine can't read are skipped. */
export async function reviewWithCache(
  games: readonly Game[],
  reviewOne: (g: Game) => Promise<GameReview>,
  cache: MoveCache,
  opts: ReviewRunOpts,
): Promise<GameReview[] | null> {
  const cached = await cache.getMany(games.map((g) => g.id));
  const todo = games.filter((g) => !cached.has(g.id));
  const fresh = new Map<string, MoveRow[]>();
  opts.onProgress(0, todo.length);
  for (let i = 0; i < todo.length; i++) {
    if (opts.isCancelled()) return null;
    const g = todo[i];
    try {
      const r = await reviewOne(g);
      fresh.set(g.id, r.moves);
      await cache.put(g.id, r.moves);
    } catch (e) {
      console.warn('Skipping a game the engine could not read', g.url, e);
    }
    opts.onProgress(i + 1, todo.length);
  }
  const out: GameReview[] = [];
  for (const g of games) {
    const moves = cached.get(g.id) ?? fresh.get(g.id);
    if (moves) out.push({ game: g, moves });
  }
  return out;
}

/** A depth-18 verdict on one position, stored without the game: kept moment, or null when the re-check cleared it. */
export type Verdict = { moment: Omit<VerifiedMoment, 'game'> | null };

export interface VerdictCache {
  getMany(keys: readonly string[]): Promise<Map<string, Verdict>>;
  put(key: string, v: Verdict): Promise<void>;
}

export const verdictKey = (c: Candidate): string => `${c.game.id}:${c.move.ply}`;

/**
 * The trust rule with a memory: each candidate is re-checked once, ever. Both outcomes are stored,
 * so a position the deep search cleared is not searched again on the next visit either.
 */
export async function verifyWithCache(
  cands: readonly Candidate[],
  verifyOne: (c: Candidate) => Promise<VerifiedMoment | null>,
  cache: VerdictCache,
  opts: { keep: number; onCheck?: () => void; isCancelled?: () => boolean },
): Promise<VerifiedMoment[]> {
  const known = await cache.getMany(cands.map(verdictKey));
  const kept: VerifiedMoment[] = [];
  for (const c of cands) {
    if (kept.length >= opts.keep || opts.isCancelled?.()) break;
    const k = verdictKey(c);
    let v = known.get(k);
    if (!v) {
      const m = await verifyOne(c);
      v = { moment: m ? withoutGame(m) : null };
      await cache.put(k, v);
    }
    opts.onCheck?.();
    if (v.moment) kept.push({ ...v.moment, game: c.game });
  }
  return kept;
}

function withoutGame(m: VerifiedMoment): Omit<VerifiedMoment, 'game'> {
  const { game: _g, ...rest } = m;
  return rest;
}
