/**
 * The command palette's search, the pure part: commands (go somewhere, do something) and games
 * ("loss caro" = your Caro-Kann losses). view.ts draws the dialog.
 */
import type { Game } from '../types';

export interface Command {
  id: string;
  label: string;
  /** other words that should find it ("practice" finds Train) */
  keywords: readonly string[];
  /** a short note on the right: a key, or where it goes */
  hint?: string;
  run: () => void;
}

export interface GameQuery {
  result: 'W' | 'D' | 'L' | null;
  color: 'white' | 'black' | null;
  timeClass: string | null;
  /** 0–11 */
  month: number | null;
  words: string[];
}

const RESULTS: Record<string, GameQuery['result']> = {
  win: 'W', wins: 'W', won: 'W', loss: 'L', losses: 'L', lost: 'L', lose: 'L', draw: 'D', draws: 'D', drew: 'D', drawn: 'D',
};
const TIME_CLASSES = new Set(['bullet', 'blitz', 'rapid', 'daily', 'classical']);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** filler a player might type that matches nothing */
const STOP = new Set(['vs', 'v', 'against', 'with', 'as', 'in', 'the', 'game', 'games']);

export function parseQuery(q: string): GameQuery {
  const out: GameQuery = { result: null, color: null, timeClass: null, month: null, words: [] };
  for (const raw of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (raw in RESULTS) out.result = RESULTS[raw];
    else if (raw === 'white' || raw === 'black') out.color = raw;
    else if (TIME_CLASSES.has(raw)) out.timeClass = raw;
    else if (isMonthWord(raw)) out.month = MONTHS.indexOf(raw.slice(0, 3));
    else if (!STOP.has(raw)) out.words.push(raw);
  }
  return out;
}

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** "dec" and "december" are months; "decline" is not */
function isMonthWord(w: string): boolean {
  return MONTH_NAMES.some((m) => m.startsWith(w) && w.length >= 3);
}

/** Games that match every part of the query, newest first. An empty query finds nothing (commands show instead). */
export function searchGames(games: readonly Game[], q: string, limit = 8): Game[] {
  const p = parseQuery(q);
  if (!p.result && !p.color && !p.timeClass && p.month === null && !p.words.length) return [];
  return games
    .filter((g) => g.pgn
      && (!p.result || g.outcome === p.result)
      && (!p.color || g.color === p.color)
      && (!p.timeClass || g.timeClass === p.timeClass)
      && (p.month === null || new Date(g.end).getMonth() === p.month)
      && p.words.every((w) => g.opp.toLowerCase().includes(w) || g.opening.toLowerCase().includes(w)))
    .sort((a, b) => b.end - a.end)
    .slice(0, limit);
}

/** Every word must match the label or a keyword; a label that starts with the query ranks first. */
export function searchCommands(cmds: readonly Command[], q: string): Command[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...cmds];
  const scored: { c: Command; s: number }[] = [];
  for (const c of cmds) {
    const label = c.label.toLowerCase();
    const hay = [label, ...c.keywords.map((k) => k.toLowerCase())];
    if (!words.every((w) => hay.some((h) => h.includes(w)))) continue;
    const labelWords = label.split(/\s+/);
    const s = words.reduce((acc, w) => acc + (labelWords.some((lw) => lw.startsWith(w)) ? 3 : label.includes(w) ? 2 : 1), 0);
    scored.push({ c, s });
  }
  return scored.sort((a, b) => b.s - a.s).map((x) => x.c);
}
