-- "Explain more" meter: like hit_rate_limit, but returns how many uses are left (-1 once over the limit),
-- so the app can say "2 of 3 left this week". Server only.
create function public.use_meter(p_user uuid, p_bucket text, p_max integer, p_window interval)
returns integer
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
  return case when n > p_max then -1 else p_max - n end;
end;
$$;

revoke execute on function public.use_meter(uuid, text, integer, interval) from public, anon, authenticated;
grant execute on function public.use_meter(uuid, text, integer, interval) to service_role;
