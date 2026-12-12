-- Run once in the Supabase SQL editor (after 049). Safe to run again.
--
-- The balance a club ends a season with, so the next season opens from it
-- instead of from the tier's opening number. Saved once the season is over,
-- on the season's own awards row. Until a season has one, the tier number
-- opens the season exactly as it does today.

alter table public.season_awards add column if not exists closing_balance numeric;

grant update on public.season_awards to authenticated;

drop policy if exists "awards save closing own" on public.season_awards;
create policy "awards save closing own" on public.season_awards for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- an update may only carry the closing balance; the finish and the prize stay as they were saved
create or replace function public.awards_update_guard() returns trigger
  language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  if new.user_id <> old.user_id
     or new.league_id <> old.league_id
     or new.club_id <> old.club_id
     or new.season <> old.season
     or new.position <> old.position
     or new.prize <> old.prize
     or new.awards <> old.awards then
    raise exception 'Only the closing balance can change' using errcode = 'P0001';
  end if;
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists awards_update_guard_trg on public.season_awards;
create trigger awards_update_guard_trg before update on public.season_awards
  for each row execute function public.awards_update_guard();
