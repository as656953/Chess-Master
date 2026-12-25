/**
 * Key moments of one game, the way chess.com's coach steps through them: your blunders, misses and mistakes,
 * the critical moves you rushed, the routine moves that ate your clock, and (if asked) your opponent's errors.
 * At most a handful, most important first, then shown in move order. Pure.
 */
import type { MoveGrade } from '../engine/classify';
import { FAST_SECONDS } from '../stats/think';
import type { PlyTime } from './times';

export type MomentKind = 'blunder' | 'miss' | 'mistake' | 'rushed' | 'slow' | 'theirs';
export type MomentFilter = 'you' | 'opp' | 'both';

export interface MomentPly {
  ply: number;
  mine: boolean;
  grade: MoveGrade | null;
  time: PlyTime;
}

export interface KeyMoment {
  ply: number;
  kind: MomentKind;
  /** a critical move played under the "fast" threshold */
  rushed: boolean;
}

const WEIGHT: Record<MomentKind, number> = { blunder: 100, miss: 90, mistake: 80, theirs: 60, rushed: 50, slow: 40 };

function classifyMoment(p: MomentPly, fast: number): KeyMoment | null {
  const rushed = p.mine && p.time.kind === 'critical' && p.time.secs !== null && p.time.secs < fast;
  if (!p.mine) return p.grade === 'blunder' || p.grade === 'mistake' ? { ply: p.ply, kind: 'theirs', rushed: false } : null;
  if (p.grade === 'blunder' || p.grade === 'miss' || p.grade === 'mistake') return { ply: p.ply, kind: p.grade, rushed };
  if (rushed) return { ply: p.ply, kind: 'rushed', rushed: true };
  if (p.time.kind === 'routine' && p.time.secs !== null && p.time.secs >= fast * 3) return { ply: p.ply, kind: 'slow', rushed: false };
  return null;
}

export function keyMoments(plies: readonly MomentPly[], filter: MomentFilter, max = 6, fast = FAST_SECONDS): KeyMoment[] {
  const all = plies
    .filter((p) => filter === 'both' || (filter === 'you') === p.mine)
    .map((p) => classifyMoment(p, fast))
    .filter((k): k is KeyMoment => k !== null);
  // the most important first (earlier wins a tie), then back into move order
  const chosen = [...all].sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || a.ply - b.ply).slice(0, max);
  return chosen.sort((a, b) => a.ply - b.ply);
}

export function momentLabel(k: KeyMoment): string {
  switch (k.kind) {
    case 'blunder': return k.rushed ? 'A blunder, played fast on a critical move' : 'A blunder';
    case 'miss': return k.rushed ? 'A missed chance, played fast on a critical move' : 'A missed chance';
    case 'mistake': return k.rushed ? 'A mistake, played fast on a critical move' : 'A mistake';
    case 'rushed': return 'Only one move held, and you played fast';
    case 'slow': return 'A routine move that used a lot of clock';
    case 'theirs': return 'Your opponent went wrong';
  }
}
