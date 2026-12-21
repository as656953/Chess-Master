/** Orchestrates fetching, the engine-free stats and the in-browser deep review. */
import type { Game, Source } from './types';
import { fetchChesscom, monthOf } from './ingest/chesscom';
import { fetchLichess } from './ingest/lichess';
import { buildHistory, type History } from './stats/history';
import { reviewGame, type GameReview } from './engine/review';
import { buildPatterns, type Patterns } from './engine/patterns';
import { verifyMoments, type VerifiedMoment } from './engine/verify';
import type { Analyzer } from './engine/uci';
import { getItem, setItem } from './store';
import { deckCandidates } from './train/cards';
import { conversionStarts, type ConversionStart } from './train/conversion';
import type { MoveRow } from './engine/review';
import { thinkMoves, thinkProfile, fastFor, type ThinkProfile } from './stats/think';
import { pausePositions, type PausePosition } from './train/pause';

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
  /** Clock Sense: thinking time against how much each move mattered */
  think: ThinkProfile;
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

/** Load games, using the cache and fetching only what's new when one exists. */
export async function loadGames(
  site: Source, name: string, opts: { refresh: boolean; onProgress: (p: FetchProgress) => void },
): Promise<Game[]> {
  const cached = await getItem<Cached>(key(site, name));
  if (cached && !opts.refresh) return cached.games;

  const old = cached?.games ?? [];
  const lastEnd = old.reduce((m, g) => Math.max(m, g.end), 0);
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
    fresh = await fetchLichess(name, {
      since: lastEnd ? lastEnd + 1 : undefined,
      max: lastEnd ? undefined : LICHESS_MAX,
      onProgress: (p) => opts.onProgress({ done: null, games: old.length + p.games, label: lastEnd ? 'Downloading new games' : `Downloading your last ${LICHESS_MAX.toLocaleString('en-US')} games (Lichess sends about 20 a second)` }),
    });
  }
  const byId = new Map(old.map((g) => [g.id, g]));
  for (const g of fresh) byId.set(g.id, g);
  const games = [...byId.values()].sort((a, b) => a.end - b.end);
  await setItem(key(site, name), { games, fetchedAt: Date.now() } satisfies Cached);
  return games;
}

export function history(games: readonly Game[]): History {
  return buildHistory(games);
}

/** The most recent games of the main time class that are long enough to say something. */
export function pickForReview(games: readonly Game[], h: History, n = REVIEW_GAMES): Game[] {
  return games
    .filter((g) => g.timeClass === h.mainTimeClass && g.pgn && g.plies >= MIN_PLIES)
    .slice(-n);
}

export interface ReviewProgress {
  phase: 'review' | 'verify';
  done: number;
  total: number;
}

export async function deepReview(
  site: Source, name: string, games: readonly Game[], engine: Analyzer,
  onProgress: (p: ReviewProgress) => void, isCancelled: () => boolean,
): Promise<Review | null> {
  const ids = games.map((g) => g.id);
  const rkey = `${key(site, name)}:review`;
  const cached = await getItem<Review>(rkey);
  if (cached && cached.ids.join() === ids.join() && cached.candidates && cached.conversions && cached.think && cached.pause) return cached;

  const reviews: GameReview[] = [];
  for (let i = 0; i < games.length; i++) {
    if (isCancelled()) return null;
    try {
      reviews.push(await reviewGame(games[i], engine, { depth: REVIEW_DEPTH }));
    } catch (e) {
      console.warn('Skipping a game the engine could not read', games[i].url, e);
    }
    onProgress({ phase: 'review', done: i + 1, total: games.length });
  }
  const p = buildPatterns(reviews);
  const cands = p.worst.slice(0, MOMENTS * 2);
  let checked = 0;
  onProgress({ phase: 'verify', done: 0, total: cands.length });
  const moments = await verifyMoments(cands, engine, {
    depth: VERIFY_DEPTH, keep: MOMENTS,
    onCheck: () => onProgress({ phase: 'verify', done: ++checked, total: cands.length }),
  });
  if (isCancelled()) return null;
  const { worst: _w, ...patterns } = p;
  const candidates = deckCandidates(reviews, DECK_CANDIDATES).map((c) => ({
    game: { id: c.game.id, url: c.game.url, color: c.game.color, end: c.game.end, opening: c.game.opening },
    move: c.move,
    punish: c.punish,
  }));
  const fast = fastFor(games[0]?.timeClass ?? 'blitz');
  const think = thinkProfile(reviews.map((r) => ({ id: r.game.id, url: r.game.url, moves: thinkMoves(r.moves) })), fast);
  const review: Review = {
    ids, patterns, moments: moments.map(slimMoment), candidates, conversions: conversionStarts(reviews), think,
    pause: pausePositions(reviews, fast),
  };
  await setItem(rkey, review);
  return review;
}

export { monthOf };

/** Moments only need the game's link and color for display; drop the PGN. */
function slimMoment(m: VerifiedMoment): VerifiedMoment {
  return { ...m, game: { ...m.game, pgn: '', clocks: [] } };
}
