-- The language each person reads, for the site and for their emails.

alter table public.members
  add column language text not null default 'en' check (language in ('en', 'el'));

create or replace function public.me() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'name', name, 'animal', animal, 'language', language, 'status', status, 'isAdmin', is_admin,
    'match', (select case when opened_at is null then 'sealed' else 'opened' end
              from public.matches where giver = members.id))
  from public.members
  where id = (select auth.uid())
$$;

-- A new argument makes a new function, so the old ones have to go.
drop function public.update_me(text, text);
create function public.update_me(p_name text, p_animal text, p_language text) returns jsonb
language sql security definer set search_path = '' as $$
  update public.members
  set name = coalesce(btrim(p_name), name), animal = coalesce(p_animal, animal), language = coalesce(p_language, language)
  where id = (select auth.uid())
  returning jsonb_build_object('name', name, 'animal', animal, 'language', language)
$$;

-- Only a new member gets the language of this login. Anything unknown becomes English, so it cannot stop a login.
drop function public.add_member(uuid, text, text, boolean);
create function public.add_member(p_id uuid, p_email text, p_name text, p_is_admin boolean, p_language text) returns void
language sql security definer set search_path = '' as $$
  insert into public.members (id, email, name, status, is_admin, language)
  values (
    p_id, p_email, coalesce(nullif(btrim(left(p_name, 40)), ''), 'New friend'),
    case when p_is_admin then 'approved' else 'pending' end, p_is_admin,
    case p_language when 'el' then 'el' else 'en' end)
  on conflict (id) do update set status = 'approved', is_admin = true where excluded.is_admin
$$;

revoke execute on function public.update_me(text, text, text), public.add_member(uuid, text, text, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_me(text, text, text) to authenticated;
grant execute on function public.add_member(uuid, text, text, boolean, text) to service_role;
