/**
 * Stripe subscription → the entitlements row. Pure (no Deno or Node APIs) so the webhook and the unit tests
 * share it. The row keeps the subscription's own status; the app and the database (public.is_pro) decide Pro
 * from plan + status + period end, so past_due or a lapsed period stops Pro without another webhook.
 */
export interface SubscriptionLike {
  id: string;
  customer: string | { id: string };
  status: string;
  items: { data: { current_period_end?: number; price?: { recurring?: { interval?: string } | null } }[] };
  /** older API versions put the period on the subscription itself */
  current_period_end?: number;
}

export interface EntitlementRow {
  plan: 'free' | 'pro';
  status: string;
  billing_interval: 'month' | 'year' | null;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  current_period_end: string | null;
}

/** Statuses after which the subscription won't come back on its own. */
const ENDED = new Set(['canceled', 'unpaid', 'incomplete_expired']);

export function entitlementFromSubscription(sub: SubscriptionLike): EntitlementRow {
  const item = sub.items?.data?.[0];
  const end = item?.current_period_end ?? sub.current_period_end ?? null;
  const interval = item?.price?.recurring?.interval;
  return {
    plan: ENDED.has(sub.status) ? 'free' : 'pro',
    status: sub.status,
    billing_interval: interval === 'month' || interval === 'year' ? interval : null,
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
  };
}
