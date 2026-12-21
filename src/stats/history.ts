import type { Color, Game, WDL } from '../types';
import { countBy, groupBy, wdl } from './wdl';
import { timeTrouble, avgClockAfterMove, type TimeTrouble } from './clock';
import { sessionStats, type SessionStats } from './stoprule';

export interface OpeningRow extends WDL {
  color: Color;
  name: string;
}

export interface MonthRow {
  month: string;
  games: number;
  /** last rating of the month per time class */
  ratings: Record<string, number>;
}

export interface History {
  total: number;
  first: number;
  last: number;
  byTimeClass: Record<string, WDL>;
  mainTimeClass: string;
  byColor: Record<Color, WDL>;
  lossHow: [string, number][];
  timeTrouble: Record<string, TimeTrouble>;
  avgClockAfter15: number | null;
  ratingGap: { vsHigher: WDL; vsSimilar: WDL; vsLower: WDL };
  tilt: { afterLoss: WDL; afterWin: WDL };
  /** results by losing streak and by game number within a session (stop rule) */
  sessions: SessionStats;
  openings: OpeningRow[];
  monthly: MonthRow[];
}

const TILT_WINDOW_MS = 30 * 60 * 1000;
const MIN_OPENING_GAMES = 15;

/** Engine-free stats over the full history. `games` may be in any order. */
export function buildHistory(input: readonly Game[]): History {
  const games = [...input].sort((a, b) => a.end - b.end);
  const byTc = groupBy(games, (g) => g.timeClass);
  const byTimeClass = Object.fromEntries(Object.entries(byTc).map(([k, v]) => [k, wdl(v)]));
  const mainTimeClass = Object.entries(byTc).sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? 'blitz';

  const afterLoss: Game[] = [], afterWin: Game[] = [];
  for (let i = 1; i < games.length; i++) {
    const a = games[i - 1], b = games[i];
    if (b.end - a.end < TILT_WINDOW_MS && a.outcome !== 'D') (a.outcome === 'L' ? afterLoss : afterWin).push(b);
  }

  const opGroups = groupBy(games, (g) => `${g.color}|${g.opening}`);
  const openings = Object.entries(opGroups)
    .filter(([, v]) => v.length >= MIN_OPENING_GAMES)
    .map(([k, v]) => {
      const [color, name] = k.split('|') as [Color, string];
      return { color, name, ...wdl(v) };
    })
    .sort((a, b) => b.n - a.n);

  const months = groupBy(games, (g) => new Date(g.end).toISOString().slice(0, 7));
  const monthly = Object.entries(months).sort(([a], [b]) => a.localeCompare(b)).map(([month, gs]) => {
    const ratings: Record<string, number> = {};
    for (const g of gs) ratings[g.timeClass] = g.rating;
    return { month, games: gs.length, ratings };
  });

  return {
    total: games.length,
    first: games[0]?.end ?? 0,
    last: games.at(-1)?.end ?? 0,
    byTimeClass,
    mainTimeClass,
    byColor: { white: wdl(games.filter((g) => g.color === 'white')), black: wdl(games.filter((g) => g.color === 'black')) },
    lossHow: countBy(games.filter((g) => g.outcome === 'L'), (g) => g.how),
    timeTrouble: timeTrouble(games),
    avgClockAfter15: avgClockAfterMove(byTc[mainTimeClass] ?? []),
    ratingGap: {
      vsHigher: wdl(games.filter((g) => g.oppRating > g.rating + 50)),
      vsSimilar: wdl(games.filter((g) => Math.abs(g.oppRating - g.rating) <= 50)),
      vsLower: wdl(games.filter((g) => g.oppRating < g.rating - 50)),
    },
    tilt: { afterLoss: wdl(afterLoss), afterWin: wdl(afterWin) },
    sessions: sessionStats(games),
    openings,
    monthly,
  };
}
