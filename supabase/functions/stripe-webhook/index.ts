/**
 * Stripe → entitlements. Every request is verified against the webhook signing secret before anything else.
 * With STRIPE_SECRET_KEY set (production), the subscription is re-read from Stripe, so whatever order events
 * arrive in, the row ends on Stripe's current state. Without it (local tests), the event's own copy is used and
 * only strictly older events are skipped: Stripe's `created` is in whole seconds, so two events in the same
 * second (created as incomplete, then updated to active) must both apply.
 */
import { withSupabase } from 'npm:@supabase/server@1';
import Stripe from 'npm:stripe@^22';
import { entitlementFromSubscription, type SubscriptionLike } from '../_shared/entitlement.ts';
import { env, fail, internal, json, UUID } from '../_shared/http.ts';

const HANDLED = new Set(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']);
const SECRET_KEY = env('STRIPE_SECRET_KEY');
// without a key only the signature helpers are used; with one, subscriptions are re-read from Stripe
const stripe = new Stripe(SECRET_KEY ?? 'sk_test_webhook_only');
const crypto = Stripe.createSubtleCryptoProvider();

export default {
  fetch: withSupabase({ auth: 'none', cors: 'disabled' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    const secret = env('STRIPE_WEBHOOK_SECRET');
    if (!secret) return fail(503, 'Webhook not configured.');
    const body = await req.text();
    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(body, req.headers.get('stripe-signature') ?? '', secret, undefined, crypto);
    } catch (e) {
      console.warn('[webhook] signature rejected', (e as Error).message);
      return fail(400, 'Bad signature.');
    }
    if (!HANDLED.has(event.type)) return json({ received: true, ignored: event.type });

    try {
      const fromEvent = event.data.object as unknown as SubscriptionLike & { metadata?: Record<string, string> };
      // the current state from Stripe beats the event's snapshot, which can arrive out of order
      const sub = SECRET_KEY
        ? (await stripe.subscriptions.retrieve(fromEvent.id)) as unknown as SubscriptionLike & { metadata?: Record<string, string> }
        : fromEvent;
      const row = entitlementFromSubscription(sub);
      const eventAt = new Date(event.created * 1000).toISOString();

      // whose subscription: our user id in metadata (set at checkout), else the customer we created for them
      let userId = sub.metadata?.user_id && UUID.test(sub.metadata.user_id) ? sub.metadata.user_id : null;
      if (!userId) {
        const { data } = await ctx.supabaseAdmin.from('entitlements').select('user_id').eq('stripe_customer_id', row.stripe_customer_id).maybeSingle();
        userId = data?.user_id ?? null;
      }
      if (!userId) {
        console.warn('[webhook] no user for customer', row.stripe_customer_id, event.id);
        return json({ received: true, unmatched: true });
      }

      const { data: current, error: readErr } = await ctx.supabaseAdmin.from('entitlements').select('stripe_event_at').eq('user_id', userId).maybeSingle();
      if (readErr) return internal('webhook:read', readErr);
      // a fresh read from Stripe is always current; an event's own snapshot is skipped only if strictly older
      if (!SECRET_KEY && current?.stripe_event_at && new Date(current.stripe_event_at) > new Date(eventAt)) {
        return json({ received: true, stale: true });
      }
      const { error } = await ctx.supabaseAdmin.from('entitlements').upsert(
        { user_id: userId, ...row, stripe_event_at: eventAt, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
      if (error) return internal('webhook:write', error);
      return json({ received: true, plan: row.plan, status: row.status });
    } catch (e) {
      // a 5xx makes Stripe retry, which is what we want for a transient failure
      return internal('webhook', e);
    }
  }),
};
