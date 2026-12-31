-- The league's training log, read a page at a time.
--
-- The log is longer than one response (the server answers with a thousand rows at most), so the
-- game reads it page by page. It asked for each page with a Range header, and PostgREST does not
-- apply that header to a set-returning function: every request came back as the same first
-- thousand rows. Two things followed, and both were visible on the club page of a rival:
--
--   * a player whose sessions fell inside that first page had his gains counted once per page,
--     so he was shown, and priced, above the rating he has actually trained to;
--   * every player whose sessions came after it was shown at his day-one rating, because his rows
--     never arrived at all.
--
-- The window is a parameter of the function now, so a page is a page.
drop function if exists public.league_training_gains(text);

create or replace function public.league_training_gains(
  p_league text,
  p_offset integer default 0,
  p_limit integer default 1000
)
returns table (player_id text, season text, matchday integer, gain integer, created_at timestamptz)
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

-- the API keeps its own copy of the function signatures: tell it the window is part of the call now
notify pgrst, 'reload schema';
