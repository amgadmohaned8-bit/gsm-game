-- Run once in the Supabase SQL editor (after 045).
--
-- The training guard. This function and its trigger were written by hand straight into the
-- live project and never lived in the repo, which is how a wrong bound in it spent a day
-- rejecting young players without anyone being able to find it.
--
-- What it does:
--   * a friendly's small practice gain is written with a negative matchday; that is not a
--     session the manager started, so it is backdated eight hours and counts at once
--   * a session gain outside the range the game can produce is refused
--   * one account cannot write more than 40 rows in a minute
--
-- Why the bound is 2 and not 1: the app does not send a bare session gain, it sends
-- sessionGain(age) times the coach boost. sessionGain is 1.00 for a player of 19 or under,
-- and the boost is 1 + 0.02 per level above 1, capped at coach level 40, so the largest gain
-- the game can legitimately send is 1.00 * 1.78 = 1.78. A bound of 1 rejected every session
-- for a player of 19 or under on any account at coach level 2 or higher, while a coach level 1
-- account (boost exactly 1.00) sailed through - which is why it looked like an age bug on one
-- account and not on another.
create or replace function public.training_guard() returns trigger language plpgsql as $function$
begin
  if auth.uid() is null then return new; end if;
  -- the small practice gain of a friendly (negative matchday) is not a session: it is done at once
  new.created_at := case when new.matchday < 0 then now() - interval '8 hours' else now() end;
  if new.gain < 0 or new.gain > 2 then
    raise exception 'Impossible training gain' using errcode = 'P0001';
  end if;
  if (select count(*) from public.training_sessions where user_id = new.user_id and created_at > now() - interval '1 minute') >= 40 then
    raise exception 'Too many requests, wait a moment' using errcode = 'P0001';
  end if;
  return new;
end $function$;

drop trigger if exists training_guard_trg on public.training_sessions;
create trigger training_guard_trg
  before insert on public.training_sessions
  for each row execute function public.training_guard();

-- the guard counts a user's rows from the last minute on every insert, so it needs an index
-- on exactly that pair or it scans the table a little further every matchday
create index if not exists training_sessions_user_created_idx
  on public.training_sessions (user_id, created_at);
