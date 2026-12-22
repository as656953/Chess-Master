/** Drill mechanics shared by every Train session: layout, coach, mistake cards, puzzles. */
import { esc, clockText, pawns } from '../report/format';
import { gameHref } from '../review/route';
import { createBoard, BoardGone, type PlayBoard } from './board';
import { checkMove } from './answer';
import { coachIntroCard, coachIntroPuzzle, coachHint, coachWrong } from './coach';
import { play as sound } from './sound';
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

/** One dot per item in the session: solved, missed, or still to come. */
export type Dot = 'ok' | 'miss' | 'todo';

function dotsHtml(dots: readonly Dot[], current: number): string {
  if (dots.length < 2) return '';
  const label = (d: Dot) => (d === 'ok' ? 'solved' : d === 'miss' ? 'missed' : 'to do');
  return `<ol class="dots" aria-label="Session progress">${dots.map((d, i) => `<li class="${d}${i === current ? ' now' : ''}" aria-label="${i + 1}: ${i === current ? 'current' : label(d)}"></li>`).join('')}</ol>`;
}

export function drillLayout(ctx: TrainCtx, title: string, fen: string, orientation: 'white' | 'black', onExit: () => void, dots: readonly Dot[] = [], current = 0): DrillUI {
  const token = claimView(ctx);
  setFocus(ctx, true);
  ctx.root.innerHTML = `<section class="band drill-band"><div class="wrap drill">
    <div class="drill-board"><div id="play-board" class="play-board"></div></div>
    <aside class="drill-side" aria-live="polite">
      <div class="drill-top"><span class="mut small">${esc(title)}</span><button type="button" class="ghost small-btn" id="drill-exit">End session</button></div>
      ${dotsHtml(dots, current)}
      <div id="drill-body"></div>
    </aside>
  </div></section>`;
  const board = createBoard(ctx.root.querySelector('#play-board') as HTMLElement, fen, orientation);
  onLeave(() => board.destroy());
  const exitBtn = ctx.root.querySelector('#drill-exit') as HTMLButtonElement | null;
  exitBtn?.addEventListener('click', () => { board.destroy(); onExit(); });
  onKey((k) => { if (k === 'Escape') exitBtn?.click(); });
  const side = ctx.root.querySelector('#drill-body') as HTMLElement;
  return { token, board, side, set: (html) => { side.innerHTML = html; } };
}

/** Keyboard shortcut for the current screen; removed when the screen goes. */
export function onKey(fn: (key: string) => void) {
  const h = (e: KeyboardEvent) => {
    const t = e.target;
    if (e.metaKey || e.ctrlKey || e.altKey || (t instanceof Element && t.closest('input, textarea, select'))) return;
    fn(e.key);
  };
  document.addEventListener('keydown', h);
  onLeave(() => document.removeEventListener('keydown', h));
}

const COACH_AVATAR = `<svg class="coach-av" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="var(--acc)"/><path d="M14 30h12l-1.5-3h-9zM16 26.5h8l1-9.5c0-2-1.5-3.5-3.5-3.5h-3c-2 0-3.5 1.5-3.5 3.5zM20 7a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 20 7z" fill="#1f1f1f"/></svg>`;

/** The coach's speech bubble plus a Hint button. Returns setters for the line and the hint handler. */
function coachBox(side: HTMLElement, line: string, onHint: () => void): { say(text: string): void } {
  const box = document.createElement('div');
  box.className = 'coach';
  box.innerHTML = `${COACH_AVATAR}<p class="coach-line">${esc(line)}</p><button type="button" class="ghost small-btn" id="hint">Hint</button>`;
  side.querySelector('#status')?.before(box);
  const p = box.querySelector('.coach-line') as HTMLElement;
  const btn = box.querySelector('#hint') as HTMLButtonElement;
  btn.addEventListener('click', onHint);
  onKey((k) => { if ((k === 'h' || k === 'H') && btn.isConnected && !btn.disabled) btn.click(); });
  return { say: (text) => { p.textContent = text; } };
}

