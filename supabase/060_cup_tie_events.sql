-- What happened in a cup tie, kept so every manager of the room can watch it back.
-- The score columns repeat the stored result and never replace it: cup_matches stays the
-- authority for the result, this table only holds the detail (goals, cards, shoot-out,
-- the two elevens). Written by play-round when the round is played.
-- Safe to run more than once. Run it BEFORE deploying the new play-round.
create table if not exists public.cup_tie_events (
  room_key   text        not null,   -- the room id, or the manager's own id in a solo career
  season     text        not null,
  league_id  text        not null,
  round_no   int         not null,
  slot       int,
  home_club  text        not null,
  away_club  text        not null,
  home_score int         not null,
  away_score int         not null,
  pens_home  int,
  pens_away  int,
  winner     text        not null,
  events     jsonb       not null,
  home_xi    jsonb,
  away_xi    jsonb,
  played_at  timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (room_key, season, league_id, round_no, home_club, away_club)
);

create index if not exists cup_tie_events_lookup on public.cup_tie_events (room_key, season, league_id, round_no);

alter table public.cup_tie_events enable row level security;

-- every manager reads every tie of the competition: that is what a replay is for.
drop policy if exists "cup tie events read" on public.cup_tie_events;
create policy "cup tie events read" on public.cup_tie_events for select to authenticated
  using (true);

-- the browser plays the manager's own tie and writes the same detail; the server writes
-- the rest with the service role. A tie is written once and never rewritten.
drop policy if exists "cup tie events add" on public.cup_tie_events;
create policy "cup tie events add" on public.cup_tie_events for insert to authenticated
  with check (true);
