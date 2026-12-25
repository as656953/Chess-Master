/**
 * One game, move by move, the way chess.com and Lichess players expect: board with an eval bar, the moves
 * with their grades, an eval graph to jump around, the engine's better move, and "Retry this move".
 */
import { Chess } from 'chess.js';
import type { Game } from '../types';
import type { MoveRow } from '../engine/review';
import { classifyMoves, gradeCounts, GRADE_INFO, type MoveGrade } from '../engine/classify';
import type { Book } from '../openings/tree';
import { bookDepth, loadBook } from '../openings/book';
import { fastFor } from '../stats/think';
import { forcedPlies, medianCritical, plyTimes, secsText, timeNote } from './times';
import { CHART_W, chip, moveList, timesChart, type ListPly } from './movelist';
import { gameAccuracy, whiteEvals, winPercent } from '../engine/accuracy';
import { storedReview, reviewOneGame } from '../pipeline';
import { createBoard, type PlayBoard } from '../train/board';
import { claimView, alive, runCards } from '../train/drills';
import { loadTrain } from '../train/state';
import { cardId, type TrainCard } from '../train/cards';
import { newSrsCard } from '../train/srs';
import type { TrainCtx } from '../train/view';
import { clockText, esc, int, pawns } from '../report/format';
import { settingsPanel, bindSettings, boardPrefs, setMomentFilter, GEAR_ICON } from './settings';
import { BAD, coachBar, ideaLines } from './coach-panel';
import { keyMoments, momentLabel, type KeyMoment, type MomentPly } from './moments';
import { play, cueFor } from '../train/sound';
import { gameHref } from './route';

interface Ply extends ListPly {
  flags: string;
  captured?: string;
  from: string;
  to: string;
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
    ply: i, san: h.san, flags: h.flags, captured: h.captured, from: h.from, to: h.to, before: h.before, after: h.after,
    row: moves?.[i] ?? null, grade: grades[i] ?? null, book: i < inBook, forced: forced[i], time: times[i],
  }));
}

const evalText = (cp: number) => (Math.abs(cp) >= 9000 ? `${cp > 0 ? '' : '−'}M${10000 - Math.abs(cp)}` : pawns(cp));

