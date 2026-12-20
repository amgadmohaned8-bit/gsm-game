-- 069: the federation's registration ban is checked by the database, not the page.
--
-- The president's act 07 (القيد) stopped a club signing players, but only the page enforced it:
-- a request that skipped the page could still register a player at a banned club. The ban is now
-- read from president_actions inside the three places a registration is written - a signing from a
-- computer club (room_sign), a deal between two managers (finish_deal), and a signing in a
-- manager's own career (solo_sign).
--
-- The sentence is the one the page already shows, so nothing reads differently to a manager.
--
-- Rollback (one line, the checks become no-ops and every path signs exactly as it did before):
--   create or replace function public.assert_can_register(p_club text, p_season text, p_matchday int, p_room uuid) returns void language sql as $f$ select null $f$;

create or replace function public.club_registration_ban(p_club text, p_season text, p_matchday int, p_room uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_day int;
  v_act text;
  v_matches int;
  v_season text;
  v_md int;
  v_from int;
  v_to int;
  v_end int;
  v_now int;
  v_later text := '';
begin
  if p_club is null then return null; end if;

  v_now := coalesce(nullif(substring(coalesce(p_season, '') from '^[0-9]{4}'), '')::int, 2026);
  v_day := v_now * 38 + greatest(1, least(38, coalesce(p_matchday, 1))) - 1;

  -- the newest decision on this club wins: a lift ends the ban
  select act, matches, season, matchday into v_act, v_matches, v_season, v_md
    from public.president_actions
   where club_id = p_club
     and player_id is null
     and act in ('suspend', 'lift')
     and (p_room is null or room_id = p_room or room_id is null)
   order by created_at desc
   limit 1;
  if v_act is null or v_act <> 'suspend' then return null; end if;

  v_matches := greatest(1, round(coalesce(v_matches, 1))::int);
  v_from := coalesce(nullif(substring(coalesce(v_season, '') from '^[0-9]{4}'), '')::int, 2026) * 38
            + greatest(1, least(38, coalesce(v_md, 1))) - 1;
  v_to := v_from + v_matches - 1;
  if v_day > v_to then return null; end if;

  v_end := (v_to % 38) + 1;
  if floor(v_to / 38.0) <> v_now then v_later := ', next season'; end if;

  return format(
    'The federation has suspended this club''s registration: no new signings for %s match%s (until matchday %s%s). Selling players is still allowed.',
    v_matches, case when v_matches = 1 then '' else 'es' end, v_end, v_later);
end $$;

create or replace function public.assert_can_register(p_club text, p_season text, p_matchday int, p_room uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare msg text := public.club_registration_ban(p_club, p_season, p_matchday, p_room);
begin
  if msg is not null then raise exception '%', msg; end if;
end $$;

grant execute on function public.club_registration_ban(text, text, int, uuid) to authenticated;
grant execute on function public.assert_can_register(text, text, int, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.room_sign(p_room uuid, p_player text, p_from_club text, p_fee numeric, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); mine text; owner text; lg text; human boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select club_id into mine from public.room_members where room_id = p_room and user_id = uid;
  perform pg_advisory_xact_lock(hashtextextended(p_room::text || '|' || p_player, 0));
  perform set_config('gsm.deal', '1', true);
  perform public.check_buyer(p_room, coalesce(mine, ''), p_fee, p_balance, p_matchday, p_squad);
  -- the federation's registration ban, checked here so no button can step around it
  perform public.assert_can_register(mine, p_season, p_matchday, p_room);
  select league_id into lg from public.rooms where id = p_room;
  select exists (select 1 from public.room_members where room_id = p_room and club_id = p_from_club) into human;
  if human then raise exception 'That club is run by a manager: send an offer'; end if;
  -- a player somebody in this league already moved is not where this app thinks he is
  owner := public.room_signed_owner(p_room, p_player);
  if owner is not null and owner <> p_from_club then raise exception 'This player was just signed by another club'; end if;
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (uid, p_season, p_player, p_from_club, mine, p_fee, 'buy', p_matchday, lg);
  insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
    values (p_room, p_player, mine, uid, now())
    on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = excluded.user_id, updated_at = now();
  update public.manager_listings set status = 'withdrawn' where room_id = p_room and player_id = p_player and status = 'open';
end $function$;


CREATE OR REPLACE FUNCTION public.finish_deal(p_room uuid, p_player text, p_seller uuid, p_seller_club text, p_buyer uuid, p_buyer_club text, p_fee numeric, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare lg text;
begin
  perform set_config('gsm.deal', '1', true);
  -- the club that ends up with the player must be allowed to register him
  perform public.assert_can_register(p_buyer_club, p_season, p_matchday, p_room);
  select league_id into lg from public.rooms where id = p_room;
  update public.manager_listings set status = 'sold' where room_id = p_room and player_id = p_player and status = 'open';
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (p_buyer, p_season, p_player, p_seller_club, p_buyer_club, p_fee, 'buy', p_matchday, lg);
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (p_seller, p_season, p_player, p_seller_club, p_buyer_club, p_fee, 'sell', p_matchday, lg);
  insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
    values (p_room, p_player, p_buyer_club, p_buyer, now())
    on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = excluded.user_id, updated_at = now();
  -- everything else still open for this player is over
  update public.manager_offers set status = 'rejected', updated_at = now()
    where room_id = p_room and player_id = p_player and status in ('open', 'countered');
end $function$;


CREATE OR REPLACE FUNCTION public.solo_sign(p_player text, p_from_club text, p_fee numeric, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  mine text;
  lg text;
  v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_fee is null or p_fee < 0 then raise exception 'Bad fee'; end if;

  select selected_club, selected_league into mine, lg
    from public.manager_contracts where user_id = uid;
  if mine is null then raise exception 'No club'; end if;

  -- this is the manager's own career: a shared league signs through room_sign, not here
  if exists (select 1 from public.manager_contracts where user_id = uid and room_id is not null) then
    raise exception 'Use the shared league path';
  end if;

  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if coalesce(p_squad, 0) >= 35 then raise exception 'Your squad is full (35 players)'; end if;

  -- the money is the server's own number whenever the wallet it wrote is still fresh
  if public.wallet_fresh(uid, lg) then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  if v_bal is null or p_fee > v_bal then raise exception 'Your club cannot afford this fee'; end if;

  if to_regclass('public.bank_loans') is not null then
    if exists (select 1 from public.bank_loans where user_id = uid and status = 'active' and stage >= 3) then
      raise exception 'The bank has banned signings until your debt is paid';
    end if;
  end if;

  -- the federation's registration ban, the same check the shared league makes
  perform public.assert_can_register(mine, p_season, p_matchday, null);

  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (uid, p_season, p_player, p_from_club, mine, p_fee, 'buy', p_matchday, lg);
end $function$;



