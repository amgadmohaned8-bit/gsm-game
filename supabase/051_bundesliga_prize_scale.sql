-- Run once in the Supabase SQL editor (after 050). Safe to run again.
--
-- The Bundesliga pays half of England's scale, the way the Egyptian league pays
-- four tenths of it. Nothing else moves: every other league keeps the full scale,
-- and existing prize rows are untouched because the prize is worked out when a
-- season is saved, not read back.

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
     end) * (case
       when split_part(p_league, '~', 1) = 'egyptian-premier-league' then 0.4
       when split_part(p_league, '~', 1) = 'bundesliga' then 0.5
       else 1
     end)
  , 1)
$$;
