/** Train tab: today's session, the blocks behind it, lessons and progress. Drill mechanics live in drills.ts. */
import { Chess } from 'chess.js';
import type { Game, Source } from '../types';
import type { History } from '../stats/history';
import { clockCurve, clockRuleKept } from '../stats/clock';
import type { Review } from '../pipeline';
import type { Analyzer } from '../engine/uci';
import { esc } from '../report/format';
import { boardHtml } from '../report/board';
import { pickHabits } from '../report/habits';
import { buildMistakeDeck } from './deck';
import { addToday, applyEarnBack, dueCards, earnBackOffer, loadTrain, saveTrain, streakInfo, todaysCards, todayDone, todayKey, weakThemes, DAILY_GOAL, type TrainState } from './state';
import { play as playSound } from './sound';
import { loadThemePool, loadOpeningPuzzles, pickPuzzles, puzzleSide, type Puzzle } from './puzzles';
import { renderOpenings, renderOpeningStudy, openingTagForFamily } from './openings-view';
import { runPlayout, ENDGAMES } from './play';
import { playStrengthElo } from './conversion';
import { runCards, runPuzzles, setFocus, claimView, alive, THEME_LABEL } from './drills';
import { lessonsFor, LESSONS, type Lesson } from './lessons';
import type { TrainRoute } from '../report/actions';
import { mergeSnapshot, snapshot } from './progress';
import { deckBuiltFor, deckForTc, type TrainCard } from './cards';
import { getItem, setItem } from '../store';
import { pickPauseSession, scorePause } from './pause';
import { coachNoticed } from './coach';
import { runPause } from './pause-view';
import { fastFor } from '../stats/think';
import { isClockTimed } from '../report/timecontrol';
import { track } from '../observe';

export { THEME_LABEL };

export interface TrainCtx {
  site: Source;
  name: string;
  h: History;
  review: Review | null;
  games: Game[];
  engine: () => Analyzer;
  root: HTMLElement;
  isCurrent: () => boolean;
  /** opponents with an official fair-play verdict (lowercase names); the Games list marks them */
  flagged?: () => ReadonlySet<string>;
}

/** Tagger themes that have no puzzle shard of their own. */
const PUZZLE_THEME: Record<string, string> = { mate: 'mateIn2', punish: 'hangingPiece' };
const HABIT_THEMES: Record<string, string[]> = {
  hanging: ['hangingPiece', 'discoveredAttack'], punish: ['hangingPiece', 'fork'], conversion: ['crushing', 'rookEndgame'],
  endgame: ['pawnEndgame', 'rookEndgame'], clock: ['mateIn1', 'hangingPiece'], think: ['defensiveMove', 'intermezzo'],
};
const PUZZLES_PER_SESSION = 10;
const CARDS_PER_SESSION = 8;
const DAILY = { cards: 6, puzzles: 6 };
const SPEED = { puzzles: 10, seconds: 15, below: 300 };
const PAUSE_PER_SESSION = 8;

/** The cards of the time control Train is showing (puzzle and opening cards always). */
function tcDeck(ctx: TrainCtx, state: TrainState): TrainCard[] {
  return deckForTc(state.deck, ctx.h.mainTimeClass, ctx.games);
}

export function mainRating(h: History): number {
  const r = h.monthly.map((m) => m.ratings[h.mainTimeClass]).filter((x): x is number => !!x);
  return r.at(-1) ?? 1200;
}

function puzzleWeights(state: TrainState, ctx: TrainCtx) {
  const fromDeck = weakThemes(tcDeck(ctx, state)).map((w) => ({ theme: PUZZLE_THEME[w.theme] ?? w.theme, weight: w.weight }));
  const merged = new Map<string, number>();
  for (const w of fromDeck) merged.set(w.theme, (merged.get(w.theme) ?? 0) + w.weight);
  if (merged.size >= 2) return [...merged].map(([theme, weight]) => ({ theme, weight })).sort((a, b) => b.weight - a.weight).slice(0, 4);
  const habits = pickHabits(ctx.h, ctx.review?.patterns ?? null, 3, ctx.review?.think ?? null);
  const themes = [...new Set(habits.flatMap((x) => HABIT_THEMES[x.id] ?? []))];
  return (themes.length ? themes : ['hangingPiece', 'fork', 'mateIn2']).map((theme, i) => ({ theme, weight: 3 - Math.min(i, 2) }));
}

const back = (ctx: TrainCtx) => () => void renderTrain(ctx);

// the old blunder-check gate's setting; the coach replaced it
try { localStorage.removeItem('cc:cct'); } catch { /* storage unavailable */ }

// ---------------------------------------------------------------- home

