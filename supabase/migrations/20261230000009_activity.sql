-- What the admin's Analytics page shows: which steps each friend has done, and how they use the site.
-- It only adds things: no existing row, function or rule changes, so the site that is online before the deploy keeps working.

-- That a friend did a step, never what they chose. A step stays when what was behind it goes: when someone leaves, the guesses
-- and votes for them are deleted and whoever was buying for them gets a new match. A step that went away with them would
-- tell the admin who that was.
create table public.friend_steps (
  -- Not a foreign key: checking it would wait for a redraw that waits for the match being opened.
  draw_id bigint not null,
  member_id uuid not null references public.members on delete cascade,
  step text not null check (step in ('opened', 'guessed', 'voted', 'started', 'finished', 'shared', 'saved')),
  primary key (draw_id, member_id, step)
);

-- One row per friend, day in Greece, and phone or PC. Nothing else about the visit is kept.
create table public.activity (
  member_id uuid not null references public.members on delete cascade,
  day date not null,
  phone boolean not null,
  visits int not null default 0,
  home int not null default 0,
  match int not null default 0,
  settings int not null default 0,
  updates int not null default 0,
  last_at timestamptz not null default now(),
  primary key (member_id, day, phone)
);

alter table public.friend_steps enable row level security;
alter table public.activity enable row level security;
-- Nobody reads the tables themselves, not even our server. The admin's function below gives only what the page shows.
revoke all on public.friend_steps, public.activity from anon, authenticated, service_role;

create function public.keep_step() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.friend_steps (draw_id, member_id, step)
  values (new.draw_id, case tg_argv[0] when 'opened' then to_jsonb(new) ->> 'giver' else to_jsonb(new) ->> 'member_id' end::uuid, tg_argv[0])
  on conflict do nothing;
  return null;
end $$;
create trigger step_opened after update on public.matches
for each row when (old.opened_at is null and new.opened_at is not null) execute function public.keep_step('opened');
create trigger step_guessed after insert on public.guesses
for each row execute function public.keep_step('guessed');
create trigger step_voted after insert on public.votes
for each row execute function public.keep_step('voted');

-- The steps done before this.
insert into public.friend_steps (draw_id, member_id, step)
select draw_id, giver, 'opened' from public.matches where draw_id = public.current_draw() and opened_at is not null
union all select draw_id, member_id, 'guessed' from public.guesses where draw_id = public.current_draw()
union all select draw_id, member_id, 'voted' from public.votes where draw_id = public.current_draw();

-- Called with the member's own login. It acts only on auth.uid(), and leaves out every name that is not on its lists or not
-- open yet, without a word about it.
create function public.save_activity(p_seen text[], p_phone boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'Europe/Athens')::date;
  seen text[] := p_seen[1:50];
  v_home int; v_match int; v_settings int; v_updates int; v_visits int;
begin
  if not exists (select from public.members where id = me and status = 'approved' for key share) then
    return;
  end if;

  if public.my_step() = 'wrapped' then
    insert into public.friend_steps (draw_id, member_id, step)
    select public.current_draw(), me, s from unnest(seen) s where s in ('started', 'finished', 'shared', 'saved')
    on conflict do nothing;
  end if;

  select count(*) filter (where s = 'home'), count(*) filter (where s = 'match'),
    count(*) filter (where s = 'settings'), count(*) filter (where s = 'updates')
  into v_home, v_match, v_settings, v_updates from unnest(seen) s;
  if v_home + v_match + v_settings + v_updates = 0 then
    return;
  end if;

  -- A visit starts after half an hour away, and with each new day.
  v_visits := case when exists (
    select from public.activity where member_id = me and day = today and last_at > now() - interval '30 minutes') then 0 else 1 end;
  insert into public.activity as a (member_id, day, phone, visits, home, match, settings, updates)
  values (me, today, coalesce(p_phone, false), v_visits, v_home, v_match, v_settings, v_updates)
  on conflict (member_id, day, phone) do update set
    visits = a.visits + excluded.visits, home = a.home + excluded.home, match = a.match + excluded.match,
    settings = a.settings + excluded.settings, updates = a.updates + excluded.updates, last_at = now();
end $$;

-- Called by the Worker's secret key.

-- Everything on the admin's page. It holds no match, guess, vote or note, nor a number that only some matches can have.
create function public.admin_activity() returns jsonb
language sql stable security definer set search_path = '' as $$
  with now as (
    select public.current_draw() as draw_id, public.step_of(public.current_draw()) as step
  ), here as (
    select m.id, m.name, m.animal, m.id in (select public.people_in_draw((select draw_id from now))) as in_draw
    from public.members m where m.status = 'approved'
  )
  select jsonb_build_object(
    'step', step,
    'today', (now() at time zone 'Europe/Athens')::date,
    'since', (select min(day) from public.activity),
    'visits', (select coalesce(jsonb_object_agg(day, n), '{}') from (select day, sum(visits) n from public.activity group by day) d),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'name', h.name, 'animal', h.animal, 'inDraw', h.in_draw,
      -- Only what is open now, so an unknown step can never be asked for early.
      'done', (
        select coalesce(jsonb_agg(s.step order by s.step), '[]') from (
          select f.step from public.friend_steps f where f.draw_id = now.draw_id and f.member_id = h.id
            and (f.step in ('opened', 'guessed') or now.step = 'wrapped')
          union all
          select 'said' from public.answers a where a.draw_id = now.draw_id and a.member_id = h.id and a.got is not null
            and now.step in ('gifts', 'wrapped')
        ) s),
      'lastAt', (select max(last_at) from public.activity where member_id = h.id),
      'days', (select coalesce(jsonb_agg(distinct day), '[]') from public.activity where member_id = h.id),
      'used', (select jsonb_build_object(
          'phone', coalesce(sum(visits) filter (where phone), 0), 'pc', coalesce(sum(visits) filter (where not phone), 0),
          'home', coalesce(sum(home), 0), 'match', coalesce(sum(match), 0),
          'settings', coalesce(sum(settings), 0), 'updates', coalesce(sum(updates), 0))
        from public.activity where member_id = h.id)
    ) order by lower(h.name), h.id), '[]') from here h))
  from now
$$;

-- Old activity, and the steps of a draw that was replaced. The daily check runs it.
create function public.forget_activity() returns void
language sql security definer set search_path = '' as $$
  delete from public.friend_steps where draw_id is distinct from public.current_draw();
  delete from public.activity where day < (now() at time zone 'Europe/Athens')::date - 90;
$$;

revoke execute on function
  public.keep_step(), public.save_activity(text[], boolean), public.admin_activity(), public.forget_activity()
  from public, anon, authenticated, service_role;
grant execute on function public.save_activity(text[], boolean) to authenticated;
grant execute on function public.admin_activity(), public.forget_activity() to service_role;
