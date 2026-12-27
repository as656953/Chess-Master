import type { Source } from '../types';
import type { History } from '../stats/history';
import { LICHESS_MAX, type Review, type ReviewProgress } from '../pipeline';
import { ACCOUNTS, currentAccount, currentLimits } from '../account/session';
import { deeperReviewLine } from '../account/upsell';
import { CLOCK_BUCKETS } from '../engine/patterns';
import { pickHabits } from './habits';
import { poster } from './poster';
import { fixQueue, plan } from './queue';
import { habitActions, routeHref, type Action } from './actions';
import { gameHref } from '../review/route';
import { settingsPanel } from '../review/settings';
import { brand, playerMenu, tabIcon } from '../shell';
import { boardHtml } from './board';
import { explainMoment } from './explain';
import { esc, int, monthYear, pawns, clockText, plural } from './format';
import { thinkSection } from './think';
import { ALL, tcHref, tcLabel, type TcChoice, type TcOption } from './timecontrol';
import { term } from './toc';

export const SITE_NAME: Record<Source, string> = { chesscom: 'chess.com', lichess: 'Lichess' };

interface Ctx {
  site: Source;
  name: string;
  h: History;
  review: Review | null;
  /** every game (the header counts the whole history; h may be one time control) */
  hAll?: History;
  /** the time-control switch under the header ('' with a single time control) */
  tcBar?: string;
  tc?: TcChoice;
  /** a seasonal notice under the time-control switch (the year-in-review link) */
  banner?: string;
  /** the note about games against accounts the site closed or marked (fair play) */
  fairPlay?: string;
}

const bar = (label: string, value: number, max: number, text: string, cls = '') =>
  `<div class="bar ${cls}"><span>${esc(label)}</span><i style="width:${Math.max(2, Math.min(100, (value / max) * 100))}%"></i><b>${esc(text)}</b></div>`;

export function renderReport(ctx: Ctx): string {
  const habits = pickHabits(ctx.h, ctx.review?.patterns ?? null, 3, ctx.review?.think ?? null);
  return [
    header({ ...ctx, h: ctx.hAll ?? ctx.h }, 'report'),
    ctx.tcBar ?? '',
    ctx.banner ?? '',
    poster(ctx.h, habits, !!ctx.review),
    `<section class="band" id="review-slot">${ctx.review ? '' : ctx.tc === ALL ? allNote() : reviewPlaceholder(habits[0] ? habitActions(habits[0])[0] : undefined)}</section>`,
    fixQueue(ctx.h, habits, ctx.review),
    ctx.review ? moments(ctx) : '',
    ctx.review ? deeperReviewLine(ctx.review.patterns.games) : '',
    ctx.review ? thinkSection(ctx.review.think) : '',
    ctx.review ? leaks(ctx.review) : '',
    `<div id="compare-slot" data-tc="${esc(ctx.tc ?? '')}"></div>`,
    figures(ctx),
    openings(ctx.h),
    plan(habits),
    signup(),
  ].join('');
}

/** 'wrapped' is reached from a banner, not a tab: no tab is marked current on it. */
export type Tab = 'today' | 'report' | 'train' | 'games' | 'wrapped';

/**
 * One segment per time control the player has, with game counts. Links, so the choice is in the address
 * (#report?tc=rapid) and Back works. Empty when there is only one time control.
 */
export function tcBar(options: readonly TcOption[], tc: TcChoice, tab: 'report' | 'train'): string {
  if (options.length < 2) return '';
  const opts = tab === 'train' ? options.filter((o) => o.tc !== ALL) : options;
  return `<nav class="band tc-band" aria-label="Time control"><div class="wrap tc-bar">
    ${opts.map((o) => `<a class="tc-seg" href="${esc(tcHref(tab, o.tc))}"${o.tc === tc ? ' aria-current="true"' : ''}>${esc(tcLabel(o.tc))} <span class="tc-n">${int(o.games)}</span></a>`).join('')}
  </div></nav>`;
}

/** "All" mixes clocks, so it has the history summary only; the engine review belongs to one time control. */
function allNote(): string {
  return `<div class="wrap"><p class="mut">This is every game together. Stockfish reviews one time control at a time, since you think differently at different speeds: pick one above for your mistakes, Clock Sense and drills.</p></div>`;
}

