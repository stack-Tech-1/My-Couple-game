-- Profile photos.
--
-- A photo is only ever written by the server (src/app/api/upload, kind "avatar"): checked by its
-- bytes, redrawn from scratch as a small square JPEG with no metadata, then stored at
-- avatars/<user id>/<random uuid>.jpg. Nobody can upload to this bucket from a browser.
-- Reading: yourself, and people who share a room with you. Never public.
--
-- Additive: one new column, one new private bucket, one read policy.

alter table public.profiles add column if not exists photo_path text;
-- Only a path in your own folder, in the exact shape the server writes.
alter table public.profiles drop constraint if exists profiles_photo_path_check;
alter table public.profiles add constraint profiles_photo_path_check check (
  photo_path is null
  or (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and split_part(photo_path, '/', 1) = id::text)
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 524288, allowed_mime_types = array['image/jpeg'];

drop policy if exists "avatars: you and your roommates read" on storage.objects;
create policy "avatars: you and your roommates read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.shares_room_with(((storage.foldername(name))[1])::uuid)
  );
-- No insert, update or delete policies: only the server (service role) writes or removes photos.
