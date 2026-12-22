import type { Source } from '../types';
import type { History } from '../stats/history';
import { LICHESS_MAX, REVIEW_GAMES, type Review, type ReviewProgress } from '../pipeline';
import { CLOCK_BUCKETS } from '../engine/patterns';
import { pickHabits, headline, stopRuleText, type Habit } from './habits';
import { stopRule } from '../stats/stoprule';
import { boardHtml } from './board';
import { explainMoment } from './explain';
import { esc, int, monthYear, pawns, clockText } from './format';
import { thinkSection } from './think';

export const SITE_NAME: Record<Source, string> = { chesscom: 'chess.com', lichess: 'Lichess' };

interface Ctx {
  site: Source;
  name: string;
  h: History;
  review: Review | null;
}

const bar = (label: string, value: number, max: number, text: string, cls = '') =>
  `<div class="bar ${cls}"><span>${esc(label)}</span><i style="width:${Math.max(2, Math.min(100, (value / max) * 100))}%"></i><b>${esc(text)}</b></div>`;

export function renderReport(ctx: Ctx): string {
  const habits = pickHabits(ctx.h, ctx.review?.patterns ?? null, 3, ctx.review?.think ?? null);
  return [
    header(ctx, 'report'),
    hero(ctx, habits),
    figures(ctx),
    `<section class="band" id="review-slot">${ctx.review ? '' : reviewPlaceholder()}</section>`,
    ctx.review ? thinkSection(ctx.review.think) : '',
    ctx.review ? leaks(ctx.review) : '',
    ctx.review ? moments(ctx) : '',
    habitsSection(habits, !!ctx.review, stopRuleCard(ctx.h, habits)),
    openings(ctx.h),
    plan(habits),
    signup(),
  ].join('');
}

export type Tab = 'report' | 'train';

export function header({ site, name, h }: Pick<Ctx, 'site' | 'name' | 'h'>, tab: Tab): string {
  const t = (id: Tab, label: string) => `<a href="#${id}" class="tab" ${tab === id ? 'aria-current="page"' : ''}>${label}</a>`;
  return `<header class="band top"><div class="wrap topbar">
    <div class="who"><strong>${esc(name)}</strong> <span class="mut">· ${SITE_NAME[site]} · ${site === 'lichess' && h.total >= LICHESS_MAX ? `last ${int(h.total)}` : int(h.total)} games · ${monthYear(h.first)} – ${monthYear(h.last)}</span></div>
    <nav class="tabs" aria-label="Sections">${t('report', 'Report')}${t('train', 'Train')}</nav>
    <div class="actions"><button type="button" class="ghost" id="refresh">Refresh<span class="long"> games</span></button><button type="button" class="ghost" id="restart"><span class="long">Another player</span><span class="short">Switch</span></button></div>
  </div></header>`;
}

function hero({ h }: Ctx, habits: Habit[]): string {
  const tt = h.timeTrouble[h.mainTimeClass];
  const panel = tt && tt.hitUnder10s >= 10
    ? `<div class="panel">
        <div class="big"><span class="low">${Math.round(tt.scoreWhenLow)}%</span> <span class="vs">vs</span> ${Math.round(tt.scoreWhenNot)}%</div>
        <p><strong>Your ${esc(h.mainTimeClass)} score when your clock drops under 10 seconds, against when it doesn't.</strong> That happens in ${Math.round(tt.share * 100)}% of your ${esc(h.mainTimeClass)} games.</p>
        <div class="bars">${bar('Clock stayed ≥\u00a010s', tt.scoreWhenNot, 100, `${tt.scoreWhenNot}%`)}${bar('Clock fell <\u00a010s', tt.scoreWhenLow, 100, `${tt.scoreWhenLow}%`)}</div>
        <p class="small">Score = wins + half of draws, from the clock times in every game record.</p>
      </div>`
    : `<div class="panel"><div class="big">${h.byTimeClass[h.mainTimeClass]?.score ?? 0}%</div><p><strong>Your ${esc(h.mainTimeClass)} score over ${int(h.byTimeClass[h.mainTimeClass]?.n ?? 0)} games.</strong> Not enough clock data for a time-trouble reading.</p></div>`;
  return `<section class="band"><div class="wrap hero">
    <div><h1>${esc(headline(habits))}</h1>
    <p class="lead">${habits.length ? `From ${int(h.total)} games: ${habits.length === 1 ? 'the habit' : `the ${habits.length} habits`} costing you the most points, and a plan to fix ${habits.length === 1 ? 'it' : 'them'}. The Train tab drills them with your own positions.` : 'Your games in numbers.'}</p></div>
    ${panel}
  </div></section>`;
}

