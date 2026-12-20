-- 067: one record per season turned over, so the same turn can never be made twice.
--
-- The page used to build the new season itself. Two phones (or a double tap) could both build it,
-- and the manager ended up with two fixture lists for one season. The server now claims the turn
-- with a row here before it writes anything: a second ask hits the unique key and is told the
-- season is already there.
--
-- Rollback: drop table public.season_turns;

create table if not exists public.season_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  league_id text not null,
  from_season text not null,
  to_season text not null,
  room_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, league_id, to_season)
);

alter table public.season_turns enable row level security;

-- a manager may read their own turns; only the service role writes them
drop policy if exists "own turns read" on public.season_turns;
create policy "own turns read" on public.season_turns for select to authenticated
  using (auth.uid() = user_id);
