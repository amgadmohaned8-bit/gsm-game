-- 073: every path agrees that the window is open.
--
-- 028 made the window open on every matchday (window_open() returns true), and the transfer
-- screen follows it. Two functions were left behind on the old rule: send_room_offer and
-- room_record_deal still call _window_open(), which kept the "matchday 1-10 and 20-26" test.
-- So at matchday 12 in a shared league the screen said the window was open, a signing from a
-- computer club went through, and "Make offer" was refused with WINDOW_CLOSED.
--
-- _window_open is now the same answer as window_open. It is kept as a function because the
-- signing and selling checks call it, and its signature is unchanged.
--
-- Safe to run again. Rollback: re-run the body from the old definition in
-- supabase/schema-baseline.sql (_window_open).

create or replace function public._window_open(p_user uuid, p_league text, p_season text)
returns boolean language sql stable security definer set search_path = public as $$
  -- the window is open all season (supabase/028_window_always_open.sql); one place decides it
  select public.window_open(1)
$$;
revoke execute on function public._window_open(uuid, text, text) from public, anon, authenticated;