/** Train home; with a route (a habit's deep link from the report), the matching drill opens straight away. */
export async function renderTrain(ctx: TrainCtx, route: TrainRoute | null = null): Promise<void> {
  const rating = mainRating(ctx.h);
  const state = await loadTrain(ctx.site, ctx.name, rating);
  if (!ctx.isCurrent()) return;
  const token = claimView(ctx);
  setFocus(ctx, false);
  window.scrollTo({ top: 0 });
  await recordProgress(ctx, state);
  if (!alive(ctx, token)) return;
  const deck = tcDeck(ctx, state);
  const allDue = dueCards(deck);
  const { today: due, waiting } = todaysCards(allDue);
  const elsewhere = state.deck.length - deck.length;
  const weights = puzzleWeights(state, ctx);
  const { n: days, frozen } = streakInfo(state.days);
  const deckReady = deck.some((c) => c.kind === 'mistake' || c.kind === 'punish');
  const canBuild = !!ctx.review?.candidates?.length;
  const convs = ctx.review?.conversions ?? [];
  const convDone = convs.filter((c) => state.playouts[c.gameId]?.won).length;
  const habits = pickHabits(ctx.h, ctx.review?.patterns ?? null, 3, ctx.review?.think ?? null);
  const lessons = lessonsFor(habits.map((x) => x.id), weakThemes(deck).map((w) => w.theme));
  const trainedToday = state.days.includes(todayKey());

  ctx.root.innerHTML = `
  <section class="band"><div class="wrap">
    <div class="train-head">
      <div>
        <h1>${trainedToday ? 'Nice work today.' : 'Today’s training'}</h1>
        <p class="lead">${trainedToday ? 'Come back tomorrow: the cards you missed will be due again.' : 'About 15 minutes: your own mistakes first, then puzzles on the patterns behind them.'}</p>
        <div class="row"><button type="button" id="start-daily" ${deckReady || !canBuild ? '' : 'disabled'}>${trainedToday ? 'Do another session' : 'Start today’s session'}</button></div>
      </div>
      <div class="momentum">
        <div class="streak" aria-label="Training streak: ${days} day${days === 1 ? '' : 's'}">${FLAME}<b>${days}</b><span>${days ? `day${days === 1 ? '' : 's'} in a row${frozen.length ? ' · freeze used' : ''}` : 'start your streak'}</span></div>
        <div class="streak goal" aria-label="Today: ${todayDone(state.today)} of ${DAILY_GOAL} positions">${goalRing(todayDone(state.today))}<b>${Math.min(todayDone(state.today), DAILY_GOAL)}/${DAILY_GOAL}</b><span>${todayDone(state.today) >= DAILY_GOAL ? 'goal reached' : 'today’s goal'}</span></div>
      </div>
    </div>

    ${earnBackNote(state)}
    ${pauseBlock(ctx, state)}

    <h2 class="group">Fix your mistakes</h2>
    <div class="session">
      <article class="block">
        <h3>Your mistakes</h3>
        <p>${deckReady
          ? `${due.length} card${due.length === 1 ? '' : 's'} due today${waiting ? ` (${waiting} more spread over the next days)` : ''} · ${deck.length} in your ${esc(ctx.h.mainTimeClass)} deck${elsewhere ? ` (${elsewhere} more in your other time controls)` : ''}. Positions from your games where you went wrong, re-checked by the engine.`
          : canBuild ? 'Building your deck from the mistakes in your last 50 games…' : 'Your deck appears when the deep review on the Report tab finishes.'}</p>
        <div id="deck-progress" class="progress" ${deckReady || !canBuild ? 'hidden' : ''}><div class="track"><i style="width:2%"></i></div><p class="small mut">Checking positions with Stockfish…</p></div>
        <div class="row"><button type="button" class="ghost" id="start-cards" ${due.length ? '' : 'disabled'}>${due.length ? `Review ${Math.min(due.length, CARDS_PER_SESSION)} cards` : deckReady ? 'All caught up' : 'Not ready yet'}</button></div>
      </article>
      <article class="block">
        <h3>Puzzles for you</h3>
        <p>Matched to the patterns behind your mistakes:</p>
        <ul class="chips">${weights.map((w) => `<li>${esc(THEME_LABEL[w.theme] ?? w.theme)}</li>`).join('')}</ul>
        <p class="small mut">Puzzle rating ${state.puzzles.rating} · ${state.puzzles.solved} solved · ${state.puzzles.failed} missed</p>
        <div class="row"><button type="button" class="ghost" id="start-puzzles">Solve ${PUZZLES_PER_SESSION} puzzles</button></div>
      </article>
      <article class="block">
        <h3>Speed round</h3>
        <p>${SPEED.puzzles} easier puzzles, ${SPEED.seconds} seconds each. Trains instant pattern spotting, so moves made with a low clock stay safe.</p>
        <div class="row"><button type="button" class="ghost" id="start-speed">Start speed round</button></div>
      </article>
    </div>

    <h2 class="group">Build skills</h2>
    <div class="session">
      <article class="block">
        <h3>Your openings</h3>
        <p>Your repertoire from your own games: where results drop, and whether your usual moves hold up. Drill the fixes.</p>
        <div class="row"><button type="button" class="ghost" id="open-openings">Open my repertoire</button></div>
      </article>
      ${convs.length ? `<article class="block">
        <h3>Convert won positions</h3>
        <p>${convs.length} game${convs.length === 1 ? '' : 's'} where you were +3 or better and didn’t win. Replay from the moment it slipped, against Stockfish.</p>
        <p class="small mut">${convDone} of ${convs.length} converted so far</p>
        <div class="row"><button type="button" class="ghost" id="start-conv">Play position ${Math.min(convDone + 1, convs.length)}</button></div>
      </article>` : ''}
      <article class="block">
        <h3>Endgame essentials</h3>
        <p>Four winning endgames to convert against Stockfish, checked with the 7-piece tablebase.</p>
        <div class="eg-list">${ENDGAMES.map((e) => {
          const r = state.playouts[`eg:${e.id}`];
          return `<button type="button" class="ghost eg" data-eg="${e.id}"><span>${esc(e.title)}</span><span class="small ${r?.won ? 'ok-t' : 'mut'}">${r?.won ? 'Done' : r?.tries ? `${r.tries} tr${r.tries === 1 ? 'y' : 'ies'}` : 'Not tried'}</span></button>`;
        }).join('')}</div>
      </article>
    </div>
    ${convs.length ? '' : `<p class="small mut group-note"><strong>Convert won positions:</strong> ${ctx.review ? 'none to replay. No game in your last 50 slipped from +3 or better.' : 'appears when the deep review finishes.'}</p>`}

    <h2 class="group">Learn</h2>
    <div class="lessons">${lessons.map((l, i) => `<button type="button" class="lesson ${i < 2 ? 'top' : ''}" data-lesson="${l.id}">
      <span class="small mut">${i < 2 ? 'Recommended for you · ' : ''}${l.minutes} min</span><strong>${esc(l.title)}</strong><span class="small">${esc(l.rule)}</span></button>`).join('')}</div>

    <h2 class="group">Progress</h2>
    ${progressHtml(ctx, state)}

  </div></section>`;

  const on = (sel: string, fn: () => void) => ctx.root.querySelector(sel)?.addEventListener('click', fn);
  on('#start-daily', () => void daily(ctx, state, weights));
  on('#start-cards', () => void cardsSession(ctx, state, dueCards(deck).slice(0, CARDS_PER_SESSION)));
  on('#start-puzzles', () => void puzzleSession(ctx, state, weights, PUZZLES_PER_SESSION));
  on('#start-speed', () => void speedRound(ctx, state, weights));
  on('#start-pause', () => void pauseSession(ctx, state));
  const startConv = () => {
    const c = convs.find((x) => !state.playouts[x.gameId]?.won) ?? convs[0];
    void playout(ctx, state, c.gameId, {
      fen: c.fen, color: c.color, elo: playStrengthElo(rating), link: c.url, goal: 'convert',
      title: `Won position from move ${c.moveNo}`,
      intro: `You were ${(c.cp / 100).toFixed(1)} up here and didn’t win. Convert it: trade pieces, keep your king safe, push passed pawns.`,
    });
  };
  const startEndgame = (e: (typeof ENDGAMES)[number]) =>
    void playout(ctx, state, `eg:${e.id}`, { fen: e.fen, color: 'white', elo: 2000, title: e.title, intro: e.intro, goal: e.goal });
  const openRepertoire = () => void renderOpenings(ctx, back(ctx), (tag, name, color) => void openingPuzzles(ctx, state, tag, name, color));
  on('#open-openings', openRepertoire);
  on('#start-conv', startConv);
  ctx.root.querySelectorAll<HTMLButtonElement>('[data-eg]').forEach((b) => b.addEventListener('click', () => {
    startEndgame(ENDGAMES.find((x) => x.id === b.dataset.eg)!);
  }));
  ctx.root.querySelectorAll<HTMLButtonElement>('[data-lesson]').forEach((b) => b.addEventListener('click', () => {
    const l = lessons.find((x) => x.id === b.dataset.lesson)!;
    renderLesson(ctx, state, l);
  }));

  // A deep link from the report. Anything that can't start (no due cards, no data yet) leaves Home on screen.
  if (route) {
    switch (route.kind) {
      case 'daily': if (deckReady || !canBuild) void daily(ctx, state, weights); break;
      case 'speed': void speedRound(ctx, state, weights); break;
      case 'pause': void pauseSession(ctx, state); break;
      case 'cards': if (due.length) void cardsSession(ctx, state, due.slice(0, CARDS_PER_SESSION)); break;
      case 'puzzles': void puzzleSession(ctx, state, weights, PUZZLES_PER_SESSION); break;
      case 'openings': openRepertoire(); break;
      case 'conversion': if (convs.length) startConv(); break;
      case 'endgame': startEndgame(ENDGAMES.find((e) => !state.playouts[`eg:${e.id}`]?.won) ?? ENDGAMES[0]); break;
      case 'lesson': { const l = LESSONS.find((x) => x.id === route.id); if (l) renderLesson(ctx, state, l); break; }
      case 'learn':
        void renderOpeningStudy(ctx, route.family, route.color, {
          back: back(ctx), repertoire: openRepertoire,
          onPuzzles: (tag, name, color) => void openingPuzzles(ctx, state, tag, name, color),
        });
        break;
      case 'opening': {
        const tag = await openingTagForFamily(route.family);
        if (!alive(ctx, token)) return;
        if (tag) void openingPuzzles(ctx, state, tag, route.family, route.color);
        else openRepertoire();
        break;
      }
    }
  }

  if (!deckReady && canBuild) await buildDeck(ctx, token);
}

