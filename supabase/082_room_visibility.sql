-- 082: a manager can see the people he plays with, and nothing more.
--
-- 074 made manager_directory run with the caller's own rights (security_invoker) so it could not
-- read every manager in the game through manager_contracts. That closed a real leak, but three
-- screens were reading it to draw other managers, and they went quiet instead of failing loudly:
--   lib/football/rooms.ts searchManagers  - the friend search by name returned nobody at all,
--   lib/football/rooms.ts loadFriends     - every friend showed as "Manager" with no name,
--   lib/football/rooms.ts myRoom          - the room listed its other managers with no name or avatar.
-- (Verified on the live project as one of the six managers of room fcf75cc9: manager_directory
-- returned 1 row, himself.)
--
-- This adds three functions that give back exactly the four fields a manager card draws - user id,
-- manager name, avatar, club, league - and nothing else: no money, no squad, no transfer, no
-- contract terms. Each one is limited in its own right:
--   room_managers(room)  only for a room the caller is a member of
--   search_managers(text) the friend search, excluding the caller, 8 rows at most
--   manager_cards(ids)   the cards of ids the caller already holds (his friends list)
--
-- It also lets a manager read one row of another manager's manager_prefs: the card log
-- (lib/football/discipline.ts) reads every member's 'gsm-discipline' key to know who is suspended,
-- and manager_prefs is own-row only, so the read came back empty and a player sent off in another
-- manager's match still took the pitch. Only that key, and only for a manager who shares a room.
--
-- Safe to run again. Rollback:
--   drop function if exists public.room_managers(uuid);
--   drop function if exists public.search_managers(text);
--   drop function if exists public.manager_cards(uuid[]);
--   drop policy if exists "prefs read room discipline" on public.manager_prefs;

/* ---------- the managers of a room, for a member of that room ---------- */

create or replace function public.room_managers(p_room uuid)
returns table (user_id uuid, manager_name text, avatar text, selected_club text, selected_league text)
language sql
stable
security definer
set search_path = public
as $$
  select mc.user_id, mc.manager_name, mc.avatar, mc.selected_club, mc.selected_league
    from public.manager_contracts mc
    join public.room_members rm on rm.user_id = mc.user_id
   where rm.room_id = p_room
     and public.is_room_member(p_room)
     and mc.manager_name is not null
     and mc.signed_at is not null
$$;

/* ---------- the friend search, by name ---------- */

create or replace function public.search_managers(p_text text)
returns table (user_id uuid, manager_name text, avatar text, selected_club text, selected_league text)
language sql
stable
security definer
set search_path = public
as $$
  select mc.user_id, mc.manager_name, mc.avatar, mc.selected_club, mc.selected_league
    from public.manager_contracts mc
   where auth.uid() is not null
     and mc.user_id <> auth.uid()
     and mc.manager_name is not null
     and mc.signed_at is not null
     and mc.manager_name ilike '%' || replace(replace(replace(coalesce(p_text, ''), '%', ' '), '_', ' '), ',', ' ') || '%'
   order by mc.manager_name
   limit 8
$$;

/* ---------- the cards of ids a manager already holds ---------- */

create or replace function public.manager_cards(p_ids uuid[])
returns table (user_id uuid, manager_name text, avatar text, selected_club text, selected_league text)
language sql
stable
security definer
set search_path = public
as $$
  select mc.user_id, mc.manager_name, mc.avatar, mc.selected_club, mc.selected_league
    from public.manager_contracts mc
   where auth.uid() is not null
     and mc.user_id = any(coalesce(p_ids, '{}'::uuid[]))
     and mc.manager_name is not null
     and mc.signed_at is not null
   limit 50
$$;

revoke all on function public.room_managers(uuid) from public, anon;
revoke all on function public.search_managers(text) from public, anon;
revoke all on function public.manager_cards(uuid[]) from public, anon;
grant execute on function public.room_managers(uuid) to authenticated;
grant execute on function public.search_managers(text) to authenticated;
grant execute on function public.manager_cards(uuid[]) to authenticated;

/* ---------- the room's card log ---------- */

drop policy if exists "prefs read room discipline" on public.manager_prefs;
create policy "prefs read room discipline" on public.manager_prefs for select to authenticated
  using (
    k = 'gsm-discipline'
    and exists (
      select 1
        from public.room_members mine
        join public.room_members theirs on theirs.room_id = mine.room_id
       where mine.user_id = auth.uid()
         and theirs.user_id = manager_prefs.user_id
    )
  );
