-- Who each announcement email has gone to, so a list sent over several days never skips anyone
-- or sends anyone a second copy. Additive: nothing existing changes.
create table if not exists public.announcement_recipients (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_recipients enable row level security;
-- No policies: only the server (service role) reads or writes it.
