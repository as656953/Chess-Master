/** Account (#account) and Pricing (#pricing) screens. Shown only when accounts are configured. */
import { track } from '../observe';
import { esc } from '../report/format';
import { FREE_LIMITS, PRO_LIMITS } from './plan';
import { callFunction, currentAccount, onAccount, refreshEntitlement, sendMagicLink, signOut, supabase, type Account } from './session';
import { onSyncStatus, type SyncStatus } from './sync';
import { LEGAL, supportLink } from '../legal';
import { siteHeader } from '../shell';

export const PRICE = { month: 6, year: 48 } as const;
export const TRIAL_DAYS = 7;
const yearlySaving = Math.round((1 - PRICE.year / (PRICE.month * 12)) * 100);

export type AccountPage = 'account' | 'pricing';

export function accountPageFor(hash: string): AccountPage | null {
  if (hash === '#account' || hash.startsWith('#account?')) return 'account';
  return hash === '#pricing' ? 'pricing' : null;
}

const back = '<a class="link" href="#" data-back>← Back</a>';
const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '');

function planHtml(a: Account): string {
  const e = a.entitlement;
  if (a.pro && e) {
    return `<div class="plan-box pro"><p class="plan-name">Pro <span class="mut">· ${e.billing_interval === 'year' ? 'yearly' : 'monthly'}</span></p>
      <p class="small">Renews ${esc(dateText(e.current_period_end))}. Change or cancel any time.</p>
      <button type="button" class="ghost" id="portal">Manage billing</button></div>`;
  }
  if (e?.plan === 'pro' && e.status === 'past_due') {
    return `<div class="plan-box warn"><p class="plan-name">Pro is paused</p><p class="small">Your last payment didn’t go through. Update your card to keep Pro.</p>
      <button type="button" id="portal">Update payment</button></div>`;
  }
  return `<div class="plan-box"><p class="plan-name">Free plan</p><p class="small">The full report, a deep review of your last ${FREE_LIMITS.reviewGames} games and all of the training.</p>
    <a class="btn" href="#pricing">See Pro</a></div>`;
}

function accountHtml(a: Account, checkoutDone: boolean): string {
  if (!a.user) {
    return `<section class="band"><div class="wrap narrow page">${back}
      <h1>Sign in</h1>
      <p class="lead">No password: we email you a link. Signing in is how Pro keeps your training in sync across your devices.</p>
      <form id="signin" class="signin" novalidate>
        <label for="signin-email">Email</label>
        <div class="row"><input id="signin-email" type="email" autocomplete="email" required placeholder="you@example.com"><button type="submit">Email me a sign-in link</button></div>
        <p class="small mut" id="signin-msg" role="status" aria-live="polite"></p>
      </form>
      <p class="small mut">Your games stay in this browser either way. See <a href="#privacy">Privacy</a>.</p>
    </div></section>`;
  }
  return `<section class="band"><div class="wrap narrow page">${back}
    <h1>Your account</h1>
    ${checkoutDone && !a.pro ? '<p class="lead" id="activating" role="status">Thanks! Switching on Pro… this takes a few seconds.</p>' : ''}
    ${checkoutDone && a.pro ? '<p class="lead" role="status">Pro is on. Welcome aboard.</p>' : ''}
    <p>Signed in as <strong>${esc(a.user.email ?? '')}</strong> <button type="button" class="ghost small-btn" id="signout">Sign out</button></p>
    <h2>Plan</h2>
    ${planHtml(a)}
    <h2>Sync</h2>
    ${a.pro ? '<p id="sync-status" class="small mut" role="status">Your training syncs across devices when you sign in.</p>' : '<p class="small mut">Sync across devices is part of Pro. Anything you synced before stays readable here.</p>'}
    <h2>Weekly email</h2>
    ${a.pro ? `<label class="check"><input type="checkbox" id="weekly"><span>Send me a short weekly summary: days trained, cards due, puzzle rating.</span></label>
      <p class="small mut" id="weekly-msg" role="status"></p>` : '<p class="small mut">A weekly progress email is part of Pro.</p>'}
    <h2>Your data</h2>
    <p class="small">Delete the training progress synced to your account. What’s saved in this browser stays.</p>
    <button type="button" class="ghost" id="wipe">Delete synced progress</button>
    <p class="small mut" id="wipe-msg" role="status"></p>
    <p class="small">Delete your account: your email, synced progress and settings are removed, and any subscription is cancelled straight away (no further charges). Games saved in this browser stay; delete those from the <a href="#privacy">privacy page</a>.</p>
    <button type="button" class="ghost danger" id="delete-account">Delete my account</button>
    <p class="small mut" id="delete-msg" role="status"></p>
  </div></section>`;
}

