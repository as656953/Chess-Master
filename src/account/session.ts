/**
 * Accounts are optional: with no VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY the app is exactly the free, local
 * app it always was (no sign-in button, no requests). With them, this holds who is signed in and their plan.
 */
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { isProRow, limitsFor, type EntitlementView, type PlanLimits } from './plan';

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const ACCOUNTS = !!(URL_ && KEY);

export interface Account {
  user: User | null;
  entitlement: (EntitlementView & { billing_interval: string | null }) | null;
  pro: boolean;
}

let client: Promise<SupabaseClient> | null = null;
let account: Account = { user: null, entitlement: null, pro: false };
const listeners = new Set<(a: Account) => void>();

/** The Supabase client, loaded on first use so the free app never downloads it. */
export function supabase(): Promise<SupabaseClient> {
  if (!ACCOUNTS) return Promise.reject(new Error('Accounts are not configured'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(URL_!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } }));
  return client;
}

export const currentAccount = (): Account => account;
export const currentLimits = (): PlanLimits => limitsFor(account.pro);

export function onAccount(fn: (a: Account) => void): () => void {
  listeners.add(fn);
  fn(account);
  return () => listeners.delete(fn);
}

function publish(next: Account) {
  account = next;
  listeners.forEach((fn) => fn(account));
}

export async function refreshEntitlement(): Promise<Account> {
  if (!account.user) { publish({ user: null, entitlement: null, pro: false }); return account; }
  const sb = await supabase();
  const { data, error } = await sb.from('entitlements').select('plan,status,current_period_end,billing_interval').eq('user_id', account.user.id).maybeSingle();
  if (error) console.warn('Could not read your plan', error.message);
  publish({ user: account.user, entitlement: data ?? null, pro: isProRow(data) });
  return account;
}

/** Start listening for sign-in / sign-out (also finishes a magic-link sign-in from the URL). */
export async function initAccounts(): Promise<void> {
  if (!ACCOUNTS) return;
  try {
    const sb = await supabase();
    sb.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      if (user?.id === account.user?.id) return;
      account = { ...account, user };
      // read the plan outside the auth callback (supabase-js warns against awaiting inside it)
      setTimeout(() => void refreshEntitlement(), 0);
    });
  } catch (e) {
    console.warn('Accounts unavailable', e);
  }
}

export async function sendMagicLink(email: string): Promise<void> {
  const sb = await supabase();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/#account` } });
  if (error) throw new Error(error.status === 429 ? 'Too many sign-in emails. Wait a minute and try again.' : 'Couldn’t send the sign-in email. Check the address and try again.');
}

export async function signOut(): Promise<void> {
  const sb = await supabase();
  await sb.auth.signOut();
  publish({ user: null, entitlement: null, pro: false });
}

/** Call one of our edge functions as the signed-in user; returns its JSON or throws its plain error message. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const sb = await supabase();
  const { FunctionsHttpError } = await import('@supabase/supabase-js');
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error instanceof FunctionsHttpError) {
    const msg = await error.context.json().then((j: { error?: string }) => j.error).catch(() => null);
    throw new Error(msg ?? 'Something went wrong. Please try again.');
  }
  if (error) throw new Error('Couldn’t reach the server. Check your connection and try again.');
  return data as T;
}
