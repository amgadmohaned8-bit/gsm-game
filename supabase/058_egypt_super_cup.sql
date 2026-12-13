-- The room's table, up to a matchday, in the order the league screen uses.
--
-- The Egyptian Super Cup takes the top four of this table at the halfway point, so it
-- has to pick the same four the player sees. The league orders points, then goal
-- difference, then goals scored, then name; this function ordered points, goal
-- difference, then club id, so a club level on points and difference could appear in the
-- cup and not in the table above it. Goals scored is carried now and breaks the tie the
-- same way.
--
-- Safe to run more than once.

drop function if exists public.caf_final_table(uuid, text, text, int);

create or replace function public.caf_final_table(p_room_id uuid, p_league_id text, p_season text, p_upto_matchday int default null)
returns table (club_id text, played int, points int, goal_difference int, goals_for int)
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
         (sum(gf) - sum(ga))::int as goal_difference,
         (sum(gf))::int as goals_for
  from rows
  group by club
  order by points desc, goal_difference desc, goals_for desc, club asc;
$$;