export function header({ site, name, h }: Pick<Ctx, 'site' | 'name' | 'h'>, tab: Tab): string {
  const t = (id: 'today' | 'report' | 'games' | 'train', label: string, extra = '') =>
    `<a href="#${id}" class="tab" ${tab === id ? 'aria-current="page"' : ''}>${tabIcon(id)}<span class="tab-l">${label}</span>${extra}</a>`;
  const count = site === 'lichess' && currentLimits().lichessMax !== null && h.total >= LICHESS_MAX ? `last ${int(h.total)}` : int(h.total);
  const meta = `${SITE_NAME[site]} · ${count} games · ${monthYear(h.first)} – ${monthYear(h.last)}`;
  return `<header class="band top"><div class="wrap topbar">
    ${brand('#report')}
    <nav class="tabs" aria-label="Sections">${t('today', 'Today')}${t('report', 'Report')}${t('games', 'Games')}${t('train', 'Train', '<span class="tab-due" hidden></span>')}</nav>
    ${playerMenu(name, meta)}
  </div>
  <form id="settings-pop" class="wrap keys-box settings settings-pop" hidden aria-label="Board settings">${settingsPanel()}</form></header>`;
}

function figures({ h, review, fairPlay }: Ctx): string {
  const main = h.byTimeClass[h.mainTimeClass];
  const ratings = h.monthly.map((m) => m.ratings[h.mainTimeClass]).filter((x): x is number => !!x);
  const now = ratings.at(-1), peak = ratings.length ? Math.max(...ratings) : undefined;
  const timeouts = h.lossHow.find(([k]) => k === 'timeout')?.[1] ?? 0;
  const losses = h.lossHow.reduce((a, [, n]) => a + n, 0);
  const figs: [string, string, boolean][] = [
    [`${main.score}%`, `${h.mainTimeClass} score · ${plural(main.W, 'win')}, ${plural(main.D, 'draw')}, ${plural(main.L, 'loss', 'losses')}`, false],
    [now ? String(now) : '–', `${h.mainTimeClass} rating, month-end${peak ? ` · best month ${peak}` : ''}`, false],
    losses
      ? [`${Math.round((100 * timeouts) / losses)}%`, timeouts ? `of losses were on time (${plural(timeouts, 'game')})` : 'of losses were on time', timeouts / losses >= 0.2]
      : ['–', 'no losses yet to look at', false],
  ];
  if (review) {
    const p = review.patterns;
    figs.push([String(p.thrown), `won positions (+3) not won, last ${p.games} games`, p.thrown / p.games >= 0.15]);
  }
  return `<section class="band alt"><div class="wrap"><h2 data-toc="Record">Your record</h2><div class="figs">${figs.map(([n, l, a]) =>
    `<div class="fig"><div class="n ${a ? 'a' : ''}">${esc(n)}</div><div class="small mut">${esc(l)}</div></div>`).join('')}</div>${fairPlay ?? ''}</div></section>`;
}

/**
 * While Stockfish works (about 90 seconds the first time): what it's doing, step by step; the first drill to
 * start now (the habits from the full history are already known); and the shape of what's coming.
 */
function reviewPlaceholder(first: Action | undefined): string {
  const step = (phase: string, title: string, note: string) =>
    `<li data-step="${phase}"><span class="step-dot" aria-hidden="true"></span><span><strong>${title}</strong><span class="small mut">${note}</span></span></li>`;
  return `<div class="wrap">
    <div class="wait">
      <div>
        <h2>Checking your recent games with Stockfish</h2>
        <ol class="steps" id="review-steps" data-phase="review">
          <li data-step="read" class="done"><span class="step-dot" aria-hidden="true"></span><span><strong>Read your whole history</strong><span class="small mut">Results, clocks and openings: the summary above is complete.</span></span></li>
          ${step('review', 'Check every move of your last 50 games', 'About 90 seconds the first time, in this browser. Saved, so next time only new games are checked.')}
          ${step('verify', 'Re-check the worst moments deeper', 'A mistake is shown only if a deeper search agrees.')}
        </ol>
        <div id="review-progress" class="progress" role="status" aria-live="polite">
          <div class="track"><i style="width:0%"></i></div><p class="small mut">Starting the engine…</p></div>
      </div>
      <aside class="wait-drill">
        <h3>While you wait</h3>
        <p>Your biggest habit is already clear from your full history. The check keeps running while you train.</p>
        ${first ? `<a class="btn" href="${esc(first.href)}">${esc(first.label)}</a>` : `<a class="btn" href="#train">Open training</a>`}
      </aside>
    </div>
    <div class="skeletons" aria-hidden="true">
      <div class="sk-head"></div>
      <div class="sk-film">${'<div class="sk-board"></div>'.repeat(4)}</div>
      <div class="sk-head short"></div>
      <div class="sk-lines"><i></i><i></i><i></i></div>
    </div>
  </div>`;
}

