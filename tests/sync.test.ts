import { describe, expect, it } from 'vitest';
import { mergeTrainState, fromJson } from '../src/account/merge';
import { isProRow, limitsFor, FREE_LIMITS, PRO_LIMITS } from '../src/account/plan';
import { entitlementFromSubscription } from '../supabase/functions/_shared/entitlement';
import type { TrainState } from '../src/train/state';
import type { TrainCard } from '../src/train/cards';

const card = (id: string, lastReviewAt: string | null, reps: number): TrainCard => ({
  id, kind: 'mistake', fen: 'f', orientation: 'white', solution: ['e2e4'], prompt: 'p', themes: [], createdAt: 1,
  srs: { dueAt: new Date('2026-12-30'), lastReviewAt: lastReviewAt ? new Date(lastReviewAt) : null, reps, lapses: 0, stability: 1, difficulty: 5 },
});

const state = (o: Partial<TrainState>): TrainState => ({
  deck: [], puzzles: { rating: 1200, seen: [], solved: 0, failed: 0 }, days: [], playouts: {},
  answers: { right: 0, total: 0 }, progress: [], pause: { seen: [], scores: [] }, ...o,
});

describe('mergeTrainState: two devices, nothing lost', () => {
  it('keeps every card, and the more recently reviewed copy of a card on both', () => {
    const a = state({ deck: [card('x', '2026-12-20', 3), card('only-a', null, 0)] });
    const b = state({ deck: [card('x', '2026-12-21', 4), card('only-b', null, 0)] });
    const m = mergeTrainState(a, b);
    expect(m.deck.map((c) => c.id).sort()).toEqual(['only-a', 'only-b', 'x']);
    expect(m.deck.find((c) => c.id === 'x')!.srs.reps).toBe(4);
  });
  it('unions streak days and seen puzzles, keeps the bigger counters', () => {
    const a = state({ days: ['2026-12-20', '2026-12-21'], puzzles: { rating: 1250, seen: ['p1', 'p2'], solved: 10, failed: 4 }, answers: { right: 5, total: 9 } });
    const b = state({ days: ['2026-12-21', '2026-12-22'], puzzles: { rating: 1190, seen: ['p2', 'p3'], solved: 3, failed: 1 }, answers: { right: 7, total: 12 } });
    const m = mergeTrainState(a, b);
    expect(m.days).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
    expect(m.puzzles.seen.sort()).toEqual(['p1', 'p2', 'p3']);
    // the rating comes with the side that has played more puzzles
    expect(m.puzzles).toMatchObject({ rating: 1250, solved: 10, failed: 4 });
    expect(m.answers).toEqual({ right: 7, total: 12 });
  });
  it('playouts keep the best per position; today keeps the later day or the bigger count', () => {
    const a = state({ playouts: { g1: { tries: 3, won: 1 } }, today: { day: '2026-12-22', done: 4 } });
    const b = state({ playouts: { g1: { tries: 2, won: 2 }, g2: { tries: 1, won: 0 } }, today: { day: '2026-12-22', done: 7 } });
    const m = mergeTrainState(a, b);
    expect(m.playouts).toEqual({ g1: { tries: 3, won: 2 }, g2: { tries: 1, won: 0 } });
    expect(m.today).toEqual({ day: '2026-12-22', done: 7 });
    expect(mergeTrainState(state({ today: { day: '2026-12-21', done: 9 } }), state({ today: { day: '2026-12-22', done: 1 } })).today).toEqual({ day: '2026-12-22', done: 1 });
  });
  it('progress snapshots and pause scores are unioned by day', () => {
    const snap = (day: string, games: number) => ({ day, games, blundersPerGame: 1, hungPieceGames: 0, thrownRate: 0, under10Share: 0, puzzleRating: 1200 }) as TrainState['progress'][number];
    const m = mergeTrainState(
      state({ progress: [snap('2026-12-20', 50)], pause: { seen: ['a'], scores: [{ day: '2026-12-20', pct: 60 }] } }),
      state({ progress: [snap('2026-12-20', 50), snap('2026-12-22', 51)], pause: { seen: ['b'], scores: [{ day: '2026-12-22', pct: 70 }] } }),
    );
    expect(m.progress.map((p) => p.day)).toEqual(['2026-12-20', '2026-12-22']);
    expect(m.pause.seen.sort()).toEqual(['a', 'b']);
    expect(m.pause.scores.map((s) => s.pct)).toEqual([60, 70]);
  });
  it('is the same whichever device goes first', () => {
    const a = state({ deck: [card('x', '2026-12-20', 3)], days: ['2026-12-20'] });
    const b = state({ deck: [card('x', '2026-12-21', 4)], days: ['2026-12-22'] });
    expect(mergeTrainState(a, b)).toEqual(mergeTrainState(b, a));
  });
});

describe('fromJson: synced state comes back with real dates', () => {
  it('turns card dates back into Date objects so due cards still work', () => {
    const s = fromJson(JSON.parse(JSON.stringify(state({ deck: [card('x', '2026-12-20', 1)] }))));
    expect(s.deck[0].srs.dueAt).toBeInstanceOf(Date);
    expect(s.deck[0].srs.lastReviewAt).toBeInstanceOf(Date);
  });
  it('rejects something that is not a training state', () => {
    expect(() => fromJson({ hello: 1 })).toThrow();
    expect(() => fromJson(null)).toThrow();
  });
});

