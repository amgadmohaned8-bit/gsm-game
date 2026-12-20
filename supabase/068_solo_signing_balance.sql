-- 068: a signing in a manager's own career is checked on the server.
--
-- The room path has asked the database since 025 (room_sign -> check_buyer). The solo path - a
-- career with no shared league - recorded the deal straight from the page, so the only thing that
-- stopped a club spending money it did not have was the page's own sum. This function is the solo
-- twin of room_sign for the money: it checks the window, the squad, the club's ban at the bank and
-- the fee against the wallet the server wrote (wallet-v2), and only then writes the deal.
--
-- The page keeps its old insert as the fallback: if this function is not installed, the page signs
-- exactly as it did before.
--
-- Rollback (one line, the page falls back to its own insert):
--   revoke execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) from authenticated;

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

  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (uid, p_season, p_player, p_from_club, mine, p_fee, 'buy', p_matchday, lg);
end $$;

revoke execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) from public, anon;
grant execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) to authenticated;
