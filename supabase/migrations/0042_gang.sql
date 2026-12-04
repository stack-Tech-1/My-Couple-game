-- Amah: friend groups. Additive only.
-- - game_nights / game_night_rsvps: "Game night, 9pm" and who's in.
-- - group_votes: the group question of the day ("Who in this group is most likely to..."), one
--   vote each, revealed at 8pm or when everyone has voted (votes are read by the server only, so
--   nobody sees who voted for whom).

create table if not exists public.game_nights (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  at timestamptz not null,
  game_id text check (game_id is null or char_length(game_id) <= 40),
  created_by uuid references auth.users (id) on delete set null,
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists game_nights_room_idx on public.game_nights (room_id, at);
create index if not exists game_nights_due_idx on public.game_nights (at) where reminded_at is null;
alter table public.game_nights enable row level security;
create policy "game nights: members read" on public.game_nights for select to authenticated using (public.is_room_member(room_id));
create policy "game nights: members add" on public.game_nights for insert to authenticated with check (created_by = auth.uid() and public.is_room_member(room_id));
create policy "game nights: members remove" on public.game_nights for delete to authenticated using (public.is_room_member(room_id));

create table if not exists public.game_night_rsvps (
  night_id uuid not null references public.game_nights (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answer text not null check (answer in ('in', 'maybe', 'cant')),
  updated_at timestamptz not null default now(),
  primary key (night_id, user_id)
);
alter table public.game_night_rsvps enable row level security;
create policy "rsvps: members read" on public.game_night_rsvps for select to authenticated
  using (exists (select 1 from public.game_nights n where n.id = night_id and public.is_room_member(n.room_id)));
create policy "rsvps: answer own" on public.game_night_rsvps for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.game_nights n where n.id = night_id and public.is_room_member(n.room_id)));
create policy "rsvps: change own" on public.game_night_rsvps for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.group_votes (
  room_id uuid not null references public.rooms (id) on delete cascade,
  day date not null,
  voter uuid not null references auth.users (id) on delete cascade,
  choice uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, day, voter)
);
alter table public.group_votes enable row level security;
-- Your own vote only; the totals come from the server once they're revealed.
create policy "group votes: read own" on public.group_votes for select to authenticated using (voter = auth.uid());
create policy "group votes: vote own" on public.group_votes for insert to authenticated with check (voter = auth.uid() and public.is_room_member(room_id));
