/**
 * Merging training progress from two devices so nothing is lost and the result doesn't depend on which device
 * synced first: sets are unioned, counters keep the larger side, each card keeps its most recently reviewed copy.
 */
import type { TrainState } from '../train/state';
import type { TrainCard } from '../train/cards';

const toTime = (d: Date | string | null | undefined): number => (d ? new Date(d).getTime() : 0);

/** The copy of a card reviewed most recently; on a tie, the one reviewed more often, then the later due date. */
function newerCard(a: TrainCard, b: TrainCard): TrainCard {
  const la = toTime(a.srs.lastReviewAt), lb = toTime(b.srs.lastReviewAt);
  if (la !== lb) return la > lb ? a : b;
  if (a.srs.reps !== b.srs.reps) return a.srs.reps > b.srs.reps ? a : b;
  return toTime(a.srs.dueAt) >= toTime(b.srs.dueAt) ? a : b;
}

const union = (a: readonly string[], b: readonly string[]): string[] => [...new Set([...a, ...b])].sort();

function byKey<T>(items: readonly T[], key: (t: T) => string, pick: (x: T, y: T) => T): T[] {
  const m = new Map<string, T>();
  for (const it of items) {
    const k = key(it);
    const prev = m.get(k);
    m.set(k, prev ? pick(prev, it) : it);
  }
  return [...m.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([, v]) => v);
}

/** Order-independent on purpose: merge(a, b) equals merge(b, a). */
export function mergeTrainState(a: TrainState, b: TrainState): TrainState {
  const played = (s: TrainState) => s.puzzles.solved + s.puzzles.failed;
  // the rating travels with the device that has played more puzzles (ties: the higher rating)
  const lead = played(a) !== played(b) ? (played(a) > played(b) ? a : b) : (a.puzzles.rating >= b.puzzles.rating ? a : b);

  const playouts: TrainState['playouts'] = {};
  for (const id of union(Object.keys(a.playouts), Object.keys(b.playouts))) {
    const x = a.playouts[id], y = b.playouts[id];
    playouts[id] = { tries: Math.max(x?.tries ?? 0, y?.tries ?? 0), won: Math.max(x?.won ?? 0, y?.won ?? 0) };
  }

  const today = !a.today ? b.today : !b.today ? a.today
    : a.today.day !== b.today.day ? (a.today.day > b.today.day ? a.today : b.today)
    : { day: a.today.day, done: Math.max(a.today.done, b.today.done) };

  return {
    deck: byKey([...a.deck, ...b.deck], (c) => c.id, newerCard),
    puzzles: {
      rating: lead.puzzles.rating,
      seen: union(a.puzzles.seen, b.puzzles.seen),
      solved: Math.max(a.puzzles.solved, b.puzzles.solved),
      failed: Math.max(a.puzzles.failed, b.puzzles.failed),
    },
    days: union(a.days, b.days),
    playouts,
    answers: a.answers.total >= b.answers.total ? a.answers : b.answers,
    progress: byKey([...a.progress, ...b.progress], (p) => p.day, (x, y) => (x.games >= y.games ? x : y)),
    pause: {
      seen: union(a.pause.seen, b.pause.seen),
      scores: byKey([...a.pause.scores, ...b.pause.scores], (s) => `${s.day}|${s.pct}`, (x) => x),
    },
    ...(today ? { today } : {}),
    // the later earn-back day wins, so a second device can't win back a second day on the same date
    ...(a.earnedBack || b.earnedBack ? { earnedBack: [a.earnedBack ?? '', b.earnedBack ?? ''].sort().at(-1)! } : {}),
  };
}

/** A synced state came through JSON: check its shape and turn card dates back into Date objects. */
export function fromJson(raw: unknown): TrainState {
  const s = raw as TrainState | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.deck) || !s.puzzles || !Array.isArray(s.days)) {
    throw new Error('Not a training state');
  }
  return {
    ...s,
    deck: s.deck.map((c) => ({
      ...c,
      srs: { ...c.srs, dueAt: new Date(c.srs.dueAt), lastReviewAt: c.srs.lastReviewAt ? new Date(c.srs.lastReviewAt) : null },
    })),
    playouts: s.playouts ?? {},
    answers: s.answers ?? { right: 0, total: 0 },
    progress: s.progress ?? [],
    pause: s.pause ?? { seen: [], scores: [] },
  };
}
