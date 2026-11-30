-- Amah: age check, instant After Dark close, deleting After Dark data, and reporting photos.

-- ---------------------------------------------------------------------------
-- Age check. The date of birth is checked by the server and never stored: only whether it passed.
-- Written by the server (service role) alone, so nobody can pass themselves.
-- ---------------------------------------------------------------------------
create table public.age_checks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  passed boolean not null,
  checked_at timestamptz not null default now()
);
alter table public.age_checks enable row level security;
create policy "age checks: read own" on public.age_checks for select to authenticated using (user_id = auth.uid());

-- Someone whose date of birth was under 18 can't join or start any room.
create function public.age_check_room_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.age_checks where user_id = new.user_id and not passed) then
    raise exception 'age check failed';
  end if;
  return new;
end;
$$;
create trigger room_members_age_check before insert on public.room_members
  for each row execute function public.age_check_room_guard();

-- After Dark: a couple room, both 18+ by the age check, both confirmed, both opted in.
create or replace function public.spicy_unlocked(p_room uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select kind from public.rooms where id = p_room) = 'couple'
     and count(*) = 2
     and bool_and(m.spicy_opt_in and m.age_confirmed_at is not null and coalesce(a.passed, false))
  from public.room_members m
  left join public.age_checks a on a.user_id = m.user_id
  where m.room_id = p_room;
$$;

-- ---------------------------------------------------------------------------
-- Closing After Dark ends any running game at once and takes the card off both phones.
-- ---------------------------------------------------------------------------
create function public.close_after_dark_games(p_room uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
begin
  for s in
    update public.game_sessions
    set status = 'finished', outcome = 'complete', version = version + 1, finished_at = now()
    where room_id = p_room and status = 'active' and public.is_spicy_game(game_id)
    returning id, version
  loop
    update public.game_views
    set version = s.version, view = view || '{"current": null, "roll": null, "ended": true}'::jsonb, updated_at = now()
    where session_id = s.id;
  end loop;
  -- Finished games keep no card on show either.
  update public.game_views v
  set view = v.view || '{"current": null, "roll": null}'::jsonb
  from public.game_sessions g
  where g.id = v.session_id and g.room_id = p_room and public.is_spicy_game(g.game_id)
    and (coalesce(v.view -> 'current', 'null'::jsonb) <> 'null'::jsonb or coalesce(v.view -> 'roll', 'null'::jsonb) <> 'null'::jsonb);
end;
$$;
revoke execute on function public.close_after_dark_games(uuid) from public, anon, authenticated;
grant execute on function public.close_after_dark_games(uuid) to service_role;

create function public.after_dark_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.rooms where id = old.room_id) then
      perform public.close_after_dark_games(old.room_id);
    end if;
    return null;
  end if;
  if (old.spicy_opt_in and not new.spicy_opt_in) or (old.age_confirmed_at is not null and new.age_confirmed_at is null) then
    perform public.close_after_dark_games(new.room_id);
  end if;
  return null;
end;
$$;
create trigger room_members_after_dark_closed after update on public.room_members
  for each row execute function public.after_dark_closed();
create trigger room_members_after_dark_left after delete on public.room_members
  for each row when (old.spicy_opt_in) execute function public.after_dark_closed();

-- Saves a check. A failed one stands until the team clears it (another date can't undo it), and
-- closes After Dark in that person's room.
create function public.record_age_check(p_user uuid, p_passed boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.age_checks (user_id, passed) values (p_user, p_passed)
  on conflict (user_id) do update set passed = excluded.passed, checked_at = now() where public.age_checks.passed;
  if not (select passed from public.age_checks where user_id = p_user) then
    update public.room_members set spicy_opt_in = false, age_confirmed_at = null where user_id = p_user;
    return false;
  end if;
  return true;
end;
$$;
revoke execute on function public.record_age_check(uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_age_check(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Deleting After Dark data, whether After Dark is open or closed, in this room or an old one.
-- ---------------------------------------------------------------------------
create function public.wipe_after_dark(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Withdraws consent first, which ends any running game.
  update public.room_members
  set spicy_opt_in = false, age_confirmed_at = null, max_heat = 1, match_mode = 'yes', pin_hash = null
  where user_id = p_user;
  delete from public.fantasy_picks where user_id = p_user;
  delete from public.custom_cards where created_by = p_user;
  -- Games (moves and answers included).
  delete from public.game_sessions where public.is_spicy_game(game_id) and p_user = any (players);
end;
$$;
revoke execute on function public.wipe_after_dark(uuid) from public, anon, authenticated;
grant execute on function public.wipe_after_dark(uuid) to service_role;

create function public.delete_my_after_dark()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform public.wipe_after_dark(auth.uid());
end;
$$;
revoke execute on function public.delete_my_after_dark() from public, anon;
grant execute on function public.delete_my_after_dark() to authenticated;

-- ---------------------------------------------------------------------------
-- Reports: a Memory Lane photo can be reported, and the reported file is kept as evidence.
-- ---------------------------------------------------------------------------
alter table public.reports
  add column memory_id uuid,
  add column evidence_path text check (evidence_path is null or char_length(evidence_path) <= 300);

-- Private, with no policies: only the server can read or write it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('report-evidence', 'report-evidence', false, 10485760)
on conflict (id) do nothing;

drop function public.file_report(text, text, uuid, uuid, uuid);
create function public.file_report(p_reason text, p_details text default null, p_message uuid default null, p_room uuid default null, p_reported uuid default null, p_memory uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid := coalesce(p_room, public.my_room_id());
  who uuid;
  snap jsonb;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.hit_rate_limit('report', 10, 3600) then raise exception 'rate limited'; end if;
  if rid is null or not public.is_room_member(rid) then raise exception 'no room'; end if;
  if p_memory is not null then
    -- Only someone else's photo, in this room.
    select author_id, jsonb_build_object('id', id, 'kind', 'photo', 'body', prompt, 'media', jsonb_build_object('path', path), 'created_at', created_at)
      into who, snap from public.memories
      where id = p_memory and room_id = rid and author_id <> auth.uid();
    if snap is null then raise exception 'message not found'; end if;
  elsif p_reported is not null then
    select user_id into who from public.room_members where room_id = rid and user_id = p_reported and user_id <> auth.uid();
  elsif p_message is not null then
    select sender_id into who from public.chat_messages where id = p_message and room_id = rid and sender_id <> auth.uid();
  elsif public.room_kind(rid) = 'couple' then
    select user_id into who from public.room_members where room_id = rid and user_id <> auth.uid();
  end if;
  if who is null then raise exception 'no partner'; end if;

  if p_message is not null and p_memory is null then
    select jsonb_build_object('id', id, 'kind', kind, 'body', body, 'media', media, 'created_at', created_at)
      into snap from public.chat_messages
      where id = p_message and room_id = rid and sender_id = who;
    if snap is null then raise exception 'message not found'; end if;
  end if;

  insert into public.reports (reporter_id, reported_id, room_id, message_id, memory_id, message_snapshot, reason, details)
  values (auth.uid(), who, rid, case when p_memory is null then p_message end, p_memory, snap, p_reason, nullif(trim(coalesce(p_details, '')), ''))
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.file_report(text, text, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.file_report(text, text, uuid, uuid, uuid, uuid) to authenticated;
