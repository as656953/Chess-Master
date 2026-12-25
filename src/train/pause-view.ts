/** The "Pause or play?" drill screen (Clock Sense). Positions and scoring live in pause.ts. */
import { esc } from '../report/format';
import { gameHref } from '../review/route';
import { play as sound } from './sound';
import { checkMove } from './answer';
import { drillLayout, alive, isGone, onLeave, type Dot } from './drills';
import { pauseReveal, routineLimit, type PausePosition, type PauseResult } from './pause';
import type { TrainCtx } from './view';

/** Used when the game record has no clock for that moment. */
const DEFAULT_CLOCK = 60;
/** You knew the position in the game; here you're seeing it cold, so the clock never starts below this. */
const MIN_CLOCK = 20;

const clockFace = (s: number) => {
  const t = Math.max(0, s);
  return t >= 20 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : t.toFixed(1);
};

/** Play the positions; null if the player left. */
export async function runPause(ctx: TrainCtx, positions: readonly PausePosition[], fast: number, onExit: () => void): Promise<PauseResult[] | null> {
  const results: PauseResult[] = [];
  const dots: Dot[] = positions.map(() => 'todo');
  let left = false;
  const exit = () => { left = true; onExit(); };
  for (let i = 0; i < positions.length; i++) {
    if (!ctx.isCurrent() || left) return null;
    const r = await playOne(ctx, positions[i], i, positions.length, fast, exit, dots);
    if (r === null || left) return null;
    if (r === 'skip') continue; // the engine couldn't judge it: not scored
    dots[i] = r.correct && (r.kind === 'critical' || r.secs <= routineLimit(fast)) ? 'ok' : 'miss';
    results.push(r);
  }
  return results;
}

async function playOne(ctx: TrainCtx, p: PausePosition, i: number, n: number, fast: number, exit: () => void, dots: readonly Dot[]): Promise<PauseResult | 'skip' | null> {
  const ui = drillLayout(ctx, `Pause or play? · ${i + 1} of ${n}`, p.fen, p.orientation, exit, dots, i);
  const start = Math.max(MIN_CLOCK, p.clockBefore ?? DEFAULT_CLOCK);
  ui.set(`<h2>Pause or play?</h2>
    <p>Move ${p.moveNo} of one of your games, as ${p.orientation}. Some of these need a real think, some don’t. Your clock is running: what you had in the game${p.clockBefore !== null && p.clockBefore < MIN_CLOCK ? ` (${Math.round(p.clockBefore)}s), topped up to ${MIN_CLOCK}s so you can take in the position` : ''}.</p>
    <div class="pclock" id="pclock" role="timer" aria-live="off">${clockFace(start)}</div>
    <p class="status" id="status">Your move.</p>`);
  const face = ui.side.querySelector('#pclock') as HTMLElement;
  const t0 = performance.now();
  let flagged = false;
  let lastTick = 0;
  let tick: ReturnType<typeof setInterval> | undefined;
  const flag = new Promise<null>((resolve) => {
    tick = setInterval(() => {
      const left = start - (performance.now() - t0) / 1000;
      face.textContent = clockFace(left);
      face.classList.toggle('low', left < 10);
      // a tick once per second in the last five, like a real clock running low
      const whole = Math.ceil(left);
      if (whole <= 5 && whole > 0 && whole !== lastTick) { lastTick = whole; sound('tick'); }
      if (left <= 0) { flagged = true; clearInterval(tick); resolve(null); }
    }, 100);
  });
  onLeave(() => clearInterval(tick));

  let uci: string | null;
  try {
    uci = await Promise.race([ui.board.awaitMove(), flag]);
  } catch (e) {
    clearInterval(tick);
    if (isGone(e)) return null;
    throw e;
  }
  clearInterval(tick);
  const secs = Math.round(((performance.now() - t0) / 1000) * 10) / 10;
  if (!alive(ctx, ui.token)) return null;
  const status = ui.side.querySelector('#status') as HTMLElement;

  let correct = false;
  if (uci !== null) {
    status.textContent = 'Checking with Stockfish…';
    try {
      correct = (await checkMove(p.fen, uci, p.best, ctx.engine())).correct;
    } catch (e) {
      if (!alive(ctx, ui.token) || isGone(e)) return null;
      console.error('Pause-or-play answer check failed', e);
      status.outerHTML = `<p class="status miss">The engine didn’t answer, so this one isn’t scored.</p>
        <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next position' : 'See your score'}</button></div>`;
      await new Promise<void>((r) => ui.side.querySelector('#next')?.addEventListener('click', () => r(), { once: true }));
      ui.board.destroy();
      return 'skip';
    }
  } else {
    ui.board.disable();
  }
  if (!alive(ctx, ui.token)) return null;

  ui.board.clearMarks();
  if (!correct) {
    await ui.board.setFen(p.fen, true);
    if (uci) ui.board.arrow(uci.slice(0, 2), uci.slice(2, 4), 'bad');
  }
  ui.board.arrow(p.best.slice(0, 2), p.best.slice(2, 4), 'good');

  const fastEnough = secs <= routineLimit(fast);
  const head = flagged ? 'Flagged. Out of time.'
    : p.kind === 'critical' ? (correct ? `Held it. ${secs}s well spent.` : 'That one needed a real think.')
    : correct ? (fastEnough ? `Quick and sound: ${secs}s.` : `Sound, but ${secs}s is too long for a routine move.`) : 'Not quite, even for a routine move.';
  const good = correct && (p.kind === 'critical' || fastEnough);
  status.outerHTML = `<div class="verdict ${good ? 'ok' : 'miss'}"><strong>${esc(head)}</strong></div>
    <div class="coach coach-reveal"><span class="kind-tag k-${p.kind}">${p.kind === 'critical' ? 'Critical' : 'Routine'}</span><p class="coach-line">${esc(pauseReveal(p, { correct, secs }))}</p></div>
    <p class="small"><a href="${esc(gameHref(p.gameId, (p.moveNo - 1) * 2 + (p.orientation === 'black' ? 1 : 0)))}" target="_blank" rel="noopener">Open this move in the game</a> <span class="mut">(new tab, so this session keeps going)</span></p>
    <div class="row"><button type="button" id="next">${i + 1 < n ? 'Next position' : 'See your score'}</button></div>`;
  await new Promise<void>((r) => ui.side.querySelector('#next')?.addEventListener('click', () => r(), { once: true }));
  ui.board.destroy();
  return { kind: p.kind, correct: correct && !flagged, secs };
}
