-- A friendly keeps its events (scorers and the two elevens), so the round can show who played.
alter table public.friendlies add column if not exists events jsonb;
