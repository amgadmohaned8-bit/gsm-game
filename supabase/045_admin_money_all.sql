-- Run once in the Supabase SQL editor (after 044). Safe to run again.
--
-- The Money tab of the admin dashboard: every manager's club money in one list.
-- Read-only, and only an admin can call it (is_admin() is checked first, the same
-- way 041_admin.sql and 044_admin_money.sql do it).
--
-- It returns the raw pieces and nothing else: the matches of the season, the deals,
-- the friendlies/awards/renewal money and the bank loans of each career. The admin
-- page turns them into money with lib/football/finance.ts, the same code the game
-- uses, so these figures can never drift from what a player sees.

create or replace function public.admin_money_all() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
declare
  out jsonb;
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;

  with base as (
    select c.user_id,
           c.manager_name,
           c.selected_club as club,
           c.selected_league as league,
           coalesce((select max(m.season) from public.league_matches m
                     where m.user_id = c.user_id and m.league_id = c.selected_league), '2026-2027') as season
    from public.manager_contracts c
    where c.selected_club is not null and c.selected_league is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'uid', b.user_id,
    'ok', true,
    'score', coalesce((select p.score from public.bank_profile p
                       where p.user_id = b.user_id and p.league_id = b.league), 600),
    'manager_name', b.manager_name,
    'club', b.club,
    'league', b.league,
    'season', b.season,
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', m.matchday, 'home_club', m.home_club, 'away_club', m.away_club,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status) order by m.matchday)
      from public.league_matches m
      where m.user_id = b.user_id and m.league_id = b.league and m.season = b.season
    ), '[]'::jsonb),
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object('from_club', t.from_club, 'to_club', t.to_club, 'fee', t.fee))
      from public.transfers t
      where t.user_id = b.user_id and (t.league_id is null or t.league_id = b.league)
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select sum(f.income) from public.friendlies f
      where f.user_id = b.user_id and (f.home_club = b.club or f.away_club = b.club)
    ), 0),
    'awards', coalesce((
      select sum(w.prize) from public.season_awards w
      where w.user_id = b.user_id and w.club_id = b.club
    ), 0),
    'renewals', coalesce((
      select sum(r.fee) from public.contract_renewals r
      where r.user_id = b.user_id and r.club_id = b.club
    ), 0) + coalesce((
      select sum(a.fee) from public.analyst_reports a
      where a.user_id = b.user_id and a.club_id = b.club
    ), 0),
    'loans', coalesce((
      select jsonb_agg(to_jsonb(l))
      from public.bank_loans l
      where l.user_id = b.user_id and l.league_id = b.league
    ), '[]'::jsonb)
  ) order by b.manager_name nulls last), '[]'::jsonb) into out
  from base b;

  return out;
end $$;

revoke all on function public.admin_money_all() from public, anon;
grant execute on function public.admin_money_all() to authenticated;
