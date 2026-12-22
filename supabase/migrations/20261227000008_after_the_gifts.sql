-- What comes after the gifts: the two questions, and the story at the end. It adds tables, functions and triggers.
-- Of what was there only save_guess changes, which now refuses once the gifts are given.
-- Until the admin presses the first button there is no row in draw_steps, and everything works as before.

-- No row: friends have their match. A row: everyone has their gift. With opened_at: the story is open.
create table public.draw_steps (
  draw_id bigint primary key references public.draws on delete cascade,
  gifts_at timestamptz not null default now(),
  opened_at timestamptz,
  -- Everyone who was in the draw then. Someone who leaves later still counts.
  people int not null
);

create table public.answers (
  draw_id bigint references public.draws on delete cascade,
  member_id uuid references public.members on delete cascade,
  got text check (char_length(got) between 1 and 60),
  thanks text check (char_length(thanks) between 1 and 200),
  primary key (draw_id, member_id),
  check (got is not null or thanks is not null)
);

create table public.votes (
  draw_id bigint,
  member_id uuid references public.members on delete cascade,
  gift_of uuid not null,
  primary key (draw_id, member_id),
  foreign key (draw_id, gift_of) references public.answers on delete cascade,
  check (gift_of <> member_id)
);

alter table public.draw_steps enable row level security;
alter table public.answers enable row level security;
alter table public.votes enable row level security;
-- Nobody reads the tables themselves, not even our server. The functions below show each person only what is theirs to see.
revoke all on public.draw_steps, public.answers, public.votes from anon, authenticated, service_role;

create function public.step_of(p_draw bigint) returns text
language sql stable set search_path = '' as $$
  select case when p_draw is null then null else coalesce(
    (select case when opened_at is null then 'gifts' else 'wrapped' end from public.draw_steps where draw_id = p_draw),
    'drawn') end
$$;

-- From "gifts" on nothing is redrawn, whichever version of the server asks.

create function public.keep_draw() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.step_of(old.id) <> 'drawn' then
    if old.is_current and not new.is_current then
      raise exception 'everyone has their gift, so there is no new draw';
    end if;
    new.needs_redraw := false;
  end if;
  return new;
end $$;
create trigger keep_draw before update on public.draws
for each row execute function public.keep_draw();

-- When someone leaves, remove_member hands their match on. After the gifts that change is skipped, so nobody is emailed either.
create function public.keep_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  return case when public.step_of(old.draw_id) = 'drawn' then new end;
end $$;
create trigger keep_match before update on public.matches
for each row when (old.receiver <> new.receiver) execute function public.keep_match();

-- Stepping back and drawing again makes the answers about gifts that no longer count.
create function public.clear_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.answers where draw_id = old.id;
  return null;
end $$;
create trigger redrawn_answers after update on public.draws
for each row when (old.is_current and not new.is_current) execute function public.clear_answers();

-- Called with the member's own login. They act only on auth.uid().

-- Null for someone who is not in the draw.
create function public.my_step() returns text
language sql stable security definer set search_path = '' as $$
  select public.step_of(public.current_draw())
  where (select auth.uid()) in (select public.people_in_draw(public.current_draw()))
$$;

create function public.me_and_step() returns jsonb
language sql stable set search_path = '' as $$
  select public.me() || jsonb_build_object('step', public.my_step())
$$;

create function public.my_answers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('got', a.got, 'thanks', a.thanks)
  from (select) nothing
  left join public.answers a on a.draw_id = public.current_draw() and a.member_id = (select auth.uid())
  where public.my_step() = 'gifts'
$$;

-- Returns a reason for refusing, or null when saved.
create function public.save_answers(p_got text, p_thanks text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  this_draw bigint;
  v_got text := nullif(btrim(regexp_replace(p_got, '\s+', ' ', 'g')), '');
  v_thanks text := nullif(btrim(replace(p_thanks, E'\r', ''), E' \n\t'), '');
begin
  -- The next step waits for this, or this waits for it.
  select id into this_draw from public.draws where is_current for share;
  if public.my_step() is distinct from 'gifts' then
    return 'not-found';
  end if;
  if char_length(v_got) > 60 or char_length(v_thanks) > 200 then
    return 'too-long';
  end if;
  if v_got is null and v_thanks is null then
    delete from public.answers where draw_id = this_draw and member_id = me;
    return null;
  end if;
  insert into public.answers (draw_id, member_id, got, thanks) values (this_draw, me, v_got, v_thanks)
  on conflict (draw_id, member_id) do update set got = excluded.got, thanks = excluded.thanks;
  return null;
end $$;

-- Everything one person's story needs: their own match, Santa, guess and thank-you, everyone's gift texts, and numbers of the group.
-- It has the same parts for everyone, and holds nobody else's match or guess.
create function public.my_story() returns jsonb
language sql stable security definer set search_path = '' as $$
  with now as (
    select d.id as draw_id, d.drawn_at, s.people as total, (select auth.uid()) as me
    from public.draws d join public.draw_steps s on s.draw_id = d.id
    where d.is_current and public.my_step() = 'wrapped'
  ), here as (
    select m.id, m.name, m.animal, m.joined_at
    from public.members m where m.id in (select public.people_in_draw((select draw_id from now)))
  ), mine as (
    select receiver from public.matches where draw_id = (select draw_id from now) and giver = (select me from now)
  ), santa as (
    select giver from public.matches where draw_id = (select draw_id from now) and receiver = (select me from now)
  ), openings as (
    -- A match that changed was opened late for a reason that is not theirs.
    select giver as id, greatest(0, extract(epoch from opened_at - (select drawn_at from now)))::int as seconds
    from public.matches where draw_id = (select draw_id from now) and opened_at is not null and version = 1
  ), my_vote as (
    select gift_of from public.votes where draw_id = (select draw_id from now) and member_id = (select me from now)
  )
  select jsonb_build_object(
    'me', me,
    -- Everyone still here, by name.
    'people', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'animal', animal) order by lower(name), id) from here),
    'total', total,
    'arrived', (select jsonb_agg(id order by joined_at, id) from here
                where (joined_at, id) <= (select joined_at, id from here h where h.id = me)),
    'opened', (select seconds from openings where id = me),
    'fastest', (select jsonb_build_object('id', id, 'seconds', seconds) from openings order by seconds, id limit 1),
    'match', (select receiver from mine),
    'santa', (select giver from santa),
    'guess', (select guess from public.guesses g where g.draw_id = now.draw_id and g.member_id = me),
    'guesses', (select jsonb_build_object('all', count(*), 'right', count(*) filter (where m.giver = g.guess))
                from public.guesses g left join public.matches m on m.draw_id = g.draw_id and m.receiver = g.member_id
                where g.draw_id = now.draw_id),
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'got', a.got) order by lower(h.name), h.id), '[]')
              from public.answers a join here h on h.id = a.member_id where a.draw_id = now.draw_id and a.got is not null),
    'thanks', (select a.thanks from public.answers a join mine on a.member_id = mine.receiver where a.draw_id = now.draw_id),
    'vote', (select gift_of from my_vote),
    -- Only for someone who has voted.
    'votes', (select jsonb_object_agg(gift_of, n)
              from (select gift_of, count(*) n from public.votes where draw_id = now.draw_id group by gift_of) counted
              where exists (select from my_vote)))
  from now
