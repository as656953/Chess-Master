/** A personal stop rule: how results change with a losing streak and with session length. Engine-free. */
import type { Game, WDL } from '../types';
import { wdl } from './wdl';

/** Games further apart than this start a new session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;
/** Fewest games a bucket needs before we say anything about it. */
export const MIN_BUCKET = 30;
/** How far below normal (score points) a bucket must fall to become a rule. */
export const DROP = 8;

export const SESSION_BUCKETS = ['1-3', '4-6', '7-10', '11+'] as const;
export type SessionBucket = (typeof SESSION_BUCKETS)[number];

const bucketOf = (k: number): SessionBucket => (k <= 3 ? '1-3' : k <= 6 ? '4-6' : k <= 10 ? '7-10' : '11+');

export interface SessionStats {
  /** index = losses in a row just before the game, in the same session; 3 means 3 or more */
  byStreak: WDL[];
  /** by the game's position in its session (1 = first game) */
  bySessionGame: Record<SessionBucket, WDL>;
}

export function sessionStats(input: readonly Pick<Game, 'end' | 'outcome'>[]): SessionStats {
  const games = [...input].sort((a, b) => a.end - b.end);
  const streakGroups: Pick<Game, 'outcome'>[][] = [[], [], [], []];
  const sessionGroups = Object.fromEntries(SESSION_BUCKETS.map((b) => [b, [] as Pick<Game, 'outcome'>[]])) as Record<SessionBucket, Pick<Game, 'outcome'>[]>;
  let streak = 0, nth = 0;
  games.forEach((g, i) => {
    const fresh = i === 0 || g.end - games[i - 1].end >= SESSION_GAP_MS;
    if (fresh) { streak = 0; nth = 0; }
    nth++;
    streakGroups[Math.min(streak, 3)].push(g);
    sessionGroups[bucketOf(nth)].push(g);
    streak = g.outcome === 'L' ? streak + 1 : 0;
  });
  return {
    byStreak: streakGroups.map((x) => wdl(x)),
    bySessionGame: Object.fromEntries(SESSION_BUCKETS.map((b) => [b, wdl(sessionGroups[b])])) as Record<SessionBucket, WDL>,
  };
}

export interface StopRule {
  /** stop after this many losses in a row */
  afterLosses: number;
  scoreAfter: number;
  /** score when not on a losing streak */
  baseline: number;
  games: number;
  /** optional: cap a session before this bucket */
  sessionCap: { from: SessionBucket; score: number; fresh: number } | null;
}

/** The first losing streak (1, 2 or 3+) after which the player clearly scores worse. Null if no rule is earned. */
export function stopRule(s: SessionStats): StopRule | null {
  const base = s.byStreak[0];
  if (base.n < MIN_BUCKET) return null;
  for (let k = 1; k <= 3; k++) {
    const b = s.byStreak[k];
    if (b.n >= MIN_BUCKET && base.score - b.score >= DROP) {
      return { afterLosses: k, scoreAfter: b.score, baseline: base.score, games: b.n, sessionCap: sessionCap(s) };
    }
  }
  return null;
}

function sessionCap(s: SessionStats): StopRule['sessionCap'] {
  const fresh = s.bySessionGame['1-3'];
  if (fresh.n < MIN_BUCKET) return null;
  for (const b of SESSION_BUCKETS.slice(1)) {
    const x = s.bySessionGame[b];
    if (x.n >= MIN_BUCKET && fresh.score - x.score >= DROP) return { from: b, score: x.score, fresh: fresh.score };
  }
  return null;
}
