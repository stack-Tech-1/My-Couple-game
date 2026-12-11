-- Who's on Amah, and when people were last active.
--
-- 1. user_active_days: one row per person per day, holding the last time they had Amah open.
--    Every signed-in page pings touch_activity() about once a minute while it's on screen.
--    Only a time is kept, never which page or what anyone was doing.
-- 2. Admin activity now also counts solo play (runs, scores, today's word) and simply opening
--    the app, so "active" covers everyone who used Amah, not only room games, chat and the daily question.
-- 3. admin_list_users gains last_active_at (an exact time) and four filters: online (Amah open in the
--    last 2 minutes), today, week (7 days), month (30 days), newest first.
-- 4. admin_stats gains online_now.
--
-- Additive: a new table and function; newer versions of the two admin functions keep every column
-- they returned before.

create table if not exists public.user_active_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  last_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists user_active_days_last_idx on public.user_active_days (last_at desc);
alter table public.user_active_days enable row level security;
-- No policies: only touch_activity() and the admin functions read or write it.

-- The ping. At most one write per person every 20 seconds, however many tabs are open.
create or replace function public.touch_activity()
returns void
language sql
volatile
security definer
set search_path = public
as $$
  insert into public.user_active_days (user_id, day, last_at)
  select auth.uid(), current_date, now()
  where auth.uid() is not null
  on conflict (user_id, day) do update set last_at = excluded.last_at
    where public.user_active_days.last_at < now() - interval '20 seconds';
$$;
revoke execute on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

-- admin_list_users: same columns as before, plus last_active_at; activity filters.
drop function if exists public.admin_list_users(text, text, integer, integer);
create function public.admin_list_users(p_search text default null, p_filter text default 'all', p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  last_active date,
  last_active_at timestamptz,
  banned_until timestamptz,
  is_admin boolean,
  room_id uuid,
  paired_at timestamptz,
  partner_id uuid,
  partner_email text,
  partner_name text,
  friend_rooms integer,
  total bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with act as (
    select by_user as uid, max(created_at) as t from public.game_moves where by_user is not null group by by_user
    union all
    select sender_id, max(created_at) from public.chat_messages group by sender_id
    union all
    select user_id, max(created_at) from public.daily_answers group by user_id
    union all
    select user_id, max(started_at) from public.solo_runs group by user_id
    union all
    select user_id, max(created_at) from public.solo_scores group by user_id
    union all
    select user_id, max(coalesce(finished_at, started_at)) from public.solo_word_plays group by user_id
    union all
    select user_id, max(last_at) from public.user_active_days group by user_id
  ),
  last_act as (select uid, max(t) as t from act group by uid),
  couple as (
    select m.user_id, m.room_id, r.paired_at from public.room_members m join public.rooms r on r.id = m.room_id where r.kind = 'couple'
  ),
  friends as (
    select m.user_id, count(*)::int as n from public.room_members m join public.rooms r on r.id = m.room_id where r.kind = 'friends' group by m.user_id
  ),
  base as (
    select u.id, u.email::text as email, p.display_name, u.created_at, u.last_sign_in_at,
           la.t::date as last_active, la.t as last_active_at, u.banned_until,
           exists (select 1 from public.app_admins a where a.user_id = u.id) as is_admin,
           c.room_id, c.paired_at,
           pm.user_id as partner_id, pu.email::text as partner_email, pp.display_name as partner_name,
           coalesce(f.n, 0) as friend_rooms
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join last_act la on la.uid = u.id
    left join couple c on c.user_id = u.id
    left join public.room_members pm on pm.room_id = c.room_id and pm.user_id <> u.id
    left join auth.users pu on pu.id = pm.user_id
    left join public.profiles pp on pp.id = pm.user_id
    left join friends f on f.user_id = u.id
  ),
  filtered as (
    select * from base
    where (coalesce(trim(p_search), '') = ''
           or email ilike '%' || trim(p_search) || '%'
           or display_name ilike '%' || trim(p_search) || '%'
           or partner_email ilike '%' || trim(p_search) || '%')
      and case coalesce(p_filter, 'all')
            when 'paired' then partner_id is not null
            when 'waiting' then room_id is not null and partner_id is null
            when 'no_room' then room_id is null and friend_rooms = 0
            when 'friends' then friend_rooms > 0
            when 'suspended' then banned_until > now()
            when 'admins' then is_admin
            when 'online' then last_active_at > now() - interval '2 minutes'
            when 'today' then last_active = current_date
            when 'week' then last_active > current_date - 7
            when 'month' then last_active > current_date - 30
            else true
          end
  )
  select f.*, count(*) over () as total
  from filtered f
  order by
    case when coalesce(p_filter, 'all') in ('online', 'today', 'week', 'month') then f.last_active_at end desc nulls last,
    f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke execute on function public.admin_list_users(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_users(text, text, integer, integer) to service_role;

-- admin_stats: activity also counts solo play and opening the app; online_now added.
create or replace function public.admin_stats(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  days integer := least(greatest(coalesce(p_days, 30), 7), 120);
  since date := current_date - (days - 1);
  result jsonb;
begin
  with act as (
    select by_user as uid, created_at::date as d from public.game_moves
      where created_at >= current_date - 150 and by_user is not null
    union
    select sender_id, created_at::date from public.chat_messages where created_at >= current_date - 150
    union
    select user_id, created_at::date from public.daily_answers where created_at >= current_date - 150
    union
    select user_id, started_at::date from public.solo_runs where started_at >= current_date - 150
    union
    select user_id, created_at::date from public.solo_scores where created_at >= current_date - 150
    union
    select user_id, started_at::date from public.solo_word_plays where started_at >= current_date - 150
    union
    select user_id, day from public.user_active_days where day >= current_date - 150
  ),
  series as (select generate_series(since, current_date, interval '1 day')::date as d),
  daily as (
    select s.d,
      (select count(*) from auth.users u where u.created_at::date = s.d) as signups,
      (select count(distinct uid) from act a where a.d = s.d) as active,
      (select count(*) from public.game_sessions g where g.created_at::date = s.d and not public.is_spicy_game(g.game_id)) as games,
      (select count(*) from public.chat_messages m where m.created_at::date = s.d) as messages
    from series s
  ),
  games as (
    select game_id,
      count(*) as started,
      count(*) filter (where status = 'finished' and outcome is distinct from 'abandoned') as finished
    from public.game_sessions
    where created_at::date >= since and not public.is_spicy_game(game_id)
    group by game_id
  ),
  cohorts as (
    select date_trunc('week', u.created_at)::date as wk, u.id as uid from auth.users u
    where u.created_at >= date_trunc('week', now()) - interval '7 weeks'
  ),
  cohort_sizes as (select wk, count(*) as size from cohorts group by wk),
  retention as (
    select r.wk, r.size,
      (select jsonb_agg(
         case when r.wk + (k * 7) > current_date then null
         else round(100.0 * (select count(distinct c2.uid) from cohorts c2 join act a on a.uid = c2.uid
                              where c2.wk = r.wk and a.d >= r.wk + (k * 7) and a.d < r.wk + ((k + 1) * 7)) / r.size)
         end order by k)
       from generate_series(1, 4) k) as weeks
    from cohort_sizes r
  )
  select jsonb_build_object(
    'days', days,
    'generated_at', now(),
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'onboarded', (select count(*) from public.profiles where onboarded_at is not null),
      'suspended', (select count(*) from auth.users where banned_until > now()),
      'rooms', (select count(*) from public.rooms where kind = 'couple'),
      'paired_rooms', (select count(*) from public.rooms where kind = 'couple' and paired_at is not null),
      'friend_rooms', (select count(*) from public.rooms where kind = 'friends'),
      'friend_members', (select count(*) from public.room_members m join public.rooms r on r.id = m.room_id where r.kind = 'friends'),
      'new_users', (select count(*) from auth.users where created_at::date >= since),
      'active_users', (select count(distinct uid) from act where d >= since),
      'dau', (select count(distinct uid) from act where d = current_date),
      'wau', (select count(distinct uid) from act where d > current_date - 7),
      'mau', (select count(distinct uid) from act where d > current_date - 30),
      'online_now', (select count(*) from public.user_active_days where last_at > now() - interval '2 minutes'),
      'active_couples', (select count(distinct m.room_id) from act a join public.room_members m on m.user_id = a.uid
                          join public.rooms r on r.id = m.room_id and r.kind = 'couple' where a.d >= since),
      'active_friend_rooms', (select count(distinct m.room_id) from act a join public.room_members m on m.user_id = a.uid
                          join public.rooms r on r.id = m.room_id and r.kind = 'friends' where a.d >= since),
      'games', (select coalesce(sum(started), 0) from games),
      'messages', (select count(*) from public.chat_messages where created_at::date >= since),
      'voice_notes', (select count(*) from public.chat_messages where kind = 'voice' and created_at::date >= since),
      'stickers', (select count(*) from public.chat_messages where kind = 'sticker' and created_at::date >= since)
    ),
    'daily', (select jsonb_agg(jsonb_build_object('d', d, 'signups', signups, 'active', active, 'games', games, 'messages', messages) order by d) from daily),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game_id', game_id, 'started', started, 'finished', finished) order by started desc) from games), '[]'::jsonb),
    'retention', coalesce((select jsonb_agg(jsonb_build_object('week', wk, 'size', size, 'weeks', weeks) order by wk desc) from retention), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
