-- Starter-pack stickers are not rate limited.
--
-- The 60-an-hour limit on stickers (0009) keys on auth.uid(), which is empty for the service role,
-- so every server-side starter sticker (the import script and the admin Stickers page) shared one
-- 'anon:sticker' allowance of 60 an hour. Starter stickers (room_id is null) can only ever be
-- inserted by the service role: the only insert policy for signed-in people requires a room_id.
-- So the limit now applies to room stickers only, exactly as before for them.
--
-- No data changes: the same trigger, recreated with a WHEN clause.

drop trigger if exists stickers_rate on public.stickers;
create trigger stickers_rate before insert on public.stickers
  for each row when (new.room_id is not null)
  execute function public.enforce_rate_limit('sticker', '60', '3600');
