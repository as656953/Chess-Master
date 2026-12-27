/** "Your week": last Monday to Sunday in one time control, against the week before. Shown on Mondays. */
import type { Game } from '../types';

export interface WeekRecap {
  label: string;
  games: number;
  W: number;
  D: number;
  L: number;
  ratingFrom: number | null;
  ratingTo: number | null;
  /** average accuracy of reviewed games, if any */
  accuracy: number | null;
  prevGames: number;
  prevAccuracy: number | null;
}

const DAY = 86_400_000;

/** Midnight of the Monday that starts `t`'s week, local time. */
function mondayOf(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const short = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function weekRecap(games: readonly Game[], tc: string, now: number, accuracy: ReadonlyMap<string, number>): WeekRecap | null {
  const thisMon = mondayOf(now);
  const lastMon = thisMon - 7 * DAY;
  const prevMon = lastMon - 7 * DAY;
  const inTc = games.filter((g) => g.timeClass === tc).sort((a, b) => a.end - b.end);
  const week = inTc.filter((g) => g.end >= lastMon && g.end < thisMon);
  if (!week.length) return null;
  const prev = inTc.filter((g) => g.end >= prevMon && g.end < lastMon);
  const before = inTc.filter((g) => g.end < lastMon).at(-1);
  const count = (o: Game['outcome']) => week.filter((g) => g.outcome === o).length;
  const accOf = (gs: Game[]) => avg(gs.map((g) => accuracy.get(g.id)).filter((x): x is number => x !== undefined));
  return {
    label: `${short(lastMon)} – ${short(thisMon - DAY)}`,
    games: week.length, W: count('W'), D: count('D'), L: count('L'),
    ratingFrom: before?.rating ?? week[0].rating, ratingTo: week.at(-1)!.rating,
    accuracy: accOf(week), prevGames: prev.length, prevAccuracy: accOf(prev),
  };
}
