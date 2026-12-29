-- 083: a chat inside the room, and a comment on a result.
--
-- A room is a league played with friends (005), but nothing passed between them: every manager
-- played his own fixtures and saw only his own screen. This is the one table that lets them talk.
--
-- One row is one message. A message either belongs to the room's chat (the four fixture columns
-- are null) or it is a comment on one match of the room's season (they name it). Both live in the
-- same stream so a manager reads the room as one conversation instead of two places to check.
--
-- Nothing that exists changes: rooms, room_members, room_fixtures, room_results and league_matches
-- are untouched. Dropping this table puts the game back exactly where it was.
--
-- The rules the table itself keeps, so no client can get around them:
--   * a body is 1 to 300 characters, trimmed, and carries no '<' or '>' - the game prints it as
--     text and never as markup, and the table refuses markup at the door as well;
--   * a manager writes only as himself, and only into a room he is a member of;
--   * a comment must name a fixture the room actually plays (room_fixtures), so the stream can
--     never show a comment on a match that is not this room's;
--   * a manager deletes his own message, and the room's owner can delete any message in his room.
--
-- The unread mark needs no table: it is one row per manager and room in manager_prefs (030), which
-- is already own-row only, key 'gsm-room-read:<room id>', value the ISO time of the last message
-- he read.
--
-- Safe to run again. Rollback:
--   drop table if exists public.room_messages;
--   drop function if exists public.room_has_fixture(uuid, text, int, text, text);
--   drop function if exists public.room_owner_is(uuid);

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null,
  -- the fixture this message comments on; all four are null for the room's chat
  season text,
  matchday int,
  home_club text,
  away_club text,
  created_at timestamptz not null default now(),
  constraint room_messages_body_len check (char_length(body) between 1 and 300),
  constraint room_messages_body_trimmed check (body = btrim(body)),
  constraint room_messages_body_plain check (body !~ '[<>]'),
  constraint room_messages_fixture check (
    (season is null and matchday is null and home_club is null and away_club is null)
    or (season is not null and matchday is not null and home_club is not null and away_club is not null)
  )
);

-- the thread reads newest-first for one room, and the room page asks for the last page of it
create index if not exists room_messages_room_time on public.room_messages (room_id, created_at desc);

alter table public.room_messages enable row level security;
grant select, insert, delete on public.room_messages to authenticated;

/* ---------- the two questions a policy asks, answered without the caller's own rights ---------- */

-- Does this room play that match? room_fixtures is readable only through its own policy, so the
-- question is answered here, by the owner of this function, exactly as is_room_member (005) answers
-- the membership question.
create or replace function public.room_has_fixture(p_room uuid, p_season text, p_matchday int, p_home text, p_away text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_fixtures f
     where f.room_id = p_room
       and f.season = p_season
       and f.matchday = p_matchday
       and f.home_club = p_home
       and f.away_club = p_away)
$$;

-- Is the caller the owner of this room? (the one manager who may remove anybody's message)
create or replace function public.room_owner_is(p_room uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.rooms r where r.id = p_room and r.owner_id = auth.uid())
$$;

revoke all on function public.room_has_fixture(uuid, text, int, text, text) from public, anon;
revoke all on function public.room_owner_is(uuid) from public, anon;
grant execute on function public.room_has_fixture(uuid, text, int, text, text) to authenticated;
grant execute on function public.room_owner_is(uuid) to authenticated;

drop policy if exists "room messages read" on public.room_messages;
create policy "room messages read" on public.room_messages for select to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "room messages write" on public.room_messages;
create policy "room messages write" on public.room_messages for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.is_room_member(room_id)
    and (
      season is null
      or public.room_has_fixture(room_id, season, matchday, home_club, away_club)
    )
  );

drop policy if exists "room messages delete" on public.room_messages;
create policy "room messages delete" on public.room_messages for delete to authenticated
  using (auth.uid() = user_id or public.room_owner_is(room_id));
