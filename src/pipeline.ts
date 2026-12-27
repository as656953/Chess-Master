/** Orchestrates fetching, the engine-free stats and the in-browser deep review. */
import type { Game, Source } from './types';
import { fetchChesscom, monthOf } from './ingest/chesscom';
import { fetchLichess } from './ingest/lichess';
import { buildHistory, type History } from './stats/history';
import { ALL, gamesFor, tcOptions } from './report/timecontrol';
import { MIN_COMPARE_GAMES, type TcSample } from './report/compare';
import { reviewGame, type GameReview } from './engine/review';
import { buildPatterns, type Patterns } from './engine/patterns';
import { verifyMoments, type VerifiedMoment } from './engine/verify';
import type { Analyzer } from './engine/uci';
import { deletePrefix, getItem, getMany, keysWithPrefix, persistStorage, setItem } from './store';
import { parsePlayers, removePlayer, upsertPlayer, type PlayerEntry } from './players';
import { reviewWithCache, verifyWithCache, type MoveCache, type Verdict, type VerdictCache } from './engine/review-cache';
import { deckCandidates } from './train/cards';
import { conversionStarts, type ConversionStart } from './train/conversion';
import type { MoveRow } from './engine/review';
import { thinkMoves, thinkProfile, fastFor, type ThinkProfile } from './stats/think';
import { pausePositions, type PausePosition } from './train/pause';
import { forgetLiveTrain } from './train/state';
import { currentLimits } from './account/session';
import { FREE_LIMITS, PRO_LIMITS } from './account/plan';

export const REVIEW_GAMES = 50;
export const REVIEW_DEPTH = 12;
export const VERIFY_DEPTH = 18;
export const MOMENTS = 6;
/** Lichess streams anonymous exports at ~20 games/s, so a first load takes the most recent games only. */
export const LICHESS_MAX = 1000;
const MIN_PLIES = 16;

interface Cached {
  games: Game[];
  fetchedAt: number;
  /** Lichess: the whole history is in (no first-load cap was hit). chess.com always fetches everything. */
  complete?: boolean;
}

/** A mistake worth drilling, stored slim (no PGN) so the review cache stays small. */
export interface SlimCandidate {
  game: Pick<Game, 'id' | 'url' | 'color' | 'end' | 'opening'>;
  move: MoveRow;
  punish: boolean;
}

export interface Review {
  ids: string[];
  patterns: Omit<Patterns, 'worst'>;
  moments: VerifiedMoment[];
  /** up to DECK_CANDIDATES user mistakes for the Train deck, worst first */
  candidates: SlimCandidate[];
  /** won-but-not-won positions to replay */
  conversions: ConversionStart[];
  /** Clock Sense: thinking time against how much each move mattered (always stored; left out for daily views) */
  think?: ThinkProfile;
  /** positions for the "Pause or play?" drill */
  pause: PausePosition[];
}

export const DECK_CANDIDATES = 40;

const key = (site: Source, name: string) => `${site}:${name.toLowerCase()}`;

export interface FetchProgress {
  /** 0..1 when known */
  done: number | null;
  games: number;
  label: string;
}

export interface Loaded {
  games: Game[];
  fetchedAt: number;
  /** true when the games came straight from this browser's cache, without asking the site */
  fromCache: boolean;
}

