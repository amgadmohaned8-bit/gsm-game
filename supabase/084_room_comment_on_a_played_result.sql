-- 084: a comment may name a match the room has actually played.
--
-- 083 checked a comment's fixture against room_fixtures, the room's season schedule. That schedule
-- holds matchdays 1..38, but a room that has played on keeps recording its rounds in room_results
-- under later matchday numbers (his room's newest results are rounds 103 and 104). Those rows are
-- real, they are what the "علّق على نتيجة" strip is built from, and 083 refused every comment on
-- them with a row-level security failure - so the strip's first entries could not be commented on.
--
-- room_results is the record of what the room played, so a fixture named there is a fair place to
-- comment. Nothing is removed: the fixture check stays, and this adds the result check beside it.
--
-- Safe to run again. Rollback: recreate the write policy as 083 wrote it, then
--   drop function if exists public.room_has_result(uuid, text, int, text, text);

create or replace function public.room_has_result(p_room uuid, p_season text, p_matchday int, p_home text, p_away text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_results r
     where r.room_id = p_room
       and r.season = p_season
       and r.matchday = p_matchday
       and r.home_club = p_home
       and r.away_club = p_away)
$$;

revoke all on function public.room_has_result(uuid, text, int, text, text) from public, anon;
grant execute on function public.room_has_result(uuid, text, int, text, text) to authenticated;

drop policy if exists "room messages write" on public.room_messages;
create policy "room messages write" on public.room_messages for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.is_room_member(room_id)
    and (
      season is null
      or public.room_has_fixture(room_id, season, matchday, home_club, away_club)
      or public.room_has_result(room_id, season, matchday, home_club, away_club)
    )
  );
