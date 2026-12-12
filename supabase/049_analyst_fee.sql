-- The analyst is a decision, not a joke: his fee follows the club's level.
-- Run once in the SQL editor (after 048). The tier table is generated from lib/football/finance.ts
-- and lib/football/egypt.ts so the database and the game agree on which club is which.

create or replace function public.club_tier(p_club text) returns text
  language sql immutable as $$
  select case p_club
    when 'abu-qir-fertilizers' then 'small'
    when 'al-ahly' then 'elite'
    when 'al-ittihad' then 'mid'
    when 'al-masry' then 'mid'
    when 'arab-contractors' then 'mid'
    when 'arsenal' then 'elite'
    when 'aston-villa' then 'mid'
    when 'bournemouth' then 'mid'
    when 'brentford' then 'mid'
    when 'brighton' then 'mid'
    when 'canal' then 'small'
    when 'ceramica-cleopatra' then 'mid'
    when 'chelsea' then 'elite'
    when 'coventry' then 'small'
    when 'crystal-palace' then 'mid'
    when 'el-gouna' then 'small'
    when 'everton' then 'mid'
    when 'fulham' then 'mid'
    when 'ghazl-el-mahalla' then 'small'
    when 'hull-city' then 'small'
    when 'ipswich' then 'small'
    when 'leeds' then 'mid'
    when 'liverpool' then 'elite'
    when 'man-city' then 'elite'
    when 'man-united' then 'elite'
    when 'modern-sport' then 'mid'
    when 'national-bank' then 'mid'
    when 'newcastle' then 'mid'
    when 'nottingham-forest' then 'mid'
    when 'petrojet' then 'small'
    when 'petrol-asyut' then 'small'
    when 'pyramids' then 'elite'
    when 'sharqia-enppi' then 'small'
    when 'smouha' then 'mid'
    when 'sunderland' then 'small'
    when 'tala3-el-gaish' then 'small'
    when 'tottenham' then 'elite'
    when 'wadi-degla' then 'small'
    when 'zamalek' then 'elite'
    when 'zed' then 'mid'
    else 'mid'
  end
$$;

create or replace function public.analyst_fee(p_user uuid) returns numeric
  language sql stable as $$
  select case public.club_tier((select selected_club from public.manager_contracts where user_id = p_user))
    when 'elite' then 8
    when 'small' then 2
    else 4
  end
$$;

-- the fee the browser sends is ignored; the server sets it from the club
create or replace function public.analyst_guard() returns trigger
  language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  new.fee := public.analyst_fee(new.user_id);
  new.created_at := now();
  if (select count(*) from public.analyst_reports where user_id = new.user_id and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Too many requests, wait a moment' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists analyst_guard_trg on public.analyst_reports;
create trigger analyst_guard_trg before insert on public.analyst_reports
  for each row execute function public.analyst_guard();
