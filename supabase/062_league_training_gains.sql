-- A player's rating today, not the rating he had on day one.
--
-- Training raises a player's rating, and the row that records it belongs to the manager who
-- trained him, so a manager looking at another club's player could not read it: his own rows were
-- all the client could see, and every other club's squad was valued at its day-one numbers.
-- This reads the whole league's training log, in aggregate, so a buying manager sees the same
-- rating the selling manager sees. It exposes nothing but player ids and rating gains.
create or replace function public.league_training_gains(p_league text)
returns table (player_id text, season text, matchday integer, gain integer, created_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select t.player_id, t.season, t.matchday, t.gain, t.created_at
  from public.training_sessions t
  where t.league_id = p_league;
$$;

revoke all on function public.league_training_gains(text) from public;
grant execute on function public.league_training_gains(text) to authenticated;
