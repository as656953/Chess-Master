/**
 * Reports per time control: people play and think differently at 3+2 and at 15+10, so the report, the deep
 * review and the drills follow one time control at a time. Pure helpers; main.ts wires them up.
 */
import type { Game } from '../types';
import type { History } from '../stats/history';
import type { Review } from '../pipeline';

/** One of the player's time classes ("blitz", Lichess "classical"…), or every game at once. */
export type TcChoice = string;
export const ALL = 'all';

export interface TcOption {
  tc: TcChoice;
  games: number;
}

/** Fastest first; anything else (a class we don't know yet) goes after these. */
const ORDER = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'daily'];
/** A time class as it can appear in the address: letters only, short. */
const TC = /^[a-zA-Z]{1,20}$/;

/** The time controls this player has games in, with counts, then "all" when there is more than one. */
export function tcOptions(games: readonly Game[]): TcOption[] {
  const counts = new Map<string, number>();
  for (const g of games) counts.set(g.timeClass, (counts.get(g.timeClass) ?? 0) + 1);
  const rank = (tc: string) => (ORDER.includes(tc) ? ORDER.indexOf(tc) : ORDER.length);
  const list = [...counts].map(([tc, n]) => ({ tc, games: n })).sort((a, b) => rank(a.tc) - rank(b.tc) || a.tc.localeCompare(b.tc));
  return list.length > 1 ? [...list, { tc: ALL, games: games.length }] : list;
}

/** The ?tc= of a Report or Train address, or null (other pages, deep links, anything malformed). */
export function parseTc(hash: string): TcChoice | null {
  const m = /^#(?:report|train)\?tc=([^&]*)$/.exec(hash);
  return m && TC.test(m[1]) ? m[1] : null;
}

/** Address first, then the choice saved for this player, then their most-played time control. */
export function resolveTc(fromUrl: TcChoice | null, saved: TcChoice | null, options: readonly TcOption[], main: string): TcChoice {
  const has = (tc: TcChoice | null): tc is TcChoice => tc !== null && options.some((o) => o.tc === tc);
  if (has(fromUrl)) return fromUrl;
  if (has(saved)) return saved;
  return main;
}

export function gamesFor(games: readonly Game[], tc: TcChoice): readonly Game[] {
  return tc === ALL ? games : games.filter((g) => g.timeClass === tc);
}

export function tcHref(tab: 'report' | 'train', tc: TcChoice): string {
  return `#${tab}?tc=${tc}`;
}

/** The address without its query: "#report?tc=rapid" is still the report. */
export function hashTab(hash: string): string {
  return hash.split('?')[0];
}

/** Daily clocks count days between turns, not thinking, so clock-based coaching doesn't apply. */
export function isClockTimed(tc: TcChoice): boolean {
  return tc !== 'daily';
}

/** "blitz" → "Blitz", "ultraBullet" → "UltraBullet", "all" → "All". */
export function tcLabel(tc: TcChoice): string {
  return tc.charAt(0).toUpperCase() + tc.slice(1);
}

/**
 * What the report and Train see for one time control. Daily: no clock panel, Clock Sense or "Pause or play?"
 * (their clocks are days, not thinking), but grades, mistakes and openings stay.
 */
export function viewFor(tc: TcChoice, h: History, review: Review | null): { h: History; review: Review | null } {
  if (isClockTimed(tc)) return { h, review };
  const { think: _think, ...rest } = review ?? ({} as Review);
  return {
    h: { ...h, timeTrouble: {}, avgClockAfter15: null },
    review: review ? { ...rest, pause: [] } : null,
  };
}
