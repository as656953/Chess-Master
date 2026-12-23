/**
 * Weekly progress emails for Pro users who opted in. Called by a scheduled job with the CRON_SECRET header.
 * Without RESEND_API_KEY and EMAIL_FROM it sends nothing; ?dry=1 returns the emails it would send, for preview.
 */
import { withSupabase } from 'npm:@supabase/server@1';
import { weeklyEmail } from '../_shared/weekly.ts';
import { env, fail, internal, json, safeEqual } from '../_shared/http.ts';

const SITE = env('SITE_URL') ?? 'http://localhost:5173';
const FUNCTIONS = env('PUBLIC_FUNCTIONS_URL') ?? `${env('SUPABASE_URL') ?? ''}/functions/v1`;
const BATCH = 200;

export default {
  fetch: withSupabase({ auth: 'none', cors: 'disabled' }, async (req, ctx) => {
    const secret = env('CRON_SECRET');
    if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) return fail(401, 'Not allowed.');
    const dry = new URL(req.url).searchParams.get('dry') === '1';
    const resend = env('RESEND_API_KEY'), from = env('EMAIL_FROM');
    if (!dry && (!resend || !from)) return json({ sent: 0, skipped: 'email sending is not configured' });

    try {
      const weekAgo = new Date(Date.now() - 6 * 86400_000).toISOString();
      const { data: prefs, error } = await ctx.supabaseAdmin.from('email_prefs')
        .select('user_id, unsubscribe_token, last_sent_at')
        .eq('weekly', true)
        .or(`last_sent_at.is.null,last_sent_at.lt.${weekAgo}`)
        .limit(BATCH);
      if (error) return internal('weekly:prefs', error);

      const today = new Date().toISOString().slice(0, 10);
      const out: { to: string; subject: string; html?: string }[] = [];
      for (const p of prefs ?? []) {
        const pro = await ctx.supabaseAdmin.rpc('is_pro', { uid: p.user_id });
        if (!pro.data) continue;
        const { data: rows } = await ctx.supabaseAdmin.from('train_state').select('name, state, updated_at')
          .eq('user_id', p.user_id).order('updated_at', { ascending: false }).limit(1);
        const row = rows?.[0];
        if (!row) continue;
        const { data: u } = await ctx.supabaseAdmin.auth.admin.getUserById(p.user_id);
        const to = u?.user?.email;
        if (!to) continue;
        const email = weeklyEmail({
          player: row.name, state: row.state, today, siteUrl: SITE,
          unsubscribeUrl: `${FUNCTIONS}/unsubscribe?token=${p.unsubscribe_token}`,
        });
        if (dry) { out.push({ to, subject: email.subject, html: email.html }); continue; }
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: `Bearer ${resend}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            from, to, subject: email.subject, html: email.html, text: email.text,
            headers: { 'List-Unsubscribe': `<${FUNCTIONS}/unsubscribe?token=${p.unsubscribe_token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          }),
        });
        if (!res.ok) { console.error('[weekly] send failed', res.status, await res.text()); continue; }
        await ctx.supabaseAdmin.from('email_prefs').update({ last_sent_at: new Date().toISOString() }).eq('user_id', p.user_id);
        out.push({ to, subject: email.subject });
      }
      return json(dry ? { dry: true, emails: out } : { sent: out.length });
    } catch (e) {
      return internal('weekly', e);
    }
  }),
};
