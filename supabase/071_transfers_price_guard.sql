-- 071: the fee in a transfer row has to be the game's own price.
--
-- A transfers row is written by the browser for a manager's own career (a listed player sold
-- to a computer club, a "Sell now", the bank's forced sale) and by the server for everything
-- else. Any signed-in user could also insert one directly, and nothing looked at the number:
-- {kind: 'sell', from_club: 'my-club', to_club: 'abroad', fee: 900} put 900M in the club's
-- money on every screen, and {kind: 'buy', fee: 0} signed any player for nothing.
--
-- The database now checks the fee against the game's own number for that player
-- (public.player_values, written by scripts/gen-player-values.mjs):
--   * a buy cannot be under the game's minimum asking price for him;
--   * a sell cannot be over the most a computer club ever pays for him (the AI bid tops out at
--     1.7x his value), which is what a fabricated sale was exploiting.
-- A sale also has to be a player the selling club really has, in a career with no shared
-- league; in a room that check already exists (transfers_guard).
--
-- Overpaying a buy stays allowed: the app lets a manager agree a price above the asking
-- price, and that is his own money. Nothing here touches a deal the server makes itself
-- (gsm.deal), which is how finish_deal, room_sign and the computer sales are written.
--
-- Safe to run again. Rollback:
--   drop trigger if exists transfers_price_guard_trg on public.transfers;
--   drop function if exists public.transfers_price_guard();
--   drop function if exists public.player_buy_floor(text);
--   drop function if exists public.player_sell_ceiling(text);
--   drop function if exists public.solo_owner(uuid, text, text);

-- The least a signing can cost: the world market's own price (marketValue), and for a free
-- agent the small signing fee the game charges (12% of his value, at least 0.5).
create or replace function public.player_buy_floor(p_player text) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when v.origin = 'Free' then greatest(0.5::numeric, round(v.value * 0.12, 1))
    else round(v.value, 1)
  end
  from public.player_values v where v.player_id = p_player
$$;
revoke all on function public.player_buy_floor(text) from public, anon, authenticated;

-- The most a sale can pay: a computer club's bid is 0.95x to 1.7x the player's value, and
-- nothing in the game pays more than that for a listed player. Rounded up, with a floor of 1
-- so a 0.2M squad filler can still be sold for the minimum fee the game uses.
create or replace function public.player_sell_ceiling(p_player text) returns numeric
language sql stable security definer set search_path = public as $$
  select greatest(1::numeric, round(v.value * 1.75, 1))
  from public.player_values v where v.player_id = p_player
$$;
revoke all on function public.player_sell_ceiling(text) from public, anon, authenticated;

-- Where a player is in a manager's own career: his last deal for that manager, or where the
-- game started him. Null when neither is known, which the guard treats as "not his".
create or replace function public.solo_owner(p_user uuid, p_player text, p_league text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select t.to_club from public.transfers t
      where t.user_id = p_user
        and t.player_id = p_player
        and (p_league is null or t.league_id is null
             or split_part(t.league_id, '~', 1) = split_part(p_league, '~', 1))
      order by t.created_at desc, t.id desc
      limit 1),
    (select b.club_id from public.player_base_owner b where b.player_id = p_player)
  )
$$;
revoke all on function public.solo_owner(uuid, text, text) from public, anon, authenticated;

create or replace function public.transfers_price_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_floor numeric;
  v_ceiling numeric;
  v_owner text;
  v_room boolean;
begin
  -- a deal the server writes itself (finish_deal, room_sign, the computer sales) is priced
  -- by the function that makes it, and sets this flag
  if coalesce(current_setting('gsm.deal', true), '') = '1' then return new; end if;
  if new.kind not in ('buy', 'sell') then raise exception 'NOT_ALLOWED: bad deal'; end if;
  if new.fee is null or new.fee <= 0 then raise exception 'NOT_ALLOWED: a fee has to be more than nothing'; end if;

  if new.kind = 'buy' then
    v_floor := public.player_buy_floor(new.player_id);
    if v_floor is null then raise exception 'UNKNOWN_PLAYER: the server does not know that player'; end if;
    if new.fee < v_floor then
      raise exception 'FEE_TOO_LOW: the price of this player starts at %', v_floor;
    end if;
    return new;
  end if;

  v_ceiling := public.player_sell_ceiling(new.player_id);
  if v_ceiling is null then raise exception 'UNKNOWN_PLAYER: the server does not know that player'; end if;
  if new.fee > v_ceiling then
    raise exception 'FEE_TOO_HIGH: no club pays more than % for this player', v_ceiling;
  end if;

  -- in a shared league, transfers_guard already checks the player is at the selling club
  select exists (
    select 1 from public.room_members rm join public.rooms r on r.id = rm.room_id
    where rm.user_id = new.user_id
      and (new.league_id is null or split_part(r.league_id, '~', 1) = split_part(new.league_id, '~', 1))
  ) into v_room;
  if not v_room then
    v_owner := public.solo_owner(new.user_id, new.player_id, new.league_id);
    if v_owner is distinct from new.from_club then
      raise exception 'NOT_YOUR_PLAYER: he is not at % any more', new.from_club;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists transfers_price_guard_trg on public.transfers;
create trigger transfers_price_guard_trg before insert on public.transfers
  for each row execute function public.transfers_price_guard();
