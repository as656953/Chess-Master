/**
 * The first screen of the report (DESIGN.md "Flag Fall"): one sentence, one clock face with the player's two
 * scores, one button. The clock is the only light surface above the fold.
 */
import type { History } from '../stats/history';
import type { Habit } from './habits';
import { headline } from './habits';
import { habitActions } from './actions';
import { esc, int, plural } from './format';

const pct = (x: number) => `${Math.round(x)}%`;
const FLAG = '<svg class="flag" viewBox="0 0 18 22" aria-hidden="true"><path d="M2 1v20" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M3 2h12l-3 4 3 4H3z" fill="currentColor"/></svg>';
const SHARE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';
const CLOCK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>';

/** One side of the clock: digits on LCD glass, with the unlit "8"s faintly behind them. */
function side(label: string, value: number, losing: boolean): string {
  const digits = String(Math.round(value));
  return `<div class="side${losing ? ' lose' : ''}">${losing ? FLAG : ''}
    <span class="lbl">${esc(label)}</span>
    <span class="num"><span class="unlit" aria-hidden="true">${'8'.repeat(digits.length)}</span>${digits}</span>
    <span class="unit">% score</span>
  </div>`;
}

export function clockPanel(h: History): string {
  const tt = h.timeTrouble[h.mainTimeClass];
  if (!tt || tt.hitUnder10s < 10) return '';
  const gap = Math.round(tt.scoreWhenNot - tt.scoreWhenLow);
  return `<div class="clock" role="img" aria-label="Your ${esc(h.mainTimeClass)} score: ${pct(tt.scoreWhenLow)} with under 10 seconds left, ${pct(tt.scoreWhenNot)} otherwise">
    <div class="clock-face">${side('Under 10 s', tt.scoreWhenLow, gap > 0)}${side('With time', tt.scoreWhenNot, gap < 0)}</div>
    <div class="clock-cap"><span>${esc(cap(h.mainTimeClass))} · ${int(tt.games)} games</span>${gap > 0 ? `<b>−${gap} points</b>` : ''}</div>
  </div>`;
}

/** Without clock data: the main score, large, in the display face. */
function scorePanel(h: History): string {
  const main = h.byTimeClass[h.mainTimeClass];
  if (!main) return '';
  return `<div class="score-panel"><span class="score-big">${pct(main.score)}</span>
    <span class="small mut">${esc(h.mainTimeClass)} score over ${games(main.n)} · ${plural(main.W, 'win')}, ${plural(main.D, 'draw')}, ${plural(main.L, 'loss', 'losses')}</span></div>`;
}

const games = (n: number) => `${int(n)} ${n === 1 ? 'game' : 'games'}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The proof under the headline: the panic line when the clock leads, else the top habit's first sentence. */
function proof(h: History, top: Habit | undefined): string {
  const tt = h.timeTrouble[h.mainTimeClass];
  const timeouts = h.lossHow.find(([k]) => k === 'timeout')?.[1] ?? 0;
  if (tt && tt.hitUnder10s >= 10 && (!top || top.id === 'clock' || top.id === 'think')) {
    return `In ${esc(h.mainTimeClass)} you score <b>${pct(tt.scoreWhenLow)}</b> once your clock drops under 10 seconds, against <b>${pct(tt.scoreWhenNot)}</b> when it doesn’t. That happens in <b>${pct(tt.share * 100)} of your games</b>${timeouts ? `, and ${int(timeouts)} of your losses were on time` : ''}.`;
  }
  if (top) return esc(firstSentence(top.body));
  return `Read from ${games(h.total)}. Nothing costs you points often enough to call a habit yet: your record, rating and openings are below.`;
}

export function firstSentence(s: string): string {
  const m = /^.*?[.!?](?=\s|$)/.exec(s);
  return m ? m[0] : s;
}

/** The sentence after the first (the advice, once the number has been shown large); the first if there's one. */
export function adviceSentence(s: string): string {
  const first = firstSentence(s);
  const rest = s.slice(first.length).trim();
  return rest ? firstSentence(rest) : first;
}

export function poster(h: History, habits: readonly Habit[], reviewed: boolean): string {
  const top = habits[0];
  const action = top ? habitActions(top)[0] : undefined;
  const cta = action ?? { label: 'Start today’s training', href: '#train' };
  const tt = h.timeTrouble[h.mainTimeClass];
  const evidence = tt && tt.hitUnder10s >= 10
    ? `From all ${int(tt.games)} ${esc(h.mainTimeClass)} games, using the clock time recorded on every move.`
    : `From ${games(h.total)}.`;
  return `<section class="band poster-band" id="summary"><div class="wrap poster">
    <div class="poster-verdict">
      <h1>${esc(headline(habits))}</h1>
      <p class="proof">${proof(h, top)}</p>
      <div class="cta-row">
        <a class="btn big" href="${esc(cta.href)}">${top?.id === 'clock' ? CLOCK_ICON : ''}${esc(cta.label)}</a>
        <a class="link" href="#fix" data-jump="fix">${habits.length > 1 ? `See all ${habits.length} fixes` : 'See the plan'}</a>
        <button type="button" class="ghost share-btn" id="share">${SHARE_ICON}Share</button>
        <button type="button" class="link" id="challenge">Challenge a friend</button>
      </div>
      <p class="evidence">${evidence}${reviewed ? '' : ' Stockfish is still checking your recent games; more habits may appear below.'}</p>
    </div>
    ${clockPanel(h) || scorePanel(h)}
  </div></section>`;
}