/** Eval graph: White's win% over the game, mistakes dotted, click to jump. */
function graphSvg(wp: number[], plies: Ply[]): string {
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

function summary(game: Game, plies: Ply[], name: string): string {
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

const SHORTCUTS = '<dl class="keys-list"><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Previous / next move</dd><dt><kbd>Home</kbd> <kbd>End</kbd></dt><dd>Start / end of the game</dd><dt><kbd>F</kbd></dt><dd>Flip the board</dd><dt><kbd>?</kbd></dt><dd>Show these keys</dd></dl>';

export async function renderViewer(ctx: TrainCtx, game: Game, startPly: number | null, back: () => void): Promise<void> {
  leaveViewer();
  const token = claimView(ctx);
  const [review, book] = await Promise.all([storedReview(ctx.site, ctx.name, game), loadBook()]);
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
      <h1 class="vw-title"><span class="res res-${game.outcome}">${resultWord}</span> vs ${esc(game.opp)} <span class="mut">(${int(game.oppRating)})</span></h1>
      <p class="small mut">${esc(game.opening)} · ${esc(game.timeClass)} ${esc(game.control)} · you were ${game.color} · ${esc(date)} · <a href="${esc(game.url)}" target="_blank" rel="noopener">Open on ${game.source === 'lichess' ? 'Lichess' : 'chess.com'}</a></p>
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
          <button type="button" class="ghost" id="vw-flip" aria-label="Flip the board">${icon('flip')}</button>
          <button type="button" class="ghost" id="vw-keys" aria-label="Keyboard shortcuts" aria-expanded="false">?</button>
          <button type="button" class="ghost" id="vw-set" aria-label="Board settings" aria-expanded="false">${GEAR_ICON}</button>
        </div>
        <div id="vw-keys-box" class="keys-box" hidden>${SHORTCUTS}</div>
        <form id="vw-set-box" class="keys-box settings" hidden onsubmit="return false">${settingsPanel()}</form>
      </div>
      <aside class="vw-side">
        ${review ? `<div id="vw-coach-slot">${coachBar(moments, filter, learnable.length)}</div>` : ''}
        <div class="vw-now" id="vw-now" aria-live="polite"></div>
        ${review ? '' : `<div class="vw-unreviewed">
          <p><strong>This game hasn’t been checked by Stockfish yet.</strong> You can step through it now, or review it: move grades, accuracy, key moments and the engine’s better moves, in about ${Math.max(5, Math.round(plies.length / 8))} seconds.</p>
          <button type="button" id="vw-review">Review this game</button>
          <div id="vw-review-p" class="progress" hidden><div class="track"><i style="width:2%"></i></div></div></div>`}
        ${review ? `<details class="vw-acc-box"${window.matchMedia('(max-width: 960px)').matches ? '' : ' open'}><summary>Accuracy and move grades</summary>${summary(game, plies, ctx.name)}</details>${graphSvg(wp, plies)}` : ''}
        ${timesChart(plies)}
        ${moveList(plies)}
      </aside>
    </div>
  </div></section>`;

  const boardEl = ctx.root.querySelector('#vw-board') as HTMLElement;
  const board = createBoard(boardEl, START, game.color);
  board.disable();
  let cur = Math.min(plies.length - 1, Math.max(-1, startPly ?? -1));

  const show = async (i: number, animate: boolean) => {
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
    if (p?.grade && BAD.has(p.grade) && p.row?.bestFrom && p.row.bestTo) board.arrow(p.row.bestFrom, p.row.bestTo, 'good');
    ctx.root.querySelectorAll('.mv-b').forEach((b) => b.classList.toggle('on', Number((b as HTMLElement).dataset.ply) === cur));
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
    el.innerHTML = `${km ? `<p class="km-why">${esc(momentLabel(km))}</p>` : ''}<p class="now-head">${chip(p.grade)} <strong>${who}: <span class="mono">${num} ${esc(p.san)}</span></strong> <span class="mut">${esc(info.name.toLowerCase())}.</span>${better}</p>
      <p class="small mut">Evaluation ${evalText(p.ply % 2 === 0 ? r.cpBefore : -r.cpBefore)} → ${evalText(p.ply % 2 === 0 ? r.cpAfter : -r.cpAfter)} (White’s view)${took ? ` · ${took}` : ''}${r.clock !== null ? ` · ${esc(clockText(r.clock))} left` : ''}</p>
      ${ideas}
      ${noteHtml}
      ${r.pv.length && BAD.has(p.grade) ? `<p class="small">Engine line: <span class="mono">${esc(r.pv.slice(0, 6).join(' '))}</span></p>` : ''}
      ${mine && BAD.has(p.grade) && r.bestFrom ? '<button type="button" id="vw-retry">Retry this move</button>' : ''}`;
    el.querySelector('#vw-retry')?.addEventListener('click', () => void retry(p));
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
  ctx.root.querySelectorAll<HTMLButtonElement>('.mv-b').forEach((b) => b.addEventListener('click', () => void show(Number(b.dataset.ply), false)));
  ctx.root.querySelector('.vw-tchart')?.addEventListener('click', (e) => {
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    void show(Math.floor(((e as MouseEvent).clientX - rect.left) / rect.width * plies.length), false);
  });
  ctx.root.querySelector('.vw-graph')?.addEventListener('click', (e) => {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    void show(Math.round(((e as MouseEvent).clientX - rect.left) / rect.width * plies.length) - 1, false);
  });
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
    const map: Record<string, () => void> = {
      ArrowLeft: () => go('prev'), ArrowRight: () => go('next'), Home: () => go('first'), End: () => go('last'),
      f: () => void flip(), F: () => void flip(), '?': toggleKeys,
    };
    const fn = map[e.key];
    if (fn) { e.preventDefault(); fn(); }
  };
  document.addEventListener('keydown', onKey);
  live = { board, off: () => document.removeEventListener('keydown', onKey) };
  bindCoach();
  await show(cur, false);
}

function icon(kind: 'first' | 'prev' | 'next' | 'last' | 'flip'): string {
  const d: Record<typeof kind, string> = {
    first: 'M6 5v14M18 6l-8 6 8 6z',
    prev: 'M16 6l-8 6 8 6z',
    next: 'M8 6l8 6-8 6z',
    last: 'M18 5v14M6 6l8 6-8 6z',
    flip: 'M7 4v13M7 4L4 7M7 4l3 3M17 20V7M17 20l-3-3M17 20l3-3',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d[kind]}"/></svg>`;
}

/** Keep the current move visible inside the move list without scrolling the page. */
function scrollMoveIntoList(btn: Element | null): void {
  const list = btn?.closest('.vw-moves') as HTMLElement | null;
  if (!btn || !list) return;
  const b = (btn as HTMLElement).getBoundingClientRect(), l = list.getBoundingClientRect();
  if (b.top < l.top) list.scrollTop -= l.top - b.top + 8;
  else if (b.bottom > l.bottom) list.scrollTop += b.bottom - l.bottom + 8;
}
