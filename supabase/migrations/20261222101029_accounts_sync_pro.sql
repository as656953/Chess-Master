-- Chess Coach accounts: synced training progress, Pro entitlements, email preferences, rate limits.
-- Every table has row level security. A signed-in user can only ever reach their own rows; entitlements,
-- send times and rate limits are written by the server (service role) alone.

-- ---------------------------------------------------------------- entitlements (written by the Stripe webhook)

create table public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  -- Stripe subscription status: active, trialing, past_due, canceled, unpaid, incomplete, ...
  status text not null default 'none',
  billing_interval text check (billing_interval in ('month', 'year')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  -- created time of the last Stripe event applied: an older event arriving late never overwrites a newer state
  stripe_event_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.entitlements enable row level security;

create policy "entitlements: read your own"
  on public.entitlements for select to authenticated
  using ((select auth.uid()) = user_id);

-- no insert/update/delete policies: only the service role (which bypasses RLS) writes plans.
revoke insert, update, delete on public.entitlements from anon, authenticated;

/** Pro right now: a paid subscription that is active (or in a trial) and not past its period. */
create function public.is_pro(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = uid
      and e.plan = 'pro'
      and e.status in ('active', 'trialing')
      and (e.current_period_end is null or e.current_period_end > now())
  );
$$;

revoke execute on function public.is_pro(uuid) from public, anon;
grant execute on function public.is_pro(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- synced training progress (Pro)

create table public.train_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  site text not null check (site in ('chesscom', 'lichess')),
  -- usernames are stored lowercase, in the same shape the app validates
  name text not null check (name ~ '^[a-z0-9_-]{2,30}$'),
  state jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, site, name),
  -- a whole training state is tens of KB; refuse anything absurd
  constraint train_state_size check (octet_length(state::text) < 2000000)
);

alter table public.train_state enable row level security;

-- reading your own progress is always allowed, so nothing is stranded if Pro lapses
create policy "train_state: read your own"
  on public.train_state for select to authenticated
  using ((select auth.uid()) = user_id);

-- writing (syncing) is a Pro feature, enforced here rather than only in the app
create policy "train_state: Pro writes your own"
  on public.train_state for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_pro((select auth.uid()))));

create policy "train_state: Pro updates your own"
  on public.train_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select public.is_pro((select auth.uid()))));

create policy "train_state: delete your own"
  on public.train_state for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- email preferences (weekly report)

create table public.email_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  weekly boolean not null default false,
  -- for the one-click unsubscribe link in every email
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  last_sent_at timestamptz
);

alter table public.email_prefs enable row level security;

create policy "email_prefs: read your own"
  on public.email_prefs for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "email_prefs: create your own"
  on public.email_prefs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "email_prefs: change your own"
  on public.email_prefs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- users may only set the weekly switch; tokens and send times belong to the server
revoke insert, update on public.email_prefs from authenticated;
grant insert (user_id, weekly) on public.email_prefs to authenticated;
grant update (weekly) on public.email_prefs to authenticated;

-- ---------------------------------------------------------------- rate limits (server only)

create table public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (user_id, bucket)
);

alter table public.rate_limits enable row level security;
-- no policies: invisible to anon and authenticated
revoke all on public.rate_limits from anon, authenticated;

/** Count one hit; true while the user is within max hits per window. Called by edge functions only. */
create function public.hit_rate_limit(p_user uuid, p_bucket text, p_max integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.rate_limits as r (user_id, bucket, window_start, hits)
  values (p_user, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into n;
  return n <= p_max;
end;
$$;

revoke execute on function public.hit_rate_limit(uuid, text, integer, interval) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(uuid, text, integer, interval) to service_role;
