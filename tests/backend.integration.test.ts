/**
 * Backend integration against the local Supabase stack: `npm run test:backend` (needs `npx supabase start` and
 * `npx supabase functions serve --env-file supabase/functions/.env`). Skipped in the normal test run.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const URL_ = process.env.SUPABASE_URL ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_local_test_only';
const CRON_SECRET = process.env.CRON_SECRET ?? 'local-cron-secret-for-testing';
const run = !!(URL_ && SERVICE && ANON);

const admin = { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' };

async function newUser() {
  const email = `it-${randomUUID()}@example.test`, password = `pw-${randomUUID()}`;
  const made = await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: admin, body: JSON.stringify({ email, password, email_confirm: true }) });
  const { id } = await made.json();
  const tok = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const { access_token } = await tok.json();
  return { id: id as string, email, jwt: access_token as string };
}

function signed(event: object, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return { body: payload, headers: { 'stripe-signature': `t=${t},v1=${v1}`, 'content-type': 'application/json' } };
}

function subEvent(type: string, userId: string, status: string, created: number, customer = `cus_${userId.slice(0, 8)}`) {
  return {
    id: `evt_${randomUUID()}`, type, created, object: 'event',
    data: { object: {
      id: `sub_${userId.slice(0, 8)}`, object: 'subscription', customer, status, metadata: { user_id: userId },
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, price: { recurring: { interval: 'month' } } }] },
    } },
  };
}

const webhook = (e: object, secret?: string) => {
  const s = signed(e, secret);
  return fetch(`${URL_}/functions/v1/stripe-webhook`, { method: 'POST', headers: s.headers, body: s.body });
};
const entitlement = async (id: string) =>
  (await (await fetch(`${URL_}/rest/v1/entitlements?user_id=eq.${id}&select=plan,status`, { headers: admin })).json())[0];
const syncAs = (u: { id: string; jwt: string }) => fetch(`${URL_}/rest/v1/train_state`, {
  method: 'POST',
  headers: { apikey: ANON, authorization: `Bearer ${u.jwt}`, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify({ user_id: u.id, site: 'lichess', name: 'ericrosen', state: { deck: [], days: ['2026-12-22'], puzzles: { rating: 1300 } } }),
});

describe.runIf(run)('backend (local Supabase)', () => {
  let user: Awaited<ReturnType<typeof newUser>>;
  beforeAll(async () => { user = await newUser(); });

  it('rejects webhook calls without a valid Stripe signature', async () => {
    expect((await webhook(subEvent('customer.subscription.created', user.id, 'active', 1), 'whsec_wrong')).status).toBe(400);
    expect((await fetch(`${URL_}/functions/v1/stripe-webhook`, { method: 'POST', body: '{}' })).status).toBe(400);
  });

  it('a free user cannot sync; after a paid subscription event they can', async () => {
    expect((await syncAs(user)).ok).toBe(false);
    const now = Math.floor(Date.now() / 1000);
    const res = await webhook(subEvent('customer.subscription.created', user.id, 'active', now));
    expect(await res.json()).toMatchObject({ received: true, plan: 'pro', status: 'active' });
    expect(await entitlement(user.id)).toEqual({ plan: 'pro', status: 'active' });
    expect((await syncAs(user)).ok).toBe(true);
  });

  it('ignores an older event that arrives late, and applies a newer cancellation', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect(await (await webhook(subEvent('customer.subscription.updated', user.id, 'canceled', now - 3600))).json()).toMatchObject({ stale: true });
    expect(await entitlement(user.id)).toEqual({ plan: 'pro', status: 'active' });
    await webhook(subEvent('customer.subscription.deleted', user.id, 'canceled', now + 5));
    expect(await entitlement(user.id)).toEqual({ plan: 'free', status: 'canceled' });
    expect((await syncAs(user)).ok).toBe(false);
  });

  it('two events in the same second (created, then updated to active) end on Pro', async () => {
    const u = await newUser();
    const t = Math.floor(Date.now() / 1000) + 60;
    await webhook(subEvent('customer.subscription.created', u.id, 'incomplete', t, `cus_s${u.id.slice(0, 6)}`));
    expect(await entitlement(u.id)).toEqual({ plan: 'pro', status: 'incomplete' });
    const res = await webhook(subEvent('customer.subscription.updated', u.id, 'active', t, `cus_s${u.id.slice(0, 6)}`));
    expect(await res.json()).not.toMatchObject({ stale: true });
    expect(await entitlement(u.id)).toEqual({ plan: 'pro', status: 'active' });
  });

  it('checkout needs a signed-in user, and says so plainly when payments are off', async () => {
    const anon = await fetch(`${URL_}/functions/v1/create-checkout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"interval":"month"}' });
    expect(anon.status).toBe(401);
    const res = await fetch(`${URL_}/functions/v1/create-checkout`, {
      method: 'POST', headers: { authorization: `Bearer ${user.jwt}`, apikey: ANON, 'content-type': 'application/json' }, body: '{"interval":"month"}',
    });
    // no Stripe keys in the local test env: a clear 503, never a stack trace
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'Payments aren’t switched on yet.' });
  });

  it('weekly email: refuses without the cron secret; a dry run previews the email for an opted-in Pro user', async () => {
    const pro = await newUser();
    await webhook(subEvent('customer.subscription.created', pro.id, 'active', Math.floor(Date.now() / 1000), `cus_w${pro.id.slice(0, 6)}`));
    expect((await syncAs(pro)).ok).toBe(true);
    await fetch(`${URL_}/rest/v1/email_prefs`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${pro.jwt}`, 'content-type': 'application/json' }, body: JSON.stringify({ user_id: pro.id, weekly: true }) });
    expect((await fetch(`${URL_}/functions/v1/weekly-email?dry=1`, { method: 'POST' })).status).toBe(401);
    const dry = await (await fetch(`${URL_}/functions/v1/weekly-email?dry=1`, { method: 'POST', headers: { 'x-cron-secret': CRON_SECRET } })).json();
    const mine = dry.emails.find((e: { to: string }) => e.to === pro.email);
    expect(mine.subject).toContain('this week');
    expect(mine.html).toContain('/unsubscribe?token=');
    // one-click unsubscribe from the link in that email
    const link = /href="([^"]+\/unsubscribe\?token=[^"]+)"/.exec(mine.html)![1].replace('&amp;', '&');
    const unsub = await fetch(link.replace(/^https?:\/\/[^/]+/, URL_));
    expect(unsub.status).toBe(200);
    const prefs = await (await fetch(`${URL_}/rest/v1/email_prefs?user_id=eq.${pro.id}&select=weekly`, { headers: admin })).json();
    expect(prefs[0].weekly).toBe(false);
  });
});
