/**
 * Free analysis on screen: move any piece from a game position and Stockfish's top three lines follow, going
 * deeper while the position stays. It runs its own engine (like Train's sparring), so it never waits behind a
 * background review, and closing it shuts that engine down.
 */
import { Chess } from 'chess.js';
import { createBrowserEngine } from '../engine/browser';
import type { UciEngine } from '../engine/uci';
import type { PlayBoard } from '../train/board';
import { esc } from '../report/format';
import { addMove, cutTo, fenAt, liveLines, sideLineStart, type LiveLine, type SideLine } from './analysis';

/** Depths searched in turn while the position stays: a quick first answer, then deeper. */
const DEPTHS = [12, 16, 20];
const LINES = 3;

export interface AnalysisView {
  key(e: KeyboardEvent): boolean;
  close(): void;
}

export interface AnalysisOpts {
  panel: HTMLElement;
  boardRow: HTMLElement;
  board: PlayBoard;
  startFen: string;
  /** "23… Nxe5" or "the start position" */
  startLabel: string;
  /** the eval bar, from White's side; null while thinking */
  setEval: (white: number | null) => void;
  onBack: () => void;
  /** a saved line to reopen (SAN from the start position) */
  initial?: readonly string[];
  /** hears the line after every change, so the viewer can save it */
  onChange?: (sans: string[]) => void;
}

/** Replay a saved SAN line from `fen`; stops at the first move that no longer fits. */
function replay(fen: string, sans: readonly string[]): SideLine {
  let s = sideLineStart(fen);
  for (const san of sans) {
    const c = new Chess(fenAt(s));
    let m;
    try { m = c.move(san); } catch { break; }
    const next = addMove(s, `${m.from}${m.to}${m.promotion ?? ''}`);
    if (!next) break;
    s = next;
  }
  return s;
}