function pricingHtml(a: Account): string {
  const row = (t: string, free: string | boolean, pro: string | boolean) =>
    `<tr><th scope="row">${t}</th><td>${typeof free === 'string' ? free : free ? '✓' : '<span class="mut">–</span>'}</td><td>${typeof pro === 'string' ? pro : pro ? '✓' : ''}</td></tr>`;
  return `<section class="band"><div class="wrap page pricing">${back}
    <h1>Chess Coach Pro</h1>
    <p class="lead">A coach who explains your mistakes in plain words, scouting reports on your opponents, and a deeper review. ${TRIAL_DAYS} days free, then billed yearly or monthly.</p>
    <fieldset class="seg" id="interval"><legend class="sr">Billing</legend>
      <label class="seg-opt"><input type="radio" name="interval" value="year" checked><span>Yearly · $${PRICE.year} <span class="save">save ${yearlySaving}%</span></span></label>
      <label class="seg-opt"><input type="radio" name="interval" value="month"><span>Monthly · $${PRICE.month}</span></label>
    </fieldset>
    <div class="scroll-x"><table class="compare">
      <thead><tr><th></th><th>Free</th><th>Pro</th></tr></thead>
      <tbody>
        ${row('Your whole chess.com history, clock and opening report', true, true)}
        ${row('Lichess history', `last ${FREE_LIMITS.lichessMax!.toLocaleString('en-US')} games`, 'all of it')}
        ${row('Stockfish deep review', `last ${FREE_LIMITS.reviewGames} games`, `last ${PRO_LIMITS.reviewGames} games, deeper`)}
        ${row('Training from your own mistakes, puzzles, openings', true, true)}
        ${row('Works offline, installs like an app', true, true)}
        ${row('Coach explanations of your mistakes, written by AI from the engine line', '3 a week', 'up to 30 a day')}
        ${row('Scout an opponent: their openings, losses and clock habits', '1 a month', 'unlimited')}
        ${row('Sync across your devices', false, true)}
        ${row('Weekly progress email', false, true)}
      </tbody></table></div>
    <div class="cta-row">
      ${a.pro ? '<a class="btn" href="#account">You have Pro: manage it</a>' : `<button type="button" id="buy" class="big">${a.user ? `Start ${TRIAL_DAYS} days free` : 'Sign in to start your free week'}</button>`}
      <span class="small mut">Prices in US dollars. Nothing is charged during the free week, and you can cancel before it ends. Cancel any time from your account; Pro stays on until the end of the period you paid for. Full refund within ${LEGAL.refundDays} days of your first payment: just email ${supportLink()}. See the <a href="#terms">Terms</a>.</span>
    </div>
    <p class="err" id="buy-msg" role="alert"></p>
  </div></section>`;
}

const syncText = (s: SyncStatus) =>
  s.state === 'syncing' ? 'Syncing…'
  : s.state === 'synced' && s.at ? `Synced ${new Date(s.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`
  : s.state === 'error' ? (s.message ?? 'Sync is having trouble; it will retry.')
  : 'Your training syncs across devices when you sign in.';

/** Render an account screen into root; re-renders when the account changes. Returns a cleanup function. */
export function renderAccountPage(root: HTMLElement, page: AccountPage, goBack: () => void): () => void {
  const checkoutDone = /checkout=done/.test(location.hash);
  let stopSync: (() => void) | null = null;
  let polling: ReturnType<typeof setInterval> | undefined;

  const draw = (a: Account) => {
    stopSync?.();
    root.innerHTML = `${siteHeader()}<main>${page === 'account' ? accountHtml(a, checkoutDone) : pricingHtml(a)}</main>`;
    root.querySelector('[data-back]')?.addEventListener('click', (e) => { e.preventDefault(); goBack(); });
    if (page === 'pricing') bindPricing(root, a);
    else bindAccount(root, a);
    const line = root.querySelector('#sync-status');
    if (line) stopSync = onSyncStatus((s) => { line.textContent = syncText(s); });
  };
  const stop = onAccount(draw);
  if (page === 'pricing') track('pricing_viewed');
  let activated = false;
  const stopPro = checkoutDone ? onAccount((a) => { if (a.pro && !activated) { activated = true; track('pro_activated'); } }) : () => {};

  // back from Stripe: the webhook may land a moment after the redirect, so check a few times
  if (checkoutDone && !currentAccount().pro) {
    let tries = 0;
    polling = setInterval(() => {
      if (++tries > 15 || currentAccount().pro) { clearInterval(polling); return; }
      void refreshEntitlement();
    }, 2000);
  }
  return () => { stop(); stopPro(); stopSync?.(); clearInterval(polling); };
}

