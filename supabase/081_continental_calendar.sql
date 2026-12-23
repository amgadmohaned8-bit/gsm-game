-- The continental calendar: a continental round is played the day after a chosen league
-- matchday, at 17:00, and the league rests that day.
--
-- Two additive columns on continental_matches so a drawn round remembers its own calendar
-- instead of the page recomputing it from whatever day it happens to be shown:
--   unlock_matchday  the league matchday the round follows (lib/football/leagueGate.ts,
--                    CONT_AFTER_MATCHDAYS); null means the old rule, the league season is over
--   kickoff_at       when the round is played, the day after that matchday at 17:00 Cairo
--
-- Additive only: no row is rewritten, no default, no constraint that could reject an existing
-- row, and safe to run twice. Rounds drawn before this keep both columns null and keep working.
alter table public.continental_matches add column if not exists unlock_matchday integer;
alter table public.continental_matches add column if not exists kickoff_at timestamptz;

comment on column public.continental_matches.unlock_matchday is
  'the league matchday this continental round follows; null means the league season must be over';
comment on column public.continental_matches.kickoff_at is
  'the continental day: the day after unlock_matchday, 17:00 Cairo';
