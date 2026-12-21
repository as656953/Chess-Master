import type { Game, WDL } from '../types';
import { wdl } from './wdl';

export const PANIC_SECONDS = 10;

/** Clock readings after each of *our* moves. */
export function myClocks(g: Game): number[] {
  const start = g.color === 'white' ? 0 : 1;
  const out: number[] = [];
  for (let i = start; i < g.clocks.length; i += 2) out.push(g.clocks[i]);
  return out;
}

export function minClock(g: Game): number | null {
  const c = myClocks(g);
  return c.length ? Math.min(...c) : null;
}

export interface TimeTrouble {
  games: number;
  hitUnder10s: number;
  share: number;
  scoreWhenLow: number;
  scoreWhenNot: number;
  low: WDL;
  notLow: WDL;
}

/** How results change once our clock drops below PANIC_SECONDS, per time class. */
export function timeTrouble(games: readonly Game[]): Record<string, TimeTrouble> {
  const out: Record<string, TimeTrouble> = {};
  const classes = new Set(games.map((g) => g.timeClass));
  for (const tc of classes) {
    if (tc === 'daily') continue;
    const withClock = games.filter((g) => g.timeClass === tc && minClock(g) !== null);
    if (!withClock.length) continue;
    const low = withClock.filter((g) => (minClock(g) as number) < PANIC_SECONDS);
    const notLow = withClock.filter((g) => (minClock(g) as number) >= PANIC_SECONDS);
    const l = wdl(low), nl = wdl(notLow);
    out[tc] = {
      games: withClock.length, hitUnder10s: low.length, share: low.length / withClock.length,
      scoreWhenLow: l.score, scoreWhenNot: nl.score, low: l, notLow: nl,
    };
  }
  return out;
}

/** Average seconds left after our Nth move (default 15), over games that got that far. */
export function avgClockAfterMove(games: readonly Game[], move = 15): number | null {
  const vals = games.map((g) => myClocks(g)[move - 1]).filter((v): v is number => v !== undefined);
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
}

/** Average seconds left after each move number (1..maxMoves), for the player and for their opponents. */
export function clockCurve(games: readonly Game[], timeClass: string, maxMoves = 40): { me: number[]; opp: number[]; games: number } {
  const sums = { me: new Array(maxMoves).fill(0), opp: new Array(maxMoves).fill(0) };
  const counts = { me: new Array(maxMoves).fill(0), opp: new Array(maxMoves).fill(0) };
  let n = 0;
  for (const g of games) {
    if (g.timeClass !== timeClass || !g.clocks.length) continue;
    n++;
    g.clocks.forEach((c, ply) => {
      const move = Math.floor(ply / 2);
      if (move >= maxMoves) return;
      const mine = (ply % 2 === 0) === (g.color === 'white');
      const k = mine ? 'me' : 'opp';
      sums[k][move] += c;
      counts[k][move]++;
    });
  }
  const avg = (k: 'me' | 'opp') => sums[k].map((s, i) => (counts[k][i] ? Math.round((s / counts[k][i]) * 10) / 10 : NaN));
  return { me: avg('me'), opp: avg('opp'), games: n };
}

/** Of games that reached `move`, how many had at least `seconds` on the player's clock there. */
export function clockRuleKept(games: readonly Game[], timeClass: string, move: number, seconds: number): { kept: number; games: number } {
  let kept = 0, total = 0;
  for (const g of games) {
    if (g.timeClass !== timeClass) continue;
    const c = myClocks(g)[move - 1];
    if (c === undefined) continue;
    total++;
    if (c >= seconds) kept++;
  }
  return { kept, games: total };
}
