/**
 * Personal records (Strava's PRs) from game records alone, in one time control: peak rating, longest win
 * streak, biggest upset win, fastest win, best accuracy (reviewed games). Shown where they happened.
 */
import type { Game } from '../types';

export type RecordKind = 'peak' | 'streak' | 'upset' | 'fastest' | 'accuracy';

export interface PersonalRecord {
  kind: RecordKind;
  gameId: string;
  /** rating, wins, rating points above you, full moves, accuracy % */
  value: number;
  /** when it was set (the game's end) */
  at: number;
  label: string;
}

const MIN_GAMES = 2;
/** a win this short is a gift (abandoned, early timeout), not a record */
const SKIP_HOW = new Set(['abandoned']);
/** a "fastest win" must be a real game: at least this many plies, won on the board */
const MIN_FAST_PLIES = 20;
const FAST_HOW = new Set(['checkmated', 'resigned']);

export function personalRecords(games: readonly Game[], tc: string, accuracy: ReadonlyMap<string, number>): PersonalRecord[] {
  const list = games.filter((g) => g.timeClass === tc).sort((a, b) => a.end - b.end);
  if (list.length < MIN_GAMES) return [];
  const out: PersonalRecord[] = [];
  const rec = (kind: RecordKind, g: Game, value: number, label: string) => out.push({ kind, gameId: g.id, value, at: g.end, label });

  const peak = list.reduce((a, b) => (b.rating > a.rating ? b : a));
  rec('peak', peak, peak.rating, `Peak ${tc} rating: ${peak.rating}`);

  let run = 0, best = 0, bestAt: Game | null = null;
  for (const g of list) {
    run = g.outcome === 'W' ? run + 1 : 0;
    if (run > best) { best = run; bestAt = g; }
  }
  if (bestAt && best >= 2) rec('streak', bestAt, best, `Longest win streak: ${best}`);

  const wins = list.filter((g) => g.outcome === 'W' && !SKIP_HOW.has(g.how));
  const upset = wins.filter((g) => g.oppRating - g.rating > 0).reduce<Game | null>((a, b) => (!a || b.oppRating - b.rating > a.oppRating - a.rating ? b : a), null);
  if (upset) rec('upset', upset, upset.oppRating - upset.rating, `Biggest upset: beat someone ${upset.oppRating - upset.rating} points higher`);

  const fast = wins.filter((g) => g.plies >= MIN_FAST_PLIES && FAST_HOW.has(g.how)).reduce<Game | null>((a, b) => (!a || b.plies < a.plies ? b : a), null);
  if (fast) {
    const moves = Math.ceil(fast.plies / 2);
    rec('fastest', fast, moves, `Fastest win: ${moves} moves`);
  }

  let accBest: Game | null = null;
  for (const g of list) {
    const a = accuracy.get(g.id);
    if (a !== undefined && (!accBest || a > (accuracy.get(accBest.id) ?? -1))) accBest = g;
  }
  if (accBest) {
    const a = accuracy.get(accBest.id)!;
    rec('accuracy', accBest, a, `Best accuracy: ${a.toFixed(1)}`);
  }
  return out;
}

export function recordsByGame(recs: readonly PersonalRecord[]): Map<string, PersonalRecord[]> {
  const m = new Map<string, PersonalRecord[]>();
  for (const r of recs) m.set(r.gameId, [...(m.get(r.gameId) ?? []), r]);
  return m;
}

/** Records set after `since` (the previous visit): what Today calls out. */
export function newRecords(recs: readonly PersonalRecord[], since: number | null): PersonalRecord[] {
  return since === null ? [] : recs.filter((r) => r.at > since);
}
