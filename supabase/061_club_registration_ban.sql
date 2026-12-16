-- Run once in the Supabase SQL editor (after 060). Safe to run again.
--
-- The registration ban is on the CLUB, not on a player (panel section 07, القيد).
--
-- The act itself already had a home: president_actions carries an act of 'suspend'
-- with a club and no player, and matches = the number of registration windows the
-- ban covers, and a later 'lift' of the same shape ends it. lib/football/
-- registration.ts reads those rows and refuses the club's incoming signings while
-- the ban runs. Nothing about the table changes here.
--
-- What does change is the notice the manager receives, because the words are
-- built in the function: with no player named it now says إيقاف قيد النادي and
-- counts مراحل القيد rather than مباريات, so a club ban is never read as a player
-- suspension. The body of the function is 053's own, with those two lines changed.

create or replace function public.president_act(
  p_room uuid,
  p_act text,
  p_club text default null,
  p_amount numeric default 0,
  p_debt numeric default 0,
  p_points int default 0,
  p_matches int default null,
  p_player text default null,
  p_reason text default '',
  p_matchday int default null
) returns jsonb
  language plpgsql security definer set search_path = public, auth as $$
declare
  r record;
  act_id uuid;
  the_season text;
  the_club text;
  the_manager uuid;
  label text;
  body text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select league_id, season into r from public.rooms where id = p_room;
  the_season := coalesce(r.season, '2026-2027');

  if p_act not in ('fine','award','raise','lower','payout','points','suspend','lift','ruling','register') then
    raise exception 'Unknown act' using errcode = '22023';
  end if;

  -- every act except a league-wide ruling names one club of this league
  if p_club is not null then
    select club_id, user_id into the_club, the_manager
    from public.room_members where room_id = p_room and club_id = p_club;
    if the_club is null then
      raise exception 'That club is not in this league' using errcode = '22023';
    end if;
  end if;

  insert into public.president_actions
    (president_id, room_id, season, matchday, act, club_id, amount, debt, points, matches, player_id, reason)
  values
    (auth.uid(), p_room, the_season, p_matchday, p_act, p_club,
     greatest(coalesce(p_amount, 0), 0), greatest(coalesce(p_debt, 0), 0),
     coalesce(p_points, 0), p_matches, p_player, coalesce(p_reason, ''))
  returning id into act_id;

  -- the manager hears about it, in his own notice list
  if the_manager is not null then
    label := case p_act
      when 'fine' then 'غرامة'
      when 'award' then 'مكافأة'
      when 'raise' then 'رفع ميزانية'
      when 'lower' then 'خفض ميزانية'
      when 'payout' then 'صرف من خزينة الاتحاد'
      when 'points' then 'خصم نقاط'
      -- a ban with no player named is the club's own registration, and says so
      when 'suspend' then case when p_player is null then 'إيقاف قيد النادي' else 'إيقاف قيد' end
      when 'lift' then case when p_player is null then 'رفع إيقاف قيد النادي' else 'رفع إيقاف القيد' end
      when 'ruling' then 'قرار'
      else 'تسجيل'
    end;

    body := coalesce(p_reason, '');
    if coalesce(p_amount, 0) <> 0 then
      body := body || case when body = '' then '' else ' · ' end || 'المبلغ: ' || trim(to_char(round(p_amount / 1000000, 1), 'FM999,999,999.0')) || ' مليون يورو';
    end if;
    if coalesce(p_debt, 0) > 0 then
      body := body || ' · ' || 'متبقٍ مستحق على النادي: ' || trim(to_char(round(p_debt / 1000000, 1), 'FM999,999,999.0')) || ' مليون يورو';
    end if;
    if coalesce(p_points, 0) <> 0 then
      body := body || ' · ' || p_points || ' نقاط';
    end if;
    if p_matches is not null then
      -- for a club ban p_matches is the number of registration windows it covers
      body := body || ' · ' || case
        when p_player is null then 'مراحل القيد: ' || p_matches
        else p_matches || ' مباريات'
      end;
    end if;

    insert into public.president_notices (to_user, room_id, action_id, kind, club_id, title, body, season, matchday)
    values (the_manager, p_room, act_id, p_act, p_club, label, body, the_season, p_matchday);
  end if;

  return jsonb_build_object('ok', true, 'id', act_id);
end $$;
revoke all on function public.president_act(uuid, text, text, numeric, numeric, int, int, text, text, int) from public, anon;
grant execute on function public.president_act(uuid, text, text, numeric, numeric, int, int, text, text, int) to authenticated;
