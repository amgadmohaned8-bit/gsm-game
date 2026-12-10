-- Run once in the Supabase SQL editor (after 043). Safe to run again.
--
-- The Money tab of the admin dashboard: one manager's club money, read-only.
-- Every number is read from rows the server already holds; nothing here writes,
-- and a normal player cannot call it (is_admin() is checked before a single row
-- comes back, the same way 041_admin.sql does it).
--
-- What it returns, all in millions where it is money:
--   the club, league and season of that manager's current career
--   every league match of that season (the ledger is built from these)
--   the deals, friendlies, awards and renewal fees that make up the transfer line
--   the bank: loans, credit score, and the cash the loans put in the balance
--
-- The admin page recomputes the ledger itself with lib/football/finance.ts, so the
-- figures here can never drift from the numbers the player sees in the game.

create or replace function public.admin_money(uid uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
declare
  c record;
  the_season text;
  loans jsonb := '[]'::jsonb;
  score int := 600;
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select * into c from public.manager_contracts where user_id = uid;
  if c is null or c.selected_club is null or c.selected_league is null then
    return jsonb_build_object('ok', false, 'reason', 'no career');
  end if;

  -- the season that manager is playing: the newest one with matches in this league
  select max(m.season) into the_season
  from public.league_matches m
  where m.user_id = uid and m.league_id = c.selected_league;
  the_season := coalesce(the_season, '2026-2027');

  -- the bank tables are optional: without 022_bank.sql the club simply has no loan
  if to_regclass('public.bank_loans') is not null then
    execute 'select coalesce(jsonb_agg(to_jsonb(l)), ''[]''::jsonb) from public.bank_loans l where l.user_id = $1 and l.league_id = $2'
      into loans using uid, c.selected_league;
    execute 'select coalesce((select p.score from public.bank_profile p where p.user_id = $1 and p.league_id = $2), 600)'
      into score using uid, c.selected_league;
  end if;

  return jsonb_build_object(
    'ok', true,
    'club', c.selected_club,
    'league', c.selected_league,
    'season', the_season,
    'manager_name', c.manager_name,
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', m.matchday, 'home_club', m.home_club, 'away_club', m.away_club,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status) order by m.matchday)
      from public.league_matches m
      where m.user_id = uid and m.league_id = c.selected_league and m.season = the_season
    ), '[]'::jsonb),
    -- the four pieces of the transfer line, the same four lib/football/transfers.ts adds up
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object('from_club', t.from_club, 'to_club', t.to_club, 'fee', t.fee))
      from public.transfers t
      where t.user_id = uid and (t.league_id is null or t.league_id = c.selected_league)
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select sum(f.income) from public.friendlies f
      where f.user_id = uid and (f.home_club = c.selected_club or f.away_club = c.selected_club)
    ), 0),
    'awards', coalesce((
      select sum(w.prize) from public.season_awards w
      where w.user_id = uid and w.club_id = c.selected_club
    ), 0),
    'renewals', coalesce((
      select sum(r.fee) from public.contract_renewals r
      where r.user_id = uid and r.club_id = c.selected_club
    ), 0) + coalesce((
      select sum(a.fee) from public.analyst_reports a
      where a.user_id = uid and a.club_id = c.selected_club
    ), 0),
    'loans', loans,
    'score', score
  );
end $$;

revoke all on function public.admin_money(uuid) from public, anon;
grant execute on function public.admin_money(uuid) to authenticated;
