/**
 * "Fix these in order": habits graded like moves (?? / ? / ?!), worst first. Only the first carries the big
 * button and a position from the player's own games; the rest are compact rows. Every row ends in an action.
 */
import type { History } from '../stats/history';
import type { Review } from '../pipeline';
import type { VerifiedMoment } from '../engine/verify';
import type { Habit } from './habits';
import { stopRuleText } from './habits';
import { stopRule } from '../stats/stoprule';
import { gradeFor, habitActions, routeHref, type Action } from './actions';
import { boardHtml } from './board';
import { gameHref } from '../review/route';
import { adviceSentence, firstSentence } from './poster';
import { clockText, esc, int } from './format';

const pct = (x: number) => `${Math.round(x)}%`;
const MIN_STRENGTH_GAMES = 25;

function chip(glyph: string, cls: string, label: string): string {
  return `<span class="grade grade-${cls}" title="${esc(label)}"><span aria-hidden="true">${esc(glyph)}</span><span class="sr">${esc(label)}</span></span>`;
}

/** A position from the player's own games that shows this habit, if the deep review found one. */
function momentFor(h: Habit, review: Review | null): VerifiedMoment | null {
  const ms = review?.moments ?? [];
  if (!ms.length) return null;
  if (h.id === 'clock' || h.id === 'think') return ms.find((m) => m.move.clock !== null && m.move.clock < 30) ?? null;
  if (h.id === 'endgame') return ms.find((m) => m.move.phase === 'endgame') ?? null;
  if (h.id === 'hanging' || h.id === 'punish' || h.id === 'conversion') return ms[0];
  return null;
}

function momentFigure(m: VerifiedMoment): string {
  const side = m.game.color === 'black' ? '…' : '.';
  return `<figure class="fix-board">
    ${boardHtml(m.move.fen, m.game.color, { played: [m.move.from, m.move.to], best: m.bestFrom ? [m.bestFrom, m.bestTo] : null }, `Your position before move ${m.move.moveNo}`)}
    <figcaption class="small mut">Move ${m.move.moveNo}${m.move.clock !== null ? `, ${esc(clockText(m.move.clock))} left` : ''}: you played <span class="mono">${m.move.moveNo}${side} ${esc(m.move.san)}</span>${m.best ? `; <span class="mono">${esc(m.best)}</span> held` : ''}. <a href="${esc(gameHref(m.game.id, m.move.ply))}">Step through the game</a></figcaption>
  </figure>`;
}

function actionsHtml(acts: readonly Action[], primary: boolean): string {
  if (!acts.length) return '';
  if (primary) {
    const [a, ...rest] = acts;
    return `<div class="cta-row"><a class="btn" href="${esc(a.href)}">${esc(a.label)}</a>${rest.map((x) => `<a class="link" href="${esc(x.href)}">${esc(x.label)}</a>`).join('')}</div>`;
  }
  return `<div class="acts">${acts.map((x) => `<a class="act" href="${esc(x.href)}">${esc(x.label)}</a>`).join('')}</div>`;
}

function firstFix(h: Habit, review: Review | null): string {
  const g = gradeFor(0);
  const m = momentFor(h, review);
  return `<article class="fix-first${m ? '' : ' no-board'}">
    <div>
      <div class="fix-head">${chip(g.glyph, g.cls, g.label)}<h3>${esc(h.title)}</h3></div>
      <p>${esc(h.body)}</p>
      ${h.figure ? `<div class="fix-figure"><span class="v">${esc(h.figure.value)}</span><span class="k">${esc(h.figure.label)}</span></div>` : ''}
      ${actionsHtml(habitActions(h), true)}
    </div>
    ${m ? momentFigure(m) : ''}
  </article>`;
}

