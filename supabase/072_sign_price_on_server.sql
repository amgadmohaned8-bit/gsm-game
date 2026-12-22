-- 072: a signing is priced by the server, and the money is the server's number.
--
-- 068 made the solo path check the window, the squad and the club's ban at the bank, but it
-- still took the fee and the balance from whoever called it, so any signed-in user could call
-- solo_sign directly with p_fee = 0 and sign any player for nothing. 066 taught check_buyer
-- to prefer the wallet the server wrote, but only while that wallet was under two minutes old.
--
-- From here:
--   * a fee under the game's own minimum price for that player is refused (public.player_values,
--     through player_buy_floor), so the price comes from the game's rules and not from the caller;
--   * the balance is always the server's own number when the server has one for that league;
--   * the shared-league path (room_sign) gets the same fee check.
--
-- The page is unchanged: sign-v2 still prices the signing and calls these functions as the
-- manager, and a fee above the minimum (a price agreed with the seller) still stands.
--
-- Safe to run again. Rollback: re-run supabase/068_solo_signing_balance.sql and the
-- check_buyer body from supabase/066_server_balance.sql.

-- the buyer's money, from the wallet the server wrote, whenever there is one
create or replace function public.check_buyer(p_room uuid, p_club text, p_fee numeric, p_balance numeric, p_matchday integer, p_squad integer)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lg text; v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room and user_id = uid and club_id = p_club) then
    raise exception 'That is not your club in this league';
  end if;
  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if p_squad >= 35 then raise exception 'Your squad is full (35 players)'; end if;
  select league_id into lg from public.rooms where id = p_room;
  -- the server's own number, not one the caller sent; the caller's figure is only used when
  -- the server has never written a wallet for this league
  if lg is not null then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  if p_fee > v_bal then raise exception 'Your club cannot afford this fee'; end if;
  if to_regclass('public.bank_loans') is not null then
    if exists (select 1 from public.bank_loans where user_id = uid and status = 'active' and stage >= 3) then
      raise exception 'The bank has banned signings until your debt is paid';
    end if;
  end if;
end $$;
revoke execute on function public.check_buyer(uuid, text, numeric, numeric, int, int) from public, anon, authenticated;

create or replace function public.solo_sign(
  p_player text,
  p_from_club text,
  p_fee numeric,
  p_season text,
  p_matchday int,
  p_balance numeric,
  p_squad int
) returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mine text;
  lg text;
  v_bal numeric;
  v_floor numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_fee is null or p_fee <= 0 then raise exception 'Bad fee'; end if;

  select selected_club, selected_league into mine, lg
    from public.manager_contracts where user_id = uid;
  if mine is null then raise exception 'No club'; end if;

  -- this is the manager's own career: a shared league signs through room_sign, not here
  if exists (select 1 from public.manager_contracts where user_id = uid and room_id is not null) then
    raise exception 'Use the shared league path';
  end if;

  -- the price is the game's own: the fee the caller sends cannot be under it
  v_floor := public.player_buy_floor(p_player);
  if v_floor is null then raise exception 'UNKNOWN_PLAYER: the server does not know that player'; end if;
  if p_fee < v_floor then
    raise exception 'FEE_TOO_LOW: the price of this player starts at %', v_floor;
  end if;

  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if coalesce(p_squad, 0) >= 35 then raise exception 'Your squad is full (35 players). Sell someone first.'; end if;

  -- the money is the server's own number whenever it has one for this league
  v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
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
end $$;
revoke execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) from public, anon;
grant execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) to authenticated;

create or replace function public.room_sign(p_room uuid, p_player text, p_from_club text, p_fee numeric, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mine text; owner text; lg text; human boolean; v_floor numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select club_id into mine from public.room_members where room_id = p_room and user_id = uid;
  perform pg_advisory_xact_lock(hashtextextended(p_room::text || '|' || p_player, 0));
  perform set_config('gsm.deal', '1', true);
  -- the fee is the game's own, whatever the caller sent
  v_floor := public.player_buy_floor(p_player);
  if v_floor is null then raise exception 'UNKNOWN_PLAYER: the server does not know that player'; end if;
  if p_fee is null or p_fee < v_floor then
    raise exception 'FEE_TOO_LOW: the price of this player starts at %', v_floor;
  end if;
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
end $$;
revoke execute on function public.room_sign(uuid, text, text, numeric, text, integer, numeric, integer) from public, anon;
grant execute on function public.room_sign(uuid, text, text, numeric, text, integer, numeric, integer) to authenticated;
