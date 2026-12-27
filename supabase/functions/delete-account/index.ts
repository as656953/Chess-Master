/**
 * Delete the signed-in user's account: cancel any Stripe subscription now (no further charges), then delete the
 * auth user. Every table keyed to the user cascades (see the accounts migration). The body must say
 * { "confirm": "DELETE" } so a stray request can't do it.
 */
import { withSupabase } from 'npm:@supabase/server@1';
import Stripe from 'npm:stripe@^22';
import { env, fail, internal, json } from '../_shared/http.ts';

const LIVE = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    let body: unknown;
    try { body = await req.json(); } catch { return fail(400, 'Send JSON.'); }
    if (!body || typeof body !== 'object' || (body as Record<string, unknown>).confirm !== 'DELETE') return fail(400, 'Confirm with DELETE.');
    const user = ctx.userClaims!;
    const limit = await ctx.supabaseAdmin.rpc('hit_rate_limit', { p_user: user.id, p_bucket: 'delete', p_max: 3, p_window: '10 minutes' });
    if (limit.error) return internal('delete:rate', limit.error);
    if (!limit.data) return fail(429, 'Too many tries. Wait a few minutes and try again.');
    try {
      const { data: ent, error } = await ctx.supabaseAdmin.from('entitlements').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
      if (error) return internal('delete:entitlement', error);
      if (ent?.stripe_customer_id) {
        const key = env('STRIPE_SECRET_KEY');
        // a customer without the key configured would keep being charged: refuse rather than half-delete
        if (!key) return fail(503, 'Billing is unavailable right now, so the subscription can’t be cancelled. Try again later or email us.');
        const stripe = new Stripe(key);
        // every page: a long-time customer can have more than one page of old subscriptions
        for await (const s of stripe.subscriptions.list({ customer: ent.stripe_customer_id, status: 'all', limit: 100 })) {
          if (LIVE.has(s.status)) await stripe.subscriptions.cancel(s.id);
        }
      }
      const del = await ctx.supabaseAdmin.auth.admin.deleteUser(user.id);
      if (del.error) return internal('delete:user', del.error);
      return json({ deleted: true });
    } catch (e) {
      return internal('delete', e);
    }
  }),
};
