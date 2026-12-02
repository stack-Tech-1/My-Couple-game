-- Amah: how many accounts are deleted, and why. No user id, email or room: only totals are ever shown.
-- Additive only.
create table public.account_deletions (
  id bigint generated always as identity primary key,
  -- Deleted by the person, or by the team from Admin.
  by_team boolean not null default false,
  reason text check (reason in ('not_using', 'limits', 'cost', 'broken', 'breakup', 'privacy', 'unsafe', 'rather_not')),
  deleted_at timestamptz not null default now()
);
create index account_deletions_at_idx on public.account_deletions (deleted_at);
-- No policies: the server only.
alter table public.account_deletions enable row level security;
