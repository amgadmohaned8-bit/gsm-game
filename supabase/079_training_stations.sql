-- The training ground has four stations. The page has always known that; the database did not.
--
-- Until now the only bounds on a new session were: a gain between 0 and 2, and forty rows a minute
-- (supabase/046_training_guard.sql). 015 had already removed the old one-row-per-player-per-matchday
-- rule. So a manager who posted straight to the table, with his own login, could start forty
-- eight-hour sessions in one minute for forty different players - the page says four, the database
-- said forty. The backdating branch made it worse: a row written with a negative matchday had its
-- created_at pushed eight hours into the past, so it counted as finished at once. That branch was
-- for a friendly's practice gain, and no row has used it since 29 November.
--
-- What this enforces, on every insert into training_sessions:
--   * a session may not be backdated: a manager's own row always starts now
--   * at most four sessions unfinished at once (unfinished = started under eight hours ago)
--   * a player who already has an unfinished session cannot start a second one
--   * the gain stays between 0 and 2, and forty rows a minute stays: unchanged from 046
-- The count runs under a per-manager advisory lock, so two requests in the same instant cannot both
-- see three stations free.
--
-- What it does not touch: the server (service role, auth.uid() null) still writes what the game
-- owes a manager, and no existing row is changed. Undo: re-run the function body from 046.
create or replace function public.training_guard() returns trigger language plpgsql as $function$
declare
  v_running int;
  v_same int;
begin
  -- the server is not a manager: it may still write the gains the game owes him
  if auth.uid() is null then return new; end if;

  -- a session starts now, whoever asks: no backdating a finished session into existence
  if new.matchday < 0 then
    raise exception 'A session cannot be backdated' using errcode = 'P0001';
  end if;

  if new.gain < 0 or new.gain > 2 then
    raise exception 'Impossible training gain' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('training:' || new.user_id::text));

  select count(*) into v_running
    from public.training_sessions
   where user_id = new.user_id and matchday >= 0 and created_at > now() - interval '8 hours';
  if v_running >= 4 then
    raise exception 'All four stations are busy' using errcode = 'P0001';
  end if;

  select count(*) into v_same
    from public.training_sessions
   where user_id = new.user_id and player_id = new.player_id
     and matchday >= 0 and created_at > now() - interval '8 hours';
  if v_same > 0 then
    raise exception 'That player is already training' using errcode = 'P0001';
  end if;

  if (select count(*) from public.training_sessions where user_id = new.user_id and created_at > now() - interval '1 minute') >= 40 then
    raise exception 'Too many requests, wait a moment' using errcode = 'P0001';
  end if;

  new.created_at := now();
  return new;
end $function$;

drop trigger if exists training_guard_trg on public.training_sessions;
create trigger training_guard_trg
  before insert on public.training_sessions
  for each row execute function public.training_guard();
