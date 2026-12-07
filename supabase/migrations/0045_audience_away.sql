-- Announcements can go to people who've been away a while ("away"): the list of allowed groups
-- grows by one. Nothing existing changes.
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check
  check (audience in ('all', 'free', 'plus', 'waiting', 'away'));
