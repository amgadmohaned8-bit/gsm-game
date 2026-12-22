-- One rule for whether a manager can pay for a signing.
--
-- There were two. check_buyer (066) trusted the wallet row only while its stamp was under two
-- minutes old and otherwise trusted the number the page sent; _buyer_checks (024) always trusted
-- the wallet row. The same fee could be refused on one screen and allowed on another, and which
-- one applied depended on which code path the app happened to take.
--
-- The rule now: take the wallet row plus the deals since its stamp, and when the page also sent a
-- figure, take the smaller of the two. Taking the smaller can only refuse more, never allow more,
-- so a fee can never pass that the computed balance cannot cover - which matters because the row
-- leaves out money that moves without a deal (a president's fine, the matchday costs), and that
-- makes the row read high, not low.
--
-- Where the server has no page figure at all (a deal between two managers), the row is the only
-- number. It is refreshed before every deal and, since the wallet follows the money, after every
-- president act and whenever the books are opened, so the window where it can be high is small.
--
-- wallet_fresh stays where it is: nothing calls it for this any more, and removing a function other
-- pages might name is a separate change.

create or replace function public._affordable(p_user uuid, p_league text, p_fee numeric, p_page_balance numeric)
 returns numeric
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v numeric;
begin
  v := public._wallet_available(p_user, p_league);
  if v is null then
    v := p_page_balance;                       -- he has never had a row: the page's figure is all there is
  elsif p_page_balance is not null then
    v := least(v, p_page_balance);             -- never more than either number says
  end if;
  return v;                                    -- null when neither exists: the budget is unknown
end $function$;

revoke all on function public._affordable(uuid, text, numeric, numeric) from public;
grant execute on function public._affordable(uuid, text, numeric, numeric) to authenticated, service_role;

-- the buyer's checks on a room signing: same rule as check_buyer, without a page figure to hand
create or replace function public.check_buyer(p_room uuid, p_club text, p_fee numeric, p_balance numeric, p_matchday integer, p_squad integer)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare uid uuid := auth.uid(); lg text; v_bal numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room and user_id = uid and club_id = p_club) then
    raise exception 'That is not your club in this league';
  end if;
  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if p_squad >= 35 then raise exception 'Your squad is full (35 players)'; end if;
  select league_id into lg from public.rooms where id = p_room;
  lg := coalesce(lg, (select selected_league from public.manager_contracts where user_id = uid));
  v_bal := public._affordable(uid, lg, p_fee, p_balance);
  if v_bal is null then raise exception 'Your budget is unknown'; end if;
  if p_fee > v_bal then raise exception 'Your club cannot afford this fee'; end if;
  if to_regclass('public.bank_loans') is not null then
    if exists (select 1 from public.bank_loans where user_id = uid and status = 'active' and stage >= 3) then
      raise exception 'The bank has banned signings until your debt is paid';
    end if;
  end if;
end $function$;

-- a deal between two managers: the row is the number, and it can no longer disagree with the
-- rule the buyer's own signing uses
create or replace function public._buyer_checks(p_room uuid, p_buyer uuid, p_club text, p_league text, p_season text, p_fee numeric)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_avail numeric;
begin
  if not public._window_open(p_buyer, p_league, p_season) then
    raise exception 'WINDOW_CLOSED: the transfer window is closed for the buyer';
  end if;
  if public._signing_banned(p_buyer, p_league) then
    raise exception 'SIGNING_BANNED: the bank has banned signings for the buyer';
  end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || p_buyer::text || ':' || p_league));
  v_avail := public._affordable(p_buyer, p_league, p_fee, null);
  if v_avail is null then raise exception 'NO_WALLET: the buyer has not opened the transfer page yet, so his budget is unknown'; end if;
  if p_fee > v_avail then raise exception 'INSUFFICIENT_FUNDS: the buyer cannot afford this'; end if;
  if public.room_squad_count(p_room, p_club) > 35 then raise exception 'SQUAD_FULL: the buyer''s squad is full (35)'; end if;
end $function$;
