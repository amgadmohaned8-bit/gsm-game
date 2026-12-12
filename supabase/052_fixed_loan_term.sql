-- Keep legacy loans and their game-day encoding unchanged. No rows are backfilled.
begin;
alter table public.bank_loans add column if not exists fixed_term boolean;

create or replace function public.bank_term_rounds(p_league text)
returns integer language sql immutable strict as $$
  select case when split_part(p_league, '~', 1) = 'bundesliga' then 34 else 38 end;
$$;

create or replace function public.bank_played_round(p_day int, p_rounds int)
returns integer language sql immutable strict as $$
  select p_day / 38 * p_rounds + least(p_day % 38, p_rounds);
$$;

create or replace function public.bank_add_rounds(p_day int, p_count int, p_league text)
returns integer language sql immutable strict as $$
  select target / rounds * 38 + target % rounds
  from (select public.bank_played_round(p_day, r) + p_count as target, r as rounds
        from public.bank_term_rounds(p_league) as r) as projected;
$$;

create or replace function public.bank_loan_days_left(l public.bank_loans, p_day int)
returns integer language sql immutable strict as $$
  select case when l.fixed_term then
    public.bank_played_round(l.due_day, public.bank_term_rounds(l.league_id)) -
    public.bank_played_round(p_day, public.bank_term_rounds(l.league_id))
  else l.due_day - p_day end;
$$;


create or replace function public.bank_take_fixed_loan(
  p_league text, p_request uuid, p_principal numeric, p_day int,
  p_season text, p_matchday int, p_club text
) returns int language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sc int; r numeric; out_now numeric; lid uuid; intr numeric; due int; rounds int;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  if p_principal < 10 or p_principal > 300 then raise exception 'Loans run from 10M to 300M'; end if;
  rounds := public.bank_term_rounds(p_league);
  if p_season is null or p_season !~ '^[0-9]{4}-[0-9]{4}$' or p_matchday is not null and (p_matchday < 1 or p_matchday > rounds) then
    raise exception 'Invalid bank game day';
  end if;
  if p_day is distinct from greatest(0, split_part(p_season, '-', 1)::int - 2026) * 38 + coalesce(p_matchday - 1, 38) then
    raise exception 'Invalid bank game day';
  end if;
  insert into public.bank_profile (user_id, league_id) values (uid, p_league) on conflict do nothing;
  select score into sc from public.bank_profile where user_id = uid and league_id = p_league for update;

  select due_day into due from public.bank_loans where user_id = uid and request_id = p_request;
  if found then return due; end if;
  due := public.bank_add_rounds(p_day, 24, p_league);

  if exists (select 1 from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' and stage >= 2) then
    raise exception 'The bank has blocked new loans until your overdue debt is paid';
  end if;
  select coalesce(sum(principal), 0) into out_now from public.bank_loans
    where user_id = uid and league_id = p_league and status = 'active';
  if out_now + p_principal > public.bank_limit(sc) then
    raise exception 'Your credit rating allows % M in loans at most', public.bank_limit(sc);
  end if;

  r := public.bank_rate(p_principal, sc);
  intr := round(p_principal * r, 2);
  insert into public.bank_loans (user_id, league_id, club_id, request_id, principal, rate, interest,
                                 taken_day, taken_season, taken_matchday, due_day, fixed_term)
    values (uid, p_league, p_club, p_request, p_principal, r, intr, p_day, p_season, p_matchday, due, true)
    returning id into lid;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, p_league, lid, p_club, 'loan', p_principal, p_principal + intr,
            'Loan approved at ' || round(r * 100, 1) || '%', p_season, p_matchday, p_day, 'loan');
  return due;
end $$;

create or replace function public.bank_close_if_paid(p_loan uuid, p_day int, p_season text, p_matchday int)
returns void language plpgsql security definer set search_path = public as $$
declare l public.bank_loans; bonus int;
begin
  select * into l from public.bank_loans where id = p_loan for update;
  if l.status <> 'active' or public.bank_owed(l) > 0.004 then return; end if;
  bonus := case when public.bank_loan_days_left(l, p_day) >= 5 then 80 when public.bank_loan_days_left(l, p_day) >= 0 then 60 else 10 end;
  update public.bank_loans set status = 'repaid', closed_day = p_day, stage = 0 where id = l.id;
  perform public.bank_bump(l.user_id, l.league_id, bonus);
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, score_delta, note, season, matchday, game_day, key)
    values (l.user_id, l.league_id, l.id, l.club_id, 'cleared', bonus,
            case when public.bank_loan_days_left(l, p_day) >= 0 then 'Loan repaid on time' else 'Loan repaid late' end,
            p_season, p_matchday, p_day, 'cleared')
    on conflict (loan_id, key) do nothing;
end $$;

create or replace function public.bank_repay(
  p_loan uuid, p_request uuid, p_amount numeric, p_day int, p_season text, p_matchday int
) returns numeric language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.bank_loans; amt numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.bank_loans where id = p_loan and user_id = uid for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if exists (select 1 from public.bank_events where loan_id = l.id and key = 'pay:' || p_request) then return 0; end if;
  if l.status <> 'active' then raise exception 'This loan is already repaid'; end if;
  amt := least(round(p_amount, 2), public.bank_owed(l));
  if amt <= 0 then raise exception 'Nothing to pay'; end if;
  update public.bank_loans set paid = paid + amt where id = l.id;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, l.league_id, l.id, l.club_id, 'repay', -amt, -amt,
            case when public.bank_loan_days_left(l, p_day) > 0 then 'Early payment' else 'Payment' end, p_season, p_matchday, p_day, 'pay:' || p_request);
  perform public.bank_close_if_paid(l.id, p_day, p_season, p_matchday);
  return amt;
