/** Pieces of the game viewer that only draw: the eval graph, the accuracy summary, icons, list scrolling. */
import type { Game } from '../types';
import type { MoveRow } from '../engine/review';
import { gradeCounts, GRADE_INFO, type MoveGrade } from '../engine/classify';
import { gameAccuracy } from '../engine/accuracy';
import { esc } from '../report/format';
import { chip, type ListPly } from './movelist';

/** What these helpers read from a viewer move. */
export interface DrawPly extends ListPly { row: MoveRow | null }

/** Eval graph: White's win% over the game, mistakes dotted, click to jump. */
export function graphSvg(wp: number[], plies: DrawPly[]): string {
  const W = 600, H = 96, n = Math.max(1, wp.length - 1);
  const x = (i: number) => (i / n) * W;
  const y = (p: number) => H - (p / 100) * H;
  const line = wp.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const dots = plies.filter((p) => p.grade && (p.grade === 'mistake' || p.grade === 'blunder' || p.grade === 'miss'))
    .map((p) => `<circle cx="${x(p.ply + 1).toFixed(1)}" cy="${y(wp[p.ply + 1]).toFixed(1)}" r="4" class="${GRADE_INFO[p.grade!].cls}"/>`).join('');
  return `<svg class="vw-graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Evaluation over the game; click to jump to a move">
    <rect width="${W}" height="${H}" class="g-bg"/>
    <polygon points="0,${H} ${line} ${W},${H}" class="g-white"/>
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="g-mid"/>
    ${dots}<line id="vw-cursor" x1="0" x2="0" y1="0" y2="${H}" class="g-cursor"/>
  </svg>`;
}

export function summary(game: Game, plies: DrawPly[], name: string): string {
  const rows = plies.map((p) => p.row).filter((r): r is MoveRow => !!r);
  if (rows.length !== plies.length || !plies.length) return '';
  const acc = gameAccuracy(rows);
  const mine = game.color === 'white' ? acc.white : acc.black;
  const theirs = game.color === 'white' ? acc.black : acc.white;
  const counts = gradeCounts(rows, plies.map((p) => p.grade!));
  const order: MoveGrade[] = ['great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
  return `<div class="vw-acc">
    <div class="acc-pair"><div><span class="acc-v">${mine === null ? '–' : mine.toFixed(1)}</span><span class="small mut">${esc(name)}</span></div>
      <div><span class="acc-v them">${theirs === null ? '–' : theirs.toFixed(1)}</span><span class="small mut">${esc(game.opp)}</span></div></div>
    <p class="small mut acc-note">Accuracy, the Lichess way: how much of your winning chances each move kept.</p>
    <table class="grades"><tbody>${order.filter((g) => counts.user[g] || counts.opp[g]).map((g) =>
      `<tr><td class="num">${counts.user[g]}</td><td>${chip(g, true)} ${esc(GRADE_INFO[g].name)}</td><td class="num">${counts.opp[g]}</td></tr>`).join('')}</tbody></table>
  </div>`;
}


export function icon(kind: 'first' | 'prev' | 'next' | 'last' | 'flip' | 'analyze'): string {
  const d: Record<typeof kind, string> = {
    first: 'M6 5v14M18 6l-8 6 8 6z',
    prev: 'M16 6l-8 6 8 6z',
    next: 'M8 6l8 6-8 6z',
    last: 'M18 5v14M6 6l8 6-8 6z',
    flip: 'M7 4v13M7 4L4 7M7 4l3 3M17 20V7M17 20l-3-3M17 20l3-3',
    analyze: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5L20 20',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d[kind]}"/></svg>`;
}

/** Keep the current move visible inside the move list without scrolling the page. */
export function scrollMoveIntoList(btn: Element | null): void {
  const list = btn?.closest('.vw-moves') as HTMLElement | null;
  if (!btn || !list) return;
  const b = (btn as HTMLElement).getBoundingClientRect(), l = list.getBoundingClientRect();
  if (b.top < l.top) list.scrollTop -= l.top - b.top + 8;
  else if (b.bottom > l.bottom) list.scrollTop += b.bottom - l.bottom + 8;
}