function bindPricing(root: HTMLElement, a: Account) {
  const btn = root.querySelector<HTMLButtonElement>('#buy');
  const msg = root.querySelector('#buy-msg') as HTMLElement;
  btn?.addEventListener('click', async () => {
    if (!a.user) { location.hash = '#account'; return; }
    const interval = root.querySelector<HTMLInputElement>('input[name="interval"]:checked')?.value === 'month' ? 'month' : 'year';
    btn.disabled = true;
    msg.textContent = '';
    track('checkout_started', { interval });
    try {
      const { url } = await callFunction<{ url: string }>('create-checkout', { interval });
      if (!url.startsWith('https://checkout.stripe.com/')) throw new Error('Unexpected checkout address.');
      location.href = url;
    } catch (e) {
      msg.textContent = (e as Error).message;
      btn.disabled = false;
    }
  });
}

function bindAccount(root: HTMLElement, a: Account) {
  const form = root.querySelector<HTMLFormElement>('#signin');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('input') as HTMLInputElement;
    const msg = form.querySelector('#signin-msg') as HTMLElement;
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'That email doesn’t look right.'; return; }
    const btn = form.querySelector('button') as HTMLButtonElement;
    btn.disabled = true;
    try {
      await sendMagicLink(email);
      msg.textContent = `Check ${email}: the link signs you in on this device.`;
    } catch (err) {
      msg.textContent = (err as Error).message;
      btn.disabled = false;
    }
  });
  root.querySelector('#signout')?.addEventListener('click', () => void signOut());
  root.querySelector('#portal')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const { url } = await callFunction<{ url: string }>('billing-portal', {});
      if (!url.startsWith('https://billing.stripe.com/')) throw new Error('Unexpected billing address.');
      location.href = url;
    } catch (err) {
      b.disabled = false;
      b.insertAdjacentHTML('afterend', `<p class="err small">${esc((err as Error).message)}</p>`);
    }
  });
  root.querySelector('#delete-account')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    const msg = root.querySelector('#delete-msg') as HTMLElement;
    if (!a.user) return;
    const typed = prompt('This deletes your account and cancels any subscription. Type DELETE to confirm.');
    if (typed?.trim() !== 'DELETE') { msg.textContent = typed === null ? '' : 'Not deleted: type DELETE to confirm.'; return; }
    b.disabled = true;
    msg.textContent = 'Deleting…';
    try {
      await callFunction<{ deleted: boolean }>('delete-account', { confirm: 'DELETE' });
      await signOut().catch(() => {});
      msg.textContent = 'Your account is deleted.';
    } catch (err) {
      b.disabled = false;
      msg.textContent = (err as Error).message || 'Couldn’t delete it right now. Try again in a minute.';
    }
  });
  const weekly = root.querySelector<HTMLInputElement>('#weekly');
  if (weekly && a.user) void bindWeekly(weekly, a.user.id, root.querySelector('#weekly-msg') as HTMLElement);
  root.querySelector('#wipe')?.addEventListener('click', async () => {
    const msg = root.querySelector('#wipe-msg') as HTMLElement;
    if (!a.user || !confirm('Delete all training progress synced to your account? What’s saved in this browser stays.')) return;
    const sb = await supabase();
    const { error } = await sb.from('train_state').delete().eq('user_id', a.user.id);
    msg.textContent = error ? 'Couldn’t delete it right now. Try again in a minute.' : 'Deleted. Nothing of your training is stored with your account now.';
  });
}

async function bindWeekly(box: HTMLInputElement, userId: string, msg: HTMLElement) {
  const sb = await supabase();
  const { data } = await sb.from('email_prefs').select('weekly').eq('user_id', userId).maybeSingle();
  box.checked = !!data?.weekly;
  box.addEventListener('change', async () => {
    // update, then insert the first time: users may only ever set the weekly column (see the migration)
    const up = await sb.from('email_prefs').update({ weekly: box.checked }).eq('user_id', userId).select('user_id');
    const error = up.error ?? (up.data?.length ? null : (await sb.from('email_prefs').insert({ user_id: userId, weekly: box.checked })).error);
    msg.textContent = error ? 'Couldn’t save that. Try again.' : box.checked ? 'You’ll get it once a week.' : 'Weekly email off.';
    if (error) box.checked = !box.checked;
  });
}
