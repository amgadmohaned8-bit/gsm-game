-- The honours are worth what they should be. Run once in the SQL editor (after 047).
-- The league prize is worked out here as well as in lib/football/awards.ts, so the browser cannot choose
-- it. Both tables must hold the same numbers; this replaces the one from 033.

create or replace function public.award_prize(p_position integer, p_league text) returns numeric
  language sql immutable as $$
  select round(
    (case
       when p_position = 1 then 50
       when p_position = 2 then 32
       when p_position = 3 then 24
       when p_position = 4 then 18
       when p_position = 5 then 12
       when p_position = 6 then 9
       when p_position <= 10 then 6
       when p_position <= 15 then 3
       else 1.5
     end) * (case when split_part(p_league, '~', 1) = 'egyptian-premier-league' then 0.4 else 1 end)
  , 1)
$$;
