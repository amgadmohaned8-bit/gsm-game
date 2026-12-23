-- The round's tifos: one stand capture per club, frozen for the round it was played in.
--
-- A capture is a picture of the club's stand taken inside the stadium, not the uploaded
-- artwork pasted into a card. It belongs to the round, so changing a tifo next week does
-- not rewrite what round 23 looked like.

begin;

create table if not exists public.round_tifos (
  id uuid primary key default gen_random_uuid(),
  -- exactly one scope, the same rule stadium_tifos uses
  owner_user_id uuid references auth.users(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete cascade,
  league_id text not null,
  season text not null,
  matchday integer not null check (matchday between 1 and 99),
  club_id text not null,
  section text not null check (section in ('goal_end', 'left_sideline', 'right_sideline')),
  object_path text not null unique check (object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  -- the version of the club's tifo that this picture shows; null when the club had none
  tifo_version uuid,
  has_tifo boolean not null default false,
  captured_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (room_id is null))
);

-- one picture per club per round per stand: the first capture wins and nobody overwrites it
create unique index if not exists round_tifos_room on public.round_tifos(room_id, season, matchday, club_id, section) where room_id is not null;
create unique index if not exists round_tifos_solo on public.round_tifos(owner_user_id, league_id, season, matchday, club_id, section) where owner_user_id is not null;

alter table public.round_tifos enable row level security;
-- no client writes and no client reads: the server authenticates the manager, checks the
-- round is complete and the club is in his room, and signs only the paths in scope
revoke all on public.round_tifos from public, anon, authenticated;
grant select, insert on public.round_tifos to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('round-tifos', 'round-tifos', false, 400000, array['image/webp'])
on conflict (id) do nothing;

drop policy if exists round_tifos_private on storage.objects;
create policy round_tifos_private on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'round-tifos') with check (bucket_id <> 'round-tifos');

commit;
