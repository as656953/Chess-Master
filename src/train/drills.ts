/** Drill mechanics shared by every Train session: layout, blunder-check gate, mistake cards, puzzles. */
import { esc, clockText, pawns } from '../report/format';
import { createBoard, BoardGone, type PlayBoard } from './board';
import { checkMove } from './answer';
import { gradeFor, reviewSrs } from './srs';
import { saveTrain, type TrainState } from './state';
import { puzzleSide, updatePuzzleRating, type Puzzle } from './puzzles';
import type { TrainCard } from './cards';
import type { TrainCtx } from './view';

export const THEME_LABEL: Record<string, string> = {
  hangingPiece: 'Hanging pieces', fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discoveredAttack: 'Discovered attacks',
  doubleCheck: 'Double checks', backRankMate: 'Back-rank mates', mate: 'Mating attacks', mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', trappedPiece: 'Trapped pieces', deflection: 'Deflection',
  attraction: 'Attraction', defensiveMove: 'Defensive moves', quietMove: 'Quiet moves', intermezzo: 'In-between moves',
  punish: 'Punishing blunders', rookEndgame: 'Rook endgames', pawnEndgame: 'Pawn endgames', crushing: 'Winning material',
  opening: 'Opening', sacrifice: 'Sacrifices', capturingDefender: 'Removing the defender', xRayAttack: 'X-ray attacks',
};

interface DrillUI {
  token: number;
  board: PlayBoard;
  side: HTMLElement;
  set(html: string): void;
}

/** Board + side panel. `onExit` runs when the player ends the session early. */
// ---------------------------------------------------------------- view ownership

let viewSeq = 0;
let teardown: (() => void) | null = null;

/**
 * Claim the Train area for a new screen: runs the previous screen's teardown (board, sparring engine)
 * and returns a token. Async work checks `alive(ctx, token)` before touching the page again.
 */
export function claimView(ctx: TrainCtx): number {
  leaveTrain();
  viewSeq++;
  ctx.root.dataset.view = String(viewSeq);
  return viewSeq;
}

/** Register cleanup for the current screen (runs when another screen claims the view or the user navigates away). */
export function onLeave(fn: () => void) {
  const prev = teardown;
  teardown = () => { prev?.(); fn(); };
}

export function alive(ctx: TrainCtx, token: number): boolean {
  return ctx.isCurrent() && ctx.root.isConnected && ctx.root.dataset.view === String(token);
}

/** Run and clear the current screen's teardown. Called on navigation away from Train too. */
export function leaveTrain() {
  const t = teardown;
  teardown = null;
  try { t?.(); } catch (e) { console.warn('Train teardown failed', e); }
}

/** True for the rejection a destroyed board gives a pending move wait: the player left, not an error. */
export const isGone = (e: unknown) => e instanceof BoardGone || (e instanceof Error && e.message === 'Engine stopped');

/** Focus mode: on phones the page header hides while a board drill is on screen. */
export function setFocus(ctx: TrainCtx, on: boolean) {
  ctx.root.closest('main')?.classList.toggle('focus', on);
}

export function drillLayout(ctx: TrainCtx, title: string, fen: string, orientation: 'white' | 'black', onExit: () => void): DrillUI {
  const token = claimView(ctx);
  setFocus(ctx, true);
  ctx.root.innerHTML = `<section class="band drill-band"><div class="wrap drill">
    <div class="drill-board"><div id="play-board" class="play-board"></div></div>
    <aside class="drill-side" aria-live="polite">
      <div class="drill-top"><span class="mut small">${esc(title)}</span><button type="button" class="ghost small-btn" id="drill-exit">End session</button></div>
      <div id="drill-body"></div>
    </aside>
  </div></section>`;
  const board = createBoard(ctx.root.querySelector('#play-board') as HTMLElement, fen, orientation);
  onLeave(() => board.destroy());
  ctx.root.querySelector('#drill-exit')?.addEventListener('click', () => { board.destroy(); onExit(); });
  const side = ctx.root.querySelector('#drill-body') as HTMLElement;
  return { token, board, side, set: (html) => { side.innerHTML = html; } };
}

/** Optional checks-captures-threats scan before the board accepts a move. */
export function cctGate(side: HTMLElement): Promise<void> {
  if (!readCct()) return Promise.resolve();
  const box = document.createElement('div');
  box.className = 'cct';
  box.innerHTML = `<p><strong>Blunder check first.</strong> For your opponent, after any move you might play:</p>
    <div class="cct-steps">${['Checks', 'Captures', 'Threats'].map((s, i) => `<button type="button" class="ghost" data-i="${i}" aria-pressed="false">${s}</button>`).join('')}</div>`;
  side.prepend(box);
  return new Promise((resolve) => {
    const done = new Set<number>();
    box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
      done.add(Number(b.dataset.i));
      b.setAttribute('aria-pressed', 'true');
      b.classList.add('on');
      if (done.size === 3) { box.remove(); resolve(); }
    }));
  });
}

const nextClick = (side: HTMLElement) =>
  new Promise<void>((r) => side.querySelector('#next')?.addEventListener('click', () => r(), { once: true }));

