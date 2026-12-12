-- Run once in the Supabase SQL editor (after 046). Nothing else needs it.
-- One African campaign per shared league: the CAF Champions League, the Confederation Cup and the two
-- super cups are drawn once for a room and their results are one set for every member.
--
-- Solo careers are untouched: a row with room_id null is a private career, exactly as before.
-- A room row keeps the user_id of whoever opened it, so the existing foreign key and the existing
-- unique keys still hold; membership decides who may read it.

alter table public.continental_seasons add column if not exists room_id uuid;
alter table public.continental_matches add column if not exists room_id uuid;

-- a room's campaign is one set of rows, not one per member
create unique index if not exists continental_seasons_room_key
  on public.continental_seasons (room_id, comp_id, season) where room_id is not null;
create unique index if not exists continental_matches_room_key
  on public.continental_matches (room_id, comp_id, season, round_no, slot) where room_id is not null;
create index if not exists continental_matches_room_read
  on public.continental_matches (room_id, comp_id, season, round_no);

-- a room campaign is not a solo career, so it is its own source
alter table public.continental_seasons drop constraint if exists continental_seasons_source_check;
alter table public.continental_seasons add constraint continental_seasons_source_check
  check (source in ('standalone', 'league', 'room'));

-- members of the room read the room's rows; the server writes the results (035 already locks those)
do $$
declare t text;
begin
  foreach t in array array['continental_seasons', 'continental_matches'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for select to authenticated using (auth.uid() = user_id or room_id in (select room_id from public.room_members where user_id = auth.uid()))',
      t);
    execute format(
      'create policy "own writes" on public.%I for insert to authenticated with check (auth.uid() = user_id or room_id in (select room_id from public.room_members where user_id = auth.uid()))',
      t);
    execute format(
      'create policy "own updates" on public.%I for update to authenticated using (auth.uid() = user_id or room_id in (select room_id from public.room_members where user_id = auth.uid()))',
      t);
    -- delete stays what it was: your own rows. A room campaign belongs to whoever opened it, and
    -- careerReset deletes a manager's continental rows from the browser, so this must not be lost.
    execute format('drop policy if exists "own deletes" on public.%I', t);
    execute format('create policy "own deletes" on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;