$$;

create function public.save_vote(p_gift_of uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if public.my_step() is distinct from 'wrapped' then
    return 'not-found';
  end if;
  if p_gift_of = me or not exists (
    select from public.answers where draw_id = public.current_draw() and member_id = p_gift_of and got is not null)
  then
    return 'no-gift';
  end if;
  insert into public.votes (draw_id, member_id, gift_of) values (public.current_draw(), me, p_gift_of)
  on conflict (draw_id, member_id) do update set gift_of = excluded.gift_of;
  return null;
exception when foreign_key_violation then
  return 'no-gift'; -- They left at this very moment.
end $$;

-- The same as before, and it refuses once the gifts are given.
create or replace function public.save_guess(p_guess uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  this_draw bigint;
begin
  -- A redraw or someone leaving waits for this, or this waits for them.
  select id into this_draw from public.draws where is_current for share;
  if not exists (select from public.matches where draw_id = this_draw and giver = me and opened_at is not null) then
    return 'no-match';
  end if;
  if public.step_of(this_draw) <> 'drawn' then
    return 'guesses-closed';
  end if;
  if not exists (select from public.people_in_draw(this_draw) p where p = p_guess and p <> me) then
    return 'not-in-draw';
  end if;
  insert into public.guesses (draw_id, member_id, guess) values (this_draw, me, p_guess)
  on conflict (draw_id, member_id) do update set guess = excluded.guess;
  return null;
end $$;

-- Called by the Worker's secret key, for the admin.

-- Moves the current draw on, or back from "gifts". Returns a reason for refusing, or null when done.
create function public.set_step(p_from text, p_to text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  this_draw bigint;
begin
  -- Answers, guesses, a redraw or someone leaving wait for this, or this waits for them.
  lock table public.draws in exclusive mode;
  this_draw := public.current_draw();
  -- Another tab may have moved it already.
  if public.step_of(this_draw) is distinct from p_from then
    return 'draw-changed';
  end if;

  if p_from = 'drawn' and p_to = 'gifts' then
    insert into public.draw_steps (draw_id, people) select this_draw, count(*) from public.people_in_draw(this_draw);
    update public.draws set needs_redraw = false where id = this_draw;
  elsif p_from = 'gifts' and p_to = 'wrapped' then
    update public.draw_steps set opened_at = now() where draw_id = this_draw;
  elsif p_from = 'gifts' and p_to = 'drawn' then
    delete from public.draw_steps where draw_id = this_draw;
    -- Someone may have left meanwhile, and nobody took over their gift.
    update public.draws set needs_redraw = true
    where id = this_draw and exists (
      select public.people_in_draw(this_draw) except select receiver from public.matches where draw_id = this_draw);
  else
    return 'bad-request';
  end if;
  return null;
end $$;

-- How many have answered, never what they wrote.
create function public.admin_overview_and_step() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.admin_overview() || jsonb_build_object(
    'step', public.step_of(public.current_draw()),
    'answered', (select count(*) from public.answers where draw_id = public.current_draw()),
    'people_now', (select count(*) from public.people_in_draw(public.current_draw())))
$$;

revoke execute on function
  public.step_of(bigint), public.keep_draw(), public.keep_match(), public.clear_answers(),
  public.my_step(), public.me_and_step(), public.my_answers(), public.save_answers(text, text), public.my_story(), public.save_vote(uuid),
  public.set_step(text, text), public.admin_overview_and_step()
  from public, anon, authenticated, service_role;
grant execute on function
  public.my_step(), public.me_and_step(), public.my_answers(), public.save_answers(text, text), public.my_story(), public.save_vote(uuid)
  to authenticated;
grant execute on function public.set_step(text, text), public.admin_overview_and_step() to service_role;
