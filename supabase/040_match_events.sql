-- Saves what happened in every match (goals, scorers, assists, cards) when the server plays it,
-- so every page and every manager of a shared league sees the same scorers and statistics.
-- Safe to run more than once. Run it BEFORE deploying the new play-matchday.
alter table public.league_matches add column if not exists events jsonb;
alter table public.room_results   add column if not exists events jsonb;