function figures({ h, review }: Ctx): string {
  const main = h.byTimeClass[h.mainTimeClass];
  const ratings = h.monthly.map((m) => m.ratings[h.mainTimeClass]).filter((x): x is number => !!x);
  const now = ratings.at(-1), peak = ratings.length ? Math.max(...ratings) : undefined;
  const timeouts = h.lossHow.find(([k]) => k === 'timeout')?.[1] ?? 0;
  const losses = h.lossHow.reduce((a, [, n]) => a + n, 0);
  const figs: [string, string, boolean][] = [
    [`${main.score}%`, `${h.mainTimeClass} score · ${int(main.W)} wins, ${int(main.D)} draws, ${int(main.L)} losses`, false],
    [now ? String(now) : '–', `${h.mainTimeClass} rating, month-end${peak ? ` · best month ${peak}` : ''}`, false],
    [losses ? `${Math.round((100 * timeouts) / losses)}%` : '–', `of losses were on time (${int(timeouts)})`, timeouts / Math.max(1, losses) >= 0.2],
  ];
  if (review) {
    const p = review.patterns;
    figs.push([String(p.thrown), `won positions (+3) not won, last ${p.games} games`, p.thrown / p.games >= 0.15]);
  }
  return `<section class="band alt"><div class="wrap figs">${figs.map(([n, l, a]) =>
    `<div class="fig"><div class="n ${a ? 'a' : ''}">${esc(n)}</div><div class="small mut">${esc(l)}</div></div>`).join('')}</div></section>`;
}

function reviewPlaceholder(): string {
  return `<div class="wrap"><h2>Deep review</h2><div id="review-progress" class="progress" role="status" aria-live="polite">
    <div class="track"><i style="width:0%"></i></div><p class="small mut">Starting the engine…</p></div></div>`;
}

export function reviewProgressHtml(p: ReviewProgress): { pct: number; text: string } {
  if (p.phase === 'review') {
    const pct = (p.done / Math.max(1, p.total)) * 85;
    if (p.total === 0) return { pct: 85, text: 'Your reviewed games are saved in this browser, so there is nothing new to check.' };
    if (p.total < REVIEW_GAMES) return { pct, text: `Stockfish is checking ${p.total === 1 ? 'your new game' : `your ${p.total} new games`}; the rest are saved from last time: game ${p.done} of ${p.total}.` };
    return { pct, text: `Stockfish is checking every move of your last ${p.total} games, in your browser: game ${p.done} of ${p.total}.` };
  }
  return { pct: 85 + (p.done / Math.max(1, p.total)) * 15, text: `Double-checking the worst moments with a deeper search (${p.done} of ${p.total}). Nothing is shown unless it holds up.` };
}

function leaks({ patterns: p }: Review): string {
  const clockRows = CLOCK_BUCKETS.filter((b) => p.byClock[b]?.acpl != null);
  const maxAcpl = Math.max(...clockRows.map((b) => p.byClock[b].acpl as number), 1);
  const labels: Record<string, string> = { '>2m': 'More than 2:00', '1-2m': '1:00 – 2:00', '30-60s': '0:30 – 1:00', '10-30s': '0:10 – 0:30', '<10s': 'Under 0:10' };
  const phases = (['opening', 'middlegame', 'endgame'] as const).filter((x) => p.byPhase[x]);
  const maxRate = Math.max(...phases.map((x) => p.byPhase[x]!.blunderRate), 1);
  const capt = Object.entries(p.blundersAllowingCapture).sort((a, b) => b[1] - a[1]);
  return `<section class="band"><div class="wrap">
    <h2>Where the points leak</h2>
    <div class="grid2">
      <div><h3>Average loss per move by clock left</h3><p class="small mut">Last ${p.games} games. Lower is better; 100 ≈ a pawn thrown away per move.</p>
        <div class="bars acc">${clockRows.map((b) => bar(labels[b], p.byClock[b].acpl as number, maxAcpl, String(Math.round(p.byClock[b].acpl as number)))).join('')}</div>
        ${p.avgClockAfterMove15 !== null ? `<p class="small">After move 15 you have ${clockText(p.avgClockAfterMove15)} left on average.</p>` : ''}</div>
      <div><h3>Blunders per 100 moves by phase</h3><p class="small mut">${p.blundersTotal} blunders in ${int(p.userMoves)} of your moves.</p>
        <div class="bars lt">${phases.map((x) => bar(x[0].toUpperCase() + x.slice(1), p.byPhase[x]!.blunderRate, maxRate, p.byPhase[x]!.blunderRate.toFixed(1))).join('')}</div>
        ${capt.length ? `<p class="small">After ${capt.reduce((a, [, n]) => a + n, 0)} of your blunders the best reply simply took something: ${capt.map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(', ')}.</p>` : ''}</div>
    </div></div></section>`;
}

