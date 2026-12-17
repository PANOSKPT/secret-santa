create extension if not exists pgcrypto with schema extensions;

create table public.members (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null check (char_length(name) between 1 and 40),
  animal text check (animal in ('cat', 'reindeer', 'penguin', 'bear')),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  is_admin boolean not null default false,
  joined_at timestamptz not null default now()
);

create table public.pair_rules (
  a uuid references public.members on delete cascade,
  b uuid references public.members on delete cascade,
  type text not null check (type in ('block', 'force')),
  primary key (a, b),
  check (a < b)
);

create table public.draws (
  id bigint generated always as identity primary key,
  drawn_at timestamptz not null default now(),
  is_current boolean not null default true,
  needs_redraw boolean not null default false
);
create unique index one_current_draw on public.draws (is_current) where is_current;

create table public.matches (
  draw_id bigint references public.draws on delete cascade,
  giver uuid references public.members on delete cascade,
  receiver uuid not null references public.members on delete cascade,
  version int not null default 1,
  opened_at timestamptz,
  primary key (draw_id, giver),
  -- Deferrable, so one update can swap receivers.
  unique (draw_id, receiver) deferrable,
  check (giver <> receiver)
);

create table public.emails (
  draw_id bigint references public.draws on delete cascade,
  member_id uuid references public.members on delete cascade,
  type text check (type in ('match-ready', 'match-changed')),
  version int,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  primary key (draw_id, member_id, type, version)
);

create table public.settings (
  only_row boolean primary key default true check (only_row),
  password_hash text,
  visitor_salt text not null default gen_random_uuid()
);
insert into public.settings default values;

create table public.join_passes (
  email text primary key,
  expires_at timestamptz not null default now() + interval '10 minutes'
);

create table public.password_tries (
  visitor text not null,
  tried_at timestamptz not null default now()
);

alter table public.members enable row level security;
alter table public.pair_rules enable row level security;
alter table public.draws enable row level security;
alter table public.matches enable row level security;
alter table public.emails enable row level security;
alter table public.settings enable row level security;
alter table public.join_passes enable row level security;
alter table public.password_tries enable row level security;

create function public.current_draw() returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.draws where is_current
$$;

create policy "your own row" on public.members for select to authenticated
  using (id = (select auth.uid()));
create policy "your own current match" on public.matches for select to authenticated
  using (giver = (select auth.uid()) and draw_id = (select public.current_draw()));

-- Supabase may grant everything on new tables to these roles.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.members, public.matches to authenticated;