/** Escalating hints on the board. `level` counts hints used so far. */
function hinter(ui: DrillUI, themes: readonly string[], solution: () => string) {
  let level = 0;
  let usedAny = false;
  return {
    get used() { return usedAny; },
    next(say: (t: string) => void) {
      if (level >= 3) return;
      level++;
      usedAny = true;
      const h = coachHint(level as 1 | 2 | 3, { themes, solution: solution(), fen: ui.board.game.fen() });
      say(h.text);
      if (h.mark) ui.board.mark(h.mark, 'good');
      if (h.arrow) ui.board.arrow(h.arrow[0], h.arrow[1], 'good');
      if (level >= 3) (ui.side.querySelector('#hint') as HTMLButtonElement | null)?.setAttribute('disabled', '');
    },
    /** next step of a multi-move line: hints start over (the miss is already counted) */
    reset() {
      level = 0;
      ui.side.querySelector('#hint')?.removeAttribute('disabled');
    },
  };
}

/** Remove the hint button once the position is answered. */
const endCoach = (side: HTMLElement) => side.querySelector('#hint')?.remove();

/** Wait for Next (button, Enter or →). */
const nextClick = (side: HTMLElement) => new Promise<void>((r) => {
  const btn = side.querySelector('#next') as HTMLButtonElement | null;
  btn?.addEventListener('click', () => r(), { once: true });
  btn?.focus({ preventScroll: true });
  // Enter on the focused button already clicks it natively; only handle it when focus is elsewhere
  onKey((k) => { if (btn?.isConnected && (k === 'ArrowRight' || (k === 'Enter' && document.activeElement !== btn))) btn.click(); });
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Depth for finding the opponent's punishing reply to a wrong move. */
const WRONG_DEPTH = 12;
/** Pause after a clean puzzle solve before the next one starts. */
const AUTO_NEXT_MS = 1600;

/**
 * After a wrong move (already on the board): play the opponent's best reply, have the coach say why it
 * fails, and let the player retry or see the solution. Null if the player left.
 */
async function explainWrong(ctx: TrainCtx, ui: DrillUI, status: HTMLElement): Promise<'retry' | 'solution' | null> {
  sound('wrong');
  const wrongTo = ui.board.game.history({ verbose: true }).at(-1)?.to;
  if (wrongTo) ui.board.feedback(wrongTo, false);
  status.textContent = 'Not that one. Watch their reply…';
  let line = 'That move doesn’t hold here.';
  try {
    const g = ui.board.game;
    if (g.isStalemate()) line = 'That’s stalemate: the win slips away to a draw.';
    else if (!g.isGameOver()) {
      const fen = g.fen();
      const e = await ctx.engine().analyse(fen, WRONG_DEPTH);
      if (!alive(ctx, ui.token)) return null;
      const reply = e.pv[0];
      if (reply) {
        line = coachWrong(fen, reply, e);
        await sleep(250);
        if (!alive(ctx, ui.token)) return null;
        await ui.board.playUci(reply);
      }
    }
  } catch (e) {
    if (!alive(ctx, ui.token) || isGone(e)) return null;
    console.warn('Could not find the refutation', e);
  }
  if (!alive(ctx, ui.token)) return null;
  status.textContent = 'Not that one.';
  status.classList.add('miss');
  const box = document.createElement('div');
  box.className = 'wrong';
  box.innerHTML = `<div class="coach">${COACH_AVATAR}<p class="coach-line">${esc(line)}</p></div>
    <div class="row"><button type="button" id="retry">Try again <kbd>R</kbd></button><button type="button" class="ghost" id="solution">Show solution <kbd>S</kbd></button></div>`;
  status.after(box);
  return new Promise((resolve) => {
    let settled = false;
    const done = (c: 'retry' | 'solution' | null) => { if (settled) return; settled = true; box.remove(); status.classList.remove('miss'); resolve(c); };
    box.querySelector('#retry')?.addEventListener('click', () => done('retry'));
    box.querySelector('#solution')?.addEventListener('click', () => done('solution'));
    onKey((k) => { if (!settled && (k === 'r' || k === 'R')) done('retry'); if (!settled && (k === 's' || k === 'S')) done('solution'); });
    onLeave(() => done(null));
  });
}

// ---------------------------------------------------------------- cards (mistakes, punish, openings)

export interface RunResult { right: number; total: number }

/** Play a list of cards; updates their schedule in `state.deck`. Null if the player left. */
export async function runCards(ctx: TrainCtx, state: TrainState, cards: readonly TrainCard[], onExit: () => void): Promise<RunResult | null> {
  let right = 0;
  let left = false;
  const exit = () => { left = true; onExit(); };
  const dots: Dot[] = cards.map(() => 'todo');
  for (let i = 0; i < cards.length; i++) {
    if (!ctx.isCurrent() || left) return null;
    const ok = await playCard(ctx, state, cards[i], i, cards.length, exit, dots);
    if (ok === null || left) return null;
    dots[i] = ok ? 'ok' : 'miss';
    if (ok) right++;
    await saveTrain(ctx.site, ctx.name, state);
  }
  return { right, total: cards.length };
}

async function playCard(ctx: TrainCtx, state: TrainState, card: TrainCard, i: number, n: number, exit: () => void, dots: readonly Dot[]): Promise<boolean | null> {
  const ui = drillLayout(ctx, `Card ${i + 1} of ${n}`, card.fen, card.orientation, exit, dots, i);
  const kind = card.kind === 'punish' ? 'Missed chance' : card.kind === 'opening' ? 'Your repertoire' : 'Your mistake';
  const themes = card.themes.filter((t) => t !== 'punish' && t !== 'opening').map((t) => THEME_LABEL[t] ?? t);
  ui.set(`<h2>${kind}</h2><p>${esc(card.prompt)}</p>
    <p class="small mut">You are ${card.orientation}${card.played?.clock != null ? ` · you had ${esc(clockText(card.played.clock))} in the game` : ''}</p>
    <p class="status" id="status">Your move.</p>`);
  const hints = hinter(ui, card.themes, () => card.solution[0]);
  const coach = coachBox(ui.side, coachIntroCard(card), () => hints.next(coach.say));
  const status = ui.side.querySelector('#status') as HTMLElement;
  const best = card.solution[0];
  let first: Awaited<ReturnType<typeof checkMove>> | null = null;
  let solved = false, retried = false, shown = false;
  let uci = '';
  for (;;) {
    const t0 = performance.now();
    try {
      uci = await ui.board.awaitMove();
    } catch (e) {
      if (isGone(e)) return null;
      throw e;
    }
    const secs = (performance.now() - t0) / 1000;
    if (!alive(ctx, ui.token)) return null;
    status.textContent = 'Checking with Stockfish…';
    let verdict;
    try {
      verdict = await checkMove(card.fen, uci, best, ctx.engine());
    } catch (e) {
      if (!alive(ctx, ui.token) || isGone(e)) return null;
      console.error('Answer check failed', e);
      status.textContent = 'The engine didn’t answer. Skipping this card.';
      return false;
    }
    if (!alive(ctx, ui.token)) return null;
    if (!first) {
      // graded once, on the first answer: a hinted or retried card comes back soon
      first = verdict;
      solved = verdict.correct && !hints.used;
      const idx = state.deck.findIndex((x) => x.id === card.id);
      if (idx >= 0) state.deck[idx] = { ...card, srs: await reviewSrs(card.srs, gradeFor(solved, secs)) };
      if (!alive(ctx, ui.token)) return null;
    }
    if (verdict.correct) break;
    const choice = await explainWrong(ctx, ui, status);
    if (choice === null) return null;
    ui.board.clearMarks();
    await ui.board.setFen(card.fen, true);
    if (choice === 'solution') { shown = true; break; }
    retried = true;
    status.textContent = 'Your move.';
  }
  endCoach(ui.side);
  ui.board.clearMarks();
  if (shown) {
    ui.board.arrow(uci.slice(0, 2), uci.slice(2, 4), 'bad');
    ui.board.arrow(best.slice(0, 2), best.slice(2, 4), 'good');
    ui.board.disable();
  } else if (solved) {
    sound('right');
    ui.board.feedback(uci.slice(2, 4), true);
  }
  const p = card.played;
  const head = shown ? 'The better move is the blue arrow. This card comes back tomorrow.'
    : retried ? 'Found it on a retry. This card comes back soon.'
    : hints.used ? 'Right move, with a hint. This one comes back soon.'
    : uci === best ? 'Exactly the engine’s move.' : 'Good move. That works too.';
  status.outerHTML = `<div class="verdict ${solved ? 'ok' : 'miss'}">
    <strong>${head}</strong>
    <span class="small">First try: ${pawns(first!.userCp)} after your move · best ${pawns(first!.bestCp)}</span></div>
    ${p ? `<p class="small"><strong>In the game:</strong> ${esc(p.explanation)}</p>
    ${p.refutation.length ? `<p class="small mut">Their reply was going to be ${esc(p.refutation.join(' '))}</p>` : ''}` : ''}
    ${card.gameUrl ? `<p class="small">${viewerLink(card)}<a href="${esc(card.gameUrl)}" target="_blank" rel="noopener">Open on the site</a></p>` : ''}
    ${themes.length ? `<ul class="chips small">${themes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next' : 'Finish'}</button></div>`;
  await nextClick(ui.side);
  ui.board.destroy();
  return solved;
}

// ---------------------------------------------------------------- puzzles

export interface PuzzleRunResult {
  solved: number;
  total: number;
  ratingDiff: number;
  /** themes of every missed puzzle (one entry per puzzle, its main theme) */
  missedThemes: string[];
}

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
  const dots: Dot[] = puzzles.map(() => 'todo');
  const missedThemes: string[] = [];
  for (let i = 0; i < puzzles.length; i++) {
    if (!ctx.isCurrent() || left) return null;
    const ok = await playPuzzle(ctx, state, puzzles[i], i, puzzles.length, exit, secondsEach, focus, dots);
    if (ok === null || left) return null;
    dots[i] = ok ? 'ok' : 'miss';
    if (ok) solved++;
    else {
      const t = puzzles[i].themes.find((x) => focus.includes(x)) ?? puzzles[i].themes.find((x) => THEME_LABEL[x]);
      if (t) missedThemes.push(t);
    }
    await saveTrain(ctx.site, ctx.name, state);
  }
  return { solved, total: puzzles.length, ratingDiff: state.puzzles.rating - start, missedThemes };
}

async function playPuzzle(
  ctx: TrainCtx, state: TrainState, pz: Puzzle, i: number, n: number, exit: () => void, secondsEach?: number,
  focus: readonly string[] = [], dots: readonly Dot[] = [],
): Promise<boolean | null> {
  const side = puzzleSide(pz.fen);
  if (import.meta.env.DEV) (window as unknown as { __puzzle?: Puzzle }).__puzzle = pz; // test hook, dev builds only
  const ui = drillLayout(ctx, `${secondsEach ? 'Speed round' : 'Puzzle'} ${i + 1} of ${n} · rated ${pz.rating}`, pz.fen, side, exit, dots, i);
  const picked = pz.themes.find((t) => focus.includes(t) && THEME_LABEL[t]);
  const label = THEME_LABEL[picked ?? ''] ?? pz.themes.map((t) => THEME_LABEL[t]).filter(Boolean)[0] ?? 'Tactic';
  ui.set(`<h2>${secondsEach ? 'Quick: find it' : 'Find the best move'}</h2><p>You are ${side}. Theme: ${esc(label)}.</p>
    ${secondsEach ? `<div class="countdown" aria-hidden="true"><i></i></div>` : ''}
    <p class="status" id="status">Watch their move…</p>`);
  await new Promise((r) => setTimeout(r, 450));
  if (!alive(ctx, ui.token)) return null;
  await ui.board.playUci(pz.moves[0]);
  if (!alive(ctx, ui.token)) return null;
  let expectedNow = pz.moves[1];
  const hints = hinter(ui, pz.themes, () => expectedNow);
  // speed rounds stay bare: no time to read, and no hints against the clock
  if (!secondsEach) {
    const coach = coachBox(ui.side, coachIntroPuzzle(pz.fen, pz.moves[0], pz.themes, focus), () => hints.next(coach.say));
  }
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
  // the last seconds tick, like a real clock running low
  const LOW = 5;
  let ticks: ReturnType<typeof setInterval> | undefined;
  if (secondsEach) {
    const startAt = Date.now();
    ticks = setInterval(() => {
      const left = secondsEach - (Date.now() - startAt) / 1000;
      if (left <= 0) clearInterval(ticks);
      else if (left <= LOW) sound('tick');
    }, 1000);
  }
  const stopTicks = () => clearInterval(ticks);
  onLeave(() => { clearTimeout(timer); stopTicks(); });

  let ok = true;
  let retried = false, shown = false;
  let lastTo: string | null = null;
  for (let k = 1; k < pz.moves.length; k += 2) {
    status.textContent = k === 1 ? 'Your move.' : 'Keep going.';
    expectedNow = pz.moves[k];
    if (k > 1) hints.reset();
    const fenBefore = ui.board.game.fen();
    let uci: string | null;
    try {
      uci = deadline ? await Promise.race([ui.board.awaitMove(), deadline]) : await ui.board.awaitMove();
    } catch (e) {
      clearTimeout(timer);
      stopTicks();
      if (isGone(e)) return null;
      throw e;
    }
    if (!alive(ctx, ui.token)) { clearTimeout(timer); return null; }
    const expected = pz.moves[k];
    if (uci) lastTo = uci.slice(2, 4);
    ui.board.clearMarks();
    if (uci === null) {
      ok = false;
      ui.board.disable();
      ui.board.arrow(expected.slice(0, 2), expected.slice(2, 4), 'good');
      break;
    }
    const mateAnyway = ui.board.game.isCheckmate();
    if (uci !== expected && !mateAnyway) {
      ok = false;
      if (secondsEach) {
        // speed round: no time to explain, show the answer and move on
        sound('wrong');
        stopTicks();
        ui.board.feedback(uci.slice(2, 4), false);
        await ui.board.setFen(fenBefore, true);
        ui.board.arrow(uci.slice(0, 2), uci.slice(2, 4), 'bad');
        ui.board.arrow(expected.slice(0, 2), expected.slice(2, 4), 'good');
        break;
      }
      const choice = await explainWrong(ctx, ui, status);
      if (choice === null) return null;
      ui.board.clearMarks();
      await ui.board.setFen(fenBefore, true);
      if (choice === 'retry') { retried = true; k -= 2; continue; }
      shown = true;
      status.textContent = 'The solution:';
      for (const mv of pz.moves.slice(k)) {
        await sleep(550);
        if (!alive(ctx, ui.token)) return null;
        await ui.board.playUci(mv);
      }
      ui.board.disable();
      break;
    }
    if (mateAnyway) break;
    if (pz.moves[k + 1]) {
      await sleep(250);
      if (!alive(ctx, ui.token)) { clearTimeout(timer); return null; }
      await ui.board.playUci(pz.moves[k + 1]);
    }
  }
  clearTimeout(timer);
  stopTicks();
  if (!alive(ctx, ui.token)) return null;
  endCoach(ui.side);
  const clean = ok && !hints.used;
  const before = state.puzzles.rating;
  state.puzzles.rating = updatePuzzleRating(before, pz.rating, clean);
  state.puzzles.seen.push(pz.id);
  if (clean) state.puzzles.solved++; else state.puzzles.failed++;
  const d = state.puzzles.rating - before;
  if (clean) {
    sound('right');
    if (lastTo) ui.board.feedback(lastTo, true);
  }
  const text = clean ? 'Solved.'
    : ok ? 'Solved with a hint. It counts as a miss, but now you’ve seen the idea.'
    : timedOut ? 'Out of time. The blue arrow shows the move.'
    : shown ? 'That was the solution. Counted as a miss; the idea will come back.'
    : retried ? 'Solved on a retry. Counted as a miss, but you found it yourself.'
    : 'Missed. Red is your move, blue is the solution.';
  status.outerHTML = `<div class="verdict ${clean ? 'ok' : 'miss'}"><strong>${text}</strong>
    <span class="small">Puzzle rating ${state.puzzles.rating} (${d >= 0 ? '+' : ''}${d})</span></div>
    <p class="small"><a href="https://lichess.org/training/${esc(pz.id)}" target="_blank" rel="noopener">See it on Lichess</a></p>
    <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next puzzle' : 'Finish'}</button></div>`;
  // a clean solve moves on by itself, like most puzzle sites; a miss waits for the player
  await (clean && i + 1 < n ? Promise.race([nextClick(ui.side), sleep(AUTO_NEXT_MS)]) : nextClick(ui.side));
  ui.board.destroy();
  return clean;
}

/** Mistake and punish cards come from a game in the player's history: link it in the viewer at that move. */
function viewerLink(card: TrainCard): string {
  const [kind, gameId, ply] = card.id.split(':');
  if ((kind !== 'mistake' && kind !== 'punish') || !gameId || !/^\d+$/.test(ply ?? '')) return '';
  return `<a href="${esc(gameHref(gameId, Number(ply)))}">Step through the game</a> · `;
}