/** Load games, using the cache and fetching only what's new when one exists. */
export async function loadGames(
  site: Source, name: string, opts: { refresh: boolean; onProgress: (p: FetchProgress) => void },
): Promise<Loaded> {
  const cached = await getItem<Cached>(key(site, name));
  if (cached && !opts.refresh) return { games: cached.games, fetchedAt: cached.fetchedAt ?? 0, fromCache: true };

  const old = cached?.games ?? [];
  const lastEnd = old.reduce((m, g) => Math.max(m, g.end), 0);
  // chess.com always returns the whole archive; a Lichess first load may have been capped
  let complete = site === 'chesscom' ? true : cached?.complete ?? false;
  let fresh: Game[];
  if (site === 'chesscom') {
    const sinceMonth = lastEnd ? new Date(lastEnd).toISOString().slice(0, 7) : undefined;
    fresh = await fetchChesscom(name, {
      sinceMonth,
      onProgress: (p) => opts.onProgress({
        done: p.done, games: old.length + p.games,
        label: p.totalMonths ? `Month ${p.months} of ${p.totalMonths}` : 'Looking up player',
      }),
    });
  } else {
    const cap = currentLimits().lichessMax;
    fresh = await fetchLichess(name, {
      since: lastEnd ? lastEnd + 1 : undefined,
      max: lastEnd || cap === null ? undefined : cap,
      onProgress: (p) => opts.onProgress({ done: null, games: old.length + p.games, label: lastEnd ? 'Downloading new games' : cap ? `Downloading your last ${cap.toLocaleString('en-US')} games (Lichess sends about 20 a second)` : 'Downloading your whole history (Lichess sends about 20 games a second)' }),
    });
    if (!lastEnd) complete = cap === null || fresh.length < cap;
    // Pro: the rest of a history that a free first load capped, fetched backwards from the oldest game
    if (cap === null && !complete && old.length) {
      const oldest = old.reduce((m, g) => Math.min(m, g.end), Infinity);
      const older = await fetchLichess(name, {
        until: oldest - 1,
        onProgress: (p) => opts.onProgress({ done: null, games: old.length + fresh.length + p.games, label: 'Downloading your older games (Lichess sends about 20 a second)' }),
      });
      fresh = [...fresh, ...older];
      complete = true;
    }
  }
  const byId = new Map(old.map((g) => [g.id, g]));
  for (const g of fresh) byId.set(g.id, g);
  const games = [...byId.values()].sort((a, b) => a.end - b.end);
  const fetchedAt = Date.now();
  await setItem(key(site, name), { games, fetchedAt, complete } satisfies Cached);
  return { games, fetchedAt, fromCache: false };
}

const PLAYERS_KEY = 'players';

/** Recent players, newest first. Falls back to the last player of a pre-v0.4 build if their games are cached. */
export async function recentPlayers(legacy?: { site: Source; name: string }): Promise<PlayerEntry[]> {
  const list = parsePlayers(await getItem<unknown>(PLAYERS_KEY));
  if (list.length || !legacy?.name) return list;
  const cached = await getItem<Cached>(key(legacy.site, legacy.name));
  if (!cached?.games?.length) return [];
  const fetchedAt = cached.fetchedAt ?? 0;
  return [{ site: legacy.site, name: legacy.name, games: cached.games.length, fetchedAt, lastOpened: fetchedAt }];
}

export async function rememberPlayer(site: Source, name: string, loaded: Pick<Loaded, 'games' | 'fetchedAt'>): Promise<void> {
  const list = parsePlayers(await getItem<unknown>(PLAYERS_KEY));
  await setItem(PLAYERS_KEY, upsertPlayer(list, { site, name, games: loaded.games.length, fetchedAt: loaded.fetchedAt, lastOpened: Date.now() }));
}

/** Delete everything stored for one player: games, reviews, training progress. */
export async function forgetPlayer(site: Source, name: string): Promise<void> {
  const k = key(site, name);
  await Promise.all([
    deletePrefix(k, { exact: true }),
    deletePrefix(`${k}:`),
    deletePrefix(reviewPrefix(site, name), { store: 'reviews' }),
    // saved lines from before they moved under the player's prefix
    deletePrefix(`var:${site}:${name.toLowerCase()}:`),
  ]);
  try { localStorage.removeItem(`cc:goal:${site}:${name.toLowerCase()}`); } catch { /* storage unavailable */ }
  forgetLiveTrain(site, name);
  const list = parsePlayers(await getItem<unknown>(PLAYERS_KEY));
  await setItem(PLAYERS_KEY, removePlayer(list, site, name));
}

