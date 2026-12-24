-- The day everyone swaps gifts, which the admin can set. Friends see a countdown to it. No day, no countdown.
-- Of what was there only me_and_step changes: it also says the day, once there is one.

alter table public.settings add column gift_day date;

create function public.gift_day() returns date
language sql stable security definer set search_path = '' as $$
  select gift_day from public.settings
  where exists (select from public.members where id = (select auth.uid()) and status = 'approved')
$$;

create or replace function public.me_and_step() returns jsonb
language sql stable set search_path = '' as $$
  select public.me() || jsonb_build_object('step', public.my_step()) || jsonb_strip_nulls(jsonb_build_object('giftDay', public.gift_day()))
$$;

create function public.set_gift_day(p_day date) returns void
language sql security definer set search_path = '' as $$
  update public.settings set gift_day = p_day where only_row
$$;

revoke execute on function public.gift_day(), public.set_gift_day(date) from public, anon, authenticated, service_role;
grant execute on function public.gift_day() to authenticated;
grant execute on function public.set_gift_day(date) to service_role;
