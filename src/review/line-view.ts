/**
 * Explain on screen: the engine's line on the board, one move at a time, with a "Variation" badge so it's
 * never mistaken for the game. The viewer opens it, forwards keys to it, and closes it to go back.
 */
import type { Color } from 'chess.js';
import type { PlayBoard } from '../train/board';
import { cueFor, play } from '../train/sound';
import { linePanel, type LineStep } from './line';

export interface LineView {
  /** handle a key while the line is open; true if it was used */
  key(e: KeyboardEvent): boolean;
  close(): void;
}

export interface LineOpts {
  panel: HTMLElement;
  boardRow: HTMLElement;
  board: PlayBoard;
  steps: readonly LineStep[];
  title: string;
  who: (c: Color) => string;
  /** is this colour the player's? (for the move sound) */
  mine: (c: Color) => boolean;
  onBack: () => void;
}

export function openLine(o: LineOpts): LineView {
  let idx = -1;
  const badge = document.createElement('span');
  badge.className = 'vw-badge';
  badge.textContent = 'Variation';
  o.boardRow.append(badge);
  o.boardRow.classList.add('in-line');

  const draw = async (i: number) => {
    const next = Math.max(0, Math.min(o.steps.length - 1, i));
    const forward = next === idx + 1;
    idx = next;
    const s = o.steps[idx];
    if (forward) play(cueFor(s, o.mine(s.color)));
    await o.board.setFen(s.after, forward);
    o.board.clearMarks();
    o.board.highlight(s.from, s.to);
    o.panel.innerHTML = linePanel(o.steps, idx, o.title, o.who);
    o.panel.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => void draw(Number(b.dataset.step))));
    o.panel.querySelector('[data-ln="prev"]')?.addEventListener('click', () => void draw(idx - 1));
    o.panel.querySelector('[data-ln="next"]')?.addEventListener('click', () => void draw(idx + 1));
    o.panel.querySelector('#ln-back')?.addEventListener('click', o.onBack);
  };

  // start from the position before the line, then play its first move
  void o.board.setFen(o.steps[0].before, false).then(() => draw(0));

  return {
    key(e) {
      const map: Record<string, () => void> = {
        ArrowRight: () => void draw(idx + 1), ArrowLeft: () => void draw(idx - 1),
        Home: () => void draw(0), End: () => void draw(o.steps.length - 1), Escape: o.onBack,
      };
      const fn = map[e.key];
      if (!fn) return false;
      fn();
      return true;
    },
    close() {
      badge.remove();
      o.boardRow.classList.remove('in-line');
    },
  };
}
