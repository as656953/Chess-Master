-- Give one "Explain more" use back when the explanation failed or was refused, so only delivered explanations
-- count. Server only.
create function public.refund_meter(p_user uuid, p_bucket text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.rate_limits set hits = greatest(hits - 1, 0) where user_id = p_user and bucket = p_bucket;
$$;

revoke execute on function public.refund_meter(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_meter(uuid, text) to service_role;
