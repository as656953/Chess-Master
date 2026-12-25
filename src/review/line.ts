/**
 * Explain: the engine's line played out on the board one move at a time, each move with an arrow and, when a
 * board fact fits, a sentence from ideas.ts. Steps are pure; linePanel draws the side panel for one step.
 */
import { Chess, type Color } from 'chess.js';
import { esc } from '../report/format';
import { bestIdea } from './ideas';

export interface LineStep {
  san: string;
  from: string;
  to: string;
  color: Color;
  /** chess.js move flags and the piece taken, for the move's sound */
  flags: string;
  captured?: string;
  /** FEN before and after the move */
  before: string;
  after: string;
  /** what the move does, from the rest of the line; null when no fact fits */
  idea: string | null;
}

/** The line as playable steps, from `fen`. Stops at the first move it can't play. */
export function buildLine(fen: string, sans: readonly string[], ply = 40): LineStep[] {
  const board = new Chess(fen);
  const steps: LineStep[] = [];
  for (let i = 0; i < sans.length; i++) {
    const before = board.fen();
    let mv;
    try {
      mv = board.move(sans[i]);
    } catch {
      break;
    }
    steps.push({
      san: mv.san, from: mv.from, to: mv.to, color: mv.color, flags: mv.flags, captured: mv.captured, before, after: board.fen(),
      idea: bestIdea(before, sans.slice(i), { ply: ply + i, concreteOnly: true }),
    });
  }
  return steps;
}

/**
 * The side panel while a line is on the board: what it is, the moves (current one marked, each clickable),
 * the sentence for the current move, and the way back.
 */
export function linePanel(steps: readonly LineStep[], idx: number, title: string, who: (c: Color) => string): string {
  const cur = steps[idx];
  const moves = steps.map((s, i) => `<button type="button" class="ln-mv${i === idx ? ' on' : ''}" data-step="${i}" aria-current="${i === idx}"><span class="mono">${esc(s.san)}</span></button>`).join('');
  return `<div class="vw-line" role="region" aria-label="Engine line">
    <p class="km-why">Explain</p>
    <p class="ln-title">${esc(title)}</p>
    <div class="ln-moves" role="group" aria-label="Moves of the line">${moves}</div>
    ${cur ? `<p class="idea"><span class="idea-l">${esc(who(cur.color))}:</span> ${esc(cur.idea ?? `${cur.san}.`)}</p>` : ''}
    <div class="ln-nav">
      <button type="button" class="ghost" data-ln="prev" aria-label="Previous move of the line" ${idx <= 0 ? 'disabled' : ''}>‹</button>
      <button type="button" class="ghost" data-ln="next" aria-label="Next move of the line" ${idx >= steps.length - 1 ? 'disabled' : ''}>›</button>
      <button type="button" id="ln-back">Back to the game</button>
    </div>
    <p class="small mut">Step with ← and →. Esc goes back to the game.</p>
  </div>`;
}
