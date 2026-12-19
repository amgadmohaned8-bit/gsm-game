-- Run once in the Supabase SQL editor (after 063). Safe to run again.
--
-- Injuries lifted by hand.
--
-- An injury in this game is not a stored record: lib/football/availability.ts works it out
-- from a hash of the league key, the season and the player id, so everybody in a league sees
-- the same injury list and an old match can be worked out again. Nothing in the database can
-- delete one — which is the point, and also the reason there was no way to lift one.
--
-- This table is the way out. A row says: this player is not injured from this matchday to that
-- one. availability.ts asks it before it answers, so the squad screen, the team sheet, the
-- strength of the club and the match itself all read the same thing. Nothing else moves:
-- ratings, fitness, cards, form and results are untouched.
--
-- room_id is the key the hash is seeded with — the room's id in a shared league, the manager's
-- own user id in a solo career. Rows are written by hand (SQL editor or service role): an
-- injury is lifted by the league, not by the manager whose player it is, so there is no insert
-- policy for managers here.

create table if not exists public.availability_clears (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  season text not null,
  player_id text not null,
  from_matchday int not null default 1 check (from_matchday between 1 and 38),
  to_matchday int not null default 38 check (to_matchday between 1 and 38),
  cleared_by text not null default '',
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists availability_clears_lookup
  on public.availability_clears (room_id, season, player_id);

alter table public.availability_clears enable row level security;

-- Who is fit is the same fact for every manager in the league, so every signed-in manager
-- reads the register. There is deliberately no update and no delete policy.
drop policy if exists "availability clears read" on public.availability_clears;
create policy "availability clears read" on public.availability_clears for select to authenticated
  using (true);

grant select on public.availability_clears to authenticated;
