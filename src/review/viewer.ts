/**
 * One game, move by move, the way chess.com and Lichess players expect: board with an eval bar, the moves
 * with their grades, an eval graph to jump around, the engine's better move, and "Retry this move".
 */
import { Chess } from 'chess.js';
import type { Game } from '../types';
import type { MoveRow } from '../engine/review';
import { classifyMoves, GRADE_INFO } from '../engine/classify';
import type { Book } from '../openings/tree';
import { bookDepth, loadBook } from '../openings/book';
import { fastFor } from '../stats/think';
import { forcedPlies, medianCritical, plyTimes, secsText, timeNote } from './times';
import { CHART_W, chip, moveList, timesChart, type ListPly } from './movelist';
import { whiteEvals, winPercent } from '../engine/accuracy';
import { storedReview, reviewOneGame } from '../pipeline';
import { createBoard, type PlayBoard } from '../train/board';
import { claimView, alive, runCards } from '../train/drills';
import { loadTrain } from '../train/state';
import { cardId, type TrainCard } from '../train/cards';
import { newSrsCard } from '../train/srs';
import type { TrainCtx } from '../train/view';
import { clockText, esc, int, pawns } from '../report/format';
import { settingsPanel, bindSettings, boardPrefs, setMomentFilter, GEAR_ICON, pieceSprite } from './settings';
import { BAD, coachBar, ideaLines } from './coach-panel';
import { keyMoments, momentLabel, type KeyMoment, type MomentPly } from './moments';
import { buildLine } from './line';
import { openLine, type LineView } from './line-view';
import { openAnalysis } from './analysis-view';
import { play, cueFor } from '../train/sound';
import { gameHref } from './route';
import { explainInput, explainMoreButton, factsFrom, runExplainMore } from './explain-more';
import { shareMoment } from './moment-card';
import { EMPTY, type Annotations } from '../train/annotate';
import { loadVariations, removeVariation, saveVariation, storeVariations, type Variation } from './variations';
import { copyText, downloadText, guessMatches, lichessAnalysisUrl, pgnFilename } from './export';
import { accuracyByGame, allRecords, prTag } from '../stats/accuracy-map';

import { graphSvg, icon, scrollMoveIntoList, summary } from './viewer-parts';

interface Ply extends ListPly {
  flags: string;
  captured?: string;
  from: string;
  to: string;
  promotion?: string;
  before: string;
  after: string;
  row: MoveRow | null;
}

const START = new Chess().fen();

let live: { board: PlayBoard; off: () => void } | null = null;

/** Tear down the viewer's board and key handler (called whenever another screen takes over). */
export function leaveViewer(): void {
  live?.off();
  live?.board.destroy();
  live = null;
}

function readPlies(game: Game, moves: readonly MoveRow[] | null, book: Book): Ply[] {
  const c = new Chess();
  try {
    c.loadPgn(game.pgn);
  } catch (e) {
    console.warn('Could not read this game', game.url, e);
    return [];
  }
  const hist = c.history({ verbose: true });
  const grades = moves ? classifyMoves(moves) : [];
  const times = plyTimes(game, moves ?? [], hist.length);
  const forced = forcedPlies(hist.map((h) => h.before));
  const inBook = bookDepth(book, hist.map((h) => h.san));
  return hist.map((h, i) => ({
    ply: i, san: h.san, flags: h.flags, captured: h.captured, from: h.from, to: h.to, promotion: h.promotion, before: h.before, after: h.after,
    row: moves?.[i] ?? null, grade: grades[i] ?? null, book: i < inBook, forced: forced[i], time: times[i],
  }));
}

const evalText = (cp: number) => (Math.abs(cp) >= 9000 ? `${cp > 0 ? '' : '−'}M${10000 - Math.abs(cp)}` : pawns(cp));

const MORE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

type SideTab = 'moves' | 'moments' | 'grades';

/** The side panel's tabs: one panel shows at a time. */
function sideTabs(open: SideTab, tabs: [SideTab, string, string][]): string {
  return `<div class="vw-tabs" role="tablist" aria-label="Game panels">${tabs.map(([id, label]) =>
    `<button type="button" role="tab" class="vw-tab" id="vt-${id}" data-vt="${id}" aria-controls="vp-${id}" aria-selected="${id === open}" tabindex="${id === open ? 0 : -1}">${label}</button>`).join('')}</div>
    ${tabs.map(([id, , html]) => `<div class="vw-panel" role="tabpanel" id="vp-${id}" aria-labelledby="vt-${id}"${id === open ? '' : ' hidden'}>${html}</div>`).join('')}`;
}

