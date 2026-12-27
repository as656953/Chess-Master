/**
 * "How you play by time control": the same few numbers side by side, so a player sees how their play and
 * their thinking change with the clock. Pure: main.ts gathers each time control's stored reviews.
 */
import type { GameReview } from '../engine/review';
import type { History } from '../stats/history';
import { gameAccuracy } from '../engine/accuracy';
import { fastFor, thinkMoves, thinkProfile } from '../stats/think';
import { isClockTimed, tcLabel } from './timecontrol';
import { esc, int } from './format';

/** Fewer reviewed games than this and the numbers are noise. */
export const MIN_COMPARE_GAMES = 20;
/** A fast-critical error rate from fewer fast critical moves than this isn't shown. */
const MIN_FAST_CRITICAL = 5;
/** Score under 10 s only when the clock got that low in at least this many games. */
const MIN_LOW_CLOCK_GAMES = 10;

export interface TcSample {
  timeClass: string;
  /** this time control's reviewed games */
  reviews: readonly GameReview[];
  /** engine-free history of this time control's games */
  h: History;
}

export interface CompareRow {
  timeClass: string;
  games: number;
  /** mean of the player's game accuracy */
  accuracy: number | null;
  /** % of critical moves played fast that went wrong */
  fastCriticalErrorPct: number | null;
  /** median seconds on critical and on routine moves */
  medianCritical: number | null;
  medianRoutine: number | null;
  /** score % once the clock dropped under 10 seconds */
  scoreUnder10: number | null;
  topOpening: { name: string; color: string; score: number } | null;
}

export function compareRows(samples: readonly TcSample[]): CompareRow[] {
  const rows = samples.filter((s) => s.reviews.length >= MIN_COMPARE_GAMES).map(row);
  return rows.length >= 2 ? rows : [];
}

function row({ timeClass, reviews, h }: TcSample): CompareRow {
  const accs = reviews.map((r) => gameAccuracy(r.moves)[r.game.color]).filter((a): a is number => a !== null);
  const timed = isClockTimed(timeClass);
  const think = timed
    ? thinkProfile(reviews.map((r) => ({ id: r.game.id, url: r.game.url, moves: thinkMoves(r.moves) })), fastFor(timeClass))
    : null;
  const tt = timed ? h.timeTrouble[timeClass] : undefined;
  const top = [...h.openings].sort((a, b) => b.n - a.n)[0];
  return {
    timeClass,
    games: reviews.length,
    accuracy: accs.length ? accs.reduce((a, b) => a + b, 0) / accs.length : null,
    fastCriticalErrorPct: think && think.fastCritical >= MIN_FAST_CRITICAL ? Math.round((100 * think.fastCriticalErrors) / think.fastCritical) : null,
    medianCritical: think?.medianCritical ?? null,
    medianRoutine: think?.medianRoutine ?? null,
    scoreUnder10: tt && tt.hitUnder10s >= MIN_LOW_CLOCK_GAMES ? tt.scoreWhenLow : null,
    topOpening: top ? { name: top.name, color: top.color, score: top.score } : null,
  };
}

const secs = (s: number | null) => (s === null ? '–' : s < 10 ? `${s.toFixed(1).replace(/\.0$/, '')}s` : `${Math.round(s)}s`);
const pct = (n: number | null) => (n === null ? '–' : `${Math.round(n)}%`);

/** The table, with the time control on screen marked. Empty without at least two comparable time controls. */
export function compareSection(rows: readonly CompareRow[], current: string): string {
  if (!rows.length) return '';
  const metrics: [string, (r: CompareRow) => string][] = [
    ['Accuracy', (r) => (r.accuracy === null ? '–' : r.accuracy.toFixed(1))],
    ['Critical moves played fast that went wrong', (r) => pct(r.fastCriticalErrorPct)],
    ['Median think, critical moves', (r) => secs(r.medianCritical)],
    ['Median think, routine moves', (r) => secs(r.medianRoutine)],
    ['Score once under 10 seconds', (r) => pct(r.scoreUnder10)],
    ['Most played opening', (r) => (r.topOpening ? `${esc(r.topOpening.name)} <span class="mut">(${r.topOpening.color}, ${Math.round(r.topOpening.score)}%)</span>` : '–')],
  ];
  const cur = (r: CompareRow) => (r.timeClass === current ? ' class="cmp-cur"' : '');
  return `<section class="band alt" id="compare"><div class="wrap">
    <h2 data-toc="By time control">How you play by time control</h2>
    <p class="small mut">From your reviewed games in each (at least ${MIN_COMPARE_GAMES}). Thinking times split moves by how much they mattered: on a critical move only one move held, a routine one was obvious.</p>
    <div class="scroll-x"><table class="cmp"><thead><tr><th><span class="sr">Measure</span></th>${rows.map((r) =>
      `<th scope="col"${cur(r)}>${esc(tcLabel(r.timeClass))}<span class="small mut cmp-n">${int(r.games)} games</span></th>`).join('')}</tr></thead>
    <tbody>${metrics.map(([label, f]) => `<tr><th scope="row">${label}</th>${rows.map((r) => `<td${cur(r)}>${f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </div></section>`;
}
