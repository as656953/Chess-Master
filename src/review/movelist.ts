/**
 * The viewer's move list and move-times chart. Each move shows its grade, how long it took (number and a thin
 * bar scaled to the game's longest think) and, on your moves, whether only one move held. Quiet grades for
 * book and forced moves, so the mistakes stand out.
 */
import { GRADE_INFO, type MoveGrade } from '../engine/classify';
import { esc } from '../report/format';
import { secsText, type PlyTime } from './times';
import { numbered, variationsAfter, type Variation } from './variations';

export interface ListPly {
  ply: number;
  san: string;
  grade: MoveGrade | null;
  /** still in the opening book */
  book: boolean;
  /** the only legal move */
  forced: boolean;
  time: PlyTime;
}

/** Grades worth a chip in the move list; the rest stay quiet so the mistakes stand out. */
export const LOUD: ReadonlySet<MoveGrade> = new Set(['great', 'inaccuracy', 'mistake', 'miss', 'blunder']);

export function chip(g: MoveGrade, named = false): string {
  const i = GRADE_INFO[g];
  if (named) return `<span class="mg ${i.cls}" aria-hidden="true">${esc(i.glyph)}</span>`;
  return `<span class="mg ${i.cls}" title="${esc(i.name)}"><span aria-hidden="true">${esc(i.glyph)}</span><span class="sr">${esc(i.name)}</span></span>`;
}

const BOOK_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2 3.2C3.6 2.4 5.6 2.4 8 3.6v9.8c-2.4-1.2-4.4-1.2-6-.4zM14 3.2c-1.6-.8-3.6-.8-6 .4v9.8c2.4-1.2 4.4-1.2 6-.4z" fill="currentColor"/></svg>';

/** The quiet tag after a move: Book, Forced, or nothing. A loud grade always wins. */
function quiet(p: ListPly): string {
  if (p.grade && LOUD.has(p.grade)) return chip(p.grade);
  if (p.book) return `<span class="mq" title="Book move">${BOOK_ICON}<span class="sr">Book move</span></span>`;
  if (p.forced) return '<span class="mq" title="Forced: the only legal move"><span aria-hidden="true">□</span><span class="sr">Forced</span></span>';
  return '';
}

export function maxSecs(plies: readonly ListPly[]): number {
  return Math.max(1, ...plies.map((p) => p.time.secs ?? 0));
}

function timeCell(p: ListPly, max: number): string {
  if (p.time.secs === null) return '';
  const crit = p.time.kind === 'critical' ? '<b class="mv-crit" title="Critical: only one move held"><span class="sr">Critical</span></b>' : '';
  const w = Math.max(3, (p.time.secs / max) * 100);
  return `<span class="mv-t">${crit}<span class="mv-s">${secsText(p.time.secs)}</span><i class="${p.time.kind ? `k-${p.time.kind}` : 'k-opp'}" style="width:${w.toFixed(0)}%"></i></span>`;
}

const X_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

/** Your saved lines that branch from one move: one indented row each, a jump button and a delete button. */
function varRows(vs: readonly Variation[] | undefined): string {
  return (vs ?? []).map((v) => `<li class="mv-var"><button type="button" class="mv-var-b" data-var="${esc(v.id)}" aria-label="Open your line ${esc(numbered(v.ply, v.sans))}"><span class="mono">${esc(numbered(v.ply, v.sans))}</span></button><button type="button" class="ghost mv-var-x" data-var-del="${esc(v.id)}" aria-label="Delete this line">${X_ICON}</button></li>`).join('');
}

export function moveList(plies: readonly ListPly[], vars: readonly Variation[] = []): string {
  const max = maxSecs(plies);
  const after = variationsAfter(vars);
  const cell = (p: ListPly | undefined) => p
    ? `<button type="button" class="mv-b" data-ply="${p.ply}"><span class="mv-l"><span class="mono">${esc(p.san)}</span>${quiet(p)}</span>${timeCell(p, max)}</button>`
    : '<span></span>';
  const rows: string[] = [varRows(after.get(-1))];
  for (let i = 0; i < plies.length; i += 2) {
    rows.push(`<li><span class="mv-n">${i / 2 + 1}.</span>${cell(plies[i])}${cell(plies[i + 1])}</li>`);
    rows.push(varRows(after.get(i)), varRows(after.get(i + 1)));
  }
  return `<ol class="vw-moves">${rows.join('')}</ol>`;
}

export const CHART_W = 600;

/**
 * Move times, Lichess style: White's moves up, Black's down, one bar each. Your moves coloured by how much
 * they mattered (critical, normal, routine), the opponent's in grey. Square root scale, so one long think
 * doesn't flatten the rest. Empty without clock data.
 */
export function timesChart(plies: readonly ListPly[]): string {
  if (!plies.some((p) => p.time.secs !== null)) return '';
  const H = 72, mid = H / 2, n = Math.max(1, plies.length);
  const step = CHART_W / n;
  const top = Math.sqrt(maxSecs(plies));
  const bars = plies.map((p) => {
    if (p.time.secs === null) return '';
    const h = Math.max(1, (Math.sqrt(p.time.secs) / top) * (mid - 2));
    const x = p.ply * step + step * 0.15;
    const y = p.ply % 2 === 0 ? mid - h : mid;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, step * 0.7).toFixed(1)}" height="${h.toFixed(1)}" class="${p.time.kind ? `k-${p.time.kind}` : 'k-opp'}"><title>${Math.floor(p.ply / 2) + 1}${p.ply % 2 ? '…' : '.'} ${esc(p.san)}: ${secsText(p.time.secs)}</title></rect>`;
  }).join('');
  return `<div class="vw-times"><svg class="vw-tchart" viewBox="0 0 ${CHART_W} ${H}" preserveAspectRatio="none" role="img" aria-label="Time spent on each move, White above and Black below; click to jump to a move">
    <rect width="${CHART_W}" height="${H}" class="g-bg"/><line x1="0" x2="${CHART_W}" y1="${mid}" y2="${mid}" class="g-mid"/>
    ${bars}<line id="vw-tcursor" x1="0" x2="0" y1="0" y2="${H}" class="g-cursor"/></svg>
    <p class="small mut vw-tkey"><span><i class="k-critical"></i>critical</span><span><i class="k-normal"></i>normal</span><span><i class="k-routine"></i>routine</span><span><i class="k-opp"></i>opponent</span></p></div>`;
}