export function history(games: readonly Game[]): History {
  return buildHistory(games);
}

/** The most recent games of one time class that are long enough to say something. */
export function pickForReview(games: readonly Game[], timeClass: string, n = currentLimits().reviewGames): Game[] {
  return games
    .filter((g) => g.timeClass === timeClass && g.pgn && g.plies >= MIN_PLIES)
    .slice(-n);
}

/** Which time control a deep review is for; `main` lets it reuse the review saved before reviews were split. */
export interface ReviewScope {
  timeClass: string;
  main: boolean;
}

export interface ReviewProgress {
  phase: 'review' | 'verify';
  done: number;
  total: number;
}

/** Bump when MoveRow's shape changes, so old per-game reviews are re-run instead of misread. */
const REVIEW_SCHEMA = 'r1';
/** Per-player key prefix in the "reviews" store (cleared together with the player). */
export const reviewPrefix = (site: Source, name: string) => `${key(site, name)}:`;

/** Free and Pro review at different depths; each depth's reviews are stored under their own keys. */
const ALL_DEPTHS = [PRO_LIMITS.reviewDepth, FREE_LIMITS.reviewDepth];

/**
 * Stored reviews at the current plan's depth. With anyDepth, a game reviewed at another depth counts too
 * (deepest first): the Games list and viewer show it, while the deep review re-runs it at its own depth.
 */
let reviewRev = 0;
/** Bumps whenever a game review is stored, so caches built from reviews (accuracy per game) know to refresh. */
export const reviewRevision = (): number => reviewRev;

function moveCache(site: Source, name: string, opts: { anyDepth?: boolean } = {}): MoveCache {
  const depth = currentLimits().reviewDepth;
  const k = (id: string, d = depth) => `${reviewPrefix(site, name)}m:${d}:${REVIEW_SCHEMA}:${id}`;
  const depths = opts.anyDepth ? ALL_DEPTHS : [depth];
  return {
    async getMany(ids) {
      const got = await getMany<MoveRow[]>(depths.flatMap((d) => ids.map((id) => k(id, d))), 'reviews');
      const out = new Map<string, MoveRow[]>();
      for (const id of ids) {
        const d = depths.find((x) => got.has(k(id, x)));
        if (d !== undefined) out.set(id, got.get(k(id, d)) as MoveRow[]);
      }
      return out;
    },
    put: (id, moves) => { reviewRev++; return setItem(k(id), moves, 'reviews'); },
  };
}

function verdictCache(site: Source, name: string): VerdictCache {
  const k = (v: string) => `${reviewPrefix(site, name)}v:${VERIFY_DEPTH}:${v}`;
  return {
    async getMany(keys) {
      const got = await getMany<Verdict>(keys.map(k), 'reviews');
      return new Map(keys.filter((x) => got.has(k(x))).map((x) => [x, got.get(k(x)) as Verdict]));
    },
    put: (x, v) => setItem(k(x), v, 'reviews'),
  };
}

/** The stored engine review of one game, if the deep review or the Games tab has made one. */
export async function storedReview(site: Source, name: string, game: Game): Promise<GameReview | null> {
  const moves = (await moveCache(site, name, { anyDepth: true }).getMany([game.id])).get(game.id);
  return moves ? { game, moves } : null;
}

/** Stored reviews for several games at once (the visible page of the Games list). */
export async function storedReviews(site: Source, name: string, games: readonly Game[]): Promise<Map<string, GameReview>> {
  const got = await moveCache(site, name, { anyDepth: true }).getMany(games.map((g) => g.id));
  return new Map(games.filter((g) => got.has(g.id)).map((g) => [g.id, { game: g, moves: got.get(g.id)! }]));
}

/** Ids of every game with a stored review (for the Games list). */
export async function reviewedIds(site: Source, name: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const d of ALL_DEPTHS) {
    const prefix = `${reviewPrefix(site, name)}m:${d}:${REVIEW_SCHEMA}:`;
    for (const k of await keysWithPrefix(prefix, 'reviews')) ids.add(k.slice(prefix.length));
  }
  return ids;
}