export function reviewProgressHtml(p: ReviewProgress): { pct: number; text: string } {
  if (p.phase === 'review') {
    const pct = (p.done / Math.max(1, p.total)) * 85;
    if (p.total === 0) return { pct: 85, text: 'Your reviewed games are saved in this browser, so there is nothing new to check.' };
    if (p.total < currentLimits().reviewGames) return { pct, text: `Stockfish is checking ${p.total === 1 ? 'your new game' : `your ${p.total} new games`}; the rest are saved from last time: game ${p.done} of ${p.total}.` };
    return { pct, text: `Stockfish is checking every move of your last ${p.total} games, in your browser: game ${p.done} of ${p.total}.` };
  }
  return { pct: 85 + (p.done / Math.max(1, p.total)) * 15, text: `Double-checking the worst moments with a deeper search (${p.done} of ${p.total}). Nothing is shown unless it holds up.` };
}

function leaks({ patterns: p }: Review): string {
  const clockRows = CLOCK_BUCKETS.filter((b) => p.byClock[b]?.acpl != null);
  const maxAcpl = Math.max(...clockRows.map((b) => p.byClock[b].acpl as number), 1);
  // one bar in red, the bucket that costs the most; the rest are neutral (red means "costs points")
  const worst = clockRows.length > 1 ? clockRows.reduce((w, b) => ((p.byClock[b].acpl as number) > (p.byClock[w].acpl as number) ? b : w)) : null;
  const labels: Record<string, string> = { '>2m': 'More than 2:00', '1-2m': '1:00 – 2:00', '30-60s': '0:30 – 1:00', '10-30s': '0:10 – 0:30', '<10s': 'Under 0:10' };
  const phases = (['opening', 'middlegame', 'endgame'] as const).filter((x) => p.byPhase[x]);
  const maxRate = Math.max(...phases.map((x) => p.byPhase[x]!.blunderRate), 1);
  const capt = Object.entries(p.blundersAllowingCapture).sort((a, b) => b[1] - a[1]);
  return `<section class="band"><div class="wrap">
    <h2 data-toc="Points leak">Where the points leak</h2>
    <div class="grid2">
      <div><h3>${term('Average loss per move', 'How much of a pawn you give away per move, on average, compared with the engine’s best (centipawns: 100 = one pawn). Lower is better.')} by clock left</h3><p class="small mut">Last ${p.games} games. Lower is better; 100 ≈ a pawn thrown away per move.</p>
        <div class="bars neutral">${clockRows.map((b) => bar(labels[b], p.byClock[b].acpl as number, maxAcpl, String(Math.round(p.byClock[b].acpl as number)), b === worst ? 'worst' : '')).join('')}</div>
        ${worst ? `<p class="small">Costliest: <strong>${esc(labels[worst].toLowerCase())}</strong> on your clock.</p>` : ''}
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
    <h2 data-toc="Moments">${ms.length} moments that decided games</h2>
    <p class="mut">Red is the move you played, blue the engine's move, drawn from your side. Each one is ${term('verified', 'Checked twice: found at depth 12, then confirmed by a deeper depth-18 search. A move that doesn’t hold up isn’t shown.')}.</p>
    <div class="film">${ms.map((m) => `<article class="frame">
      ${boardHtml(m.move.fen, m.game.color, { played: [m.move.from, m.move.to], best: m.bestFrom ? [m.bestFrom, m.bestTo] : null }, `Position before move ${m.move.moveNo}`)}
      <div class="mv"><span class="grade grade-blunder" title="Blunder"><span aria-hidden="true">??</span><span class="sr">Blunder</span></span><span class="tag p">You: <span class="mono">${m.move.moveNo}${m.game.color === 'black' ? '…' : '.'} ${esc(m.move.san)}</span></span>${m.best ? `<span class="tag b">Better: <span class="mono">${esc(m.best)}</span></span>` : ''}</div>
      <p class="small"><strong>${pawns(m.cpBefore)} → ${pawns(m.cpAfter)}</strong>${m.move.clock !== null ? ` · ${clockText(m.move.clock)} on your clock` : ''} · you were ${m.game.color}</p>
      <p class="small">${esc(explainMoment(m))}</p>
      ${m.refutation.length ? `<p class="small mut">Their best reply: <span class="mono">${esc(m.refutation.join(' '))}</span></p>` : ''}
      <p class="small frame-links"><a href="${esc(gameHref(m.game.id, m.move.ply))}">Step through it</a>${m.game.url ? ` · <a href="${esc(m.game.url)}" target="_blank" rel="noopener">Open on the site</a>` : ''}</p>
    </article>`).join('')}</div></div></section>`;
}