function moments({ review }: Ctx): string {
  const ms = review!.moments;
  if (!ms.length) {
    return `<section class="band alt"><div class="wrap"><h2>No clear blunders held up</h2><p>The deeper check didn't confirm any single game-losing move in your last ${review!.patterns.games} games. Your points go elsewhere: see the habits below.</p></div></section>`;
  }
  return `<section class="band alt" id="moments"><div class="wrap">
    <h2>${ms.length} moments that decided games</h2>
    <p>Red is the move you played, green the engine's move, drawn from your side. Each was confirmed by a deeper search before it was shown.</p>
    <div class="moments">${ms.map((m) => `<article>
      ${boardHtml(m.move.fen, m.game.color, { played: [m.move.from, m.move.to], best: m.bestFrom ? [m.bestFrom, m.bestTo] : null }, `Position before move ${m.move.moveNo}`)}
      <div class="mv"><span class="tag p">You: ${m.move.moveNo}${m.game.color === 'black' ? '…' : '.'} ${esc(m.move.san)}</span>${m.best ? `<span class="tag b">Better: ${esc(m.best)}</span>` : ''}</div>
      <p class="small"><strong>${pawns(m.cpBefore)} → ${pawns(m.cpAfter)}</strong>${m.move.clock !== null ? ` · ${clockText(m.move.clock)} on your clock` : ''} · you were ${m.game.color}</p>
      <p class="small">${esc(explainMoment(m))}</p>
      ${m.refutation.length ? `<p class="small mut">Their best reply: ${esc(m.refutation.join(' '))}</p>` : ''}
      <a class="small" href="${esc(m.game.url)}" target="_blank" rel="noopener">Open the game</a>
    </article>`).join('')}</div></div></section>`;
}

function habitsSection(habits: Habit[], reviewed: boolean, extra = ''): string {
  if (!habits.length) return extra ? `<section class="band"><div class="wrap">${extra}</div></section>` : '';
  return `<section class="band"><div class="wrap"><h2>${habits.length === 1 ? 'The habit' : `${habits.length} habits`} to fix, in this order</h2>
    <div class="grid2">${habits.map((x, i) => `<div class="habit"><h3>${i + 1} · ${esc(x.title)}</h3><p>${esc(x.body)}</p></div>`).join('')}</div>
    ${reviewed ? '' : '<p class="small mut">More habits (hung pieces, won games not won) appear when the deep review finishes.</p>'}
    ${extra}
  </div></section>`;
}

function stopRuleCard(h: History, habits: Habit[]): string {
  const r = h.sessions ? stopRule(h.sessions) : null;
  if (!r || habits.some((x) => x.id === 'tilt')) return '';
  return `<div class="rule-box stop-rule"><strong>Your stop rule: ${r.afterLosses === 1 ? 'stop after a loss' : `stop after ${r.afterLosses} losses in a row`}</strong><p>${esc(stopRuleText(r))}</p></div>`;
}

function openings(h: History): string {
  const rows = h.openings.slice(0, 14);
  if (!rows.length) return '';
  return `<section class="band alt"><div class="wrap"><h2>Your openings</h2>
    <p class="small mut">Lines with at least 15 games. 50% is par.</p>
    <div class="scroll-x"><table><thead><tr><th>Opening</th><th>As</th><th>Games</th><th>Score</th></tr></thead><tbody>
    ${rows.map((o) => {
      const cls = o.score < 45 ? 'acc' : o.score >= 57 ? 'ok' : '';
      return `<tr><td>${esc(o.name)}</td><td>${o.color}</td><td class="num">${o.n}</td><td class="num">${o.score}%<span class="meter ${cls}"><i style="width:${o.score}%"></i></span></td></tr>`;
    }).join('')}
    </tbody></table></div>
    <p class="small">Against stronger players (50+ points) you score ${h.ratingGap.vsHigher.score}%; against similar ratings, ${h.ratingGap.vsSimilar.score}%. After a loss you score ${h.tilt.afterLoss.score}%, after a win ${h.tilt.afterWin.score}%.</p>
  </div></section>`;
}

function plan(habits: Habit[]): string {
  if (!habits.length) return '';
  return `<section class="band"><div class="wrap"><h2>Your two-week plan</h2>
    <div class="plan">${habits.map((x) => `<div><h3>${esc(x.title)}</h3><p>${esc(x.drill)}</p></div>`).join('')}
      <div><h3>After each session</h3><p>Open one loss. Find the move where it turned, and write one line: what you missed and how much clock you had.</p></div>
    </div>
    <p class="small mut">Come back in two weeks and press “Refresh games” to see if the numbers moved.</p>
  </div></section>`;
}

function signup(): string {
  return `<section class="band alt"><div class="wrap signup">
    <h2>Want this every week?</h2>
    <p>A short weekly report: whether you kept your clock rule, the moments that mattered, next week's drills.</p>
    <form id="signup" novalidate>
      <label for="email">Email</label>
      <div class="row"><input id="email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"><button type="submit">Notify me</button></div>
      <p class="small mut" id="signup-msg" role="status" aria-live="polite"></p>
    </form>
  </div></section>`;
}