/** One deck build per player and time control at a time, shared by the background start (after the review) and the Train tab. */
const deckJobs = new Map<string, { done: Promise<void>; listeners: Set<(d: number, t: number) => void> }>();
const deckJobKey = (site: Source, name: string, timeClass: string) => `${site}:${name.toLowerCase()}:${timeClass}`;

/**
 * Turn one time control's review into mistake cards, once. Built already if this browser says so, or if any of
 * its candidates is a card (decks made before reviews were split by time control).
 */
export function ensureDeck(site: Source, name: string, review: Review, engine: () => Analyzer, rating: number, timeClass: string): Promise<void> {
  const key = deckJobKey(site, name, timeClass);
  const running = deckJobs.get(key);
  if (running) return running.done;
  const listeners = new Set<(d: number, t: number) => void>();
  const marker = `${site}:${name.toLowerCase()}:deck:${timeClass}`;
  const done = (async () => {
    const state = await loadTrain(site, name, rating); // the shared live object
    if (!review.candidates?.length || (await getItem<boolean>(marker)) || deckBuiltFor(state.deck, review.candidates)) return;
    const eng = engine();
    const deck = await buildMistakeDeck(review.candidates, state.deck, eng, {
      onProgress: (d, t) => listeners.forEach((f) => f(d, t)),
      isCancelled: () => (eng as { stopped?: boolean }).stopped === true,
      timeClass,
    });
    const have = new Set(state.deck.map((c) => c.id));
    state.deck.push(...deck.filter((c) => !have.has(c.id)));
    await saveTrain(site, name, state);
    await setItem(marker, true);
  })().finally(() => deckJobs.delete(key));
  deckJobs.set(key, { done, listeners });
  return done;
}

