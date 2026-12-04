-- Amah: more ways for a couple to reach each other during the day. Additive only.
--
-- - nudges.kind: a plain heart, a held heartbeat, a touch (both held at once), good morning,
--   good night, or a saved streak day. All of them still count as "showing up" for the streak.
-- - nudges.note: the line on a good morning or good night card.
-- - profiles.free_status / free_until: "At work", "Free now" (until), "Done for the day".
-- - countdowns.meet: the countdown to the next time you see each other.
-- - love_notes.open_when: "Open when you miss me" and the like.
-- - date_nights: a planned date night, with a reminder an hour before.
-- - streak_saves: the once-a-month saved streak day (server only).
-- - game_sessions.quick: a quick game for a break.
-- - together_sent: reminders already sent, so the hourly job never repeats one (server only).

alter table public.nudges add column if not exists kind text not null default 'nudge'
  check (kind in ('nudge', 'heartbeat', 'touch', 'morning', 'night', 'save'));
alter table public.nudges add column if not exists note text check (note is null or char_length(note) <= 140);

-- A quick game for a break: closed by the hourly job if nobody has moved within ten minutes.
alter table public.game_sessions add column if not exists quick boolean not null default false;

alter table public.profiles add column if not exists free_status text check (free_status in ('work', 'free', 'done'));
alter table public.profiles add column if not exists free_until timestamptz;
alter table public.profiles add column if not exists free_told_at timestamptz;

alter table public.countdowns add column if not exists meet boolean not null default false;

alter table public.love_notes add column if not exists open_when text check (open_when is null or char_length(open_when) <= 60);
alter table public.love_notes add column if not exists unlock_told_at timestamptz;

create table if not exists public.date_nights (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  at timestamptz not null,
  note text check (note is null or char_length(note) <= 80),
  created_by uuid references auth.users (id) on delete set null,
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists date_nights_room_idx on public.date_nights (room_id, at);
create index if not exists date_nights_due_idx on public.date_nights (at) where reminded_at is null;
alter table public.date_nights enable row level security;
create policy "date nights: members read" on public.date_nights for select to authenticated using (public.is_room_member(room_id));
create policy "date nights: members add" on public.date_nights for insert to authenticated with check (created_by = auth.uid() and public.is_room_member(room_id));
create policy "date nights: members remove" on public.date_nights for delete to authenticated using (public.is_room_member(room_id));

create table if not exists public.streak_saves (
  room_id uuid not null references public.rooms (id) on delete cascade,
  day date not null,
  by_user uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (room_id, day)
);
alter table public.streak_saves enable row level security;
create policy "streak saves: members read" on public.streak_saves for select to authenticated using (public.is_room_member(room_id));

create table if not exists public.together_sent (
  key text primary key check (char_length(key) <= 120),
  sent_at timestamptz not null default now()
);
alter table public.together_sent enable row level security;
-- No policies: only the server (service role) reads or writes it.
