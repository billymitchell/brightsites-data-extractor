-- Keep-alive for the Free plan: Supabase pauses projects with too few database queries over 7 days.
-- The Cloudflare Worker in workers/supabase-keepalive calls this twice a day with the publishable key.
-- It reads no table and returns only the database clock.
create or replace function public.keepalive()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now();
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, service_role;
