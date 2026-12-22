/**
 * Move grades in the vocabulary chess.com players already read (Best, Great, Excellent, Good, Inaccuracy,
 * Mistake, Miss, Blunder). Inaccuracy / mistake / blunder are the review's own labels (drop in win chance),
 * so the viewer never disagrees with the report. No "Brilliant": it can't be called without false positives.
 */
import type { MoveRow } from './review';
import { winPercent } from './accuracy';

export type MoveGrade = 'best' | 'great' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';

export const GRADE_INFO: Record<MoveGrade, { name: string; glyph: string; cls: string }> = {
  great: { name: 'Great move', glyph: '!', cls: 'g-great' },
  best: { name: 'Best move', glyph: '★', cls: 'g-best' },
  excellent: { name: 'Excellent', glyph: '✓', cls: 'g-excellent' },
  good: { name: 'Good', glyph: '✓', cls: 'g-good' },
  inaccuracy: { name: 'Inaccuracy', glyph: '?!', cls: 'g-inacc' },
  mistake: { name: 'Mistake', glyph: '?', cls: 'g-mistake' },
  miss: { name: 'Miss', glyph: '✗', cls: 'g-miss' },
  blunder: { name: 'Blunder', glyph: '??', cls: 'g-blunder' },
};

/** Win-chance gap between best and second-best (−1..1 scale) above which the best move was the only one. */
const ONLY_MOVE_GAP = 0.2;
/** Win% lost (0..100) still counted as Excellent. */
const EXCELLENT = 2;

const isBestMove = (m: MoveRow) => m.bestFrom === m.from && m.bestTo === m.to;

export function classifyMoves(moves: readonly MoveRow[]): MoveGrade[] {
  return moves.map((m, i) => {
    const prev = moves[i - 1];
    if (m.label && prev && prev.mover !== m.mover && prev.label === 'blunder') return 'miss';
    if (m.label) return m.label;
    if (isBestMove(m)) return m.think?.gap != null && m.think.gap >= ONLY_MOVE_GAP ? 'great' : 'best';
    const lost = winPercent(m.cpBefore) - winPercent(m.cpAfter);
    return lost < EXCELLENT ? 'excellent' : 'good';
  });
}

export type GradeCount = Record<MoveGrade, number>;

const zero = (): GradeCount => ({ best: 0, great: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 });

export function gradeCounts(moves: readonly MoveRow[], grades: readonly MoveGrade[]): { user: GradeCount; opp: GradeCount } {
  const out = { user: zero(), opp: zero() };
  moves.forEach((m, i) => { out[m.mover][grades[i]]++; });
  return out;
}
