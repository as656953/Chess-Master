/**
 * Time in the game viewer: how long each move took (both players, from the game's clocks), how much your
 * moves mattered, and the coach line that puts the two together. Pure; the viewer draws it.
 */
import { Chess } from 'chess.js';
import type { Game } from '../types';
import type { Label, MoveRow } from '../engine/review';
import { classify, parseControl, timeSpent, type MoveKind } from '../stats/think';

export interface PlyTime {
  /** seconds the mover spent; null without clock data (daily games, missing clocks) */
  secs: number | null;
  /** your moves only, from the engine review: did one move matter, or was it obvious? */
  kind: MoveKind | null;
}

export function plyTimes(game: Pick<Game, 'clocks' | 'control'>, rows: readonly (MoveRow | null | undefined)[], plies: number): PlyTime[] {
  const ctl = parseControl(game.control);
  return Array.from({ length: plies }, (_, i) => {
    const t = rows[i]?.think;
    return { secs: timeSpent(game.clocks, i, ctl), kind: t ? classify(t) : null };
  });
}

/** True where the side to move had a single legal move (FEN before each ply). */
export function forcedPlies(fens: readonly string[]): boolean[] {
  return fens.map((fen) => {
    try {
      return new Chess(fen).moves().length === 1;
    } catch {
      return false;
    }
  });
}

/** Median seconds on your timed critical moves in this game. */
export function medianCritical(times: readonly PlyTime[]): number | null {
  const xs = times.filter((t) => t.kind === 'critical' && t.secs !== null).map((t) => t.secs as number).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = xs.length >> 1;
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

/** "2.4s", "41s", "1:12". */
export function secsText(s: number): string {
  if (s >= 60) return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  if (s < 10 && !Number.isInteger(s)) return `${s.toFixed(1)}s`;
  return `${Math.round(s)}s`;
}

export interface NoteCtx {
  /** "played without thinking" for this time control (fastFor) */
  fast: number;
  label: Label | null;
  /** your median on critical moves in this game */
  medianCritical: number | null;
}

/**
 * One sentence about time on your move, or null when there's nothing worth saying: a critical move played
 * fast, a critical move given time, or a routine move that ate the clock.
 */
export function timeNote(t: PlyTime, c: NoteCtx): string | null {
  if (t.secs === null || t.kind === null) return null;
  const s = secsText(t.secs);
  const wrong = c.label === 'mistake' || c.label === 'blunder';
  if (t.kind === 'critical') {
    if (t.secs < c.fast) {
      const usual = c.medianCritical !== null && c.medianCritical >= c.fast
        ? ` On the critical moves of this game you usually took ${secsText(c.medianCritical)}.${wrong ? ' This was the place to spend them.' : ''}`
        : '';
      return `Critical: only one move held here, and you used ${s}.${usual}`;
    }
    return wrong ? `Critical: only one move held. You took ${s} here, but it still slipped.` : `Critical: only one move held, and you took ${s}. The right place to think.`;
  }
  if (t.kind === 'routine' && t.secs >= c.fast * 3) {
    return `Routine: ${s} here. A forced move, a recapture or one where almost anything works should take under ${c.fast}s.`;
  }
  return null;
}
