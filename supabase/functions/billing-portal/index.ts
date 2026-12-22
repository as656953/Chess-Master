/** Open Stripe's customer portal (change plan, card, invoices, cancel). Signed-in customers only. */
import { withSupabase } from 'npm:@supabase/server@1';
import Stripe from 'npm:stripe@^22';
import { env, fail, internal, json } from '../_shared/http.ts';

const SITE = env('SITE_URL') ?? 'http://localhost:5173';

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    const key = env('STRIPE_SECRET_KEY');
    if (!key) return fail(503, 'Payments aren’t switched on yet.');
    const user = ctx.userClaims!;
    const limit = await ctx.supabaseAdmin.rpc('hit_rate_limit', { p_user: user.id, p_bucket: 'portal', p_max: 10, p_window: '10 minutes' });
    if (limit.error) return internal('portal:rate', limit.error);
    if (!limit.data) return fail(429, 'Too many tries. Wait a few minutes and try again.');
    try {
      const { data: ent } = await ctx.supabaseAdmin.from('entitlements').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
      if (!ent?.stripe_customer_id) return fail(404, 'No billing account yet. Choose a plan first.');
      const session = await new Stripe(key).billingPortal.sessions.create({ customer: ent.stripe_customer_id, return_url: `${SITE}/#account` });
      return json({ url: session.url });
    } catch (e) {
      return internal('portal', e);
    }
  }),
};
