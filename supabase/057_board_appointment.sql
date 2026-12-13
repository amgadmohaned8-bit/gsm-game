-- join_room stamped club_appointed_at on every call, so a manager who re-entered the room he
-- already runs got a fresh appointment date, and the board threw away every match played before
-- it. The date now only moves when he actually takes a different club.
--
-- The board also reads the earlier of this date and his room membership's joined_at
-- (lib/football/careers.ts, boardStart), so rows already stamped by the old behaviour stop
-- costing him matches.

create or replace function public.join_room(p_code text, p_club text) returns uuid
  language plpgsql security definer set search_path = public as $$
declare r public.rooms;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room not found'; end if;
  if exists (select 1 from public.room_members where room_id = r.id and club_id = p_club and user_id <> auth.uid()) then
    raise exception 'club taken';
  end if;
  insert into public.room_members (room_id, user_id, club_id) values (r.id, auth.uid(), p_club)
    on conflict (room_id, user_id) do update set club_id = excluded.club_id;
  update public.manager_contracts
    set room_id = r.id,
        selected_league = r.league_id,
        selected_club = p_club,
        club_appointed_at = case
          when selected_club is distinct from p_club or club_appointed_at is null then now()
          else club_appointed_at
        end
    where user_id = auth.uid();
  return r.id;
end $$;

grant execute on function public.join_room(text, text) to authenticated;
