-- A dictated result for one cup tie, for a one-off replay.
--
-- The table is read and written only by the server (service role). RLS is on and
-- no policy is granted, so a signed-in player can neither read nor write it, and
-- the only way a tie can be pinned is a row inserted here by the service role.
-- Deleting the row removes the pin; the tie then plays normally again.

create table if not exists public.cup_result_pins (
  match_id uuid primary key,
  home_score int not null check (home_score >= 0 and home_score <= 20),
  away_score int not null check (away_score >= 0 and away_score <= 20),
  pens_home int check (pens_home is null or pens_home between 0 and 30),
  pens_away int check (pens_away is null or pens_away between 0 and 30),
  winner text not null,
  note text,
  created_at timestamptz not null default now()
);

alter table public.cup_result_pins enable row level security;
revoke all on public.cup_result_pins from anon, authenticated;
grant all on public.cup_result_pins to service_role;
