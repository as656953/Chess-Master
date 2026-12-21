/** Conversion trainer: replay won-but-not-won positions against a strength-limited engine. */
import type { GameReview } from '../engine/review';
import type { Color } from '../types';

export interface ConversionStart {
  gameId: string;
  url: string;
  color: Color;
  /** position before the player's worst slip while winning */
  fen: string;
  cp: number;
  moveNo: number;
}

const WINNING = 300;
const STABLE_EDGE = 500;
const STABLE_MOVES = 10;
const LOST_EDGE = 100;

/** In games not won, the position before the biggest drop that started from +3 or better. */
export function conversionStarts(reviews: readonly GameReview[]): ConversionStart[] {
  const out: ConversionStart[] = [];
  for (const r of reviews) {
    if (r.game.outcome === 'W') continue;
    const slips = r.moves.filter((m) => m.mover === 'user' && m.cpBefore >= WINNING && m.cpBefore < 9000);
    if (!slips.length) continue;
    const worst = slips.reduce((a, b) => (b.winDrop > a.winDrop ? b : a));
    out.push({ gameId: r.game.id, url: r.game.url, color: r.game.color, fen: worst.fen, cp: worst.cpBefore, moveNo: worst.moveNo });
  }
  return out;
}

export type ConversionOver = 'userMates' | 'userMated' | 'draw';

/**
 * `evals`: engine eval (player's POV, centipawns) after each of the player's moves so far.
 * Won: mate, or at least +5 for 10 moves in a row. Failed: a draw, getting mated, or the edge under +1.
 */
export function judgeConversion(s: { evals: readonly number[]; over?: ConversionOver }): 'won' | 'failed' | 'continue' {
  if (s.over === 'userMates') return 'won';
  if (s.over) return 'failed';
  const last = s.evals.at(-1);
  if (last !== undefined && last < LOST_EDGE) return 'failed';
  const tail = s.evals.slice(-STABLE_MOVES);
  if (tail.length === STABLE_MOVES && tail.every((e) => e >= STABLE_EDGE)) return 'won';
  return 'continue';
}

export type PlayoutGoal = 'convert' | 'mate' | 'promote';

/**
 * Status of a play-out after the player's move, by goal.
 *  convert: mate, a tablebase win, or a stable +5 (judgeConversion).
 *  mate: only checkmate wins (endgame technique drills).
 *  promote: winning once a pawn has promoted while the tablebase still says win.
 * A tablebase draw/loss, stalemate, or getting mated always fails.
 */
export function playoutStatus(s: {
  goal: PlayoutGoal; evals: readonly number[]; over?: ConversionOver; tb?: 'won' | 'failed' | null; promoted?: boolean;
}): 'won' | 'failed' | 'continue' {
  if (s.over) return judgeConversion({ evals: s.evals, over: s.over });
  if (s.tb === 'failed') return 'failed';
  if (s.goal === 'convert') return s.tb === 'won' ? 'won' : judgeConversion({ evals: s.evals });
  if (s.goal === 'promote' && s.promoted && s.tb !== null && s.tb !== undefined) return s.tb === 'won' ? 'won' : 'continue';
  if (s.goal === 'promote' && s.promoted && (s.evals.at(-1) ?? 0) >= 500) return 'won';
  const last = s.evals.at(-1);
  return last !== undefined && last < LOST_EDGE && !s.tb ? 'failed' : 'continue';
}

/** Sparring strength: about 300 above the player, within Stockfish's UCI_Elo range. */
export function playStrengthElo(rating: number): number {
  return Math.max(1320, Math.min(3190, Math.round(rating + 300)));
}

/**
 * Lichess tablebase `category` is from the side to move.
 * Returns the conversion result once the tablebase decides it, or null when unknown.
 */
export function tablebaseVerdict(category: string, userToMove: boolean): 'won' | 'failed' | null {
  const forUser = userToMove ? category : flip(category);
  if (forUser === 'win') return 'won';
  if (['draw', 'cursed-win', 'blessed-loss', 'loss', 'maybe-loss', 'maybe-win'].includes(forUser)) {
    return forUser === 'maybe-win' ? null : 'failed';
  }
  return null;
}

function flip(c: string): string {
  const m: Record<string, string> = {
    win: 'loss', loss: 'win', 'cursed-win': 'blessed-loss', 'blessed-loss': 'cursed-win',
    'maybe-win': 'maybe-loss', 'maybe-loss': 'maybe-win', draw: 'draw',
  };
  return m[c] ?? 'unknown';
}

/** Ask the Lichess tablebase about a position with at most 7 pieces. Fails soft (null). */
export async function probeTablebase(fen: string): Promise<string | null> {
  const pieces = fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
  if (pieces > 7) return null;
  try {
    const res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`);
    if (!res.ok) return null;
    const j = await res.json();
    return typeof j.category === 'string' ? j.category : null;
  } catch (e) {
    console.warn('Tablebase lookup failed', e);
    return null;
  }
}
