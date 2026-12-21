/**
 * Clock Sense: where the player's thinking time went, against how much each move mattered.
 * A move is critical when the engine's best and second-best moves are far apart (only one
 * move holds), routine when it's forced, a plain recapture, or almost anything works.
 */

export interface Control { base: number; inc: number }

/** "180+2" -> { base: 180, inc: 2 }; daily ("1/86400") and unknown controls -> null. */
export function parseControl(control: string): Control | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(control.trim());
  if (!m) return null;
  return { base: Number(m[1]), inc: Number(m[2] ?? 0) };
}

/** Seconds the mover spent on ply `ply`. `clocks[i]` = mover's time left after ply i (increment included). */
export function timeSpent(clocks: readonly number[], ply: number, ctl: Control | null): number | null {
  if (!ctl) return null;
  const now = clocks[ply];
  if (now === undefined) return null;
  const prev = ply >= 2 ? clocks[ply - 2] : ctl.base;
  if (prev === undefined) return null;
  return Math.max(0, Math.round((prev - now + ctl.inc) * 10) / 10);
}

/** Win-chance gap (0..2 scale, see winChance) between best and second-best that makes a move critical. */
export const CRITICAL_GAP = 0.15;
/** Below this gap almost any reasonable move works. */
export const ROUTINE_GAP = 0.03;
/** Default "fast" think, in seconds (blitz). Callers pass their own per time class. */
export const FAST_SECONDS = 5;

export type MoveKind = 'critical' | 'normal' | 'routine';

export interface ThinkMove {
  moveNo: number;
  /** win-chance gap best vs 2nd best, mover POV; null when not measured */
  gap: number | null;
  /** legal moves in the position */
  legal: number;
  /** recaptured on the square the opponent just captured on */
  recapture: boolean;
  secs: number | null;
  winDrop: number;
  label: 'inaccuracy' | 'mistake' | 'blunder' | null;
}

export function classify(m: Pick<ThinkMove, 'gap' | 'legal' | 'recapture'>): MoveKind {
  if (m.legal <= 1) return 'routine';
  if (m.gap !== null && m.gap >= CRITICAL_GAP) return 'critical';
  if (m.recapture) return 'routine';
  if (m.gap !== null && m.gap < ROUTINE_GAP) return 'routine';
  return 'normal';
}

const isError = (m: ThinkMove) => m.label === 'mistake' || m.label === 'blunder';

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface ThinkGame {
  id: string;
  url: string;
  moves: ThinkMove[];
}

export interface StripMove {
  moveNo: number;
  secs: number | null;
  kind: MoveKind;
  label: ThinkMove['label'];
}

export interface ThinkProfile {
  /** player moves with a clock reading */
  timedMoves: number;
  totalSecs: number;
  criticalShare: number;
  routineShare: number;
  critical: number;
  /** critical moves with a clock reading */
  timedCritical: number;
  fastCritical: number;
  fastCriticalErrors: number;
  slowCriticalErrors: number;
  /** mistakes + blunders, all kinds */
  errors: number;
  /** routine moves that took at least 3× the fast threshold */
  slowRoutine: number;
  medianCritical: number | null;
  medianRoutine: number | null;
  medianAll: number | null;
  fast: number;
  games: { id: string; url: string; moves: StripMove[] }[];
}

/** Aggregate a player's moves. `fast` is the "played without thinking" threshold for their time class. */
export function thinkProfile(games: readonly ThinkGame[], fast = FAST_SECONDS): ThinkProfile {
  let totalSecs = 0, critSecs = 0, routSecs = 0, timedMoves = 0;
  let critical = 0, fastCritical = 0, fastCriticalErrors = 0, slowCriticalErrors = 0, errors = 0, slowRoutine = 0;
  const critTimes: number[] = [], routTimes: number[] = [], allTimes: number[] = [];
  const strips = games.map((g) => ({
    id: g.id, url: g.url,
    moves: g.moves.map((m) => {
      const kind = classify(m);
      if (isError(m)) errors++;
      if (kind === 'critical') critical++;
      if (m.secs !== null) {
        timedMoves++;
        totalSecs += m.secs;
        allTimes.push(m.secs);
        if (kind === 'critical') {
          critSecs += m.secs;
          critTimes.push(m.secs);
          if (m.secs < fast) {
            fastCritical++;
            if (isError(m)) fastCriticalErrors++;
          } else if (isError(m)) slowCriticalErrors++;
        } else if (kind === 'routine') {
          routSecs += m.secs;
          routTimes.push(m.secs);
          if (m.secs >= fast * 3) slowRoutine++;
        }
      }
      return { moveNo: m.moveNo, secs: m.secs, kind, label: m.label };
    }),
  }));
  return {
    timedMoves, totalSecs: Math.round(totalSecs * 10) / 10,
    criticalShare: totalSecs ? critSecs / totalSecs : 0,
    routineShare: totalSecs ? routSecs / totalSecs : 0,
    critical, timedCritical: critTimes.length, fastCritical, fastCriticalErrors, slowCriticalErrors, errors, slowRoutine,
    medianCritical: median(critTimes), medianRoutine: median(routTimes), medianAll: median(allTimes),
    fast, games: strips,
  };
}

/** "Fast" for a time class: about 2% of a typical game's clock. */
export function fastFor(timeClass: string): number {
  return timeClass === 'bullet' ? 2 : timeClass === 'blitz' ? 5 : timeClass === 'rapid' ? 15 : 30;
}

/** The fields the pipeline gives us per player move (a structural subset of engine/review MoveRow). */
export interface ThinkSource {
  moveNo: number;
  mover: 'user' | 'opp';
  winDrop: number;
  label: ThinkMove['label'];
  think?: { gap: number | null; legal: number; recapture: boolean; secs: number | null };
}

/** Player moves that carry Clock Sense data, as ThinkMoves. */
export function thinkMoves(moves: readonly ThinkSource[]): ThinkMove[] {
  return moves.filter((m) => m.mover === 'user' && m.think).map((m) => ({
    moveNo: m.moveNo, winDrop: m.winDrop, label: m.label,
    gap: m.think!.gap, legal: m.think!.legal, recapture: m.think!.recapture, secs: m.think!.secs,
  }));
}

/** Is there a clock-sense problem worth a habit? Fast critical moves go wrong clearly more often than slow ones. */
export function thinkSignal(p: ThinkProfile): { fastRate: number; slowRate: number } | null {
  const slow = p.timedCritical - p.fastCritical;
  if (p.fastCritical < 10 || p.fastCriticalErrors < 4 || slow < 5) return null;
  const fastRate = p.fastCriticalErrors / p.fastCritical;
  const slowRate = p.slowCriticalErrors / slow;
  return fastRate >= slowRate * 1.5 ? { fastRate, slowRate } : null;
}
