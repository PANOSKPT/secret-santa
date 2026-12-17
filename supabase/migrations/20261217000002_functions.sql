-- Called with the member's own login. They act only on auth.uid().

create function public.me() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'name', name, 'animal', animal, 'status', status, 'isAdmin', is_admin,
    'match', (select case when opened_at is null then 'sealed' else 'opened' end
              from public.matches where giver = members.id))
  from public.members
  where id = (select auth.uid())
$$;

create function public.update_me(p_name text, p_animal text) returns jsonb
language sql security definer set search_path = '' as $$
  update public.members
  set name = coalesce(btrim(p_name), name), animal = coalesce(p_animal, animal)
  where id = (select auth.uid())
  returning jsonb_build_object('name', name, 'animal', animal)
$$;

create function public.open_match() returns jsonb
language sql security definer set search_path = '' as $$
  with mine as (
    update public.matches
    set opened_at = coalesce(opened_at, now())
    where giver = (select auth.uid()) and draw_id = public.current_draw()
    returning receiver
  )
  select jsonb_build_object('name', name, 'animal', animal)
  from public.members join mine on id = receiver
$$;

-- Called by the Worker's secret key. Text results are a reason for refusing, or null when done.

create function public.check_password(p_password text, p_ip text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  site public.settings;
  v_visitor text;
begin
  -- The lock makes simultaneous tries count one after another.
  select * into site from public.settings for update;

  -- One home usually holds a whole IPv6 /64.
  v_visitor := encode(extensions.hmac(
    network(set_masklen(p_ip::inet, case family(p_ip::inet) when 4 then 32 else 64 end))::text,
    site.visitor_salt, 'sha256'), 'hex');

  delete from public.password_tries where tried_at < now() - interval '1 hour';
  delete from public.join_passes where expires_at < now();

  if (select count(*) from public.password_tries) >= 100
    or (select count(*) from public.password_tries
        where visitor = v_visitor and tried_at > now() - interval '15 minutes') >= 5
  then
    return 'too-many-tries';
  end if;

  if site.password_hash = extensions.crypt(p_password, site.password_hash) then
    delete from public.password_tries where visitor = v_visitor;
    if p_email is not null then
      insert into public.join_passes (email) values (lower(p_email))
      on conflict (email) do update set expires_at = excluded.expires_at;
    end if;
    return null;
  end if;

  -- Moving earlier tries forward makes the wait a full 15 minutes after the fifth.
  update public.password_tries set tried_at = now()
  where visitor = v_visitor and tried_at > now() - interval '15 minutes';
  insert into public.password_tries (visitor) values (v_visitor);
  return 'wrong-password';
end $$;

create function public.set_password(p_password text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(length(p_password), 0) < 8 then
    return 'password-too-short';
  end if;
  update public.settings set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10))
  where only_row; -- Supabase refuses an update without a where
  return null;
end $$;

