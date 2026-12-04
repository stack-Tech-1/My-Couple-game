-- Amah: fairer notifications.
-- - push_counts: how many "extra" notifications (not chat, turns or invites) each person got today,
--   so nobody gets more than a few a day. Server only.
-- - user_presence.arrived_told_at: when a partner was last told "they just opened Amah".
-- Additive: nothing existing changes.

create table if not exists public.push_counts (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.push_counts enable row level security;
-- No policies: only the server (service role) reads or writes it.

-- Takes one from today's allowance. True if there was one left.
create or replace function public.push_take(p_user uuid, p_day date, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer;
begin
  insert into public.push_counts (user_id, day, n) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set n = public.push_counts.n + 1
  where public.push_counts.n < p_max
  returning n into v;
  return v is not null;
end;
$$;
revoke all on function public.push_take(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.push_take(uuid, date, integer) to service_role;

alter table public.user_presence add column if not exists arrived_told_at timestamptz;
