/**
 * Accounts end to end on the local Supabase stack (npm run e2e:accounts): magic-link sign-in through the local
 * mail catcher, checkout refusing politely without Stripe keys, Pro through a signed Stripe event, and sync:
 * one device uploads, another picks the progress up.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';

const SUPABASE = process.env.SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const MAILPIT = process.env.MAILPIT_URL!;
const WEBHOOK_SECRET = 'whsec_local_test_only';
const GAMES = readFileSync(new URL('../tests/fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');
const admin = { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' };

async function mockLichess(ctx: BrowserContext) {
  await ctx.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await ctx.route('https://lichess.org/api/games/user/**', (r) => r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: GAMES }));
}

/** The newest magic link sent to this address, from the local mail catcher. */
async function magicLink(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const id = found.messages?.[0]?.ID;
    if (id) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const link = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(msg.HTML ?? '')?.[1];
      if (link) return link.replaceAll('&amp;', '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no sign-in email for ${email}`);
}

async function signIn(page: Page, email: string) {
  await page.goto('/#account');
  await page.fill('#signin-email', email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.locator('#signin-msg')).toContainText(`Check ${email}`);
  await page.goto(await magicLink(email));
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible({ timeout: 20_000 });
}

async function userId(email: string): Promise<string> {
  const res = await (await fetch(`${SUPABASE}/auth/v1/admin/users?per_page=1000`, { headers: admin })).json();
  return res.users.find((u: { email: string }) => u.email === email).id;
}

async function makePro(uid: string) {
  const event = {
    id: `evt_${randomUUID()}`, object: 'event', type: 'customer.subscription.created', created: Math.floor(Date.now() / 1000),
    data: { object: {
      id: `sub_${uid.slice(0, 8)}`, object: 'subscription', customer: `cus_${uid.slice(0, 8)}`, status: 'active', metadata: { user_id: uid },
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, price: { recurring: { interval: 'year' } } }] },
    } },
  };
  const body = JSON.stringify(event), t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
  const res = await fetch(`${SUPABASE}/functions/v1/stripe-webhook`, { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${sig}` }, body });
  expect(res.ok).toBe(true);
}

async function openPlayer(page: Page) {
  await page.goto('/#report');
  if (!(await page.locator('.poster h1').isVisible().catch(() => false))) {
    await page.goto('/');
    await page.locator('.site').getByText('Lichess').click();
    await page.fill('#username', 'EricRosen');
    await page.getByRole('button', { name: 'Analyze my games' }).click();
  }
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
}

test('sign in, Pro through Stripe, and training progress syncs to a second device', async ({ browser }) => {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.test`;

  // ---- device A
  const a = await browser.newContext();
  await mockLichess(a);
  const pa = await a.newPage();
  await openPlayer(pa);
  await expect(pa.locator('#acct-btn')).toHaveText('Sign in');
  await signIn(pa, email);
  await expect(pa.locator('.plan-box')).toContainText('Free plan');

  // checkout without Stripe keys: a clear message, no crash
  await pa.goto('/#pricing');
  await pa.getByRole('button', { name: 'Start 7 days free' }).click();
  await expect(pa.locator('#buy-msg')).toHaveText('Payments aren’t switched on yet.');

  // Stripe says the subscription is active
  const uid = await userId(email);
  await makePro(uid);
  await pa.goto('/#account');
  await pa.reload();
  await expect(pa.locator('.plan-box.pro')).toContainText('Pro', { timeout: 15_000 });
  await expect(pa.locator('#acct-btn')).toHaveCount(0); // the account page has no report header

  // opening Train loads the player's progress; as Pro it uploads
  await pa.goto('/#train');
  await expect(pa.locator('.momentum')).toBeVisible({ timeout: 30_000 });
  let row: { state: { puzzles: { rating: number } } } | undefined;
  for (let i = 0; i < 30 && !row; i++) {
    row = (await (await fetch(`${SUPABASE}/rest/v1/train_state?user_id=eq.${uid}&select=state`, { headers: admin })).json())[0];
    if (!row) await pa.waitForTimeout(500);
  }
  expect(row, 'device A uploaded its progress').toBeTruthy();

  // something only the server copy knows: progress from "another session"
  const remote = { ...row!.state, puzzles: { ...row!.state.puzzles, rating: 1777, solved: 500 }, days: ['2026-12-01', '2026-12-02'] };
  await fetch(`${SUPABASE}/rest/v1/train_state?user_id=eq.${uid}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ state: remote }) });

  // ---- device B: a fresh browser signs in and opens the same player
  const b = await browser.newContext();
  await mockLichess(b);
  const pb = await b.newPage();
  await openPlayer(pb);
  await signIn(pb, email);
  await pb.goto('/#train');
  await expect(pb.locator('.momentum')).toBeVisible({ timeout: 30_000 });
  await expect(pb.getByText('Puzzle rating 1777')).toBeVisible({ timeout: 15_000 });

  // sign out: the header goes back to "Sign in"
  await pb.goto('/#account');
  await pb.locator('#signout').click();
  await expect(pb.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await a.close();
  await b.close();
});