describe('plan', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  it('Pro only while active or trialing and inside the paid period', () => {
    expect(isProRow({ plan: 'pro', status: 'active', current_period_end: '2027-01-22T00:00:00Z' }, now)).toBe(true);
    expect(isProRow({ plan: 'pro', status: 'trialing', current_period_end: null }, now)).toBe(true);
    expect(isProRow({ plan: 'pro', status: 'past_due', current_period_end: '2027-01-22T00:00:00Z' }, now)).toBe(false);
    expect(isProRow({ plan: 'pro', status: 'active', current_period_end: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(isProRow({ plan: 'free', status: 'active', current_period_end: null }, now)).toBe(false);
    expect(isProRow(null, now)).toBe(false);
  });
  it('limits: Pro reviews more games, deeper, with full Lichess history', () => {
    expect(limitsFor(false)).toBe(FREE_LIMITS);
    expect(limitsFor(true)).toBe(PRO_LIMITS);
    expect(PRO_LIMITS.reviewGames).toBeGreaterThan(FREE_LIMITS.reviewGames);
    expect(PRO_LIMITS.reviewDepth).toBeGreaterThan(FREE_LIMITS.reviewDepth);
    expect(PRO_LIMITS.lichessMax).toBeNull();
  });
});

describe('entitlementFromSubscription (Stripe webhook)', () => {
  const sub = (o: Record<string, unknown> = {}) => ({
    id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false,
    items: { data: [{ current_period_end: 1800000000, price: { recurring: { interval: 'year' } } }] }, ...o,
  });
  it('an active subscription is Pro until the end of its period', () => {
    expect(entitlementFromSubscription(sub())).toEqual({
      plan: 'pro', status: 'active', billing_interval: 'year', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1',
      current_period_end: new Date(1800000000 * 1000).toISOString(),
    });
  });
  it('a canceled or unpaid subscription drops to free, keeping the Stripe ids', () => {
    for (const status of ['canceled', 'unpaid', 'incomplete_expired']) {
      expect(entitlementFromSubscription(sub({ status }))).toMatchObject({ plan: 'free', status, stripe_customer_id: 'cus_1' });
    }
  });
  it('past_due keeps the record but is not Pro (the app checks status)', () => {
    expect(entitlementFromSubscription(sub({ status: 'past_due' }))).toMatchObject({ plan: 'pro', status: 'past_due' });
  });
  it('accepts an expanded customer object', () => {
    expect(entitlementFromSubscription(sub({ customer: { id: 'cus_9' } })).stripe_customer_id).toBe('cus_9');
  });
});

import { weeklyEmail, weeklySummary } from '../supabase/functions/_shared/weekly';

describe('weekly email', () => {
  const base = {
    player: 'EricRosen', today: '2026-12-22', siteUrl: 'https://coach.example', unsubscribeUrl: 'https://x.example/unsubscribe?token=abc',
    state: {
      days: ['2026-12-14', '2026-12-17', '2026-12-20', '2026-12-22'],
      deck: [{ srs: { dueAt: '2026-12-21T00:00:00Z' } }, { srs: { dueAt: '2026-12-22T09:00:00Z' } }, { srs: { dueAt: '2027-01-05T00:00:00Z' } }],
      puzzles: { rating: 1290 },
      progress: [{ day: '2026-12-10', puzzleRating: 1240 }, { day: '2026-12-15', puzzleRating: 1260 }, { day: '2026-12-21', puzzleRating: 1285 }],
    },
  };
  it('counts this week’s training days, due cards and the rating change', () => {
    expect(weeklySummary(base)).toEqual({ trained: 3, due: 2, rating: 1290, delta: 30 });
  });
  it('builds subject, html and text with the unsubscribe link, escaping the name', () => {
    const e = weeklyEmail({ ...base, player: '<b>Eric</b>' });
    expect(e.subject).toBe('You trained 3 days this week: 2 cards due');
    expect(e.html).toContain('&lt;b&gt;Eric&lt;/b&gt;');
    expect(e.html).not.toContain('<b>Eric</b>');
    expect(e.html).toContain('https://x.example/unsubscribe?token=abc');
    expect(e.text).toContain('Puzzle rating 1290 (+30 this week).');
  });
  it('a week off gets a nudge, not a report', () => {
    expect(weeklyEmail({ ...base, state: { ...base.state, days: ['2026-12-01'] } }).subject).toBe('2 cards waiting: ten minutes keeps the streak alive');
  });
});

describe('earn-back day across devices (regression)', () => {
  it('keeps the later day, so a second device can’t win back another day on the same date', () => {
    const m = mergeTrainState(state({ earnedBack: '2026-12-20' }), state({ earnedBack: '2026-12-27' }));
    expect(m.earnedBack).toBe('2026-12-27');
    expect('earnedBack' in mergeTrainState(state({}), state({}))).toBe(false);
  });
});