create function public.add_member(p_id uuid, p_email text, p_name text, p_is_admin boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.members (id, email, name, status, is_admin)
  values (
    p_id, p_email, coalesce(nullif(btrim(left(p_name, 40)), ''), 'New friend'),
    case when p_is_admin then 'approved' else 'pending' end, p_is_admin)
  on conflict (id) do update set status = 'approved', is_admin = true where excluded.is_admin
$$;

create function public.approve_member(p_member uuid) returns void
language sql security definer set search_path = '' as $$
  update public.members set status = 'approved' where id = p_member
$$;

create function public.save_rule(p_a uuid, p_b uuid, p_type text) returns void
language sql security definer set search_path = '' as $$
  insert into public.pair_rules (a, b, type) values (least(p_a, p_b), greatest(p_a, p_b), p_type)
  on conflict (a, b) do update set type = excluded.type
$$;

create function public.delete_rule(p_a uuid, p_b uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.pair_rules where a = least(p_a, p_b) and b = greatest(p_a, p_b)
$$;

create function public.admin_overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'people', (
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'animal', p.animal, 'email', p.email, 'status', p.status,
        'isAdmin', p.is_admin,
        'match', case when m.opened_at is not null then 'opened' when m.giver is not null then 'sealed' end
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

-- Everything src/draw.ts needs. The two functions below refuse to save when this has changed since it was read.
create function public.draw_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'draw', public.current_draw(),
    'people', (
      select coalesce(jsonb_agg(id order by id), '[]') from public.members where status = 'approved'),
    'rules', (
      select jsonb_build_object(
        'forced', coalesce(jsonb_agg(jsonb_build_array(a, b) order by a, b) filter (where type = 'force'), '[]'),
        'blocked', coalesce(jsonb_agg(jsonb_build_array(a, b) order by a, b) filter (where type = 'block'), '[]'))
      from public.pair_rules),
    'matches', (
      select coalesce(jsonb_agg(jsonb_build_object('giver', giver, 'receiver', receiver) order by giver), '[]')
      from public.matches where draw_id = public.current_draw()))
$$;

create function public.save_draw(p_seen jsonb, p_matches jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  new_draw bigint;
begin
  lock table public.draws in exclusive mode;
  if public.draw_state() <> p_seen then
    return 'draw-changed';
  end if;

  update public.draws set is_current = false where is_current;
  insert into public.draws default values returning id into new_draw;
  insert into public.matches (draw_id, giver, receiver)
  select new_draw, giver, receiver from jsonb_to_recordset(p_matches) as m (giver uuid, receiver uuid);

  insert into public.emails (draw_id, member_id, type, version)
  select new_draw, giver, case when exists (select from public.emails where member_id = giver)
    then 'match-changed' else 'match-ready' end, 1
  from public.matches where draw_id = new_draw;
  return null;
end $$;

create function public.remove_member(p_member uuid, p_seen jsonb, p_changes jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  lock table public.draws in exclusive mode;
  if public.draw_state() <> p_seen then
    return 'draw-changed';
  end if;
  if exists (select from public.members where id = p_member and is_admin)
    and not exists (select from public.members where id <> p_member and is_admin)
  then
    return 'only-admin';
  end if;

  delete from public.matches where draw_id = public.current_draw() and giver = p_member;
  with changed as (
    update public.matches m
    set receiver = c.receiver, opened_at = null, version = version + 1
    from jsonb_to_recordset(p_changes) as c (giver uuid, receiver uuid)
    where m.draw_id = public.current_draw() and m.giver = c.giver
    returning m.draw_id, m.giver, m.version
  )
  insert into public.emails (draw_id, member_id, type, version)
  select draw_id, giver, 'match-changed', version from changed;

  update public.draws set needs_redraw = true
  where is_current and exists (select from public.matches where draw_id = draws.id and receiver = p_member);

  -- Cascades to the member, their rules, matches and emails.
  delete from auth.users where id = p_member;
  return null;
end $$;

-- Called by Supabase Auth before it creates any account.
create function public.before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.join_passes
  where email = lower(event #>> '{user,email}') and expires_at > now()
    and event #>> '{user,app_metadata,provider}' = 'google';
  if found then
    return '{}';
  end if;
  return '{"error": {"http_code": 403, "message": "join-pass-needed"}}';
end $$;

-- Postgres and Supabase let everyone call new functions.
revoke execute on all functions in schema public from public, anon, authenticated, service_role;
grant execute on function
  public.me(), public.update_me(text, text), public.open_match(), public.current_draw()
  to authenticated;
grant execute on function
  public.check_password(text, text, text), public.set_password(text),
  public.add_member(uuid, text, text, boolean), public.approve_member(uuid),
  public.save_rule(uuid, uuid, text), public.delete_rule(uuid, uuid), public.admin_overview(),
  public.draw_state(), public.save_draw(jsonb, jsonb), public.remove_member(uuid, jsonb, jsonb)
  to service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;