/** Review one game now (Games tab), stored exactly like the deep review's so the two share it. */
export async function reviewOneGame(
  site: Source, name: string, game: Game, engine: Analyzer, onPosition?: () => void,
): Promise<GameReview> {
  const r = await reviewGame(game, engine, { depth: currentLimits().reviewDepth, onPosition });
  await moveCache(site, name).put(game.id, r.moves);
  return r;
}

export async function deepReview(
  site: Source, name: string, games: readonly Game[], engine: Analyzer,
  onProgress: (p: ReviewProgress) => void, isCancelled: () => boolean, scope: ReviewScope,
): Promise<Review | null> {
  const ids = games.map((g) => g.id);
  const rkey = `${key(site, name)}:review:${scope.timeClass}`;
  const usable = (r: Review | undefined | null): r is Review =>
    !!r && r.ids.join() === ids.join() && !!r.candidates && !!r.conversions && !!r.think && !!r.pause;
  const cached = await getItem<Review>(rkey);
  if (usable(cached)) return cached;
  // reviews were one per player before they were split by time control: that one was the main time control's
  if (scope.main) {
    const legacy = await getItem<Review>(`${key(site, name)}:review`);
    if (usable(legacy)) { await setItem(rkey, legacy); return legacy; }
  }

  // only games without a stored review go to the engine
  const reviews = await reviewWithCache(games, (g) => reviewGame(g, engine, { depth: currentLimits().reviewDepth }), moveCache(site, name), {
    onProgress: (done, total) => onProgress({ phase: 'review', done, total }),
    isCancelled,
  });
  if (!reviews) return null;
  const p = buildPatterns(reviews);
  const cands = p.worst.slice(0, MOMENTS * 2);
  let checked = 0;
  onProgress({ phase: 'verify', done: 0, total: cands.length });
  const moments = await verifyWithCache(
    cands,
    async (c) => (await verifyMoments([c], engine, { depth: VERIFY_DEPTH }))[0] ?? null,
    verdictCache(site, name),
    { keep: MOMENTS, isCancelled, onCheck: () => onProgress({ phase: 'verify', done: ++checked, total: cands.length }) },
  );
  if (isCancelled()) return null;
  const { worst: _w, ...patterns } = p;
  const candidates = deckCandidates(reviews, DECK_CANDIDATES).map((c) => ({
    game: { id: c.game.id, url: c.game.url, color: c.game.color, end: c.game.end, opening: c.game.opening },
    move: c.move,
    punish: c.punish,
  }));
  const fast = fastFor(scope.timeClass);
  const think = thinkProfile(reviews.map((r) => ({ id: r.game.id, url: r.game.url, moves: thinkMoves(r.moves) })), fast);
  const review: Review = {
    ids, patterns, moments: moments.map(slimMoment), candidates, conversions: conversionStarts(reviews), think,
    pause: pausePositions(reviews, fast),
  };
  await setItem(rkey, review);
  void persistStorage();
  return review;
}

/**
 * Each time control's stored reviews, for "How you play by time control". Reads storage only: a time control
 * counts what has been reviewed so far, and the table fills in as the player opens more of them.
 */
export async function compareSamples(site: Source, name: string, games: readonly Game[]): Promise<TcSample[]> {
  const tcs = tcOptions(games).filter((o) => o.tc !== ALL && o.games >= MIN_COMPARE_GAMES).map((o) => o.tc);
  return Promise.all(tcs.map(async (tc) => ({
    timeClass: tc,
    reviews: [...(await storedReviews(site, name, pickForReview(games, tc))).values()],
    h: buildHistory(gamesFor(games, tc)),
  })));
}

export { monthOf };

/** Moments only need the game's link and color for display; drop the PGN. */
function slimMoment(m: VerifiedMoment): VerifiedMoment {
  return { ...m, game: { ...m.game, pgn: '', clocks: [] } };
}
