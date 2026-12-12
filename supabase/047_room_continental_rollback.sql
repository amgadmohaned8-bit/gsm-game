-- Undo 047_room_continental.sql. Run this only if 047 has to be reversed.
-- Order matters: put the old policy back first, then drop the indexes, then the columns.
-- Rows created for a room campaign are removed by the column drop (room_id goes with them), but any
-- row whose user_id also owns it survives, so check the counts printed at the end before trusting it.

begin;

-- 1. the policy 047 replaced, exactly as 014 created it
do $$
declare t text;
begin
  foreach t in array array['continental_seasons', 'continental_matches'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('drop policy if exists "own writes" on public.%I', t);
    execute format('drop policy if exists "own updates" on public.%I', t);
    execute format('drop policy if exists "own deletes" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

-- 2. the source value 047 allowed
alter table public.continental_seasons drop constraint if exists continental_seasons_source_check;
alter table public.continental_seasons add constraint continental_seasons_source_check
  check (source in ('standalone', 'league'));

-- 3. the keys and the column that only 047 knows about
drop index if exists public.continental_matches_room_read;
drop index if exists public.continental_matches_room_key;
drop index if exists public.continental_seasons_room_key;
alter table public.continental_matches drop column if exists room_id;
alter table public.continental_seasons drop column if exists room_id;

commit;

-- what is left, for the record
select 'continental_matches' as t, count(*) as rows from public.continental_matches
union all
select 'continental_seasons', count(*) from public.continental_seasons;
