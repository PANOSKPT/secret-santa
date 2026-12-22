-- Who each friend thinks has them. It only adds things: no existing table's rows, function or rule changes,
-- so the site that is online before the deploy keeps working.

-- A new draw starts the guesses again. This comes first, so the update locks draws before matches, like a redraw does.
create function public.clear_guesses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.guesses where draw_id = old.id;
  return null;
end $$;
create trigger redrawn after update on public.draws
for each row when (old.is_current and not new.is_current) execute function public.clear_guesses();

create table public.guesses (
  draw_id bigint,
  member_id uuid,
  guess uuid not null references public.members on delete cascade,
  primary key (draw_id, member_id),
  -- Losing the match, or leaving, takes the guess with it.
  foreign key (draw_id, member_id) references public.matches (draw_id, giver) on delete cascade,
  check (guess <> member_id)
);
alter table public.guesses enable row level security;
-- Nobody reads the table itself, not even our server. The functions below show each person only their own guess.
revoke all on public.guesses from anon, authenticated, service_role;

-- Everyone the draw was made for. Someone can lose their match when another person leaves, and their email row stays.
create function public.people_in_draw(p_draw bigint) returns setof uuid
language sql stable set search_path = '' as $$
  select giver from public.matches where draw_id = p_draw
  union select receiver from public.matches where draw_id = p_draw
  union select member_id from public.emails where draw_id = p_draw and type in ('match-ready', 'match-changed')
$$;

-- Called with the member's own login. They act only on auth.uid().

create function public.open_match_and_guess() returns jsonb
language sql security definer set search_path = '' as $$
  select public.open_match() || jsonb_build_object('guess', (
    select jsonb_build_object('name', m.name, 'animal', m.animal)
    from public.guesses g join public.members m on m.id = g.guess
    where g.member_id = (select auth.uid()) and g.draw_id = public.current_draw()))
$$;

-- Everyone else in the draw, for someone who has opened their match. Null for anyone else.
-- It leaves nobody out and is in order of name, so it hints at nothing.
create function public.guess_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'guess', (select guess from public.guesses where draw_id = mine.draw_id and member_id = mine.giver),
    'people', (
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'animal', animal) order by lower(name), id)
      from public.members
      where id <> mine.giver and id in (select public.people_in_draw(mine.draw_id))))
  from public.matches mine
  where giver = (select auth.uid()) and draw_id = public.current_draw() and opened_at is not null
$$;

-- Returns a reason for refusing, or null when saved. It never says whether the guess is right.
create function public.save_guess(p_guess uuid) returns text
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
  if not exists (select from public.people_in_draw(this_draw) p where p = p_guess and p <> me) then
    return 'not-in-draw';
  end if;
  insert into public.guesses (draw_id, member_id, guess) values (this_draw, me, p_guess)
  on conflict (draw_id, member_id) do update set guess = excluded.guess;
  return null;
end $$;

revoke execute on function public.clear_guesses(), public.people_in_draw(bigint), public.open_match_and_guess(), public.guess_list(), public.save_guess(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.open_match_and_guess(), public.guess_list(), public.save_guess(uuid) to authenticated;