async function buildDeck(ctx: TrainCtx, token: number) {
  const el = ctx.root.querySelector('#deck-progress');
  const job = ensureDeck(ctx.site, ctx.name, ctx.review!, ctx.engine, mainRating(ctx.h), ctx.h.mainTimeClass);
  const listener = (done: number, total: number) => {
    const bar = el?.querySelector('i') as HTMLElement | null;
    const p = el?.querySelector('p');
    if (bar) bar.style.width = `${Math.max(2, (done / Math.max(1, total)) * 100)}%`;
    if (p) p.textContent = `Checking position ${done} of ${total} with a deeper search. Only mistakes that hold up become cards.`;
  };
  deckJobs.get(deckJobKey(ctx.site, ctx.name, ctx.h.mainTimeClass))?.listeners.add(listener);
  try {
    await job;
  } catch (e) {
    console.error('Building the mistake deck failed', e);
    if (el && alive(ctx, token)) el.innerHTML = '<p class="err">Couldn’t build the deck in this browser. Try reloading the page.</p>';
    return;
  }
  // only refresh Home if the player is still looking at it (not mid-drill)
  if (alive(ctx, token)) await renderTrain(ctx);
}

// ---------------------------------------------------------------- sessions

interface Score { right: number; total: number }

/** Session summary: the score as a ring, the streak, today's goal. Sounds a short chime once. */
async function finish(ctx: TrainCtx, state: TrainState, title: string, lines: string[], score?: Score) {
  track('session_completed');
  if (!state.days.includes(todayKey())) state.days.push(todayKey());
  if (score) state.today = addToday(state.today, score.total);
  const before = state.days.length;
  state.days = [...applyEarnBack(state.days, todayDone(state.today), new Date(), state.earnedBack)];
  const wonBack = state.days.length > before;
  if (wonBack) state.earnedBack = todayKey();
  await saveTrain(ctx.site, ctx.name, state);
  if (!ctx.isCurrent()) return;
  claimView(ctx);
  setFocus(ctx, false);
  const days = streakInfo(state.days).n;
  const done = todayDone(state.today);
  ctx.root.innerHTML = `<section class="band"><div class="wrap narrow done">
    <div class="done-top">
      ${score && score.total ? scoreRing(score.right, score.total) : ''}
      <div><h1>${esc(title)}</h1>${lines.map((l) => `<p class="lead">${esc(l)}</p>`).join('')}${wonBack ? `<p class="lead earned">You won your streak back: ${days} days in a row.</p>` : ''}</div>
    </div>
    <div class="done-stats">
      <div class="done-stat">${FLAME}<b>${days}</b><span>${days === 1 ? 'day' : 'days'} in a row</span></div>
      <div class="done-stat">${goalRing(done)}<b>${Math.min(done, DAILY_GOAL)}/${DAILY_GOAL}</b><span>${done >= DAILY_GOAL ? 'today’s goal reached' : 'positions toward today’s goal'}</span></div>
    </div>
    <div class="row"><button type="button" id="back-train">Back to training</button></div></div></section>`;
  ctx.root.querySelector('#back-train')?.addEventListener('click', back(ctx));
  playSound('complete');
  void refreshDueBadge(ctx.site, ctx.name, state);
}

