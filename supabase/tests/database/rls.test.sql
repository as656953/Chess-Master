-- Row level security for accounts, sync and Pro. Run: npx supabase test db
begin;
select plan(19);

-- two people: A pays for Pro, B is free
insert into auth.users (id, email, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'a@example.test', 'authenticated', 'authenticated'),
       ('22222222-2222-2222-2222-222222222222', 'b@example.test', 'authenticated', 'authenticated');
insert into public.entitlements (user_id, plan, status, current_period_end)
values ('11111111-1111-1111-1111-111111111111', 'pro', 'active', now() + interval '30 days');

-- ---------------------------------------------------------------- as A (Pro)
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select ok(public.is_pro('11111111-1111-1111-1111-111111111111'), 'A is Pro');
select lives_ok($$ insert into public.train_state (user_id, site, name, state) values ('11111111-1111-1111-1111-111111111111', 'lichess', 'alice', '{"deck":[]}') $$, 'Pro user can sync their progress');
select lives_ok($$ update public.train_state set state = '{"deck":[1]}' where name = 'alice' $$, 'Pro user can update their progress');
select throws_ok($$ insert into public.train_state (user_id, site, name, state) values ('22222222-2222-2222-2222-222222222222', 'lichess', 'bob', '{}') $$, '42501', null, 'nobody can write progress for someone else');
select throws_ok($$ insert into public.train_state (user_id, site, name, state) values ('11111111-1111-1111-1111-111111111111', 'lichess', 'Bad Name!', '{}') $$, '23514', null, 'usernames must be valid and lowercase');
select is((select count(*)::int from public.entitlements), 1, 'A sees only their own plan');
select throws_ok($$ update public.entitlements set plan = 'pro', status = 'active' $$, '42501', null, 'nobody can change a plan from the app');
select throws_ok($$ insert into public.entitlements (user_id, plan, status) values ('22222222-2222-2222-2222-222222222222', 'pro', 'active') $$, '42501', null, 'nobody can grant a plan from the app');
select throws_ok($$ select * from public.rate_limits $$, '42501', null, 'rate limits are invisible to users');
select throws_ok($$ select public.hit_rate_limit('11111111-1111-1111-1111-111111111111', 'x', 1, interval '1 minute') $$, '42501', null, 'users cannot call the rate limiter');
select throws_ok($$ select public.use_meter('11111111-1111-1111-1111-111111111111', 'x', 1, interval '1 minute') $$, '42501', null, 'users cannot call the explain meter');
select throws_ok($$ select public.refund_meter('11111111-1111-1111-1111-111111111111', 'x') $$, '42501', null, 'users cannot refund the explain meter');
select lives_ok($$ insert into public.email_prefs (user_id, weekly) values ('11111111-1111-1111-1111-111111111111', true) $$, 'A can opt in to the weekly email');
select throws_ok($$ update public.email_prefs set last_sent_at = now() $$, '42501', null, 'send times belong to the server');

-- ---------------------------------------------------------------- as B (free)
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select ok(not public.is_pro('22222222-2222-2222-2222-222222222222'), 'B is not Pro');
select is((select count(*)::int from public.train_state), 0, 'B cannot see A''s progress');
select throws_ok($$ insert into public.train_state (user_id, site, name, state) values ('22222222-2222-2222-2222-222222222222', 'lichess', 'bob', '{}') $$, '42501', null, 'sync is Pro-only, enforced by the database');
select is((select count(*)::int from public.email_prefs), 0, 'B cannot see A''s email settings');

-- ---------------------------------------------------------------- anonymous
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.entitlements), 0, 'signed-out visitors see no plans');

select * from finish();
rollback;
