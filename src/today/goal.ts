/**
 * A rating goal ("1500 blitz by March") with an honest projection: a straight line through the last 90 days of
 * ratings. When the line doesn't get there, we say so and show the pace it would take.
 */
export interface Goal {
  target: number;
  /** deadline, ms */
  by: number;
  tc: string;
}

export interface Projection {
  status: 'reached' | 'on-pace' | 'behind' | 'unknown';
  /** rating points a week, from the trend */
  perWeek: number;
  /** points a week it would take from today */
  neededPerWeek: number;
  current: number | null;
}

const DAY = 86_400_000;
const WINDOW = 90 * DAY;
const MIN_POINTS = 8;
const MIN_RATING = 100, MAX_RATING = 3500;

export function projectGoal(points: readonly { t: number; rating: number }[], goal: Pick<Goal, 'target' | 'by'>, now: number): Projection {
  const pts = points.filter((p) => p.t >= now - WINDOW && p.t <= now);
  const current = pts.at(-1)?.rating ?? points.at(-1)?.rating ?? null;
  const weeksLeft = Math.max((goal.by - now) / (7 * DAY), 1 / 7);
  const needed = current === null ? 0 : Math.round(((goal.target - current) / weeksLeft) * 10) / 10;
  if (current !== null && current >= goal.target) return { status: 'reached', perWeek: 0, neededPerWeek: 0, current };
  if (pts.length < MIN_POINTS || current === null) return { status: 'unknown', perWeek: 0, neededPerWeek: needed, current };
  // least squares, x in days
  const xs = pts.map((p) => (p.t - now) / DAY), ys = pts.map((p) => p.rating);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = sxx ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx : 0;
  const perWeek = Math.round(slope * 7 * 10) / 10;
  return { status: perWeek >= needed && perWeek > 0 ? 'on-pace' : 'behind', perWeek, neededPerWeek: needed, current };
}

/** A stored goal came from localStorage: keep it only if every field makes sense. */
export function parseGoal(raw: string | null): Goal | null {
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (!o || typeof o !== 'object') return null;
    const { target, by, tc } = o as Record<string, unknown>;
    if (typeof target !== 'number' || !Number.isInteger(target) || target < MIN_RATING || target > MAX_RATING) return null;
    if (typeof by !== 'number' || !Number.isFinite(by) || typeof tc !== 'string' || !/^[a-z]{3,16}$/i.test(tc)) return null;
    return { target, by, tc };
  } catch {
    return null;
  }
}

const key = (site: string, name: string) => `cc:goal:${site}:${name.toLowerCase()}`;

export function loadGoal(site: string, name: string): Goal | null {
  try { return parseGoal(localStorage.getItem(key(site, name))); } catch { return null; }
}

export function saveGoal(site: string, name: string, goal: Goal | null): void {
  try {
    if (goal) localStorage.setItem(key(site, name), JSON.stringify(goal));
    else localStorage.removeItem(key(site, name));
  } catch { /* storage unavailable: the goal lasts this visit only */ }
}
