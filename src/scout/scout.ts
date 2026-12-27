/**
 * Scout an opponent: what their public games say about their openings, how they lose, and their clock. Facts from
 * results only (no engine, no judgment of the person), turned into a few prep tips.
 */
import type { Color, Game } from '../types';
import { wdl } from '../stats/wdl';
import { timeTrouble } from '../stats/clock';

export interface ScoutOpening { name: string; n: number; score: number }

export interface ScoutReport {
  games: number;
  tc: string;
  rating: number | null;
  score: number;
  white: ScoutOpening[];
  black: ScoutOpening[];
  /** share of their losses that were on time */
  timeoutShare: number;
  clock: { share: number; scoreWhenLow: number; scoreWhenNot: number } | null;
  tips: string[];
}

const RECENT = 300, MIN_GAMES = 10, MIN_OPENING = 5;
const pct = (x: number) => `${Math.round(x)}%`;

function openingsFor(games: readonly Game[], color: Color): ScoutOpening[] {
  const by = new Map<string, Game[]>();
  for (const g of games) if (g.color === color) by.set(g.opening, [...(by.get(g.opening) ?? []), g]);
  return [...by].filter(([, v]) => v.length >= MIN_OPENING)
    .map(([name, v]) => ({ name, n: v.length, score: wdl(v).score }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);
}

export function scoutReport(all: readonly Game[]): ScoutReport | null {
  const byTc = new Map<string, number>();
  for (const g of all) byTc.set(g.timeClass, (byTc.get(g.timeClass) ?? 0) + 1);
  const tc = [...byTc].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!tc) return null;
  const games = all.filter((g) => g.timeClass === tc).sort((a, b) => a.end - b.end).slice(-RECENT);
  if (games.length < MIN_GAMES) return null;
  const white = openingsFor(games, 'white'), black = openingsFor(games, 'black');
  const losses = games.filter((g) => g.outcome === 'L');
  const timeoutShare = losses.length ? losses.filter((g) => g.how === 'timeout').length / losses.length : 0;
  const tt = timeTrouble(games)[tc];
  const clock = tt && tt.games >= MIN_GAMES && tt.hitUnder10s >= MIN_OPENING ? { share: tt.share, scoreWhenLow: tt.scoreWhenLow, scoreWhenNot: tt.scoreWhenNot } : null;

  const tips: string[] = [];
  const weak = (rows: ScoutOpening[]) => [...rows].sort((a, b) => a.score - b.score)[0];
  const strong = (rows: ScoutOpening[]) => [...rows].sort((a, b) => b.score - a.score)[0];
  const ww = weak(white), wb = weak(black), sw = strong(white), sb = strong(black);
  if (ww && ww.score < 45) tips.push(`As White they score ${pct(ww.score)} in the ${ww.name} (${ww.n} games). If you have Black, steer toward it.`);
  if (wb && wb.score < 45) tips.push(`As Black they score ${pct(wb.score)} in the ${wb.name} (${wb.n} games). If you have White, steer toward it.`);
  if (sb && sb.score >= 60) tips.push(`Avoid their ${sb.name} as Black: they score ${pct(sb.score)} in it (${sb.n} games).`);
  if (sw && sw.score >= 60) tips.push(`Their best weapon as White is the ${sw.name}: ${pct(sw.score)} over ${sw.n} games. Know your answer to it.`);
  if (timeoutShare >= 0.25 && losses.length >= 4) tips.push(`${pct(timeoutShare * 100)} of their losses are on time. Keep the position complicated and the game long.`);
  else if (clock && clock.share >= 0.25 && clock.scoreWhenLow <= clock.scoreWhenNot - 10) {
    tips.push(`They drop under 10 seconds in ${pct(clock.share * 100)} of games and score ${pct(clock.scoreWhenLow)} when they do. Keep the game long.`);
  }
  if (!tips.length) tips.push('No clear weak spot in their recent games. Play your own openings and your own game.');

  return {
    games: games.length, tc, rating: games.at(-1)?.rating ?? null, score: wdl(games).score,
    white, black, timeoutShare, clock, tips,
  };
}

// ---------------------------------------------------------------- the free meter

interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }
const FREE_PER_MONTH = 1;
const monthKey = (d: Date) => `cc:scout:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function scouted(d: Date, kv: KV): string[] {
  try {
    const v: unknown = JSON.parse(kv.getItem(monthKey(d)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Free players get one new opponent a month (looking again at the same one is free); Pro is unlimited. */
export function scoutAllowed(who: string, unlimited: boolean, now = new Date(), kv: KV = localStorage): boolean {
  if (unlimited) return true;
  const seen = scouted(now, kv);
  return seen.includes(who) || seen.length < FREE_PER_MONTH;
}

export function recordScout(who: string, now = new Date(), kv: KV = localStorage): void {
  const seen = scouted(now, kv);
  if (seen.includes(who)) return;
  try { kv.setItem(monthKey(now), JSON.stringify([...seen, who])); } catch { /* private mode: not counted */ }
}
