begin;

create table if not exists public.stadium_tifos (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete cascade,
  league_id text not null,
  club_id text not null,
  section text not null check (section in ('goal_end', 'left_sideline', 'right_sideline')),
  object_path text not null unique check (object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  artwork_hash text not null check (artwork_hash ~ '^[0-9a-f]{64}$'),
  version uuid not null default gen_random_uuid(),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((owner_user_id is null) <> (room_id is null))
);
create unique index if not exists stadium_tifos_room_section on public.stadium_tifos(room_id, club_id, section) where room_id is not null;
create unique index if not exists stadium_tifos_solo_section on public.stadium_tifos(owner_user_id, league_id, club_id, section) where room_id is null;
create unique index if not exists stadium_tifos_room_art on public.stadium_tifos(room_id, club_id, artwork_hash) where room_id is not null;
create unique index if not exists stadium_tifos_solo_art on public.stadium_tifos(owner_user_id, league_id, club_id, artwork_hash) where room_id is null;

alter table public.stadium_tifos enable row level security;
-- No direct client writes or reads, and no objects exposed to anonymous users.
-- The server authenticates the user and signs only current, in-scope paths.
revoke all on public.stadium_tifos from public, anon, authenticated;
grant select on public.stadium_tifos to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stadium-tifos', 'stadium-tifos', false, 380000, array['image/webp'])
on conflict (id) do nothing;
-- Restrictive policies keep even a future broad, permissive Storage rule from exposing this bucket.
drop policy if exists stadium_tifos_private on storage.objects;
create policy stadium_tifos_private on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'stadium-tifos') with check (bucket_id <> 'stadium-tifos');

create or replace function public.stadium_tifo_change(
  p_user uuid, p_league text, p_club text, p_room uuid, p_section text,
  p_version uuid, p_path text, p_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; existing public.stadium_tifos; saved public.stadium_tifos;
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
    insert into public.stadium_tifos (owner_user_id, room_id, league_id, club_id, section, object_path, artwork_hash, updated_by)
    values (case when p_room is null then p_user end, p_room, p_league, p_club, p_section, p_path, p_hash, p_user) returning * into saved;
  else
    update public.stadium_tifos set object_path = p_path, artwork_hash = p_hash, version = gen_random_uuid(),
      updated_at = now(), updated_by = p_user where id = existing.id returning * into saved;
  end if;
  return jsonb_build_object('previous_path', existing.object_path, 'row', case when saved.id is null then null else to_jsonb(saved) end);
end;
$$;
revoke all on function public.stadium_tifo_change(uuid,text,text,uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.stadium_tifo_change(uuid,text,text,uuid,text,uuid,text,text) to service_role;

commit;
