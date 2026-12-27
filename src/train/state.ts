/** Per-player training state in IndexedDB: the card deck and the puzzle rating. */
import type { Source } from '../types';
import { getItem, setItem } from '../store';
import type { TrainCard } from './cards';
import { isDue } from './srs';
import type { Snapshot } from './progress';

export interface PuzzleState {
  rating: number;
  seen: string[];
  solved: number;
  failed: number;
}

export interface TrainState {
  deck: TrainCard[];
  puzzles: PuzzleState;
  /** day keys ("2026-12-21") with at least one finished session, for the streak */
  days: string[];
  /** play-out results by id (game id for conversions, endgame id for endgame drills) */
  playouts: Record<string, { tries: number; won: number }>;
  /** answers to cards, all time */
  answers: { right: number; total: number };
  progress: Snapshot[];
  /** "Pause or play?" (Clock Sense): positions seen and session scores */
  pause: { seen: string[]; scores: { day: string; pct: number }[] };
  /** positions trained today, for the daily goal ring */
  today?: { day: string; done: number };
  /** the day a lost streak was last won back: at most one a day */
  earnedBack?: string;
}

/** Positions a day for the goal ring: about one short session. */
export const DAILY_GOAL = 10;

export function addToday(t: TrainState['today'], n: number, day = todayKey()): NonNullable<TrainState['today']> {
  return { day, done: (t?.day === day ? t.done : 0) + Math.max(0, n) };
}

export function todayDone(t: TrainState['today'], day = todayKey()): number {
  return t?.day === day ? t.done : 0;
}

const key = (site: Source, name: string) => `${site}:${name.toLowerCase()}:train`;

/**
 * One live TrainState object per player, shared by every screen and background job, so a save can never
 * write back an older copy (each caller mutates the same object; saves serialize it as it is now).
 */
const live = new Map<string, Promise<TrainState>>();

/** Drop the in-memory copy after the player's data is deleted, so a stale object can't be saved back. */
export function forgetLiveTrain(site: Source, name: string): void {
  live.delete(key(site, name));
}

/** Optional sync (accounts): told when a player's state is first loaded and whenever it is saved. */
export interface TrainSyncHook {
  loaded(site: Source, name: string, s: TrainState): void;
  saved(site: Source, name: string, s: TrainState): void;
}
let syncHook: TrainSyncHook | null = null;

export function setTrainSync(h: TrainSyncHook | null): void {
  syncHook = h;
}

export function loadTrain(site: Source, name: string, startRating: number): Promise<TrainState> {
  const k = key(site, name);
  let p = live.get(k);
  if (!p) {
    p = readTrain(site, name, startRating);
    live.set(k, p);
    void p.then((s) => syncHook?.loaded(site, name, s));
  }
  return p;
}

async function readTrain(site: Source, name: string, startRating: number): Promise<TrainState> {
  const s = await getItem<TrainState>(key(site, name));
  return {
    deck: s?.deck ?? [],
    puzzles: s?.puzzles ?? { rating: Math.max(600, startRating), seen: [], solved: 0, failed: 0 },
    days: s?.days ?? [],
    playouts: s?.playouts ?? {},
    answers: s?.answers ?? { right: 0, total: 0 },
    progress: s?.progress ?? [],
    pause: s?.pause ?? { seen: [], scores: [] },
    today: s?.today,
  };
}

export async function saveTrain(site: Source, name: string, s: TrainState): Promise<void> {
  await setItem(key(site, name), s);
  syncHook?.saved(site, name, s);
}

export function dueCards(deck: readonly TrainCard[], now = new Date()): TrainCard[] {
  return deck.filter((c) => isDue(c.srs, now)).sort((a, b) => new Date(a.srs.dueAt).getTime() - new Date(b.srs.dueAt).getTime());
}

/** How often each theme shows up in the player's own mistakes, most frequent first. */
export function weakThemes(deck: readonly TrainCard[]): { theme: string; weight: number }[] {
  const m = new Map<string, number>();
  for (const c of deck) {
    if (c.kind !== 'mistake' && c.kind !== 'punish') continue;
    for (const t of c.themes) if (t !== 'punish') m.set(t, (m.get(t) ?? 0) + 1 + c.srs.lapses);
  }
  return [...m].map(([theme, weight]) => ({ theme, weight })).sort((a, b) => b.weight - a.weight);
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Consecutive days with training, ending today or yesterday. */
export function streak(days: readonly string[], now = new Date()): number {
  const set = new Set(days);
  let n = 0;
  const d = new Date(now);
  if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/**
 * The streak with one "freeze" a week: a single missed day is bridged when the day before it was trained and no
 * other freeze was used in the 7 days after it. Frozen days keep the streak alive but don't add to it.
 */
export function streakInfo(days: readonly string[], now = new Date()): { n: number; frozen: string[] } {
  const set = new Set(days);
  const d = new Date(now);
  if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  const frozen: string[] = [];
  let sinceFreeze = Infinity;
  for (;;) {
    if (set.has(todayKey(d))) { n++; sinceFreeze++; d.setDate(d.getDate() - 1); continue; }
    const before = new Date(d);
    before.setDate(before.getDate() - 1);
    if (!set.has(todayKey(before)) || sinceFreeze < 7) break;
    frozen.push(todayKey(d));
    sinceFreeze = 0;
    d.setDate(d.getDate() - 1);
  }
  return { n, frozen };
}

export interface EarnBack {
  /** the day that broke the streak, which a double session today wins back */
  missed: string;
  /** the streak once it's back, counting today */
  restores: number;
}

/** How far back a broken day can still be won back. */
const EARN_BACK_DAYS = 7;

/**
 * Earn back a lost streak (Duolingo's lesson: earning beats buying protection). The streak covers a run of days
 * ending today, trained or frozen; the day before that run broke it. If that day is within the last week and
 * filling it joins an earlier run, a double goal today wins it back.
 */
export function earnBackOffer(days: readonly string[], now = new Date()): EarnBack | null {
  const today = todayKey(now);
  const base = days.includes(today) ? [...days] : [...days, today];
  const s = streakInfo(base, now);
  const covered = s.n + s.frozen.length;
  if (covered > EARN_BACK_DAYS) return null;
  const d = new Date(now);
  d.setDate(d.getDate() - covered);
  const missed = todayKey(d);
  const restores = streakInfo([...base, missed], now).n;
  return restores >= s.n + 2 ? { missed, restores } : null;
}

/** With today's double goal reached, the broken day counts again; otherwise the days come back unchanged. */
export function applyEarnBack(days: readonly string[], doneToday: number, now = new Date(), lastEarnBack?: string): readonly string[] {
  // one double goal wins back one day: a second session the same day doesn't erase an older break too
  if (lastEarnBack === todayKey(now)) return days;
  const offer = earnBackOffer(days, now);
  return offer && doneToday >= DAILY_GOAL * 2 ? [...days, offer.missed] : days;
}

/** Cards a day, at most: after missed days the backlog spreads over the next days instead of landing at once. */
export const DAILY_CARD_CAP = 20;

export function todaysCards<T>(due: readonly T[], cap = DAILY_CARD_CAP): { today: T[]; waiting: number } {
  return { today: due.slice(0, cap), waiting: Math.max(0, due.length - cap) };
}

/** A game reviewed in the viewer counts toward the streak, like a training session. */
export async function markActiveDay(site: Source, name: string, startRating: number, day = todayKey()): Promise<void> {
  const s = await loadTrain(site, name, startRating);
  if (s.days.includes(day)) return;
  s.days = [...s.days, day];
  await saveTrain(site, name, s);
}