export function openAnalysis(o: AnalysisOpts): AnalysisView {
  let s: SideLine = sideLineStart(o.startFen);
  let engine: UciEngine | null = null;
  let gen = 0;
  let inputGen = 0;
  let closed = false;
  let lines: LiveLine[] = [];
  let depth = 0;

  const badge = document.createElement('span');
  badge.className = 'vw-badge';
  badge.textContent = 'Analysis';
  o.boardRow.append(badge);
  o.boardRow.classList.add('in-analysis');

  const linesHtml = () => {
    const c = new Chess(fenAt(s));
    if (c.isCheckmate()) return '<p class="an-note">Checkmate.</p>';
    if (c.isDraw() || c.isStalemate()) return '<p class="an-note">Draw: no engine lines.</p>';
    if (!lines.length) return '<p class="an-note mut">Stockfish is thinking…</p>';
    return lines.map((l, i) => `<button type="button" class="an-line" data-first="${esc(l.first)}" aria-label="Line ${i + 1}, ${esc(l.text)}: ${esc(l.sans.join(' '))}. Play ${esc(l.sans[0])}">
      <b class="an-ev${l.white < 0 ? ' neg' : ''}">${esc(l.text)}</b><span class="mono">${esc(l.sans.join(' '))}</span></button>`).join('')
      + `<p class="small mut an-depth">Depth ${depth}${depth < DEPTHS.at(-1)! ? ', going deeper' : ''}</p>`;
  };

  let lastSaved = (o.initial ?? []).join(' ');
  const changed = () => {
    const sans = s.moves.map((m) => m.san);
    if (sans.join(' ') === lastSaved) return;
    lastSaved = sans.join(' ');
    o.onChange?.(sans);
  };

  const render = () => {
    changed();
    const moves = [`<button type="button" class="ln-mv${s.cursor === -1 ? ' on' : ''}" data-cur="-1">Start</button>`,
      ...s.moves.map((m, i) => `<button type="button" class="ln-mv${i === s.cursor ? ' on' : ''}" data-cur="${i}"><span class="mono">${esc(m.san)}</span></button>`)].join('');
    o.panel.innerHTML = `<div class="vw-line vw-an" role="region" aria-label="Analysis">
      <p class="km-why">Analysis</p>
      <p class="ln-title">From ${esc(o.startLabel)}. Move any piece to try your own ideas.</p>
      <div class="ln-moves" role="group" aria-label="Your moves">${moves}</div>
      <div class="an-lines" id="an-lines" aria-live="polite">${linesHtml()}</div>
      <div class="ln-nav">
        <button type="button" class="ghost" data-an="prev" aria-label="Back one move" ${s.cursor < 0 ? 'disabled' : ''}>‹</button>
        <button type="button" class="ghost" data-an="next" aria-label="Forward one move" ${s.cursor >= s.moves.length - 1 ? 'disabled' : ''}>›</button>
        <button type="button" id="an-back">Back to the game</button>
      </div>
      <p class="small mut">Click a line to play its first move. ← and → step through your moves; Esc goes back to the game.</p>
    </div>`;
    o.panel.querySelectorAll<HTMLButtonElement>('[data-cur]').forEach((b) => b.addEventListener('click', () => void goTo(Number(b.dataset.cur))));
    o.panel.querySelector('[data-an="prev"]')?.addEventListener('click', () => void goTo(s.cursor - 1));
    o.panel.querySelector('[data-an="next"]')?.addEventListener('click', () => void goTo(s.cursor + 1));
    o.panel.querySelector('#an-back')?.addEventListener('click', o.onBack);
    bindLines();
  };

  const bindLines = () => {
    o.panel.querySelectorAll<HTMLButtonElement>('[data-first]').forEach((b) => b.addEventListener('click', () => void playLine(b.dataset.first!)));
  };

  /** Only the engine lines change while it thinks: redraw just them. */
  const renderLines = () => {
    const el = o.panel.querySelector('#an-lines');
    if (!el) return;
    el.innerHTML = linesHtml();
    bindLines();
  };

  const analyse = async () => {
    const g = ++gen;
    const fen = fenAt(s);
    lines = [];
    depth = 0;
    o.setEval(null);
    renderLines();
    if (new Chess(fen).isGameOver()) return;
    engine ??= createBrowserEngine();
    engine.stop(); // abandon the search for the previous position; its answer is dropped below
    for (const d of DEPTHS) {
      let evals;
      try {
        evals = await engine.analyseMulti(fen, d, LINES);
      } catch (e) {
        if (!closed) console.warn('Analysis search failed', e);
        return;
      }
      if (g !== gen || closed) return;
      lines = liveLines(fen, evals);
      depth = d;
      o.setEval(lines[0]?.white ?? null);
      renderLines();
    }
  };

  /** Wait for the next move on the board (either side). A newer wait or closing makes an old one moot. */
  const listen = async () => {
    const mine = ++inputGen;
    let uci: string;
    try {
      uci = await o.board.awaitMove({ free: true });
    } catch {
      return; // board gone
    }
    if (closed || mine !== inputGen) return;
    const next = addMove(s, uci);
    if (next) {
      s = next;
      render();
      void analyse();
    }
    void listen();
  };

  const relisten = () => {
    o.board.disable();
    void listen();
  };

  const goTo = async (cursor: number) => {
    s = cutTo(s, cursor);
    await o.board.setFen(fenAt(s), false);
    const m = s.moves[s.cursor];
    if (m) o.board.highlight(m.uci.slice(0, 2), m.uci.slice(2, 4));
    render();
    void analyse();
    relisten();
  };

  const playLine = async (uci: string) => {
    const next = addMove(s, uci);
    if (!next) return;
    o.board.disable();
    await o.board.playUci(uci);
    s = next;
    render();
    void analyse();
    void listen();
  };

  o.board.clearMarks();
  if (o.initial?.length) s = replay(o.startFen, o.initial);
  void o.board.setFen(fenAt(s), false).then(() => {
    const m = s.moves[s.cursor];
    if (m) o.board.highlight(m.uci.slice(0, 2), m.uci.slice(2, 4));
    render();
    void analyse();
    void listen();
  });

  return {
    key(e) {
      const map: Record<string, () => void> = {
        ArrowLeft: () => void goTo(s.cursor - 1), ArrowRight: () => void goTo(s.cursor + 1), Escape: o.onBack,
      };
      const fn = map[e.key];
      if (!fn) return false;
      fn();
      return true;
    },
    close() {
      closed = true;
      gen++;
      inputGen++;
      o.board.disable();
      engine?.terminate();
      engine = null;
      badge.remove();
      o.boardRow.classList.remove('in-analysis');
    },
  };
}
