/** One-click unsubscribe from the weekly email (GET from the link, POST from mail clients' List-Unsubscribe). */
import { withSupabase } from 'npm:@supabase/server@1';
import { UUID } from '../_shared/http.ts';

const page = (title: string, body: string, status = 200) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
  <body style="font-family:Arial,sans-serif;background:#312e2b;color:#f4f2ec;padding:40px 20px"><h1 style="font-size:22px">${title}</h1><p>${body}</p></body>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
);

export default {
  fetch: withSupabase({ auth: 'none', cors: 'disabled' }, async (req, ctx) => {
    if (req.method !== 'GET' && req.method !== 'POST') return page('Not allowed', 'Use the link in the email.', 405);
    const token = new URL(req.url).searchParams.get('token') ?? '';
    if (!UUID.test(token)) return page('That link doesn’t look right', 'Open the unsubscribe link from the email again.', 400);
    const { error } = await ctx.supabaseAdmin.from('email_prefs').update({ weekly: false }).eq('unsubscribe_token', token);
    if (error) {
      console.error('[unsubscribe]', error);
      return page('Something went wrong', 'Please try the link again in a minute.', 500);
    }
    return page('You’re unsubscribed', 'You won’t get the weekly Chess Coach email any more. You can turn it back on from your account.');
  }),
};
