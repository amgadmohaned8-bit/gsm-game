-- Run once in the Supabase SQL editor (after 055). Safe to run again.
--
-- Interest on a club's debt: the president picks a club and a rate, and that
-- percentage of what the club owes is added to what it owes, once.
--
-- Where the debt actually lives, because there is no debt column on a club:
--   the game stores debt only as bank loans. A club owes the sum, over its rows in
--   public.bank_loans with status = 'active', of
--       principal + interest + fees + penalties - paid
--   in millions (the same unit the bank page prints, e.g. 125.00 = €125M). A club
--   with no debt has no active rows in bank_loans, and the bank page shows "no debt".
--   The remainder of a fine the president imposed (president_actions.debt) is a
--   record of what the club still owes the federation, but the bank does not count
--   it as debt and nothing repays it, so it is NOT part of the base here. The act
--   says so in the office rather than quietly charging interest on it.
--
-- The charge is added to the club's loans (in proportion to what each loan owes,
-- in their penalties column), so the debt the manager sees on his own bank page
-- really grows and can be repaid through the bank. One bank_events row records
-- why, one president_actions row records the decision, and the manager is told.

alter table public.president_actions add column if not exists rate numeric(5, 2) not null default 0;

-- the act list gains 'interest'
alter table public.president_actions drop constraint if exists president_actions_act_check;
alter table public.president_actions
  add constraint president_actions_act_check check (
    act in ('fine','award','raise','lower','payout','points','suspend','lift','ruling','register','interest')
  );

/** What one club of the league owes, in millions, and what a rate would add. */
create or replace function public.president_debt(p_room uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
declare out jsonb;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', m.club_id,
    'user_id', m.user_id,
    'manager_name', c.manager_name,
    'debt', coalesce((
      select sum(l.principal + l.interest + l.fees + l.penalties - l.paid)
      from public.bank_loans l
      where l.user_id = m.user_id and l.status = 'active'
    ), 0),
    'loans', coalesce((
      select count(*) from public.bank_loans l
      where l.user_id = m.user_id and l.status = 'active'
    ), 0)
  ) order by c.manager_name nulls last), '[]'::jsonb) into out
  from public.room_members m
  left join public.manager_contracts c on c.user_id = m.user_id
  where m.room_id = p_room;

  return out;
end $$;
revoke all on function public.president_debt(uuid) from public, anon;
grant execute on function public.president_debt(uuid) to authenticated;

/** Add p_rate percent of a club's debt to that debt, once. */
create or replace function public.president_interest(
  p_room uuid,
  p_club text,
  p_rate numeric,
  p_reason text default '',
  p_matchday int default null
) returns jsonb
  language plpgsql security definer set search_path = public, auth as $$
declare
  v_manager uuid;
  v_league text;
  v_season text;
  v_debt numeric;
  v_charge numeric;
  v_after numeric;
  v_diff numeric;
  v_act uuid;
  v_body text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;
  if p_rate is null or p_rate < 1 or p_rate > 50 then
    raise exception 'The rate must be between 1 and 50' using errcode = '22023';
  end if;

  select league_id, season into v_league, v_season from public.rooms where id = p_room;

  select user_id into v_manager from public.room_members where room_id = p_room and club_id = p_club;
  if v_manager is null then
    raise exception 'That club is not in this league' using errcode = '22023';
  end if;

  select coalesce(sum(l.principal + l.interest + l.fees + l.penalties - l.paid), 0)
    into v_debt
  from public.bank_loans l
  where l.user_id = v_manager and l.status = 'active';

  -- nothing owed, nothing to charge: the office says so plainly instead of writing a zero act
  if v_debt <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_debt', 'debt', 0);
  end if;

  v_charge := round(v_debt * p_rate / 100.0, 2);

  -- spread the charge over the loans in proportion to what each one owes
  update public.bank_loans l
     set penalties = l.penalties + round(v_charge * ((l.principal + l.interest + l.fees + l.penalties - l.paid) / v_debt), 2)
   where l.user_id = v_manager and l.status = 'active';

  -- proportional rounding can lose a cent: put the difference on the largest loan
  select coalesce(sum(l.principal + l.interest + l.fees + l.penalties - l.paid), 0)
    into v_after
  from public.bank_loans l
  where l.user_id = v_manager and l.status = 'active';

  v_diff := round(v_debt + v_charge - v_after, 2);
  if v_diff <> 0 then
    update public.bank_loans
       set penalties = penalties + v_diff
     where id = (
       select l.id from public.bank_loans l
       where l.user_id = v_manager and l.status = 'active'
       order by (l.principal + l.interest + l.fees + l.penalties - l.paid) desc
       limit 1
     );
    v_after := v_after + v_diff;
  end if;

  -- the bank's own ledger records why the debt grew
  insert into public.bank_events (user_id, league_id, club_id, kind, amount, debt, note, season, matchday)
  values (v_manager, v_league, p_club, 'president_interest', 0, v_charge,
          'فائدة على الدين · ' || trim(trailing '.' from to_char(p_rate, 'FM999.9')) || '%', v_season, p_matchday);

  insert into public.president_actions
    (president_id, room_id, season, matchday, act, club_id, amount, debt, points, rate, reason)
  values
    (auth.uid(), p_room, v_season, p_matchday, 'interest', p_club,
     round(v_charge * 1000000, 2), 0, 0, p_rate, coalesce(p_reason, ''))
  returning id into v_act;

  v_body := 'فائدة ' || trim(trailing '.' from to_char(p_rate, 'FM999.9')) || '% على الدين: ' ||
            trim(trailing '.' from to_char(v_charge, 'FM999,999,999.99')) || ' مليون يورو. الدين من ' ||
            trim(trailing '.' from to_char(v_debt, 'FM999,999,999.99')) || ' إلى ' ||
            trim(trailing '.' from to_char(v_after, 'FM999,999,999.99')) || ' مليون يورو';
  if coalesce(p_reason, '') <> '' then
    v_body := p_reason || ' · ' || v_body;
  end if;

  insert into public.president_notices (to_user, room_id, action_id, kind, club_id, title, body, season, matchday)
  values (v_manager, p_room, v_act, 'interest', p_club, 'فائدة على الدين', v_body, v_season, p_matchday);

  return jsonb_build_object('ok', true, 'id', v_act, 'debt_before', v_debt, 'charge', v_charge, 'debt_after', v_after);
end $$;
revoke all on function public.president_interest(uuid, text, numeric, text, int) from public, anon;
grant execute on function public.president_interest(uuid, text, numeric, text, int) to authenticated;