// ---------------------------------------------------------------- cards (mistakes, punish, openings)

export interface RunResult { right: number; total: number }

/** Play a list of cards; updates their schedule in `state.deck`. Null if the player left. */
export async function runCards(ctx: TrainCtx, state: TrainState, cards: readonly TrainCard[], onExit: () => void): Promise<RunResult | null> {
  let right = 0;
  let left = false;
  const exit = () => { left = true; onExit(); };
  for (let i = 0; i < cards.length; i++) {
    if (!ctx.isCurrent() || left) return null;
    const ok = await playCard(ctx, state, cards[i], i, cards.length, exit);
    if (ok === null || left) return null;
    if (ok) right++;
    await saveTrain(ctx.site, ctx.name, state);
  }
  return { right, total: cards.length };
}

async function playCard(ctx: TrainCtx, state: TrainState, card: TrainCard, i: number, n: number, exit: () => void): Promise<boolean | null> {
  const ui = drillLayout(ctx, `Card ${i + 1} of ${n}`, card.fen, card.orientation, exit);
  const kind = card.kind === 'punish' ? 'Missed chance' : card.kind === 'opening' ? 'Your repertoire' : 'Your mistake';
  const themes = card.themes.filter((t) => t !== 'punish' && t !== 'opening').map((t) => THEME_LABEL[t] ?? t);
  ui.set(`<h2>${kind}</h2><p>${esc(card.prompt)}</p>
    <p class="small mut">You are ${card.orientation}${card.played?.clock != null ? ` · you had ${esc(clockText(card.played.clock))} in the game` : ''}</p>
    <p class="status" id="status">Your move.</p>`);
  await cctGate(ui.side);
  if (!alive(ctx, ui.token)) return null;
  const t0 = performance.now();
  let uci: string;
  try {
    uci = await ui.board.awaitMove();
  } catch (e) {
    if (isGone(e)) return null;
    throw e;
  }
  const secs = (performance.now() - t0) / 1000;
  const status = ui.side.querySelector('#status') as HTMLElement | null;
  if (!status || !alive(ctx, ui.token)) return null;
  status.textContent = 'Checking with Stockfish…';
  let verdict;
  try {
    verdict = await checkMove(card.fen, uci, card.solution[0], ctx.engine());
  } catch (e) {
    if (!alive(ctx, ui.token) || isGone(e)) return null;
    console.error('Answer check failed', e);
    status.textContent = 'The engine didn’t answer. Skipping this card.';
    return false;
  }
  if (!alive(ctx, ui.token)) return null;
  const best = card.solution[0];
  ui.board.clearMarks();
  if (!verdict.correct) {
    // show the answer on the position the player faced, not after their move
    await ui.board.setFen(card.fen, true);
    ui.board.arrow(uci.slice(0, 2), uci.slice(2, 4), 'bad');
    ui.board.arrow(best.slice(0, 2), best.slice(2, 4), 'good');
  }
  const idx = state.deck.findIndex((x) => x.id === card.id);
  if (idx >= 0) state.deck[idx] = { ...card, srs: await reviewSrs(card.srs, gradeFor(verdict.correct, secs)) };
  if (!alive(ctx, ui.token)) return null;
  const p = card.played;
  status.outerHTML = `<div class="verdict ${verdict.correct ? 'ok' : 'miss'}">
    <strong>${verdict.correct ? (uci === best ? 'Exactly the engine’s move.' : 'Good move. That works too.') : 'Not quite. Red is your move, green is the better one.'}</strong>
    <span class="small">${pawns(verdict.userCp)} after your move · best ${pawns(verdict.bestCp)}</span></div>
    ${p ? `<p class="small"><strong>In the game:</strong> ${esc(p.explanation)}</p>
    ${p.refutation.length ? `<p class="small mut">Their reply was going to be ${esc(p.refutation.join(' '))}</p>` : ''}` : ''}
    ${card.gameUrl ? `<p class="small"><a href="${esc(card.gameUrl)}" target="_blank" rel="noopener">Open the game</a></p>` : ''}
    ${themes.length ? `<ul class="chips small">${themes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next' : 'Finish'}</button></div>`;
  await nextClick(ui.side);
  ui.board.destroy();
  return verdict.correct;
}

// ---------------------------------------------------------------- puzzles

export interface PuzzleRunResult { solved: number; total: number; ratingDiff: number }

/** Play puzzles; `secondsEach` turns it into a speed round. Null if the player left. */
export async function runPuzzles(
  ctx: TrainCtx, state: TrainState, puzzles: readonly Puzzle[], onExit: () => void, secondsEach?: number,
  /** themes the session was built for: the label names the one this puzzle trains */
  focus: readonly string[] = [],
): Promise<PuzzleRunResult | null> {
  const start = state.puzzles.rating;
  let solved = 0;
  let left = false;
  const exit = () => { left = true; onExit(); };
  for (let i = 0; i < puzzles.length; i++) {
    if (!ctx.isCurrent() || left) return null;
    const ok = await playPuzzle(ctx, state, puzzles[i], i, puzzles.length, exit, secondsEach, focus);
    if (ok === null || left) return null;
    if (ok) solved++;
    await saveTrain(ctx.site, ctx.name, state);
  }
  return { solved, total: puzzles.length, ratingDiff: state.puzzles.rating - start };
}

async function playPuzzle(
  ctx: TrainCtx, state: TrainState, pz: Puzzle, i: number, n: number, exit: () => void, secondsEach?: number,
  focus: readonly string[] = [],
): Promise<boolean | null> {
  const side = puzzleSide(pz.fen);
  if (import.meta.env.DEV) (window as unknown as { __puzzle?: Puzzle }).__puzzle = pz; // test hook, dev builds only
  const ui = drillLayout(ctx, `${secondsEach ? 'Speed round' : 'Puzzle'} ${i + 1} of ${n} · rated ${pz.rating}`, pz.fen, side, exit);
  const picked = pz.themes.find((t) => focus.includes(t) && THEME_LABEL[t]);
  const label = THEME_LABEL[picked ?? ''] ?? pz.themes.map((t) => THEME_LABEL[t]).filter(Boolean)[0] ?? 'Tactic';
  ui.set(`<h2>${secondsEach ? 'Quick: find it' : 'Find the best move'}</h2><p>You are ${side}. Theme: ${esc(label)}.</p>
    ${secondsEach ? `<div class="countdown" aria-hidden="true"><i></i></div>` : ''}
    <p class="status" id="status">Watch their move…</p>`);
  await new Promise((r) => setTimeout(r, 450));
  if (!alive(ctx, ui.token)) return null;
  await ui.board.playUci(pz.moves[0]);
  if (!secondsEach) await cctGate(ui.side);
  if (!alive(ctx, ui.token)) return null;
  const status = ui.side.querySelector('#status') as HTMLElement | null;
  if (!status) return null;

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = secondsEach
    ? new Promise<null>((r) => {
      const bar = ui.side.querySelector('.countdown i') as HTMLElement | null;
      if (bar) { bar.style.transitionDuration = `${secondsEach}s`; requestAnimationFrame(() => { bar.style.width = '0%'; }); }
      timer = setTimeout(() => { timedOut = true; r(null); }, secondsEach * 1000);
    })
    : null;
  onLeave(() => clearTimeout(timer));

  let ok = true;
  for (let k = 1; k < pz.moves.length; k += 2) {
    status.textContent = k === 1 ? 'Your move.' : 'Keep going.';
    const fenBefore = ui.board.game.fen();
    let uci: string | null;
    try {
      uci = deadline ? await Promise.race([ui.board.awaitMove(), deadline]) : await ui.board.awaitMove();
    } catch (e) {
      clearTimeout(timer);
      if (isGone(e)) return null;
      throw e;
    }
    if (!alive(ctx, ui.token)) { clearTimeout(timer); return null; }
    const expected = pz.moves[k];
    if (uci === null) {
      ok = false;
      ui.board.disable();
      ui.board.arrow(expected.slice(0, 2), expected.slice(2, 4), 'good');
      break;
    }
    const mateAnyway = ui.board.game.isCheckmate();
    if (uci !== expected && !mateAnyway) {
      ok = false;
      await ui.board.setFen(fenBefore, true);
      ui.board.arrow(uci.slice(0, 2), uci.slice(2, 4), 'bad');
      ui.board.arrow(expected.slice(0, 2), expected.slice(2, 4), 'good');
      break;
    }
    if (mateAnyway) break;
    if (pz.moves[k + 1]) {
      await new Promise((r) => setTimeout(r, 250));
      if (!alive(ctx, ui.token)) { clearTimeout(timer); return null; }
      await ui.board.playUci(pz.moves[k + 1]);
    }
  }
  clearTimeout(timer);
  if (!alive(ctx, ui.token)) return null;
  const before = state.puzzles.rating;
  state.puzzles.rating = updatePuzzleRating(before, pz.rating, ok);
  state.puzzles.seen.push(pz.id);
  if (ok) state.puzzles.solved++; else state.puzzles.failed++;
  const d = state.puzzles.rating - before;
  const missText = timedOut ? 'Out of time. The green arrow shows the move.' : 'Missed. Red is your move, green is the solution.';
  status.outerHTML = `<div class="verdict ${ok ? 'ok' : 'miss'}"><strong>${ok ? 'Solved.' : missText}</strong>
    <span class="small">Puzzle rating ${state.puzzles.rating} (${d >= 0 ? '+' : ''}${d})</span></div>
    <p class="small"><a href="https://lichess.org/training/${esc(pz.id)}" target="_blank" rel="noopener">See it on Lichess</a></p>
    <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next puzzle' : 'Finish'}</button></div>`;
  await nextClick(ui.side);
  ui.board.destroy();
  return ok;
}

// ---------------------------------------------------------------- prefs

export function readCct(): boolean {
  try { return localStorage.getItem('cc:cct') !== '0'; } catch { return true; }
}
export function writeCct(on: boolean) {
  try { localStorage.setItem('cc:cct', on ? '1' : '0'); } catch { /* storage unavailable */ }
}
