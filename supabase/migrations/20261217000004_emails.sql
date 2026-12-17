-- Sending the queued emails.

alter table public.emails
  add column claimed_at timestamptz,
  drop constraint emails_type_check,
  add constraint emails_type_check check (type in ('match-ready', 'match-changed', 'needs-redraw'));

create function public.email_admins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.emails (draw_id, member_id, type, version)
  select new.id, id, 'needs-redraw', 1 from public.members where is_admin
  on conflict do nothing;
  return null;
end $$;
create trigger needs_redraw after update on public.draws
for each row when (new.needs_redraw and not old.needs_redraw) execute function public.email_admins();

-- The newest email of each kind per person, if it was not sent. An older one no longer says anything true.
-- A claim that was never finished counts again after a minute.
create view public.unsent_emails with (security_invoker = on) as
select * from (
  select distinct on (member_id, type = 'needs-redraw') *
  from public.emails
  where draw_id = public.current_draw()
  order by member_id, type = 'needs-redraw', version desc
) newest
where status <> 'sent' and (claimed_at is null or claimed_at < now() - interval '1 minute')
  -- Someone can lose their match before their email goes out.
  and (type = 'needs-redraw' or exists (
    select from public.matches m where m.draw_id = newest.draw_id and m.giver = newest.member_id));

-- Only one request can claim an email, so pressing send twice sends it once.
create function public.claim_emails() returns jsonb
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.emails e set claimed_at = now()
    from (select draw_id, member_id, type, version from public.unsent_emails order by member_id limit 100) u
    where (e.draw_id, e.member_id, e.type, e.version) = (u.draw_id, u.member_id, u.type, u.version)
      and e.status <> 'sent' and (e.claimed_at is null or e.claimed_at < now() - interval '1 minute')
    returning e.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'draw_id', c.draw_id, 'member_id', c.member_id, 'type', c.type, 'version', c.version,
    'email', m.email, 'name', m.name, 'animal', m.animal, 'language', m.language,
    'told_before', exists (
      select from public.emails s where s.member_id = m.id and s.type <> 'needs-redraw' and s.status = 'sent')
  ) order by c.member_id, c.type), '[]')
  from claimed c join public.members m on m.id = c.member_id
$$;

create function public.finish_emails(p_emails jsonb, p_status text) returns void
language sql security definer set search_path = '' as $$
  update public.emails e set status = p_status, claimed_at = null
  from jsonb_to_recordset(p_emails) as d (draw_id bigint, member_id uuid, type text, version int)
  where (e.draw_id, e.member_id, e.type, e.version) = (d.draw_id, d.member_id, d.type, d.version)
$$;

create or replace function public.admin_overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'people', (
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'animal', p.animal, 'email', p.email, 'status', p.status,
        'isAdmin', p.is_admin,
        'match', case when m.opened_at is not null then 'opened' when m.giver is not null then 'sealed' end,
        'notEmailed', exists (
          select from public.unsent_emails u where u.member_id = p.id and u.type <> 'needs-redraw')
      ) order by p.joined_at)
      from public.members p
      left join public.matches m on m.giver = p.id and m.draw_id = public.current_draw()),
    'rules', (
      select coalesce(jsonb_agg(jsonb_build_object('a', a, 'b', b, 'type', type)), '[]')
      from public.pair_rules),
    'draw', (
      select jsonb_build_object('drawnAt', drawn_at, 'needsRedraw', needs_redraw)
      from public.draws where is_current))
$$;

revoke all on public.unsent_emails from public, anon, authenticated;
revoke execute on function public.email_admins(), public.claim_emails(), public.finish_emails(jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_emails(), public.finish_emails(jsonb, text) to service_role;
