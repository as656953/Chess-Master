/** Start a Stripe Checkout for Pro (monthly or yearly). Signed-in users only; rate limited. */
import { withSupabase } from 'npm:@supabase/server@1';
import Stripe from 'npm:stripe@^22';
import { env, fail, internal, json } from '../_shared/http.ts';

const SITE = env('SITE_URL') ?? 'http://localhost:5173';
const TRIAL_DAYS = 7;

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    const user = ctx.userClaims!;
    const key = env('STRIPE_SECRET_KEY');
    const prices = { month: env('STRIPE_PRICE_MONTH'), year: env('STRIPE_PRICE_YEAR') };
    if (!key || !prices.month || !prices.year) return fail(503, 'Payments aren’t switched on yet.');

    const limit = await ctx.supabaseAdmin.rpc('hit_rate_limit', { p_user: user.id, p_bucket: 'checkout', p_max: 5, p_window: '10 minutes' });
    if (limit.error) return internal('checkout:rate', limit.error);
    if (!limit.data) return fail(429, 'Too many tries. Wait a few minutes and try again.');

    let interval: 'month' | 'year';
    try {
      const body = await req.json();
      if (body?.interval !== 'month' && body?.interval !== 'year') return fail(400, 'Choose monthly or yearly.');
      interval = body.interval;
    } catch {
      return fail(400, 'Choose monthly or yearly.');
    }

    try {
      const pro = await ctx.supabaseAdmin.rpc('is_pro', { uid: user.id });
      if (pro.data) return fail(409, 'You already have Pro. Manage it from your account.');
      const stripe = new Stripe(key);
      const { data: ent } = await ctx.supabaseAdmin.from('entitlements').select('stripe_customer_id, stripe_subscription_id').eq('user_id', user.id).maybeSingle();
      // one free trial per person: only someone who has never had a subscription gets the 7 days
      const trial = !ent?.stripe_subscription_id;
      let customer = ent?.stripe_customer_id as string | undefined;
      if (!customer) {
        const c = await stripe.customers.create({ email: user.email ?? undefined, metadata: { user_id: user.id } });
        customer = c.id;
        const saved = await ctx.supabaseAdmin.from('entitlements')
          .upsert({ user_id: user.id, stripe_customer_id: customer, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (saved.error) return internal('checkout:customer', saved.error);
      }
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer,
        client_reference_id: user.id,
        line_items: [{ price: prices[interval], quantity: 1 }],
        subscription_data: { metadata: { user_id: user.id }, ...(trial ? { trial_period_days: TRIAL_DAYS } : {}) },
        allow_promotion_codes: true,
        success_url: `${SITE}/#account?checkout=done`,
        cancel_url: `${SITE}/#pricing`,
      });
      return json({ url: session.url });
    } catch (e) {
      return internal('checkout', e);
    }
  }),
};
