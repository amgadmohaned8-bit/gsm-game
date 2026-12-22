-- 076: a president oversees the league he plays in, not every league whose code he has heard.
--
-- president_join(the_code) let anyone carrying the president flag join any room whose six
-- character code he knew, and president_act then let him fine, pay or dock points from every
-- club in it. A code travels in invites and screenshots, so this was not a secret.
--
-- A president can now join a room only in his own league (the league of his current career).
-- He can still join any room of that league, which is the job: the rooms his league is played
-- in. Everything else about the function is unchanged.
--
-- Safe to run again. Rollback: the body in supabase/schema-baseline.sql (president_join).

create or replace function public.president_join(the_code text)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  r record;
  my_league text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select selected_league into my_league from public.manager_contracts where user_id = auth.uid();
  if my_league is null then
    return jsonb_build_object('ok', false, 'reason', 'choose a club first');
  end if;

  select id, league_id, season into r from public.rooms where upper(code) = upper(trim(the_code));
  if r is null then
    return jsonb_build_object('ok', false, 'reason', 'no league with that code');
  end if;
  -- the room's league, not the room the president happens to be in
  if split_part(r.league_id, '~', 1) <> split_part(my_league, '~', 1) then
    return jsonb_build_object('ok', false, 'reason', 'that league is not yours to oversee');
  end if;

  insert into public.president_rooms (president_id, room_id) values (auth.uid(), r.id)
    on conflict do nothing;

  return jsonb_build_object('ok', true, 'room_id', r.id, 'league_id', r.league_id, 'season', r.season);
end $$;
revoke execute on function public.president_join(text) from public, anon;
grant execute on function public.president_join(text) to authenticated;