/** One line before the table: the best and the weakest opening, so a scan takes a second. */
function openingsSummary(rows: History['openings']): string {
  if (rows.length < 2) return '';
  const best = rows.reduce((a, b) => (b.score > a.score ? b : a));
  const worst = rows.reduce((a, b) => (b.score < a.score ? b : a));
  if (best === worst) return '';
  return `<p class="lead">Best: <strong>${esc(best.name)}</strong> as ${best.color} (${best.score}%). Weakest: <strong>${esc(worst.name)}</strong> as ${worst.color} (${worst.score}%)${worst.score < 45 ? ` <a class="act" href="${esc(routeHref({ kind: 'learn', family: worst.name, color: worst.color }))}">Learn it</a>` : ''}.</p>`;
}

function openings(h: History): string {
  const rows = h.openings.slice(0, 14);
  if (!rows.length) return '';
  return `<section class="band alt"><div class="wrap"><h2 data-toc="Openings">Your openings</h2>
    ${openingsSummary(rows)}
    <details class="more-box"><summary>All ${rows.length} openings, with scores</summary>
    <p class="small mut">Lines with at least 15 games. 50% is par.</p>
    <div class="scroll-x"><table><thead><tr><th>Opening</th><th>As</th><th>Games</th><th>Score</th><th><span class="sr">Action</span></th></tr></thead><tbody>
    ${rows.map((o) => {
      const cls = o.score < 45 ? 'acc' : o.score >= 57 ? 'ok' : '';
      const drill = o.score < 45 ? `<a class="act" href="${esc(routeHref({ kind: 'learn', family: o.name, color: o.color }))}">Learn it</a>` : '';
      return `<tr><td>${esc(o.name)}</td><td>${o.color}</td><td class="num">${o.n}</td><td class="num">${o.score}%<span class="meter ${cls}"><i style="width:${o.score}%"></i></span></td><td>${drill}</td></tr>`;
    }).join('')}
    </tbody></table></div></details>
    <p class="small">Against stronger players (50+ points) you score ${h.ratingGap.vsHigher.score}%; against similar ratings, ${h.ratingGap.vsSimilar.score}%. After a loss you score ${h.tilt.afterLoss.score}%, after a win ${h.tilt.afterWin.score}%.</p>
  </div></section>`;
}

/** Weekly email is a Pro feature: offered only when accounts are on, and never as a form that goes nowhere. */
function signup(): string {
  if (!ACCOUNTS || currentAccount().pro) return '';
  return `<section class="band alt"><div class="wrap signup">
    <h2>Want this every week?</h2>
    <p>Pro sends a short weekly summary: days trained, cards due and your puzzle rating. It also syncs your training across devices.</p>
    <a class="btn" href="#pricing">See Pro</a>
  </div></section>`;
}
