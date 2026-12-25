/**
 * The coach at the top of the viewer's side panel: key moments to step through (yours, your opponent's or
 * both), and for a move, the idea behind it in plain words: what it allowed, and what the better move does.
 */
import type { MoveGrade } from '../engine/classify';
import type { MoveRow } from '../engine/review';
import { esc } from '../report/format';
import { bestIdea, playedIdea } from './ideas';
import type { KeyMoment, MomentFilter } from './moments';

export const BAD: ReadonlySet<MoveGrade> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

/** What the coach needs to know about a move. */
export interface CoachPly {
  ply: number;
  san: string;
  /** FEN before the move */
  before: string;
  grade: MoveGrade | null;
  row: MoveRow | null;
  /** only one move held here (Clock Sense) */
  critical?: boolean;
}

const FILTERS: [MomentFilter, string][] = [['you', 'You'], ['opp', 'Opponent'], ['both', 'Both']];

export function coachBar(moments: readonly KeyMoment[], filter: MomentFilter, learnable: number): string {
  return `<div class="vw-coach">
    <div class="km-top">
      <strong class="km-count" id="km-count" aria-live="polite">${moments.length ? `${moments.length} key moment${moments.length === 1 ? '' : 's'}` : 'No key moments'}</strong>
      <div class="km-filter" role="radiogroup" aria-label="Whose key moments">${FILTERS.map(([f, label]) =>
        `<button type="button" role="radio" aria-checked="${f === filter}" data-kmf="${f}">${label}</button>`).join('')}</div>
    </div>
    ${moments.length ? `<div class="km-nav">
      <button type="button" class="ghost" data-km="prev" aria-label="Previous key moment">‹ Previous</button>
      <button type="button" data-km="next" aria-label="Next key moment">Next<span class="km-long"> key moment</span> ›</button>
    </div>` : `<p class="small mut">${filter === 'opp' ? 'Your opponent made no clear errors in this game.' : 'No errors or time slips worth stopping for in this game.'}</p>`}
    ${learnable ? `<button type="button" class="ghost km-learn" id="vw-learn">Learn from your mistakes (${learnable})</button>` : ''}
  </div>`;
}

/** The engine line from the position before a move, starting with its best move. */
function lineOf(row: MoveRow): string[] {
  if (row.pv.length) return row.pv;
  return row.best ? [row.best] : [];
}

/**
 * Plain-words lines for a move, or ''. Your bad move: what it allowed, then the better move's idea. Your
 * opponent's bad move: your best answer. An only move ("great"): what it does.
 */
export function ideaLines(p: CoachPly, next: CoachPly | undefined, mine: boolean): string {
  const r = p.row;
  if (!r || !p.grade) return '';
  const line = (label: string, text: string | null) => (text ? `<p class="idea">${label ? `<span class="idea-l">${label}</span> ` : ''}${esc(text)}</p>` : '');
  if (BAD.has(p.grade)) {
    if (mine) {
      const allowed = playedIdea(p.before, p.san, next?.row ? lineOf(next.row) : []);
      const better = r.best && r.best !== p.san ? bestIdea(p.before, lineOf(r), { ply: p.ply, cpLoss: r.cpl }) : null;
      return line('', allowed) + line('Better:', better);
    }
    const answer = next?.row ? bestIdea(next.before, lineOf(next.row), { ply: next.ply, concreteOnly: true }) : null;
    return line('Your best answer:', answer);
  }
  // an only move you found: what it does
  if (mine && (p.grade === 'great' || (p.grade === 'best' && p.critical))) {
    return line('Only move:', bestIdea(p.before, r.pv[0] === p.san ? r.pv : [p.san], { ply: p.ply, concreteOnly: true }));
  }
  return '';
}
