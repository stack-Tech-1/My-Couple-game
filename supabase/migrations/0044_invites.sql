-- Getting their person in: whether the invite was sent, whether the link was opened (a count,
-- never who), and which reminders the person waiting has had. Additive only.

alter table public.rooms
  add column if not exists invite_sent_at timestamptz,
  add column if not exists invite_opened_at timestamptz,
  add column if not exists invite_open_count integer not null default 0;

-- Reminders for someone whose room is still waiting: each step once, ever.
create table if not exists public.invite_reminders (
  room_id uuid not null references public.rooms (id) on delete cascade,
  step text not null check (step in ('day1', 'day3', 'day7', 'catchup')),
  sent_at timestamptz not null default now(),
  primary key (room_id, step)
);
alter table public.invite_reminders enable row level security;
-- No policies: only the server (service role) reads or writes it.

-- Someone opened an invite link. Counts only while the room still has a free seat.
create or replace function public.invite_opened(p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.rooms r
  set invite_opened_at = coalesce(r.invite_opened_at, now()),
      invite_open_count = least(r.invite_open_count + 1, 100000)
  where r.invite_code = upper(trim(p_code))
    and (select count(*) from public.room_members m where m.room_id = r.id) < (case r.kind when 'couple' then 2 else 8 end);
$$;
revoke execute on function public.invite_opened(text) from public, anon, authenticated;
grant execute on function public.invite_opened(text) to service_role;
