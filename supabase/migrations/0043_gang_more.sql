-- Amah: more for friend groups. Additive only.
-- - knockouts: a knockout for 4 to 8 people in a friend room (the Friday knockout). The bracket
--   is the shuffled players list; matches are ordinary games, read back from game_sessions.
-- - room_duels: gang vs gang, a week of games between two friend rooms, joined with a code.
-- - birthday_signatures: the card a room signs for someone's birthday. Server only, so the
--   birthday person can't read it before the day.

create table if not exists public.knockouts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  game_id text not null check (char_length(game_id) <= 40),
  players uuid[] not null default '{}' check (cardinality(players) <= 8),
  created_by uuid references auth.users (id) on delete set null,
  started_at timestamptz,
  champion uuid references auth.users (id) on delete set null,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists knockouts_room_idx on public.knockouts (room_id, created_at desc);
alter table public.knockouts enable row level security;
create policy "knockouts: members read" on public.knockouts for select to authenticated using (public.is_room_member(room_id));
-- Created, joined and started through the server.

create table if not exists public.room_duels (
  id uuid primary key default gen_random_uuid(),
  room_a uuid not null references public.rooms (id) on delete cascade,
  room_b uuid references public.rooms (id) on delete cascade,
  code text not null unique check (char_length(code) between 6 and 12),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (room_b is null or room_b <> room_a)
);
create index if not exists room_duels_a_idx on public.room_duels (room_a, created_at desc);
create index if not exists room_duels_b_idx on public.room_duels (room_b, created_at desc);
alter table public.room_duels enable row level security;
create policy "duels: either room reads" on public.room_duels for select to authenticated
  using (public.is_room_member(room_a) or (room_b is not null and public.is_room_member(room_b)));

create table if not exists public.birthday_signatures (
  room_id uuid not null references public.rooms (id) on delete cascade,
  for_user uuid not null references auth.users (id) on delete cascade,
  year integer not null check (year between 2024 and 2200),
  by_user uuid not null references auth.users (id) on delete cascade,
  message text not null check (char_length(message) between 1 and 280),
  created_at timestamptz not null default now(),
  primary key (room_id, for_user, year, by_user),
  check (for_user <> by_user)
);
alter table public.birthday_signatures enable row level security;
-- No policies: read and written by the server only.
