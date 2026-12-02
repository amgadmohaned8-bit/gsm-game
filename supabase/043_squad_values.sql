-- Every manager publishes the value and size of his real squad, so the whole room reads the same number.
create table if not exists public.room_squad_values (
  room_id uuid not null references public.rooms(id) on delete cascade,
  club_id text not null,
  user_id uuid not null,
  players int not null,
  value numeric not null,
  updated_at timestamptz not null default now(),
  primary key (room_id, club_id)
);
alter table public.room_squad_values enable row level security;
drop policy if exists "squad values read" on public.room_squad_values;
drop policy if exists "squad values add" on public.room_squad_values;
drop policy if exists "squad values change" on public.room_squad_values;
create policy "squad values read" on public.room_squad_values for select to authenticated
  using (public.is_room_member(room_id));
create policy "squad values add" on public.room_squad_values for insert to authenticated
  with check (public.is_room_member(room_id) and user_id = auth.uid());
create policy "squad values change" on public.room_squad_values for update to authenticated
  using (public.is_room_member(room_id) and user_id = auth.uid())
  with check (public.is_room_member(room_id) and user_id = auth.uid());