const DRAW_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 20l1.2-4.4L15.6 5.2a2 2 0 012.8 0l.4.4a2 2 0 010 2.8L8.4 18.8 4 20z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

const SHORTCUTS = '<dl class="keys-list"><dt><kbd>←</kbd> <kbd>→</kbd> or <kbd>K</kbd> <kbd>J</kbd></dt><dd>Previous / next move</dd><dt>Right-drag</dt><dd>Draw an arrow (hold Shift for red, Alt for blue, both for orange)</dd><dt>Right-click</dt><dd>Circle a square; click the board to clear</dd><dt><kbd>Home</kbd> <kbd>End</kbd></dt><dd>Start / end of the game</dd><dt><kbd>F</kbd></dt><dd>Flip the board</dd><dt><kbd>?</kbd></dt><dd>Show these keys</dd></dl>';

export async function renderViewer(ctx: TrainCtx, game: Game, startPly: number | null, back: () => void): Promise<void> {
  leaveViewer();
  const token = claimView(ctx);
  const [review, book, savedVars] = await Promise.all([storedReview(ctx.site, ctx.name, game), loadBook(), loadVariations(ctx.site, ctx.name, game.id)]);
  let vars: Variation[] = savedVars;
  if (!alive(ctx, token)) return;
  const plies = readPlies(game, review?.moves ?? null, book);
  const fast = fastFor(game.timeClass);
  const critMedian = medianCritical(plies.map((p) => p.time));
  const mineAt = (ply: number) => (ply % 2 === 0) === (game.color === 'white');
  const momentPlies: MomentPly[] = plies.map((p) => ({ ply: p.ply, mine: mineAt(p.ply), grade: p.grade, time: p.time }));
  let filter = boardPrefs().moments;
  let moments: KeyMoment[] = review ? keyMoments(momentPlies, filter, 6, fast) : [];
  // "Learn from your mistakes": every key moment of yours with an engine move to find
  const learnable = review ? keyMoments(momentPlies, 'you', 6, fast).map((k) => plies[k.ply])
    .filter((p) => p.grade && BAD.has(p.grade) && p.row?.bestFrom && p.row.bestTo) : [];
  const wp = review ? whiteEvals(review.moves).map(winPercent) : [];
  const evals = review ? whiteEvals(review.moves) : [];
  const date = new Date(game.end).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const resultWord = game.outcome === 'W' ? 'Won' : game.outcome === 'L' ? 'Lost' : 'Draw';

  ctx.root.innerHTML = `<section class="band viewer-band"><div class="wrap">
    <div class="vw-top">
      <a class="link" href="#games" id="vw-back">← All games</a>
      <h1 class="vw-title"><span class="res res-${game.outcome}">${resultWord}</span> vs ${esc(game.opp)} <span class="mut">(${int(game.oppRating)})</span> <span id="vw-pr"></span></h1>
      <p class="small mut">${esc(game.opening)} · ${esc(game.timeClass)} ${esc(game.control)} · you were ${game.color} · ${esc(date)}${game.url ? ` · <a href="${esc(game.url)}" target="_blank" rel="noopener">Open on ${game.source === 'lichess' ? 'Lichess' : 'chess.com'}</a>` : ''}</p>
    </div>
    <div class="vw-main">
      <div class="vw-boardcol">
        <div class="vw-boardrow${game.color === 'black' ? ' flipped' : ''}">
          ${review ? '<div class="evalbar" aria-hidden="true"><i id="vw-bar"></i><span id="vw-bar-t"></span></div>' : ''}
          <div class="play-board vw-board" id="vw-board"></div>
        </div>
        <div class="vw-nav" role="toolbar" aria-label="Move through the game">
          <button type="button" class="ghost" data-go="first" aria-label="Start of the game">${icon('first')}</button>
          <button type="button" class="ghost" data-go="prev" aria-label="Previous move">${icon('prev')}</button>
          <button type="button" class="ghost" data-go="next" aria-label="Next move">${icon('next')}</button>
          <button type="button" class="ghost" data-go="last" aria-label="End of the game">${icon('last')}</button>
          <button type="button" class="ghost" id="vw-analyze" aria-label="Analyze from this position" aria-pressed="false">${icon('analyze')}</button>
          <button type="button" class="ghost" id="vw-draw" aria-label="Draw arrows" aria-pressed="false" title="Draw arrows and circles (or right-click and drag)">${DRAW_ICON}</button>
          <button type="button" class="ghost vw-wide" id="vw-flip" aria-label="Flip the board">${icon('flip')}</button>
          <button type="button" class="ghost vw-wide" id="vw-keys" aria-label="Keyboard shortcuts" aria-expanded="false">?</button>
          <button type="button" class="ghost vw-wide" id="vw-set" aria-label="Board settings" aria-expanded="false">${GEAR_ICON}</button>
          <button type="button" class="ghost" id="vw-more" aria-label="More" aria-expanded="false" aria-controls="vw-more-list">${MORE_ICON}</button>
        </div>
        <div class="vw-more-list" id="vw-more-list" hidden>
          <button type="button" class="pm-item" id="vw-guess" aria-pressed="false">Guess the move</button>
          <button type="button" class="pm-item" data-act="pgn">Copy PGN</button>
          <button type="button" class="pm-item" data-act="fen">Copy position (FEN)</button>
          <button type="button" class="pm-item" data-act="download">Download PGN</button>
          ${game.url ? '<a class="pm-item" id="vw-lichess" href="https://lichess.org/analysis" target="_blank" rel="noopener">Open this position on Lichess</a>' : ''}
          <button type="button" class="pm-item pm-narrow" data-more="vw-flip">Flip the board</button>
          <button type="button" class="pm-item pm-keys pm-narrow" data-more="vw-keys">Keyboard shortcuts</button>
          <button type="button" class="pm-item pm-narrow" data-more="vw-set">Board settings</button>
        </div>
        <div id="vw-keys-box" class="keys-box" hidden>${SHORTCUTS}</div>
        <form id="vw-set-box" class="keys-box settings" hidden onsubmit="return false">${settingsPanel()}</form>
      </div>
      <aside class="vw-side">
        <div class="vw-now" id="vw-now" aria-live="polite"></div>
        ${review ? '' : `<div class="vw-unreviewed">
          <p><strong>This game hasn’t been checked by Stockfish yet.</strong> You can step through it now, or review it: move grades, accuracy, key moments and the engine’s better moves, in about ${Math.max(5, Math.round(plies.length / 8))} seconds.</p>
          <button type="button" id="vw-review">Review this game</button>
          <div id="vw-review-p" class="progress" hidden><div class="track"><i style="width:2%"></i></div></div></div>`}
        ${review ? sideTabs(moments.length ? 'moments' : 'moves', [
          ['moves', 'Moves', `<div id="vw-mlist">${moveList(plies, vars)}</div>`],
          ['moments', '<span class="km-long">Key moments</span><span class="km-short">Moments</span>', `<div id="vw-coach-slot">${coachBar(moments, filter, learnable.length)}</div>`],
          ['grades', 'Grades', summary(game, plies, ctx.name)],
        ]) : `<div id="vw-mlist">${moveList(plies, vars)}</div>`}
      </aside>
      <div class="vw-charts">${review ? graphSvg(wp, plies) : ''}${timesChart(plies)}</div>
    </div>
  </div></section>`;

  const boardEl = ctx.root.querySelector('#vw-board') as HTMLElement;
  let cur = Math.min(plies.length - 1, Math.max(-1, startPly ?? -1));
  /** the player's own arrows and circles, kept per move while this game is open */
  const marks = new Map<number, Annotations>();
  const board = createBoard(boardEl, START, game.color, {
    keepAnnotations: true,
    onAnnotate: (a) => { if (!line) marks.set(cur, a); },
  });
  board.disable();
  /** Guess the move: hide what comes next and wait for the player's try */
  let guess = false;
  let guessGen = 0;

  /** Explain's line or free analysis: whatever is on the board instead of the game */
  let line: LineView | null = null;
  const myColor = game.color === 'white' ? 'w' : 'b';

  const show = async (i: number, animate: boolean) => {
    guessGen++;
    if (guess) board.disable();
    // any move through the game closes an open engine line
    line?.close();
    line = null;
    ctx.root.querySelector('#vw-analyze')?.setAttribute('aria-pressed', 'false');
    const prev = cur;
    cur = Math.max(-1, Math.min(plies.length - 1, i));
    const p = cur >= 0 ? plies[cur] : null;
    // stepping forward one move sounds like the move; the last move closes the game
    if (p && animate && cur === prev + 1) {
      const own = (p.ply % 2 === 0) === (game.color === 'white');
      play(cur === plies.length - 1 ? 'gameEnd' : cueFor(p, own));
    }
    await board.setFen(p ? p.after : START, animate);
    board.clearMarks();
    if (p) board.highlight(p.from, p.to);
    if (!guess && p?.grade && BAD.has(p.grade) && p.row?.bestFrom && p.row.bestTo) board.arrow(p.row.bestFrom, p.row.bestTo, 'good');
    board.annotations.set(marks.get(cur) ?? EMPTY);
    markList();
    scrollMoveIntoList(ctx.root.querySelector(`.mv-b[data-ply="${cur}"]`));
    const tx = ((cur + 0.5) / Math.max(1, plies.length)) * CHART_W;
    const tcursor = ctx.root.querySelector('#vw-tcursor');
    tcursor?.setAttribute('x1', String(tx));
    tcursor?.setAttribute('x2', String(tx));
    tcursor?.setAttribute('visibility', cur >= 0 ? 'visible' : 'hidden');
    if (review) {
      const cp = evals[cur + 1] ?? 0;
      const bar = ctx.root.querySelector('#vw-bar') as HTMLElement | null;
      if (bar) bar.style.height = `${winPercent(cp)}%`;
      const t = ctx.root.querySelector('#vw-bar-t');
      if (t) t.textContent = evalText(cp);
      const cursor = ctx.root.querySelector('#vw-cursor');
      const x = ((cur + 1) / Math.max(1, plies.length)) * 600;
      cursor?.setAttribute('x1', String(x));
      cursor?.setAttribute('x2', String(x));
    }
    nowPanel(p);
    coachState();
    history.replaceState(null, '', gameHref(game.id, cur >= 0 ? cur : null));
    const lichess = ctx.root.querySelector<HTMLAnchorElement>('#vw-lichess');
    if (lichess) lichess.href = lichessAnalysisUrl(p ? p.after : START);
    if (guess) void guessWait();
  };

  /** Highlight the current move; in Guess mode hide the moves still to come. */
  const markList = () => {
    ctx.root.querySelectorAll<HTMLElement>('.mv-b').forEach((b) => {
      const ply = Number(b.dataset.ply);
      b.classList.toggle('on', ply === cur);
      b.classList.toggle('ahead', ply > cur);
    });
  };

  /** Redraw the move list after a saved line changes. */
  const refreshList = () => {
    const el = ctx.root.querySelector('#vw-mlist');
    if (el) el.innerHTML = moveList(plies, vars);
    markList();
  };

  const guessWait = async () => {
    const g = ++guessGen;
    if (!guess || line || cur >= plies.length - 1) return;
    const next = plies[cur + 1];
    let uci: string;
    try {
      uci = await board.awaitMove({ free: true });
    } catch {
      return; // board gone
    }
    if (g !== guessGen || !guess) return;
    if (guessMatches(uci, next)) {
      await show(cur + 1, false);
      board.feedback(next.to, true);
      return;
    }
    board.feedback(uci.slice(2, 4), false);
    ctx.root.querySelector('#vw-guess-msg')?.replaceChildren('Not the game move. Try again, or press → to see it.');
    await new Promise((r) => setTimeout(r, 650));
    if (g !== guessGen || !guess) return;
    const p = cur >= 0 ? plies[cur] : null;
    await board.setFen(p ? p.after : START, false);
    board.clearMarks();
    if (p) board.highlight(p.from, p.to);
    void guessWait();
  };

  const setGuess = (on: boolean) => {
    guess = on;
    ctx.root.querySelector('.viewer-band')?.classList.toggle('guessing', on);
    ctx.root.querySelector('#vw-guess')?.setAttribute('aria-pressed', String(on));
    if (!on) { guessGen++; board.disable(); }
    void show(cur, false);
  };

  /** "Key moment 2 of 5", and Previous / Next only where there is one to go to. */
  const coachState = () => {
    const i = moments.findIndex((k) => k.ply === cur);
    const count = ctx.root.querySelector('#km-count');
    if (count && moments.length) count.textContent = i >= 0 ? `Key moment ${i + 1} of ${moments.length}` : `${moments.length} key moment${moments.length === 1 ? '' : 's'}`;
    const prev = ctx.root.querySelector<HTMLButtonElement>('[data-km="prev"]');
    const next = ctx.root.querySelector<HTMLButtonElement>('[data-km="next"]');
    if (prev) prev.disabled = !moments.some((k) => k.ply < cur);
    if (next) next.disabled = !moments.some((k) => k.ply > cur);
  };

  const bindCoach = () => {
    ctx.root.querySelector('[data-km="prev"]')?.addEventListener('click', () => {
      const k = moments.findLast((x) => x.ply < cur);
      if (k) void show(k.ply, false);
    });
    ctx.root.querySelector('[data-km="next"]')?.addEventListener('click', () => {
      const k = moments.find((x) => x.ply > cur);
      if (k) void show(k.ply, false);
    });
    ctx.root.querySelectorAll<HTMLButtonElement>('[data-kmf]').forEach((b) => b.addEventListener('click', () => {
      filter = b.dataset.kmf as typeof filter;
      setMomentFilter(filter);
      moments = keyMoments(momentPlies, filter, 6, fast);
      const slot = ctx.root.querySelector('#vw-coach-slot');
      if (slot) slot.innerHTML = coachBar(moments, filter, learnable.length);
      bindCoach();
      coachState();
      ctx.root.querySelector<HTMLButtonElement>(`[data-kmf="${filter}"]`)?.focus();
      nowPanel(cur >= 0 ? plies[cur] : null);
    }));
    ctx.root.querySelector('#vw-learn')?.addEventListener('click', () => void learn());
  };

  const nowPanel = (p: Ply | null) => {
    const el = ctx.root.querySelector('#vw-now') as HTMLElement;
    if (guess) {
      const turn = (cur + 1) % 2 === 0 ? 'White' : 'Black';
      el.innerHTML = cur >= plies.length - 1
        ? '<p><strong>Guess the move</strong></p><p class="small mut">That was the last move of the game.</p>'
        : `<p><strong>Guess the move</strong></p><p>${turn} to play. What came next in the game?</p><p class="small mut" id="vw-guess-msg" role="status"></p>`;
      return;
    }
    if (!p) { el.innerHTML = '<p class="small mut">Start position. Use → or the buttons to step through.</p>'; return; }
    const r = p.row;
    const who = (p.ply % 2 === 0) === (game.color === 'white') ? 'You' : esc(game.opp);
    const num = `${Math.floor(p.ply / 2) + 1}${p.ply % 2 ? '…' : '.'}`;
    const took = p.time.secs !== null ? `took ${secsText(p.time.secs)}` : '';
    const note = timeNote(p.time, { fast, label: r?.label ?? null, medianCritical: critMedian });
    const noteHtml = note ? `<p class="now-time k-line-${p.time.kind}">${esc(note)}</p>` : '';
    if (!r || !p.grade) {
      el.innerHTML = `<p><strong>${who}: <span class="mono">${num} ${esc(p.san)}</span></strong>${took ? ` <span class="small mut">· ${took}</span>` : ''}</p>${noteHtml}`;
      return;
    }
    const info = GRADE_INFO[p.grade];
    const mine = r.mover === 'user';
    const ideas = ideaLines({ ...p, critical: p.time.kind === 'critical' }, plies[p.ply + 1], mine);
    const better = !ideas && BAD.has(p.grade) && r.best ? ` <span class="mut">Better was</span> <strong class="mono">${esc(r.best)}</strong>.` : '';
    const km = moments.find((k) => k.ply === p.ply);
    const white = (cp: number) => (p.ply % 2 === 0 ? cp : -cp);
    const more = mine && BAD.has(p.grade) && r.best ? explainInput({
      fen: p.before, color: game.color, moveNo: Math.floor(p.ply / 2) + 1, played: p.san, best: r.best,
      line: r.pv.slice(0, 8), cpBefore: white(r.cpBefore), cpAfter: white(r.cpAfter), facts: factsFrom(ideas),
    }) : null;
    el.innerHTML = `${km ? `<p class="km-why">${esc(momentLabel(km))}</p>` : ''}<p class="now-head">${chip(p.grade)} <strong>${who}: <span class="mono">${num} ${esc(p.san)}</span></strong> <span class="mut">${esc(info.name.toLowerCase())}.</span>${better}</p>
      <p class="small mut">Evaluation ${evalText(p.ply % 2 === 0 ? r.cpBefore : -r.cpBefore)} → ${evalText(p.ply % 2 === 0 ? r.cpAfter : -r.cpAfter)} (White’s view)${took ? ` · ${took}` : ''}${r.clock !== null ? ` · ${esc(clockText(r.clock))} left` : ''}</p>
      ${ideas}
      ${noteHtml}
      ${r.pv.length && BAD.has(p.grade) ? `<p class="small">Engine line: <span class="mono">${esc(r.pv.slice(0, 6).join(' '))}</span></p>` : ''}
      <div class="now-acts">${mine && BAD.has(p.grade) && r.bestFrom ? '<button type="button" id="vw-retry">Retry this move</button>' : ''}${explainFor(p) ? '<button type="button" class="ghost" id="vw-explain">Explain</button>' : ''}${more ? explainMoreButton() : ''}${km && mine ? '<button type="button" class="ghost" id="vw-share">Share this moment</button>' : ''}</div>`;
    el.querySelector('#vw-retry')?.addEventListener('click', () => void retry(p));
    if (more) el.querySelector('#vw-xmore')?.addEventListener('click', () => void runExplainMore(el, more));
    el.querySelector('#vw-share')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      try {
        const msg = await shareMoment({
          fen: p.before, orientation: game.color, played: [p.from, p.to],
          best: r.bestFrom && r.bestTo ? [r.bestFrom, r.bestTo] : null,
          title: `${num} ${p.san}: ${info.name.toLowerCase()}`,
          lines: [r.best ? `The engine wanted ${r.best}.` : '', `Evaluation ${evalText(white(r.cpBefore))} → ${evalText(white(r.cpAfter))}.`].filter(Boolean),
          who: game.source === 'lichess' ? 'Lichess' : 'chess.com', site: `${game.timeClass} ${game.control}`,
        }, `${import.meta.env.BASE_URL}cm/${pieceSprite()}`, `${location.origin}/`);
        if (msg) ctx.root.querySelector('#vw-now')?.insertAdjacentHTML('beforeend', `<p class="small mut" role="status">${esc(msg)}</p>`);
      } catch (err) {
        console.error('Moment card failed', err);
        ctx.root.querySelector('#vw-now')?.insertAdjacentHTML('beforeend', '<p class="small err" role="status">Couldn’t make the image in this browser.</p>');
      } finally {
        btn.disabled = false;
      }
    });
    el.querySelector('#vw-explain')?.addEventListener('click', () => explain(p));
  };

  /**
   * The engine line Explain plays for a move: instead of your bad move (or at one of your key moments), the
   * line from before it; after your opponent's bad move, your best answer.
   */
  const explainFor = (p: Ply) => {
    const r = p.row;
    if (!r || !p.grade) return null;
    if (mineAt(p.ply)) {
      const bad = BAD.has(p.grade);
      if (!r.pv.length || (!bad && !moments.some((k) => k.ply === p.ply))) return null;
      return { fen: p.before, sans: r.pv, title: bad ? `The engine’s line instead of ${p.san}` : 'What the engine would play here' };
    }
    const answer = plies[p.ply + 1]?.row;
    return BAD.has(p.grade) && answer?.pv.length ? { fen: p.after, sans: answer.pv, title: `Your best answer to ${p.san}` } : null;
  };

  const explain = (p: Ply) => {
    const x = explainFor(p);
    const steps = x ? buildLine(x.fen, x.sans, p.ply) : [];
    if (!x || !steps.length) return;
    line = openLine({
      panel: ctx.root.querySelector('#vw-now') as HTMLElement,
      boardRow: ctx.root.querySelector('.vw-boardrow') as HTMLElement,
      board, steps, title: x.title,
      who: (c) => (c === myColor ? 'You' : game.opp),
      mine: (c) => c === myColor,
      onBack: () => void show(cur, false),
    });
  };

  /** Free analysis from the position on the board; the eval bar follows the live engine. */
  const analyze = (saved?: Variation) => {
    if (line) { void show(cur, false); return; }
    if (guess) setGuess(false);
    const p = cur >= 0 ? plies[cur] : null;
    const id = saved?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const from = cur;
    const bar = ctx.root.querySelector('#vw-bar') as HTMLElement | null;
    const barText = ctx.root.querySelector('#vw-bar-t');
    line = openAnalysis({
      panel: ctx.root.querySelector('#vw-now') as HTMLElement,
      boardRow: ctx.root.querySelector('.vw-boardrow') as HTMLElement,
      board,
      startFen: p ? p.after : START,
      startLabel: p ? `${Math.floor(p.ply / 2) + 1}${p.ply % 2 ? '…' : '.'} ${p.san}` : 'the start position',
      setEval: (white) => {
        if (white === null) return;
        if (bar) bar.style.height = `${winPercent(white)}%`;
        if (barText) barText.textContent = evalText(white);
      },
      onBack: () => void show(cur, false),
      initial: saved?.sans,
      onChange: (sans) => {
        vars = saveVariation(vars, { id, ply: from, sans, at: Date.now() });
        void storeVariations(ctx.site, ctx.name, game.id, vars);
        refreshList();
      },
    });
    ctx.root.querySelector('#vw-analyze')?.setAttribute('aria-pressed', 'true');
  };

  /** The deck's card for this move if there is one, else a one-off card for it. */
  const cardFor = async (p: Ply, deck: readonly TrainCard[]): Promise<TrainCard> => {
    const r = p.row!;
    const id = cardId('mistake', game.id, p.ply);
    const promo = /=([QRBN])/.exec(r.best ?? '')?.[1]?.toLowerCase() ?? '';
    return deck.find((c) => c.id === id) ?? {
      id, kind: 'mistake', fen: p.before, orientation: game.color, solution: [`${r.bestFrom}${r.bestTo}${promo}`],
      prompt: `In the game you played ${p.san} here. Find a better move.`,
      played: { san: p.san, refutation: [], explanation: ideaText(p) ?? `${r.best} was the engine’s move.`, cpBefore: r.cpBefore, cpAfter: r.cpAfter, clock: r.clock },
      themes: [], gameUrl: game.url, timeClass: game.timeClass, srs: await newSrsCard(), createdAt: Date.now(),
    };
  };
  const ideaText = (p: Ply) => {
    const el = document.createElement('div');
    el.innerHTML = ideaLines(p, plies[p.ply + 1], true);
    return el.textContent?.trim() || null;
  };

  /** Play cards for these moves, then come back to the game at `returnTo`. */
  const drill = async (ps: Ply[], returnTo: number) => {
    const state = await loadTrain(ctx.site, ctx.name, 1200);
    const cards = await Promise.all(ps.map((p) => cardFor(p, state.deck)));
    leaveViewer();
    const reopen = () => void renderViewer(ctx, game, returnTo, back);
    const done = await runCards(ctx, state, cards, reopen);
    if (done) reopen();
  };
  const retry = (p: Ply) => drill([p], p.ply);
  /** Learn from your mistakes: every key moment of yours, one after another. */
  const learn = () => drill(learnable, cur);

  const go = (where: string) => {
    if (where === 'first') void show(-1, false);
    else if (where === 'last') void show(plies.length - 1, false);
    else if (where === 'prev') void show(cur - 1, true);
    else if (where === 'next') void show(cur + 1, true);
  };
  ctx.root.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go!)));
  // one listener for the move list: it's redrawn when a saved line changes
  ctx.root.querySelector('.vw-side')?.addEventListener('click', (e) => {
    const t = e.target as Element;
    const mv = t.closest<HTMLElement>('.mv-b');
    if (mv) { void show(Number(mv.dataset.ply), false); return; }
    const del = t.closest<HTMLElement>('[data-var-del]');
    if (del) {
      vars = removeVariation(vars, del.dataset.varDel!);
      void storeVariations(ctx.site, ctx.name, game.id, vars);
      if (line) void show(cur, false);
      refreshList();
      return;
    }
    const open = t.closest<HTMLElement>('[data-var]');
    const v = open && vars.find((x) => x.id === open.dataset.var);
    if (v) void show(v.ply, false).then(() => analyze(v));
  });
  ctx.root.querySelector('.vw-tchart')?.addEventListener('click', (e) => {
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    void show(Math.floor(((e as MouseEvent).clientX - rect.left) / rect.width * plies.length), false);
  });
  ctx.root.querySelector('.vw-graph')?.addEventListener('click', (e) => {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    void show(Math.round(((e as MouseEvent).clientX - rect.left) / rect.width * plies.length) - 1, false);
  });
  const tabBtns = [...ctx.root.querySelectorAll<HTMLButtonElement>('.vw-tab')];
  const pick = (b: HTMLButtonElement, focus: boolean) => {
    for (const t of tabBtns) {
      const on = t === b;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = ctx.root.querySelector<HTMLElement>(`#${t.getAttribute('aria-controls')}`);
      if (panel) panel.hidden = !on;
    }
    if (focus) b.focus();
    if (b.dataset.vt === 'moves') scrollMoveIntoList(ctx.root.querySelector(`.mv-b[data-ply="${cur}"]`));
  };
  tabBtns.forEach((b, i) => {
    b.addEventListener('click', () => pick(b, false));
    // arrow keys move between tabs (and don't step through the game while a tab has focus)
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      pick(tabBtns[(i + step + tabBtns.length) % tabBtns.length], true);
    });
  });
  const moreBtn = ctx.root.querySelector('#vw-more') as HTMLButtonElement;
  const moreList = ctx.root.querySelector('#vw-more-list') as HTMLElement;
  const setMore = (open: boolean) => { moreList.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); };
  moreBtn.addEventListener('click', () => setMore(moreList.hidden === true));
  moreList.querySelectorAll<HTMLButtonElement>('[data-more]').forEach((b) => b.addEventListener('click', () => {
    setMore(false);
    ctx.root.querySelector<HTMLButtonElement>(`#${b.dataset.more}`)?.click();
    // the settings and keys panels open under the board: bring them into view above the move bar
    const box = b.dataset.more === 'vw-set' ? '#vw-set-box' : b.dataset.more === 'vw-keys' ? '#vw-keys-box' : null;
    if (box) ctx.root.querySelector(box)?.scrollIntoView({ block: 'nearest' });
  }));
  const keysBtn = ctx.root.querySelector('#vw-keys') as HTMLButtonElement;
  const keysBox = ctx.root.querySelector('#vw-keys-box') as HTMLElement;
  const toggleKeys = () => { keysBox.hidden = !keysBox.hidden; keysBtn.setAttribute('aria-expanded', String(!keysBox.hidden)); };
  keysBtn.addEventListener('click', toggleKeys);
  const setBtn = ctx.root.querySelector('#vw-set') as HTMLButtonElement;
  const setBox = ctx.root.querySelector('#vw-set-box') as HTMLFormElement;
  setBtn.addEventListener('click', () => { setBox.hidden = !setBox.hidden; setBtn.setAttribute('aria-expanded', String(!setBox.hidden)); });
  // new pieces or coordinates need a fresh board; colours apply on their own through the tokens
  bindSettings(setBox, () => void renderViewer(ctx, game, cur, back).then(() => {
    ctx.root.querySelector<HTMLFormElement>('#vw-set-box')?.removeAttribute('hidden');
    ctx.root.querySelector('#vw-set')?.setAttribute('aria-expanded', 'true');
  }));
  ctx.root.querySelector('#vw-flip')?.addEventListener('click', () => void flip());
  ctx.root.querySelector('#vw-analyze')?.addEventListener('click', () => analyze());
  const drawBtn = ctx.root.querySelector('#vw-draw') as HTMLButtonElement;
  drawBtn.addEventListener('click', () => {
    const on = !board.annotations.drawMode;
    board.annotations.setDrawMode(on);
    drawBtn.setAttribute('aria-pressed', String(on));
  });
  ctx.root.querySelector('#vw-guess')?.addEventListener('click', () => { setMore(false); setGuess(!guess); });
  const status = (msg: string) => {
    const now = ctx.root.querySelector('#vw-now');
    now?.querySelector('.vw-status')?.remove();
    now?.insertAdjacentHTML('beforeend', `<p class="small mut vw-status" role="status">${esc(msg)}</p>`);
  };
  moreList.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => b.addEventListener('click', async () => {
    setMore(false);
    const fen = cur >= 0 ? plies[cur].after : START;
    if (b.dataset.act === 'download') { downloadText(pgnFilename(game), game.pgn); return; }
    const text = b.dataset.act === 'pgn' ? game.pgn : fen;
    const ok = await copyText(text);
    status(ok ? (b.dataset.act === 'pgn' ? 'PGN copied.' : 'Position copied.') : 'Couldn’t copy in this browser.');
  }));
  ctx.root.querySelector('#vw-lichess')?.addEventListener('click', () => setMore(false));
  const flip = async () => { await board.flip(); ctx.root.querySelector('.vw-boardrow')?.classList.toggle('flipped'); };
  ctx.root.querySelector('#vw-back')?.addEventListener('click', (e) => { e.preventDefault(); back(); });
  ctx.root.querySelector('#vw-review')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'Stockfish is checking every move…';
    const bar = ctx.root.querySelector('#vw-review-p') as HTMLElement;
    bar.hidden = false;
    let n = 0;
    try {
      await reviewOneGame(ctx.site, ctx.name, game, ctx.engine(), () => {
        (bar.querySelector('i') as HTMLElement).style.width = `${Math.min(100, (++n / (plies.length + 1)) * 100)}%`;
      });
    } catch (err) {
      console.error('Single-game review failed', err);
      btn.disabled = false;
      btn.textContent = 'Couldn’t finish. Try again';
      return;
    }
    if (alive(ctx, token)) void renderViewer(ctx, game, cur, back);
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !moreList.hidden) { setMore(false); moreBtn.focus(); return; }
    if (line?.key(e)) { e.preventDefault(); return; }
    const map: Record<string, () => void> = {
      ArrowLeft: () => go('prev'), ArrowRight: () => go('next'), Home: () => go('first'), End: () => go('last'),
      k: () => go('prev'), j: () => go('next'),
      f: () => void flip(), F: () => void flip(), '?': toggleKeys,
    };
    const fn = map[e.key];
    if (fn) { e.preventDefault(); fn(); }
  };
  const away = (e: MouseEvent) => { if (!moreList.hidden && !(e.target as Element).closest('#vw-more, #vw-more-list')) setMore(false); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', away);
  live = { board, off: () => { document.removeEventListener('keydown', onKey); document.removeEventListener('click', away); } };
  bindCoach();
  void accuracyByGame(ctx.site, ctx.name, ctx.games).then((acc) => {
    const el = ctx.root.querySelector('#vw-pr');
    if (el && alive(ctx, token)) el.innerHTML = prTag(allRecords(ctx.games, acc).filter((r) => r.gameId === game.id));
  });
  await show(cur, false);
}
