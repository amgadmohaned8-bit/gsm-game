-- Run once in the Supabase SQL editor (after 053). Safe to run again.
--
-- The president's own list of the leagues he follows.
--
-- 053 left the office reading public.president_rooms with the room joined in, and
-- that join comes back empty: the rooms table is only readable by its members, so
-- a president who is not a member sees the room row as null and the page shows a
-- blank line instead of the code and season. The fix is to read it through a
-- function that runs with the definer's rights, the same way every other president
-- read works.

create or replace function public.president_rooms() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
declare out jsonb;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id,
    'code', r.code,
    'league_id', r.league_id,
    'season', r.season,
    'joined_at', pr.joined_at
  ) order by pr.joined_at desc), '[]'::jsonb) into out
  from public.president_rooms pr
  join public.rooms r on r.id = pr.room_id
  where pr.president_id = auth.uid();

  return out;
end $$;
revoke all on function public.president_rooms() from public, anon;
grant execute on function public.president_rooms() to authenticated;