/** A broken streak that a double goal today wins back; quiet, in words, never a modal. */
export function earnBackNote(state: TrainState): string {
  const offer = earnBackOffer(state.days);
  if (!offer || state.earnedBack === todayKey()) return '';
  const done = todayDone(state.today);
  const when = new Date(`${offer.missed}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  return `<p class="earn-back" role="status"><strong>Win your streak back.</strong> You missed ${esc(when)}. Do ${DAILY_GOAL * 2} positions today (double the goal) and it counts again: a ${offer.restores}-day streak. <span class="mut">${Math.min(done, DAILY_GOAL * 2)} of ${DAILY_GOAL * 2} so far.</span></p>`;
}

export const FLAME = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.4-5.2.3 1.6 1 2.6 2 3.2C11 8 11.5 5 12 2z" fill="currentColor"/></svg>';

/** The session score as a ring: green arc for the share right, the fraction in the middle. */
function scoreRing(right: number, total: number): string {
  const r = 42, c = 2 * Math.PI * r, f = total ? right / total : 0;
  return `<svg class="score-ring" viewBox="0 0 100 100" role="img" aria-label="${right} of ${total} right">
    <circle cx="50" cy="50" r="${r}" class="ring-bg"/>
    ${right ? `<circle cx="50" cy="50" r="${r}" class="ring-fg" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/>` : ''}
    <text x="50" y="57" text-anchor="middle" class="ring-t">${right}/${total}</text></svg>`;
}

/** Small ring for today's goal. */
export function goalRing(done: number): string {
  const r = 9, c = 2 * Math.PI * r, f = Math.min(1, done / DAILY_GOAL);
  return `<svg class="goal-ring${done >= DAILY_GOAL ? ' done' : ''}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${r}" class="ring-bg"/>
    ${done ? `<circle cx="12" cy="12" r="${r}" class="ring-fg" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 12 12)"/>` : ''}</svg>`;
}

/** The number of cards due, on the Train tab, wherever the header is. */
export async function refreshDueBadge(site: Source, name: string, known?: TrainState): Promise<void> {
  const state = known ?? await loadTrain(site, name, 1200);
  const n = todaysCards(dueCards(state.deck)).today.length;
  document.querySelectorAll<HTMLElement>('.tab-due').forEach((b) => {
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = n === 0;
    b.setAttribute('aria-label', `${n} card${n === 1 ? '' : 's'} due`);
  });
}

function countAnswers(state: TrainState, right: number, total: number) {
  state.answers = { right: state.answers.right + right, total: state.answers.total + total };
}

async function cardsSession(ctx: TrainCtx, state: TrainState, cards: TrainCard[]) {
  if (!cards.length) return;
  const r = await runCards(ctx, state, cards, back(ctx));
  if (!r) return;
  countAnswers(state, r.right, r.total);
  await finish(ctx, state, 'Session done.', [`You solved ${r.right} of ${r.total}. Missed cards come back tomorrow; solved ones in a few days.`], { right: r.right, total: r.total });
}

async function loadPuzzles(ctx: TrainCtx, state: TrainState, weights: { theme: string; weight: number }[], n: number, rating = state.puzzles.rating): Promise<Puzzle[]> {
  claimView(ctx);
  setFocus(ctx, false);
  ctx.root.innerHTML = `<section class="band"><div class="wrap narrow"><p class="mut">Loading puzzles…</p></div></section>`;
  const pool = await loadThemePool(weights.map((w) => w.theme), rating);
  return pickPuzzles(pool, weights, rating, n, new Set(state.puzzles.seen));
}

function noPuzzles(ctx: TrainCtx) {
  claimView(ctx);
  ctx.root.innerHTML = `<section class="band"><div class="wrap narrow"><p class="err">No puzzles available for these themes yet.</p><div class="row"><button type="button" id="back-train">Back to training</button></div></div></section>`;
  ctx.root.querySelector('#back-train')?.addEventListener('click', back(ctx));
}

async function puzzleSession(ctx: TrainCtx, state: TrainState, weights: { theme: string; weight: number }[], n: number) {
  const puzzles = await loadPuzzles(ctx, state, weights, n);
  if (!ctx.isCurrent()) return;
  if (!puzzles.length) return noPuzzles(ctx);
  const r = await runPuzzles(ctx, state, puzzles, back(ctx), undefined, weights.map((w) => w.theme));
  if (!r) return;
  const noticed = coachNoticed(r.missedThemes, (t) => THEME_LABEL[t] ?? t);
  await finish(ctx, state, 'Session done.', [`${r.solved} of ${r.total} solved. Puzzle rating ${state.puzzles.rating} (${r.ratingDiff >= 0 ? '+' : ''}${r.ratingDiff}).`, ...(noticed ? [noticed] : [])], { right: r.solved, total: r.total });
}

async function speedRound(ctx: TrainCtx, state: TrainState, weights: { theme: string; weight: number }[]) {
  const easy = Math.max(400, state.puzzles.rating - SPEED.below);
  const puzzles = await loadPuzzles(ctx, state, weights, SPEED.puzzles, easy);
  if (!ctx.isCurrent()) return;
  if (!puzzles.length) return noPuzzles(ctx);
  const r = await runPuzzles(ctx, state, puzzles, back(ctx), SPEED.seconds, weights.map((w) => w.theme));
  if (!r) return;
  await finish(ctx, state, 'Speed round done.', [
    `${r.solved} of ${r.total} within ${SPEED.seconds} seconds.`,
    r.solved >= r.total * 0.8 ? 'Fast and accurate. Next time it will feel easy at a lower clock too.' : 'The ones you missed are the patterns to practice until they’re instant.',
  ], { right: r.solved, total: r.total });
}

async function openingPuzzles(ctx: TrainCtx, state: TrainState, tag: string, name: string, color: 'white' | 'black') {
  claimView(ctx);
  ctx.root.innerHTML = `<section class="band"><div class="wrap narrow"><p class="mut">Loading puzzles from the ${esc(name)}…</p></div></section>`;
  const loaded = await loadOpeningPuzzles(tag);
  // positions from the player's side of this opening; both sides only if there aren't enough
  const mine = loaded.filter((p) => puzzleSide(p.fen) === color);
  const all = mine.length >= PUZZLES_PER_SESSION ? mine : loaded;
  const puzzles = pickPuzzles({ [tag]: all }, [{ theme: tag, weight: 1 }], state.puzzles.rating, PUZZLES_PER_SESSION, new Set(state.puzzles.seen));
  if (!ctx.isCurrent()) return;
  if (!puzzles.length) return noPuzzles(ctx);
  const r = await runPuzzles(ctx, state, puzzles, back(ctx));
  if (!r) return;
  await finish(ctx, state, 'Session done.', [`${r.solved} of ${r.total} solved from positions in the ${name}.`], { right: r.solved, total: r.total });
}

/** Today's session: due cards, then puzzles on the same themes. */
async function daily(ctx: TrainCtx, state: TrainState, weights: { theme: string; weight: number }[]) {
  track('train_started', { kind: 'daily' });
  const cards = dueCards(tcDeck(ctx, state)).slice(0, DAILY.cards);
  const lines: string[] = [];
  const score = { right: 0, total: 0 };
  if (cards.length) {
    const r = await runCards(ctx, state, cards, back(ctx));
    if (!r) return;
    countAnswers(state, r.right, r.total);
    score.right += r.right; score.total += r.total;
    lines.push(`Your mistakes: ${r.right} of ${r.total} right.`);
  }
  const puzzles = await loadPuzzles(ctx, state, weights, DAILY.puzzles);
  if (!ctx.isCurrent()) return;
  if (puzzles.length) {
    const r = await runPuzzles(ctx, state, puzzles, back(ctx), undefined, weights.map((w) => w.theme));
    if (!r) return;
    score.right += r.solved; score.total += r.total;
    lines.push(`Puzzles: ${r.solved} of ${r.total} solved, rating ${state.puzzles.rating} (${r.ratingDiff >= 0 ? '+' : ''}${r.ratingDiff}).`);
    const noticed = coachNoticed(r.missedThemes, (t) => THEME_LABEL[t] ?? t);
    if (noticed) lines.push(noticed);
  }
  const convs = ctx.review?.conversions ?? [];
  if (convs.some((c) => !state.playouts[c.gameId]?.won)) lines.push('Bonus if you have five minutes: convert one of your won positions.');
  await finish(ctx, state, 'Today’s session done.', lines.length ? lines : ['Nothing was due. Try a speed round or an endgame.'], score);
}

async function playout(ctx: TrainCtx, state: TrainState, id: string, p: Parameters<typeof runPlayout>[1]) {
  const won = await runPlayout(ctx, p, back(ctx));
  if (won === null) return;
  const r = state.playouts[id] ?? { tries: 0, won: 0 };
  state.playouts[id] = { tries: r.tries + 1, won: r.won + (won ? 1 : 0) };
  if (!state.days.includes(todayKey())) state.days.push(todayKey());
  await saveTrain(ctx.site, ctx.name, state);
}

// ---------------------------------------------------------------- clock sense

function pauseBlock(ctx: TrainCtx, state: TrainState): string {
  const pool = ctx.review?.pause ?? [];
  const last = state.pause.scores.at(-1);
  const best = state.pause.scores.reduce((m, s) => Math.max(m, s.pct), 0);
  return `<article class="block feature">
    <div class="feature-text">
      <p class="eyebrow">Clock Sense · only here</p>
      <h3>Pause or play?</h3>
      <p>Positions from your own games. Some needed a real think, some were routine. Nobody tells you which: play the routine ones fast and find the move that holds in the critical ones, against the clock you had.</p>
      ${last ? `<p class="small mut">Last score ${last.pct}% · best ${best}% · ${state.pause.scores.length} session${state.pause.scores.length === 1 ? '' : 's'}</p>` : ''}
    </div>
    <div class="row">${!isClockTimed(ctx.h.mainTimeClass)
      ? '<button type="button" class="ghost" disabled>Not for daily games</button><span class="small mut">Their clocks count days between moves, not thinking. Pick a timed control above.</span>'
      : pool.length >= 4
      ? `<button type="button" class="ghost" id="start-pause">Play ${Math.min(PAUSE_PER_SESSION, pool.length)} positions</button>`
      : `<button type="button" class="ghost" disabled>${ctx.review ? 'Not enough timed games' : 'Ready after the deep review'}</button>`}</div>
  </article>`;
}

async function pauseSession(ctx: TrainCtx, state: TrainState) {
  const pool = ctx.review?.pause ?? [];
  const picks = pickPauseSession(pool, new Set(state.pause.seen), PAUSE_PER_SESSION);
  if (!picks.length) return;
  const fast = fastFor(ctx.h.mainTimeClass);
  const results = await runPause(ctx, picks, fast, back(ctx));
  if (!results) return;
  if (!results.length) return finish(ctx, state, 'Nothing scored', ['The engine couldn’t check your answers this time. Try again in a moment.']);
  const { pct } = scorePause(results, fast);
  state.pause = {
    seen: [...new Set([...state.pause.seen, ...picks.map((p) => p.id)])].slice(-200),
    scores: [...state.pause.scores, { day: todayKey(), pct }],
  };
  const crit = results.filter((r) => r.kind === 'critical');
  const rout = results.filter((r) => r.kind === 'routine');
  const slow = rout.filter((r) => r.correct && r.secs > Math.max(3, fast)).length;
  await finish(ctx, state, `Clock Sense ${pct}%`, [
    `Critical moments: you held ${crit.filter((r) => r.correct).length} of ${crit.length}.`,
    `Routine moves: ${rout.filter((r) => r.correct).length - slow} of ${rout.length} played well and fast${slow ? `, ${slow} sound but slow` : ''}.`,
    crit.some((r) => !r.correct) ? 'The critical ones you missed are the moves that decide your games. Next time you see a capture, check or threat on the board, stop and look for their best reply.' : 'You slowed down where it mattered. That habit wins games.',
  ], { right: results.filter((r) => r.correct).length, total: results.length });
}

// ---------------------------------------------------------------- lessons

function renderLesson(ctx: TrainCtx, state: TrainState, l: Lesson) {
  claimView(ctx);
  setFocus(ctx, false);
  window.scrollTo({ top: 0 });
  const example = tcDeck(ctx, state).find((c) => (c.kind === 'mistake' || c.kind === 'punish') && c.themes.some((t) => l.themes.includes(t)));
  let exampleHtml = '';
  if (example?.played) {
    try {
      const m = new Chess(example.fen).move(example.played.san);
      const best = example.solution[0];
      exampleHtml = `<figure class="lesson-example">
        ${boardHtml(example.fen, example.orientation, { played: [m.from, m.to], best: [best.slice(0, 2), best.slice(2, 4)] }, 'A position from your games')}
        <figcaption class="small"><span class="legend"><i class="lg-bad"></i>Your move <i class="lg-good"></i>Better move · you were ${example.orientation}</span><strong>From your games:</strong> ${esc(example.played.explanation)} ${example.gameUrl ? `<a href="${esc(example.gameUrl)}" target="_blank" rel="noopener">Open the game</a>` : ''}</figcaption></figure>`;
    } catch (e) {
      console.warn('Lesson example could not be drawn', e);
    }
  }
  const theme = PUZZLE_THEME[l.themes[0]] ?? l.themes[0];
  ctx.root.innerHTML = `<section class="band"><div class="wrap lesson-page">
    <div class="drill-top"><span class="mut small">Lesson · ${l.minutes} min</span><button type="button" class="ghost small-btn" id="lesson-back">Back to training</button></div>
    <h1>${esc(l.title)}</h1>
    <p class="rule">${esc(l.rule)}</p>
    <div class="lesson-grid"><div>${l.body.map((p) => `<p>${esc(p)}</p>`).join('')}
      <div class="row"><button type="button" id="lesson-drill">Practice: 6 puzzles on ${esc(THEME_LABEL[theme] ?? theme)}</button></div></div>${exampleHtml}</div>
  </div></section>`;
  ctx.root.querySelector('#lesson-back')?.addEventListener('click', back(ctx));
  ctx.root.querySelector('#lesson-drill')?.addEventListener('click', () => void puzzleSession(ctx, state, [{ theme, weight: 1 }], 6));
}

// ---------------------------------------------------------------- progress

async function recordProgress(ctx: TrainCtx, state: TrainState) {
  const p = ctx.review?.patterns;
  if (!p) return;
  const tt = ctx.h.timeTrouble[ctx.h.mainTimeClass];
  state.progress = mergeSnapshot(state.progress, snapshot({
    day: todayKey(), patterns: p, under10Share: tt?.share ?? 0, puzzleRating: state.puzzles.rating,
    cardsRight: state.answers.total ? state.answers.right / state.answers.total : 0,
  }));
  await saveTrain(ctx.site, ctx.name, state);
}

function progressHtml(ctx: TrainCtx, state: TrainState): string {
  const rows = state.progress.slice(-6);
  const first = rows[0], last = rows.at(-1);
  const delta = (a: number, b: number, lowerIsBetter: boolean, fmt: (x: number) => string) => {
    if (rows.length < 2 || a === b) return '';
    const better = lowerIsBetter ? b < a : b > a;
    return ` <span class="${better ? 'ok-t' : 'bad-t'}">${b > a ? '▲' : '▼'} ${fmt(Math.abs(b - a))}</span>`;
  };
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const tc = ctx.h.mainTimeClass;
  const curve = clockCurve(ctx.games.slice(-100), tc, 40);
  const rule = clockRuleKept(ctx.games.slice(-50), tc, 30, tc === 'bullet' ? 10 : tc === 'blitz' ? 60 : 180);
  const metrics = last ? [
    ['Blunders per game', last.blundersPerGame.toFixed(1), delta(first!.blundersPerGame, last.blundersPerGame, true, (x) => x.toFixed(1))],
    ['Games with a hung piece', pct(last.hungPieceGames), delta(first!.hungPieceGames, last.hungPieceGames, true, pct)],
    ['Won positions not won', pct(last.thrownRate), delta(first!.thrownRate, last.thrownRate, true, pct)],
    ['Games under 10 seconds', pct(last.under10Share), delta(first!.under10Share, last.under10Share, true, pct)],
    ['Puzzle rating', String(last.puzzleRating), delta(first!.puzzleRating, last.puzzleRating, false, (x) => String(x))],
    ['Cards answered right', state.answers.total ? pct(last.cardsRight) : '–', ''],
    ['Clock Sense', state.pause.scores.length ? `${state.pause.scores.at(-1)!.pct}%` : '–', state.pause.scores.length >= 2 ? delta(state.pause.scores[0].pct, state.pause.scores.at(-1)!.pct, false, (x) => `${x}`) : ''],
  ] : [];
  return `<div class="progress-grid">
    <div class="block">
      <h3>Your numbers</h3>
      ${last ? `<p class="small mut">${rows.length > 1 ? `Since ${esc(first!.day)}` : 'Your starting point. Press “Refresh games” after a week of play to see these move.'}</p>
      <dl class="metrics">${metrics.map(([k, v, d]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}${d}</dd></div>`).join('')}</dl>` : '<p class="small mut">Appears after the deep review.</p>'}
    </div>
    <div class="block">
      <h3>Your clock vs your opponents’</h3>
      <p class="small mut">Average time left by move, last ${curve.games} ${esc(tc)} games${rule.games ? ` · move 30 reached with ${tc === 'bullet' ? '10s' : tc === 'blitz' ? '1:00' : '3:00'}+ in ${rule.kept} of ${rule.games}` : ''}</p>
      ${clockSvg(curve.me, curve.opp)}
    </div>
  </div>`;
}

