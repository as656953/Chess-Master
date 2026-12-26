/**
 * Today: the home tab for a returning player. What happened since the last visit, today's session, the game to
 * review, the #1 habit and whether it's moving. One primary action: the game just played, else today's session.
 */
import type { Game, Source } from '../types';
import type { History } from '../stats/history';
import type { Review } from '../pipeline';
import { esc, int, plural } from '../report/format';
import { pickHabits, type HabitId } from '../report/habits';
import { habitActions, routeHref } from '../report/actions';
import { gameHref } from '../review/route';
import { timeAgo } from '../players';
import { deckForTc } from '../train/cards';
import { dueCards, loadTrain, streakInfo, todayDone, todayKey, todaysCards, DAILY_GOAL } from '../train/state';
import { FLAME, goalRing, mainRating } from '../train/view';
import type { Snapshot } from '../train/progress';
import { justPlayed, sinceVisit, sparkPoints, type Visit } from './logic';

export interface TodayCtx {
  site: Source;
  name: string;
  h: History;
  games: Game[];
  review: Review | null;
  visit: Visit | null;
  root: HTMLElement;
  isCurrent: () => boolean;
}

interface Metric { key: keyof Snapshot; label: string; lowerIsBetter: boolean; fmt: (x: number) => string }

const pct = (x: number) => `${Math.round(x * 100)}%`;
const METRICS: Metric[] = [
  { key: 'blundersPerGame', label: 'Blunders per game', lowerIsBetter: true, fmt: (x) => x.toFixed(1) },
  { key: 'under10Share', label: 'Games under 10 seconds', lowerIsBetter: true, fmt: pct },
  { key: 'hungPieceGames', label: 'Games with a hung piece', lowerIsBetter: true, fmt: pct },
  { key: 'puzzleRating', label: 'Puzzle rating', lowerIsBetter: false, fmt: (x) => String(Math.round(x)) },
];

/** The number that tracks each habit over time. */
const HABIT_METRIC: Partial<Record<HabitId, keyof Snapshot>> = {
  clock: 'under10Share', think: 'under10Share', hanging: 'hungPieceGames', conversion: 'thrownRate', punish: 'blundersPerGame',
};

const RESULT: Record<Game['outcome'], string> = { W: 'Won', D: 'Drew', L: 'Lost' };

export async function renderToday(ctx: TodayCtx): Promise<void> {
  const tc = ctx.h.mainTimeClass;
  const state = await loadTrain(ctx.site, ctx.name, mainRating(ctx.h));
  if (!ctx.isCurrent()) return;
  const { today: due, waiting } = todaysCards(dueCards(deckForTc(state.deck, tc, ctx.games)));
  const { n: days, frozen } = streakInfo(state.days);
  const done = todayDone(state.today);
  const trained = state.days.includes(todayKey());
  const last = [...ctx.games].sort((a, b) => b.end - a.end)[0];
  const fresh = justPlayed(last);
  const since = sinceVisit(ctx.games, ctx.visit?.prevAt ?? null, tc);
  const habit = pickHabits(ctx.h, ctx.review?.patterns ?? null, 1, ctx.review?.think ?? null)[0];
  const rows = state.progress.slice(-12);

  const primary = fresh && last
    ? `<a class="btn" href="${esc(gameHref(last.id))}" id="today-go">Review the game you just played</a>`
    : `<a class="btn" href="${esc(routeHref({ kind: 'daily' }))}" id="today-go">${trained ? 'Do another session' : 'Start today’s session'}</a>`;
  const lead = fresh && last
    ? `You just ${RESULT[last.outcome].toLowerCase()} against ${esc(last.opp)}. Look at it while you still remember what you were thinking.`
    : trained ? 'Today’s session is done. Anything more is a bonus.'
      : `About 15 minutes: ${due.length ? `${plural(due.length, 'card')} from your own mistakes, then puzzles` : 'puzzles on the patterns behind your mistakes'}.`;

  ctx.root.innerHTML = `<section class="band"><div class="wrap">
    <div class="train-head">
      <div>
        <h1>Today</h1>
        <p class="lead">${lead}</p>
        <div class="row">${primary}</div>
      </div>
      <div class="momentum">
        <div class="streak" aria-label="Training streak: ${plural(days, 'day')}">${FLAME}<b>${days}</b><span>${days ? `${days === 1 ? 'day' : 'days'} in a row${frozen.length ? ' · freeze used' : ''}` : 'start your streak'}</span></div>
        <div class="streak goal" aria-label="Today: ${done} of ${DAILY_GOAL} positions">${goalRing(done)}<b>${Math.min(done, DAILY_GOAL)}/${DAILY_GOAL}</b><span>${done >= DAILY_GOAL ? 'goal reached' : 'today’s goal'}</span></div>
      </div>
    </div>
    <p class="small mut today-note">${frozen.length ? 'You missed a day, so this week’s streak freeze kept your streak going. One freeze a week, no catching up needed. ' : ''}${due.length ? `${plural(due.length, 'card')} due today${waiting ? `; ${int(waiting)} more wait for the next days, so a missed day never piles up` : ''}.` : 'No cards due today.'}</p>

    <div class="today-grid">
      ${sinceBlock(since, ctx.visit, tc)}
      ${last && !fresh ? lastGameBlock(last) : ''}
      ${habit ? habitBlock(habit.title, habit.figure, habitActions(habit)[0], trend(rows, HABIT_METRIC[habit.id])) : ''}
    </div>

    <h2 class="group">Your numbers over time</h2>
    ${rows.length >= 2 ? `<div class="spark-grid">${METRICS.map((m) => sparkBlock(m, rows)).join('')}</div>`
      : `<p class="small mut">${rows.length ? `Your starting point was saved on ${esc(rows[0].day)}.` : 'Your starting point is saved once the deep review finishes.'} Come back after a few days of games to see these lines move.</p>`}
  </div></section>`;
}

