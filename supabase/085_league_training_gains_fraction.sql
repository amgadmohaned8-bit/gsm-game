-- The league's training log keeps the fraction of a point.
--
-- A training session pays part of a rating point: 0.86 for a player of nineteen, 0.25 for a man of
-- twenty-six, 0.17 for one of thirty. This function declared that column as an integer, so the
-- fraction was rounded away on the way out of the database: a young player's session arrived as a
-- whole point, and an older player's arrived as nothing at all.
--
-- Every screen that values another club's squad reads this log (the club page, the transfer market,
-- the bid, the asking price). So a rival's young players were shown and priced above the rating
-- they had actually trained to, and his older players never moved off their day-one rating, which is
-- what "his real strength does not show" looked like. The manager's own squad was always right,
-- because his own rows are read from the table, where the fraction survives.
--
-- numeric, not integer. The call and its shape are unchanged.
create or replace function public.league_training_gains(p_league text)
returns table (player_id text, season text, matchday integer, gain numeric, created_at timestamptz)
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

-- the API keeps its own copy of the function signatures: tell it the gain is not a whole number
notify pgrst, 'reload schema';

-- The same log, asked for a page at a time.
--
-- The game reads this log in pages of a thousand rows and asks for each page with an offset and a
-- limit on the call. This is the same function with that window as arguments, so a page is a page
-- whatever the client asks for. It lives beside the one-argument version: a call without a window
-- gets the whole log from that one, a call with a window gets exactly the rows it asked for here.
create or replace function public.league_training_gains(
  p_league text,
  p_offset integer,
  p_limit integer
)
returns table (player_id text, season text, matchday integer, gain numeric, created_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select t.player_id, t.season, t.matchday, t.gain, t.created_at
  from public.training_sessions t
  where t.league_id = p_league
  order by t.created_at, t.player_id, t.season, t.matchday
  offset greatest(0, p_offset) rows
  fetch next greatest(1, least(5000, p_limit)) rows only
$$;

revoke all on function public.league_training_gains(text, integer, integer) from public;
grant execute on function public.league_training_gains(text, integer, integer) to authenticated;

notify pgrst, 'reload schema';