function clockSvg(me: number[], opp: number[]): string {
  const W = 400, H = 170, P = { l: 34, r: 64, t: 10, b: 24 };
  const all = [...me, ...opp].filter((v) => Number.isFinite(v));
  if (all.length < 4) return '<p class="small mut">Not enough clock data.</p>';
  const max = Math.max(...all);
  const x = (i: number) => P.l + (i / (me.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const line = (vals: number[]) => vals.map((v, i) => (Number.isFinite(v) ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : '')).filter(Boolean).join(' ');
  const lastI = (vals: number[]) => { for (let i = vals.length - 1; i >= 0; i--) if (Number.isFinite(vals[i])) return i; return 0; };
  const mi = lastI(me), oi = lastI(opp);
  const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)}s`);
  return `<svg class="clock-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average clock by move: you versus opponents">
    <line x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}" class="axis"/>
    <text x="${P.l - 6}" y="${y(max) + 4}" class="tick" text-anchor="end">${fmt(max)}</text>
    <text x="${P.l - 6}" y="${H - P.b}" class="tick" text-anchor="end">0</text>
    ${[10, 20, 30, 40].filter((m) => m <= me.length).map((m) => `<text x="${x(m - 1)}" y="${H - 6}" class="tick" text-anchor="middle">${m}</text>`).join('')}
    <polyline points="${line(opp)}" class="opp"/>
    <polyline points="${line(me)}" class="me"/>
    <text x="${x(mi) + 6}" y="${y(me[mi]) + 4}" class="lbl me-t">You ${fmt(me[mi])}</text>
    <text x="${x(oi) + 6}" y="${y(opp[oi]) + (Math.abs(y(opp[oi]) - y(me[mi])) < 14 ? -8 : 4)}" class="lbl opp-t">Them ${fmt(opp[oi])}</text>
  </svg>`;
}