end $$;

create or replace function public.bank_reschedule(
  p_loan uuid, p_request uuid, p_days int, p_day int, p_season text, p_matchday int
) returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.bank_loans; fee numeric; nd int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.bank_loans where id = p_loan and user_id = uid for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if exists (select 1 from public.bank_events where loan_id = l.id and key = 'rs:' || p_request) then return; end if;
  if l.status <> 'active' then raise exception 'This loan is already repaid'; end if;
  if p_days not in (10, 19, 38) then raise exception 'Choose 10, 19 or 38 days'; end if;
  if l.stage >= 2 then raise exception 'The bank no longer reschedules a loan this late'; end if;
  if l.reschedules >= 2 then raise exception 'A loan can be rescheduled twice at most'; end if;
  fee := round(public.bank_owed(l) * (case p_days when 10 then 0.04 when 19 then 0.08 else 0.15 end), 2);
  nd := case when l.fixed_term then public.bank_add_rounds(greatest(l.due_day, p_day), p_days, l.league_id)
             else greatest(l.due_day, p_day) + p_days end;
  update public.bank_loans set fees = fees + fee, due_day = nd, stage = 0, reschedules = reschedules + 1 where id = l.id;
  perform public.bank_bump(uid, l.league_id, -10);
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, debt, score_delta, note, season, matchday, game_day, key)
    values (uid, l.league_id, l.id, l.club_id, 'reschedule', fee, -10, 'Rescheduled by ' || p_days || ' days', p_season, p_matchday, p_day, 'rs:' || p_request);
end $$;

create or replace function public.bank_sync(p_league text, p_day int, p_season text, p_matchday int)
returns int language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.bank_loans; late int; target int; s int; fine numeric; sd int; pts int; k text; note text; applied int := 0;
begin
  if uid is null then return 0; end if;
  for l in select * from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' and public.bank_loan_days_left(bank_loans, p_day) < 0 order by created_at for update loop
    late := -public.bank_loan_days_left(l, p_day);
    target := case when late >= 45 then 5 when late >= 31 then 4 when late >= 16 then 3 when late >= 8 then 2 else 1 end;
    s := l.stage;
    while s < target loop
      s := s + 1;
      fine := l.principal * (case s when 1 then 0.05 when 2 then 0.10 when 3 then 0.10 else 0 end);
      sd := case s when 1 then -30 when 2 then -60 when 3 then -80 when 4 then -120 else -100 end;
      pts := case s when 5 then 6 else 0 end;
      k := case s when 1 then 'warning' when 2 then 'restriction' when 3 then 'freeze' when 4 then 'crisis' else 'points' end;
      note := case s
        when 1 then 'Official warning: payment is late. A 5% fine was added.'
        when 2 then 'A further 10% fine. New loans are blocked and your credit rating drops.'
        when 3 then 'Half of your transfer budget is frozen and signing players is banned. A 10% fine was added.'
        when 4 then 'The club is in a financial crisis. The bank may force a player sale.'
        else 'Extreme default: 6 league points were taken away.' end;
      insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, debt, points, score_delta, stage, note, season, matchday, game_day, key)
        values (uid, p_league, l.id, l.club_id, k, round(fine, 2), pts, sd, s, note, p_season, p_matchday, p_day, 'stage' || s)
        on conflict (loan_id, key) do nothing;
      if found then
        update public.bank_loans set penalties = penalties + round(fine, 2) where id = l.id;
        perform public.bank_bump(uid, p_league, sd);
        applied := applied + 1;
      end if;
    end loop;
    update public.bank_loans set stage = greatest(stage, s) where id = l.id;
  end loop;
  return applied;
end $$;

create or replace function public.bank_rewind(p_league text, p_day int, p_season text, p_matchday int)
returns int language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.bank_loans; e record; right_stage int; undone int := 0; sd int := 0;
begin
  if uid is null then return 0; end if;
  for l in select * from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' for update loop
    right_stage := case when -public.bank_loan_days_left(l, p_day) >= 45 then 5 when -public.bank_loan_days_left(l, p_day) >= 31 then 4
                        when -public.bank_loan_days_left(l, p_day) >= 16 then 3 when -public.bank_loan_days_left(l, p_day) >= 8 then 2
                        when -public.bank_loan_days_left(l, p_day) >= 1 then 1 else 0 end;
    for e in select * from public.bank_events where loan_id = l.id and key ~ '^stage[1-5]$' and stage > right_stage loop
      update public.bank_loans set penalties = greatest(0, penalties - e.debt) where id = l.id;
      sd := sd + e.score_delta;
      delete from public.bank_events where id = e.id;
      undone := undone + 1;
    end loop;
    update public.bank_loans set stage = least(stage, right_stage) where id = l.id;
  end loop;
  if sd <> 0 then perform public.bank_bump(uid, p_league, -sd); end if;
  return undone;
end $$;

revoke all on function public.bank_take_fixed_loan(text, uuid, numeric, int, text, int, text) from public;
grant execute on function public.bank_take_fixed_loan(text, uuid, numeric, int, text, int, text) to authenticated;
commit;
