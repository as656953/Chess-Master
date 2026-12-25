/**
 * "Your year in chess": a year-in-review built only from game records (no engine), so it is instant for anyone.
 * Pure functions; the view is in ./view.ts and the share image in ./image.ts.
 */
import type { Color, Game, WDL } from '../types';
import { groupBy, wdl } from '../stats/wdl';
import { timeTrouble } from '../stats/clock';
import { int, plural } from '../report/format';

/** Fewer games than this in the year and there is no story to tell. */
export const MIN_WRAPPED_GAMES = 10;
/** A month needs this many games to be called the best one. */
const MIN_MONTH_GAMES = 10;
/** An opening needs this many games to be called the signature one. */
const MIN_OPENING_GAMES = 3;
/** The clock card needs this many games that went under 10 seconds. */
const MIN_LOW_CLOCK_GAMES = 10;

export interface WrappedData {
  year: number;
  games: number;
  record: WDL;
  /** main time control (most games this year) */
  mainTc: string;
  rating: { timeClass: string; start: number; end: number; peak: number; peakMonth: string } | null;
  bestMonth: { month: string; games: number; score: number } | null;
  busiestMonth: { month: string; games: number };
  openings: Record<Color, { name: string; n: number; score: number } | null>;
  winStreak: number;
  upset: { opp: string; oppRating: number; rating: number; gap: number; url: string; end: number } | null;
  clock: { timeClass: string; timeoutLosses: number; games: number; lowScore: number; notLowScore: number } | null;
}

/** Local year-month, e.g. "2026-05". */
function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "2026-05" -> "May". */
export function monthName(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' });
}

function ratingArc(games: readonly Game[], tc: string): WrappedData['rating'] {
  const rated = games.filter((g) => g.timeClass === tc && g.rated);
  if (!rated.length) return null;
  const peak = rated.reduce((best, g) => (g.rating > best.rating ? g : best));
  return { timeClass: tc, start: rated[0].rating, end: rated.at(-1)!.rating, peak: peak.rating, peakMonth: monthKey(peak.end) };
}

function months(games: readonly Game[]): Pick<WrappedData, 'bestMonth' | 'busiestMonth'> {
  const rows = Object.entries(groupBy(games, (g) => monthKey(g.end))).map(([month, gs]) => ({ month, games: gs.length, score: wdl(gs).score }));
  const busiest = rows.reduce((a, b) => (b.games > a.games ? b : a));
  const eligible = rows.filter((r) => r.games >= MIN_MONTH_GAMES);
  const best = eligible.length ? eligible.reduce((a, b) => (b.score > a.score ? b : a)) : null;
  return { bestMonth: best, busiestMonth: { month: busiest.month, games: busiest.games } };
}

function signature(games: readonly Game[], color: Color): WrappedData['openings'][Color] {
  const groups = Object.entries(groupBy(games.filter((g) => g.color === color), (g) => g.opening));
  const top = groups.sort((a, b) => b[1].length - a[1].length)[0];
  if (!top || top[1].length < MIN_OPENING_GAMES) return null;
  return { name: top[0], n: top[1].length, score: wdl(top[1]).score };
}

