-- Admin: every room (couple and friends) in one list, for the Rooms page.
-- Facts and counts only: name, kind, dates, members, how many games and when the last one was.
-- p_games limits the counts to the games passed in (the app leaves out After Dark).
-- Additive: one new function, and the service role may read the streak and activity helpers.

create or replace function public.admin_list_rooms(
  p_kind text default 'all',
  p_search text default null,
  p_sort text default 'recent',
  p_games text[] default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  kind text,
  created_at timestamptz,
  paired_at timestamptz,
  owner_id uuid,
  members integer,
  member_names text,
  games_30 integer,
  last_game timestamptz,
  total bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select r.id, r.name, r.kind, r.created_at, r.paired_at, r.owner_id
    from public.rooms r
    where (coalesce(p_kind, 'all') = 'all' or r.kind = p_kind)
      and (
        coalesce(trim(p_search), '') = ''
        or r.name ilike '%' || trim(p_search) || '%'
        or exists (
          select 1
          from public.room_members m
          left join public.profiles p on p.id = m.user_id
          left join auth.users u on u.id = m.user_id
          where m.room_id = r.id
            and (p.display_name ilike '%' || trim(p_search) || '%' or u.email ilike '%' || trim(p_search) || '%')
        )
      )
  ),
  g as (
    select s.room_id,
           (count(*) filter (where s.created_at >= now() - interval '30 days'))::integer as games_30,
           max(s.created_at) as last_game
    from public.game_sessions s
    where s.room_id in (select b.id from base b)
      and (p_games is null or s.game_id = any (p_games))
    group by s.room_id
  ),
  mem as (
    select m.room_id,
           count(*)::integer as members,
           string_agg(coalesce(nullif(p.display_name, ''), 'Someone'), ', ' order by m.joined_at) as names
    from public.room_members m
    left join public.profiles p on p.id = m.user_id
    where m.room_id in (select b.id from base b)
    group by m.room_id
  )
  select b.id, b.name, b.kind, b.created_at, b.paired_at, b.owner_id,
         coalesce(mem.members, 0), coalesce(mem.names, ''),
         coalesce(g.games_30, 0), g.last_game,
         count(*) over ()
  from base b
  left join g on g.room_id = b.id
  left join mem on mem.room_id = b.id
  order by
    case when p_sort = 'games' then coalesce(g.games_30, 0) end desc nulls last,
    case when p_sort = 'newest' then b.created_at end desc nulls last,
    case when p_sort = 'quiet' then coalesce(g.last_game, b.created_at) end asc nulls last,
    coalesce(g.last_game, b.created_at) desc,
    b.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.admin_list_rooms(text, text, text, text[], integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_rooms(text, text, text, text[], integer, integer) to service_role;

grant execute on function public.room_streaks(uuid) to service_role;
grant execute on function public.room_activity(uuid, date) to service_role;
