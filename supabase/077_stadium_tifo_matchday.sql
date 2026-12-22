-- 077: a tifo belongs to the round it was put up for.
--
-- A club's tifo is one row per stand, updated in place, with no record of which matchday it was
-- prepared for. So the round the feed recaps could show artwork a manager had just hung for the
-- *next* match: his opponents saw the tifo before the match it was for (the feed falls back to
-- the current artwork whenever the round's stored picture is missing or older than the artwork).
--
-- This adds the matchday the tifo was put up for, written by the same function that stores the
-- artwork: the first matchday not played yet for that manager's league. The feed and the round
-- capture only use a tifo whose matchday has arrived (matchday <= the round being shown), so a
-- tifo prepared for the next match is invisible until that match has been played.
--
-- Rows written before this file have matchday null, which is read as "already up" so no
-- manager's current tifo disappears from the game.
--
-- Safe to run again. Rollback:
--   drop function public.stadium_tifo_change(uuid,text,text,uuid,text,uuid,text,text);
--   alter table public.stadium_tifos drop column matchday;
--   (then re-run the function from supabase/migrations/20261218203200_stadium_tifos.sql)

alter table public.stadium_tifos
  add column if not exists matchday integer check (matchday between 0 and 99);

create or replace function public.stadium_tifo_change(
  p_user uuid, p_league text, p_club text, p_room uuid, p_section text,
  p_version uuid, p_path text, p_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a record;
  existing public.stadium_tifos;
  saved public.stadium_tifos;
  v_matchday integer;
begin
  select selected_league, selected_club, room_id into a from public.manager_contracts
  where user_id = p_user for share;
  if not found or a.selected_league is distinct from p_league or a.selected_club is distinct from p_club
    or a.room_id is distinct from p_room then
    raise exception using errcode = '42501', message = 'Stadium career changed';
  end if;
  if p_room is not null then
    perform 1 from public.room_members as m join public.rooms as r on r.id = m.room_id
      where m.room_id = p_room and m.user_id = p_user and m.club_id = p_club and r.league_id = p_league for share of m, r;
    if not found then raise exception using errcode = '42501', message = 'Stadium club membership changed'; end if;
  end if;
  if p_section is null or p_section not in ('goal_end', 'left_sideline', 'right_sideline') then
    raise exception using errcode = '22023', message = 'Invalid section';
  end if;
  if p_path is not null and (p_hash is null or split_part(p_path, '/', 1) is distinct from p_user::text) then
    raise exception using errcode = '22023', message = 'Invalid artwork path';
  end if;

  -- the round this tifo is put up for: the first matchday not played yet in the season the
  -- manager is playing (99 once the season is over, so it is never shown for a past round)
  select coalesce(min(m.matchday), 99) into v_matchday
    from public.league_matches m
   where m.user_id = p_user
     and m.league_id = p_league
     and m.status = 'scheduled'
     and m.season = (select m2.season from public.league_matches m2
                      where m2.user_id = p_user and m2.league_id = p_league
                      order by m2.kickoff_at desc nulls last
                      limit 1);

  -- Serialize across the club's three sections; version and deduplication are checked below.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_room, case when p_room is null then p_user end, p_league, p_club)::text, 0));
  select * into existing from public.stadium_tifos t where t.club_id = p_club and t.league_id = p_league
    and t.room_id is not distinct from p_room and t.section = p_section
    and t.owner_user_id is not distinct from (case when p_room is null then p_user end);
  if p_version is distinct from existing.version then
    raise exception using errcode = '40001', message = 'Stadium artwork changed';
  end if;
  if p_path is null then
    if existing.id is null then raise exception using errcode = '22023', message = 'No artwork to remove'; end if;
    delete from public.stadium_tifos where id = existing.id;
  elsif existing.id is null then
    insert into public.stadium_tifos (owner_user_id, room_id, league_id, club_id, section, object_path, artwork_hash, updated_by, matchday)
    values (case when p_room is null then p_user end, p_room, p_league, p_club, p_section, p_path, p_hash, p_user, v_matchday) returning * into saved;
  else
    update public.stadium_tifos set object_path = p_path, artwork_hash = p_hash, version = gen_random_uuid(),
      updated_at = now(), updated_by = p_user, matchday = v_matchday where id = existing.id returning * into saved;
  end if;
  return jsonb_build_object('previous_path', existing.object_path, 'row', case when saved.id is null then null else to_jsonb(saved) end);
end;
$$;
revoke all on function public.stadium_tifo_change(uuid,text,text,uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.stadium_tifo_change(uuid,text,text,uuid,text,uuid,text,text) to service_role;
