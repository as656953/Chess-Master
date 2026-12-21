/** Cross-game patterns from engine reviews. Port of reference/aggregate.py. */
import type { GameReview, Label, MoveRow, Phase } from './review';
import type { Candidate } from './verify';

export interface Bucket {
  moves: number;
  acpl: number | null;
  blunders: number;
  /** blunders per 100 moves, 2 decimals */
  blunderRate: number;
}

export interface Patterns {
  games: number;
  userMoves: number;
  acpl: number | null;
  labels: Partial<Record<Label, number>>;
  byPhase: Partial<Record<Phase, Bucket>>;
  byClock: Record<string, Bucket>;
  avgClockAfterMove15: number | null;
  blundersAllowingCapture: Record<string, number>;
  blundersTotal: number;
  oppBlunders: number;
  missedPunish: number;
  /** games where the user was +3 or better at some point and did not win */
  thrown: number;
  thrownHow: Record<string, number>;
  /** non-won games containing a user blunder that dropped a piece (not just a pawn) */
  gamesWithHungPiece: number;
  /** blunders worth showing, worst first, one per game, position not already lost */
  worst: Candidate[];
}

export const CLOCK_BUCKETS = ['>2m', '1-2m', '30-60s', '10-30s', '<10s'] as const;
const PIECES = new Set(['knight', 'bishop', 'rook', 'queen']);

function round1(x: number) { return Math.round(x * 10) / 10; }
function round2(x: number) { return Math.round(x * 100) / 100; }

/** Average loss, ignoring positions already decided (|eval| >= 8 pawns). */
export function acplOf(ms: readonly MoveRow[]): number | null {
  const live = ms.filter((m) => Math.abs(Math.max(-1000, Math.min(1000, m.cpBefore))) < 800);
  return live.length ? round1(live.reduce((a, m) => a + m.cpl, 0) / live.length) : null;
}

export function clockBucket(c: number | null): string {
  if (c === null) return '?';
  if (c < 10) return '<10s';
  if (c < 30) return '10-30s';
  if (c < 60) return '30-60s';
  if (c < 120) return '1-2m';
  return '>2m';
}

function bucket(ms: readonly MoveRow[]): Bucket {
  const blunders = ms.filter((m) => m.label === 'blunder').length;
  return { moves: ms.length, acpl: acplOf(ms), blunders, blunderRate: ms.length ? round2((100 * blunders) / ms.length) : 0 };
}

function tally(keys: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = (out[k] ?? 0) + 1;
  return out;
}

export function buildPatterns(reviews: readonly GameReview[]): Patterns {
  const um: { r: GameReview; m: MoveRow }[] = [];
  for (const r of reviews) for (const m of r.moves) if (m.mover === 'user') um.push({ r, m });
  const userMoves = um.map((x) => x.m);

  const labels: Partial<Record<Label, number>> = {};
  for (const m of userMoves) if (m.label) labels[m.label] = (labels[m.label] ?? 0) + 1;

  const byPhase: Partial<Record<Phase, Bucket>> = {};
  for (const ph of ['opening', 'middlegame', 'endgame'] as const) {
    const ms = userMoves.filter((m) => m.phase === ph);
    if (ms.length) byPhase[ph] = bucket(ms);
  }
  const byClock: Record<string, Bucket> = {};
  for (const b of [...CLOCK_BUCKETS, '?']) {
    const ms = userMoves.filter((m) => clockBucket(m.clock) === b);
    if (ms.length) byClock[b] = bucket(ms);
  }

  const at15: number[] = [];
  for (const r of reviews) {
    const ms = r.moves.filter((m) => m.mover === 'user');
    if (ms.length > 15 && ms[14].clock !== null) at15.push(ms[14].clock);
  }

  const blunders = userMoves.filter((m) => m.label === 'blunder');
  const blundersAllowingCapture = tally(blunders.filter((m) => m.replyCaptures).map((m) => m.replyCaptures as string));

  let oppBlunders = 0, missedPunish = 0;
  for (const r of reviews) {
    for (let i = 0; i < r.moves.length; i++) {
      const a = r.moves[i], b = r.moves[i + 1];
      if (a.mover === 'opp' && a.label === 'blunder') {
        oppBlunders++;
        if (b && (b.label === 'blunder' || b.label === 'mistake')) missedPunish++;
      }
    }
  }

  const notWon = reviews.filter((r) => r.game.outcome !== 'W');
  const thrownGames = notWon.filter((r) => r.moves.some((m) => m.mover === 'user' && m.cpBefore >= 300));
  const gamesWithHungPiece = notWon.filter((r) =>
    r.moves.some((m) => m.mover === 'user' && m.label === 'blunder' && PIECES.has(m.replyCaptures ?? ''))).length;

  const sorted = [...um].filter((x) => x.m.label === 'blunder').sort((a, b) => b.m.winDrop - a.m.winDrop);
  const seen = new Set<string>();
  const worst: Candidate[] = [];
  for (const { r, m } of sorted) {
    if (seen.has(r.game.id) || !(m.cpBefore > -150)) continue;
    seen.add(r.game.id);
    worst.push({ game: r.game, move: m });
    if (worst.length >= 20) break;
  }

  return {
    games: reviews.length,
    userMoves: userMoves.length,
    acpl: acplOf(userMoves),
    labels,
    byPhase,
    byClock,
    avgClockAfterMove15: at15.length ? round1(at15.reduce((a, b) => a + b, 0) / at15.length) : null,
    blundersAllowingCapture,
    blundersTotal: blunders.length,
    oppBlunders,
    missedPunish,
    thrown: thrownGames.length,
    thrownHow: tally(thrownGames.map((r) => r.game.how)),
    gamesWithHungPiece,
    worst,
  };
}