function nextFix(h: Habit, rank: number): string {
  const g = gradeFor(rank);
  return `<article class="fix-next">
    ${chip(g.glyph, g.cls, g.label)}
    <div class="fix-text"><h3>${esc(h.title)}</h3><p>${h.figure ? `<b>${esc(h.figure.value)}</b> ${esc(h.figure.label)}. ${esc(adviceSentence(h.body))}` : esc(firstSentence(h.body))}</p></div>
    ${actionsHtml(habitActions(h), false)}
  </article>`;
}

/** The stop rule, when tilt isn't already one of the habits. It needs no drill: the rule is the fix. */
function stopRow(hist: History, habits: readonly Habit[]): string {
  const r = hist.sessions ? stopRule(hist.sessions) : null;
  if (!r || habits.some((x) => x.id === 'tilt')) return '';
  return `<article class="fix-next fix-rule">
    <span class="grade grade-rule" aria-hidden="true">||</span>
    <div class="fix-text"><h3>Your stop rule: ${r.afterLosses === 1 ? 'stop after a loss' : `stop after ${r.afterLosses} losses in a row`}</h3><p>${esc(stopRuleText(r))}</p></div>
  </article>`;
}

/** What to keep doing: the best opening line with enough games. Teal, chess.com's "brilliant". */
function strength(hist: History): string {
  const best = hist.openings.filter((o) => o.n >= MIN_STRENGTH_GAMES && o.score >= 55).sort((a, b) => b.score - a.score)[0];
  if (!best) return '';
  return `<div class="strength">${chip('!!', 'brill', 'Your strength')}
    <p>Keep playing the <strong>${esc(best.name)}</strong> as ${esc(best.color)}: <b class="strength-v">${pct(best.score)}</b> <span class="mut small">in ${int(best.n)} games, your best line.</span></p></div>`;
}

export function fixQueue(hist: History, habits: readonly Habit[], review: Review | null): string {
  const reviewed = !!review;
  if (!habits.length) {
    const rule = stopRow(hist, habits);
    return rule || strength(hist) ? `<section class="band alt" id="fix"><div class="wrap"><div class="queue">${rule}</div>${strength(hist)}</div></section>` : '';
  }
  return `<section class="band alt" id="fix"><div class="wrap">
    <h2 data-toc="Fix first">${habits.length === 1 ? 'Fix this first' : 'Fix these in order'}</h2>
    <div class="queue">
      ${firstFix(habits[0], review)}
      ${habits.slice(1).map((x, i) => nextFix(x, i + 1)).join('')}
      ${stopRow(hist, habits)}
    </div>
    ${reviewed ? '' : '<p class="small mut pending">More habits (pieces left hanging, won games not won) can appear when the deep review finishes.</p>'}
    ${strength(hist)}
  </div></section>`;
}

/** Two weeks as a rhythm: tonight's drill (the same action as the top of the page), the week, the re-check. */
export function plan(habits: readonly Habit[]): string {
  if (!habits.length) return '';
  const tonight = habitActions(habits[0])[0] ?? { label: 'Start today’s training', href: routeHref({ kind: 'puzzles' }) };
  const week = habits.slice(1).map((x) => x.drill);
  const fig = habits[0].figure;
  return `<section class="band" id="plan"><div class="wrap">
    <h2 data-toc="Plan">Your next two weeks</h2>
    <div class="rhythm">
      <div><h3 class="when now">Tonight</h3><p>${esc(habits[0].drill)}</p><a class="btn" href="${esc(tonight.href)}">${esc(tonight.label)}</a></div>
      <div><h3 class="when">This week</h3>${week.length ? week.map((d) => `<p>${esc(d)}</p>`).join('') : '<p>Repeat tonight’s drill three times, on different days.</p>'}
        <p>After each session, open one loss and find the move where it turned.</p></div>
      <div><h3 class="when">In 14 days</h3><p>Come back and refresh your games. We’ll show whether ${fig ? `your <b>${esc(fig.value)}</b> ${esc(fig.label)}` : 'the numbers'} moved.</p></div>
    </div>
  </div></section>`;
}