function longestWinStreak(games: readonly Game[]): number {
  let best = 0, run = 0;
  for (const g of games) {
    run = g.outcome === 'W' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function biggestUpset(games: readonly Game[]): WrappedData['upset'] {
  const wins = games.filter((g) => g.outcome === 'W' && g.rated && g.oppRating > g.rating);
  if (!wins.length) return null;
  const top = wins.reduce((a, b) => (b.oppRating - b.rating > a.oppRating - a.rating ? b : a));
  return { opp: top.opp, oppRating: top.oppRating, rating: top.rating, gap: top.oppRating - top.rating, url: top.url, end: top.end };
}

function clockYear(games: readonly Game[], tc: string): WrappedData['clock'] {
  const tt = timeTrouble(games.filter((g) => g.timeClass === tc))[tc];
  if (!tt || tt.hitUnder10s < MIN_LOW_CLOCK_GAMES) return null;
  const timeoutLosses = games.filter((g) => g.timeClass === tc && g.outcome === 'L' && g.how === 'timeout').length;
  return { timeClass: tc, timeoutLosses, games: tt.games, lowScore: tt.scoreWhenLow, notLowScore: tt.scoreWhenNot };
}

/** The year's story, or null when there are too few games that year. `input` may be in any order. */
export function buildWrapped(input: readonly Game[], year: number): WrappedData | null {
  const games = input.filter((g) => new Date(g.end).getFullYear() === year).sort((a, b) => a.end - b.end);
  if (games.length < MIN_WRAPPED_GAMES) return null;
  const byTc = groupBy(games, (g) => g.timeClass);
  const mainTc = Object.entries(byTc).sort((a, b) => b[1].length - a[1].length)[0][0];
  return {
    year,
    games: games.length,
    record: wdl(games),
    mainTc,
    rating: ratingArc(games, mainTc),
    ...months(games),
    openings: { white: signature(games, 'white'), black: signature(games, 'black') },
    winStreak: longestWinStreak(games),
    upset: biggestUpset(games),
    clock: clockYear(games, mainTc),
  };
}

export type CardTone = 'neutral' | 'strength' | 'leak';

export interface WrappedCard {
  id: 'year' | 'rating' | 'month' | 'openings' | 'streak' | 'upset' | 'clock' | 'next';
  eyebrow: string;
  /** the one big figure */
  big: string;
  line: string;
  sub?: string;
  tone: CardTone;
}

const pct = (x: number) => `${Math.round(x)}%`;
const tcName = (tc: string) => tc.charAt(0).toUpperCase() + tc.slice(1);

/** The cards to show, in order; a card with nothing to say is left out. */
export function wrappedCards(d: WrappedData): WrappedCard[] {
  const r = d.record;
  const cards: (WrappedCard | null)[] = [
    {
      id: 'year', eyebrow: `Your ${d.year} in chess`, big: int(d.games), tone: 'neutral',
      line: `games finished in ${d.year}. Your busiest month was ${monthName(d.busiestMonth.month)}, with ${plural(d.busiestMonth.games, 'game')}.`,
      sub: `${plural(r.W, 'win')}, ${plural(r.D, 'draw')}, ${plural(r.L, 'loss', 'losses')} · ${pct(r.score)} score`,
    },
    d.rating && {
      id: 'rating', eyebrow: `${tcName(d.rating.timeClass)} rating`, big: int(d.rating.end), tone: d.rating.end > d.rating.start ? 'strength' : 'neutral',
      line: d.rating.end === d.rating.start
        ? `Where you started the year, and where you ended it.`
        : `${d.rating.end > d.rating.start ? 'Up' : 'Down'} ${int(Math.abs(d.rating.end - d.rating.start))} from ${int(d.rating.start)} at the start of the year.`,
      sub: `Peak: ${int(d.rating.peak)} in ${monthName(d.rating.peakMonth)}`,
    },
    d.bestMonth && {
      id: 'month', eyebrow: 'Your best month', big: monthName(d.bestMonth.month), tone: 'strength',
      line: `You scored ${pct(d.bestMonth.score)} over ${plural(d.bestMonth.games, 'game')}.`,
    },
    (d.openings.white || d.openings.black) ? openingsCard(d.openings) : null,
    d.winStreak > 0 ? {
      id: 'streak', eyebrow: 'Longest winning streak', big: String(d.winStreak), tone: 'strength',
      line: `Your best run of the year: ${plural(d.winStreak, 'win')} in a row.`,
    } : null,
    d.upset && {
      id: 'upset', eyebrow: 'Biggest upset', big: `+${int(d.upset.gap)}`, tone: 'strength',
      line: `You beat ${d.upset.opp} (${int(d.upset.oppRating)}) while rated ${int(d.upset.rating)}.`,
      sub: new Date(d.upset.end).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }),
    },
    d.clock && {
      id: 'clock', eyebrow: `Your clock in ${d.clock.timeClass}`, big: pct(d.clock.lowScore), tone: d.clock.lowScore < d.clock.notLowScore ? 'leak' : 'neutral',
      line: `Your score once your clock dropped under 10 seconds, against ${pct(d.clock.notLowScore)} with time to spare.`,
      sub: d.clock.timeoutLosses ? `${plural(d.clock.timeoutLosses, 'game')} lost on time this year` : 'Not one game lost on time this year',
    },
    {
      id: 'next', eyebrow: `Make ${d.year + 1} better`, big: `${d.year + 1}`, tone: 'neutral',
      line: 'Your report shows the habits costing you the most points, and Train drills them with your own positions.',
    },
  ];
  return cards.filter((c): c is WrappedCard => c !== null);
}

function openingsCard(o: WrappedData['openings']): WrappedCard {
  const lead = o.white && (!o.black || o.white.n >= o.black.n) ? { side: 'White', ...o.white } : { side: 'Black', ...o.black! };
  const other = lead.side === 'White' ? o.black : o.white;
  return {
    id: 'openings', eyebrow: `Your signature opening as ${lead.side}`, big: lead.name, tone: 'neutral',
    line: `${plural(lead.n, 'game')}, ${pct(lead.score)} score.`,
    sub: other ? `As ${lead.side === 'White' ? 'Black' : 'White'}: ${other.name}, ${plural(other.n, 'game')} (${pct(other.score)})` : undefined,
  };
}

/** Which year's Wrapped is in season: December through January. */
export function wrappedSeason(now: Date = new Date()): number | null {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0) return now.getFullYear() - 1;
  return null;
}
