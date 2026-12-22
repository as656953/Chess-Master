/** Free vs Pro: what each unlocks, and whether an entitlements row is Pro right now (mirrors public.is_pro). */

export interface PlanLimits {
  /** recent games checked by Stockfish in the deep review */
  reviewGames: number;
  reviewDepth: number;
  /** first-load cap on Lichess history; null = all of it */
  lichessMax: number | null;
  sync: boolean;
  weeklyEmail: boolean;
}

export const FREE_LIMITS: PlanLimits = { reviewGames: 50, reviewDepth: 12, lichessMax: 1000, sync: false, weeklyEmail: false };
export const PRO_LIMITS: PlanLimits = { reviewGames: 200, reviewDepth: 16, lichessMax: null, sync: true, weeklyEmail: true };

export interface EntitlementView {
  plan: string;
  status: string;
  current_period_end: string | null;
}

export function isProRow(row: EntitlementView | null | undefined, now = new Date()): boolean {
  if (!row || row.plan !== 'pro') return false;
  if (row.status !== 'active' && row.status !== 'trialing') return false;
  return !row.current_period_end || new Date(row.current_period_end) > now;
}

export function limitsFor(pro: boolean): PlanLimits {
  return pro ? PRO_LIMITS : FREE_LIMITS;
}