function sinceBlock(s: ReturnType<typeof sinceVisit>, visit: Visit | null, tc: string): string {
  if (!visit?.prevAt) return '';
  const when = timeAgo(visit.prevAt);
  if (!s.games) return `<article class="block"><h3>Since your last visit</h3><p>No new ${esc(tc)} games yet.</p><p class="small mut">Last visit: ${esc(when)}.</p></article>`;
  const delta = s.ratingFrom !== null && s.ratingTo !== null ? s.ratingTo - s.ratingFrom : 0;
  return `<article class="block"><h3>Since your last visit</h3>
    <p><strong>${plural(s.games, `new ${tc} game`)}</strong> since your last visit (${esc(when)}): ${plural(s.W, 'win')}, ${plural(s.D, 'draw')}, ${plural(s.L, 'loss', 'losses')}.</p>
    ${s.ratingFrom !== null && s.ratingTo !== null ? `<p class="small">Rating ${s.ratingFrom} → ${s.ratingTo} <span class="${delta >= 0 ? 'ok-t' : 'bad-t'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}</span></p>` : ''}
    <p class="small mut">New games are checked by Stockfish in the background; new mistakes join your deck.</p>
  </article>`;
}

function lastGameBlock(g: Game): string {
  return `<article class="block"><h3>Your last game</h3>
    <p>${RESULT[g.outcome]} against ${esc(g.opp)} (${g.oppRating}), ${esc(g.opening)}, ${esc(timeAgo(g.end))}.</p>
    <div class="row"><a class="btn ghost" href="${esc(gameHref(g.id))}">Step through it</a></div>
  </article>`;
}

function habitBlock(title: string, figure: { value: string; label: string } | undefined, action: { label: string; href: string } | undefined, trendHtml: string): string {
  return `<article class="block"><h3>Your biggest leak</h3>
    <p><strong>${esc(title)}</strong></p>
    ${figure ? `<p class="small mut">${esc(figure.value)} ${esc(figure.label)}</p>` : ''}
    ${trendHtml}
    ${action ? `<div class="row"><a class="btn ghost" href="${esc(action.href)}">${esc(action.label)}</a></div>` : ''}
  </article>`;
}

function trend(rows: readonly Snapshot[], key: keyof Snapshot | undefined): string {
  if (!key || rows.length < 2) return '';
  const m = METRICS.find((x) => x.key === key) ?? { key, label: '', lowerIsBetter: true, fmt: pct };
  const a = rows[0][key] as number, b = rows.at(-1)![key] as number;
  if (a === b) return `<p class="small mut">No change since ${esc(rows[0].day)} yet.</p>`;
  const better = m.lowerIsBetter ? b < a : b > a;
  return `<p class="small">Since ${esc(rows[0].day)}: ${m.fmt(a)} → ${m.fmt(b)} <span class="${better ? 'ok-t' : 'bad-t'}">${better ? 'better' : 'worse'}</span></p>`;
}

function sparkBlock(m: Metric, rows: readonly Snapshot[]): string {
  const vals = rows.map((r) => r[m.key] as number);
  const a = vals[0], b = vals.at(-1)!;
  const better = a === b ? null : m.lowerIsBetter ? b < a : b > a;
  const cls = better === null ? '' : better ? 'ok-t' : 'bad-t';
  return `<div class="block spark-card">
    <p class="small mut">${esc(m.label)}</p>
    <p class="spark-n">${esc(m.fmt(b))} ${better === null ? '' : `<span class="small ${cls}">${better ? 'better' : 'worse'} than ${esc(m.fmt(a))}</span>`}</p>
    <svg class="spark" viewBox="0 0 120 32" preserveAspectRatio="none" role="img" aria-label="${esc(m.label)}: ${esc(m.fmt(a))} on ${esc(rows[0].day)}, ${esc(m.fmt(b))} now">
      <polyline points="${sparkPoints(vals, 120, 32)}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
  </div>`;
}
