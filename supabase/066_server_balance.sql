-- Run once in the Supabase SQL editor, after Edge Function "wallet-v2" is deployed and the page
-- asks it for the balance before a signing.
--
-- The buy, the offer and the acceptance all took the manager's money from the browser. A wallet
-- the server had written is used instead, when it is fresh (under two minutes old), and every deal
-- made since it was written is added on top. A browser can no longer name its own balance, and a
-- stale wallet falls back to the figure the page sent, so a signing is never blocked by an old
-- number. Safe to run again.

create or replace function public.wallet_fresh(p_user uuid, p_league text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.club_wallets w
    where w.user_id = p_user and w.league_id = p_league and w.stamp > now() - interval '2 minutes'
  )
$$;
grant execute on function public.wallet_fresh(uuid, text) to authenticated;

-- the buyer's checks: the money comes from the server's wallet when it is fresh
create or replace function public.check_buyer(p_room uuid, p_club text, p_fee numeric, p_balance numeric, p_matchday int, p_squad int)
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
  if lg is not null and public.wallet_fresh(uid, lg) then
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

-- an offer records the buyer's balance from the server's wallet, so the seller's acceptance is
-- checked against a real number rather than one the buyer's browser chose
create or replace function public.offer_send(p_room uuid, p_player text, p_amount numeric, p_season text, p_balance numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mine text; owner text; sid uuid; oid uuid; lg text; v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select club_id into mine from public.room_members where room_id = p_room and user_id = uid;
  if mine is null then raise exception 'Not in this league'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a price'; end if;
  owner := public.room_owner(p_room, p_player);
  if owner = mine then raise exception 'He is already your player'; end if;
  select user_id into sid from public.room_members where room_id = p_room and club_id = owner;
  if sid is null then raise exception 'That club is run by the computer: use the normal bid'; end if;
  select league_id into lg from public.rooms where id = p_room;
  if lg is not null and public.wallet_fresh(uid, lg) then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  insert into public.manager_offers (room_id, buyer_id, buyer_club, seller_id, seller_club, player_id, amount, season, buyer_balance)
    values (p_room, uid, mine, sid, owner, p_player, round(p_amount, 1), coalesce(p_season, ''), v_bal)
    returning id into oid;
  return oid;
exception when unique_violation then
  raise exception 'You already have an offer open for this player';
end $$;
grant execute on function public.offer_send(uuid, text, numeric, text, numeric) to authenticated;

-- only the server writes a wallet now
revoke execute on function public.report_balance(text, numeric, timestamptz) from public, anon, authenticated;
