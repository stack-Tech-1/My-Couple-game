-- Amah: nobody can move their membership to another room, hand it to someone else, or change when
-- they joined. Additive: the existing update rule stays; this is a second lock.
create or replace function public.room_members_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.pin_hash is distinct from old.pin_hash then
      raise exception 'use set_spicy_pin';
    end if;
    if new.room_id is distinct from old.room_id or new.user_id is distinct from old.user_id or new.joined_at is distinct from old.joined_at then
      raise exception 'membership cannot be moved';
    end if;
  end if;
  return new;
end;
$$;

-- A memory can't claim a photo another memory already shows (deleting it would take the photo too).
create function public.memories_own_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.memories where path = new.path) then raise exception 'photo already used'; end if;
  return new;
end;
$$;
create trigger memories_own_photo before insert on public.memories
  for each row execute function public.memories_own_photo();
