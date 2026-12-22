/**
 * Accuracy the way Lichess computes it (lila AccuracyPercent / WinPercent, AGPL; formula reimplemented here):
 * win% from centipawns, a per-move accuracy from the drop in win%, and a game accuracy that averages a
 * volatility-weighted mean with a harmonic mean, so one blunder in a quiet game still shows.
 */
import type { MoveRow } from './review';

/** Lichess's starting evaluation for the initial position, White's view. */
const INITIAL_CP = 15;
const CLAMP = 1000;

/** 0..100, from White's or the mover's point of view, whichever the cp is in. */
export function winPercent(cp: number): number {
  const c = Math.max(-CLAMP, Math.min(CLAMP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** 0..100 for one move, from the mover's win% before and after. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1)); // +1: Lichess's allowance for engine uncertainty
}

/** Evaluation in White's view: the start position, then after each ply. */
export function whiteEvals(moves: readonly MoveRow[]): number[] {
  return [INITIAL_CP, ...moves.map((m) => (m.ply % 2 === 0 ? m.cpAfter : -m.cpAfter))];
}

function stdev(xs: readonly number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length);
}

export interface GameAccuracy {
  white: number | null;
  black: number | null;
  /** per ply, the mover's accuracy for that move */
  perMove: number[];
}

export function gameAccuracy(moves: readonly MoveRow[]): GameAccuracy {
  const wp = whiteEvals(moves).map(winPercent);
  const n = moves.length;
  const size = Math.max(2, Math.min(8, Math.floor(n / 10)));
  // one window per move: the first window repeated to cover the opening, then a sliding window
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, wp.length) - 2; i++) windows.push(wp.slice(0, size));
  for (let i = 0; i + size <= wp.length; i++) windows.push(wp.slice(i, i + size));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, stdev(w))));

  const perMove: number[] = [];
  const by: Record<'white' | 'black', { acc: number; w: number }[]> = { white: [], black: [] };
  for (let i = 0; i < n; i++) {
    const white = i % 2 === 0;
    const before = white ? wp[i] : 100 - wp[i];
    const after = white ? wp[i + 1] : 100 - wp[i + 1];
    const acc = moveAccuracy(before, after);
    perMove.push(acc);
    by[white ? 'white' : 'black'].push({ acc, w: weights[i] ?? 0.5 });
  }
  const side = (xs: { acc: number; w: number }[]): number | null => {
    if (!xs.length) return null;
    const weighted = xs.reduce((a, x) => a + x.acc * x.w, 0) / xs.reduce((a, x) => a + x.w, 0);
    const harmonic = xs.length / xs.reduce((a, x) => a + 1 / Math.max(x.acc, 1e-6), 0);
    return (weighted + harmonic) / 2;
  };
  return { white: side(by.white), black: side(by.black), perMove };
}
