import type { Color } from '../types';
import { esc } from './format';
import { pieceSprite } from '../review/settings';

/** Same piece art as the interactive boards (the set chosen in settings; see review/settings.ts). */
const sprite = () => `${import.meta.env?.BASE_URL ?? '/'}cm/${pieceSprite()}`;
const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

export interface BoardMarks {
  played?: [string, string];
  best?: [string, string | null] | null;
}

/** FEN -> 8×8 grid of divs, drawn from `orientation`'s side, with the played/best squares outlined. */
export function boardHtml(fen: string, orientation: Color, marks: BoardMarks = {}, label = 'Chess position'): string {
  const rows = fen.split(' ')[0].split('/').map((r) => r.replace(/\d/g, (d) => '.'.repeat(Number(d))).split(''));
  const played = new Set(marks.played ?? []);
  const best = new Set((marks.best ?? []).filter(Boolean) as string[]);
  const cells: string[] = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const rr = orientation === 'white' ? r : 7 - r;
      const ff = orientation === 'white' ? f : 7 - f;
      const sq = 'abcdefgh'[ff] + (8 - rr);
      const pc = rows[rr]?.[ff] ?? '.';
      const cls = ['sq', (rr + ff) % 2 ? 'd' : 'l', played.has(sq) ? 'p' : best.has(sq) ? 'b' : ''].join(' ').trim();
      const id = (pc === pc.toUpperCase() ? 'w' : 'b') + pc.toLowerCase();
      const piece = pc === '.' ? '' : `<svg class="pc" viewBox="0 0 40 40" aria-hidden="true"><use href="${sprite()}#${id}"/></svg>`;
      const title = pc === '.' ? sq : `${sq} ${pc === pc.toUpperCase() ? 'white' : 'black'} ${NAMES[pc.toLowerCase()] ?? ''}`;
      cells.push(`<div class="${cls}" title="${esc(title)}">${piece}</div>`);
    }
  }
  return `<div class="board" role="img" aria-label="${esc(label)}">${cells.join('')}</div>`;
}
