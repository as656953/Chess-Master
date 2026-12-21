/**
 * "Pause or play?": positions from the player's own games, some critical (only one move holds),
 * some routine (almost anything works). No labels: the skill is telling them apart under a clock.
 */
import { Chess } from 'chess.js';
import type { GameReview } from '../engine/review';
import type { Color } from '../types';
import { classify, parseControl } from '../stats/think';

export interface PausePosition {
  id: string;
  gameId: string;
  url: string;
  orientation: Color;
  fen: string;
  kind: 'critical' | 'routine';
  /** engine's move, UCI */
  best: string;
  bestSan: string;
  /** what the player played in the game */
  played: string;
  playedError: boolean;
  /** seconds the player spent on it in the game */
  secs: number;
  /** player's clock when the position came up; null if unknown */
  clockBefore: number | null;
  moveNo: number;
  cpBefore: number;
}

export const PER_KIND = 12;

const isErr = (l: string | null) => l === 'mistake' || l === 'blunder';

function sanToUci(fen: string, san: string): string | null {
  try {
    const m = new Chess(fen).move(san);
    return `${m.from}${m.to}${m.promotion ?? ''}`;
  } catch {
    return null;
  }
}

/** The best drill positions from the reviewed games: fast critical errors and slow routine thinks first. */
export function pausePositions(reviews: readonly GameReview[], fast: number, perKind = PER_KIND): PausePosition[] {
  const all: PausePosition[] = [];
  for (const r of reviews) {
    const ctl = parseControl(r.game.control);
    for (const m of r.moves) {
      const t = m.think;
      if (m.mover !== 'user' || !t || t.secs === null || t.legal <= 1 || !m.best) continue;
      const kind = classify(t);
      if (kind === 'normal') continue;
      const best = sanToUci(m.fen, m.best);
      if (!best) continue;
      all.push({
        id: `${r.game.id}:${m.ply}`, gameId: r.game.id, url: r.game.url, orientation: r.game.color, fen: m.fen, kind,
        best, bestSan: m.best, played: m.san, playedError: isErr(m.label), secs: t.secs,
        clockBefore: m.clock !== null ? Math.max(0, m.clock + t.secs - (ctl?.inc ?? 0)) : null,
        moveNo: m.moveNo, cpBefore: m.cpBefore,
      });
    }
  }
  const critRank = (p: PausePosition) => (p.playedError && p.secs < fast ? 2 : p.playedError ? 1 : 0);
  const critical = all.filter((p) => p.kind === 'critical').sort((a, b) => critRank(b) - critRank(a) || a.secs - b.secs);
  const routine = all.filter((p) => p.kind === 'routine').sort((a, b) => b.secs - a.secs);
  return [...critical.slice(0, perKind), ...routine.slice(0, perKind)];
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Half critical, half routine, unseen first, in a shuffled order. */
export function pickPauseSession(pool: readonly PausePosition[], seen: ReadonlySet<string>, n = 8, rand = Math.random): PausePosition[] {
  const take = (kind: PausePosition['kind'], k: number) => {
    const of = pool.filter((p) => p.kind === kind);
    return [...shuffle(of.filter((p) => !seen.has(p.id)), rand), ...shuffle(of.filter((p) => seen.has(p.id)), rand)].slice(0, k);
  };
  const half = Math.ceil(n / 2);
  return shuffle([...take('critical', half), ...take('routine', n - half)], rand);
}

/** Seconds a routine move may take and still count as "played fast". Never below 3s (mouse time). */
export function routineLimit(fast: number): number {
  return Math.max(3, fast);
}

export interface PauseResult { kind: PausePosition['kind']; correct: boolean; secs: number }

/** Critical: 1 for a move that holds. Routine: 1 for a good move played fast, ½ if slow. */
export function scorePause(results: readonly PauseResult[], fast: number): { points: number; pct: number } {
  const lim = routineLimit(fast);
  const points = results.reduce((a, r) => a + (!r.correct ? 0 : r.kind === 'critical' ? 1 : r.secs <= lim ? 1 : 0.5), 0);
  return { points, pct: results.length ? Math.round((points / results.length) * 100) : 0 };
}

const said = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)}s`);

/** The coach's reveal after the answer: what kind of moment it was, and what happened in the real game. */
export function pauseReveal(p: PausePosition, r: { correct: boolean; secs: number }): string {
  if (p.kind === 'critical') {
    const game = p.playedError ? `In your game you spent ${said(p.secs)} here and played ${p.played}, which cost you.` : `In your game you found ${p.played} in ${said(p.secs)}.`;
    const now = r.correct ? 'You held it this time.' : `The move that holds is ${p.bestSan}.`;
    return `Critical moment: only one move kept the balance. ${now} ${game}`;
  }
  const game = `In your game you spent ${said(p.secs)} here.`;
  return `Routine: almost any sensible move works, so the skill is playing it fast. ${game} ${r.correct ? `This time: ${said(r.secs)}.` : `${p.bestSan} was the simple move.`}`;
}
