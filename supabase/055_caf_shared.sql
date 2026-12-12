-- Shared African competitions, held by the room rather than by one manager.
--
-- A room is one league world with several real managers. Until now every cup and
-- continental table was keyed to a single manager, so two friends could never meet
-- in the same bracket. These three tables hold one competition per room, season and
-- competition: one entrant list, one draw, one authoritative result per tie.
--
-- Reads are open to every member of the room. Writes are not granted to anyone:
-- the Edge Function plays and records with the service role, so no manager can
-- forge, replay or duplicate a result.
--
-- Safe to run more than once.

create table if not exists public.caf_competitions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  -- caf-champions-league | caf-confederation-cup | caf-super-cup | egypt-super-cup
  comp_id text not null,
  season text not null,
  league_id text not null,
  -- open | drawn | running | done
  status text not null default 'open',
  -- when the entrants were frozen, so a later edit to a career cannot redraw a bracket
  seeded_at timestamptz,
  finished_at timestamptz,
  winner_club text,
  created_at timestamptz not null default now(),
  unique (room_id, comp_id, season)
);

create table if not exists public.caf_entrants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  comp_id text not null,
  season text not null,
  club_id text not null,
  -- the real manager's account, or null when the computer plays this club
  manager_id uuid,
  -- 1 is the best-placed entrant; the draw is seeded from these
  seed int not null,
  -- league | cup | computer | holder
  source text not null,
  created_at timestamptz not null default now(),
  unique (room_id, comp_id, season, club_id)
);

create table if not exists public.caf_ties (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  comp_id text not null,
  season text not null,
  round_no int not null,
  slot int not null,
  home_club text not null,
  away_club text not null,
  kickoff_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed')),
  home_score int,
  away_score int,
  pens_home int,
  pens_away int,
  winner text,
  -- the event log the broadcast replays, so both managers watch the same match
  events jsonb,
  played_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, comp_id, season, round_no, slot)
);

create index if not exists caf_entrants_room_idx on public.caf_entrants (room_id, comp_id, season);
create index if not exists caf_ties_room_idx on public.caf_ties (room_id, comp_id, season, round_no);

alter table public.caf_competitions enable row level security;
alter table public.caf_entrants enable row level security;
alter table public.caf_ties enable row level security;

-- every member of the room sees the same competition, entrants and ties
drop policy if exists "room reads caf competitions" on public.caf_competitions;
create policy "room reads caf competitions" on public.caf_competitions
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "room reads caf entrants" on public.caf_entrants;
create policy "room reads caf entrants" on public.caf_entrants
  for select to authenticated using (public.is_room_member(room_id));

drop policy if exists "room reads caf ties" on public.caf_ties;
create policy "room reads caf ties" on public.caf_ties
  for select to authenticated using (public.is_room_member(room_id));

-- No insert, update or delete policies on purpose: only the service role writes,
-- which is what makes one result per tie and stops a manager replaying a match.

-- The frozen final table a season's places come from: one row per club, with the
-- room's shared points and the president's deduction already applied by the caller.
-- Kept as a function so the snapshot rule lives in one place.
create or replace function public.caf_final_table(p_room_id uuid, p_league_id text, p_season text, p_upto_matchday int default null)
returns table (club_id text, played int, points int, goal_difference int)
language sql
stable
as $$
  with rows as (
    -- a row exists only once the match has been played, so every row counts
    select m.home_club as club, m.home_score as gf, m.away_score as ga
    from public.room_results m
    where m.room_id = p_room_id and m.season = p_season
      and (p_upto_matchday is null or m.matchday <= p_upto_matchday)
    union all
    select m.away_club as club, m.away_score as gf, m.home_score as ga
    from public.room_results m
    where m.room_id = p_room_id and m.season = p_season
      and (p_upto_matchday is null or m.matchday <= p_upto_matchday)
  )
  select club as club_id,
         count(*)::int as played,
         (sum(case when gf > ga then 3 when gf = ga then 1 else 0 end))::int as points,
         (sum(gf) - sum(ga))::int as goal_difference
  from rows
  group by club
  order by points desc, goal_difference desc, club asc;
$$;
