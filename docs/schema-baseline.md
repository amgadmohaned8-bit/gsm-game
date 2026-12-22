# Rebuilding the database

The numbered migrations in `supabase/` are the history of the live project, but they are not the
whole of it. `047`, `048`, `049` and `050` were applied by hand in the Supabase SQL editor and were
never committed, so the repo goes from `046_training_guard.sql` straight to
`051_bundesliga_prize_scale.sql`. Running what is here in order on an empty project does not give
you the schema the game actually runs on.

`supabase/schema-baseline.sql` covers that gap. It is the whole `public` schema of the live project
as it stood on 2026-12-22: 66 tables and their 590 columns, 235 constraints, the 47 indexes that do
not back a constraint, 115 functions, 20 triggers, row level security on 65 tables with 141
policies, and the `manager_directory` view.

## Using it

On an empty Supabase project, run `supabase/schema-baseline.sql` once in the SQL editor and stop
there. Do not run it on top of the numbered migrations: it creates the same objects and will fail at
the first duplicate.

The numbered migrations stay as the history of the existing project. A new change is still written
as the next migration number, and the baseline is re-captured when the schema has moved on.

## What it is and is not

- It is generated, not written. Nobody edits it by hand, and a change made only in this file is a
  change that disappears the next time it is captured.
- It was read from the live project's catalogs (`information_schema`, `pg_catalog`) with `SELECT`
  only, through the Supabase management API. No DDL was run against the live project to produce it,
  and it is not a substitute for a migration: it records where the schema is, not why.
- It does not carry the schema grants Supabase gives a new project (`anon`, `authenticated`,
  `service_role` on `public`), nor the `auth`, `storage` and `realtime` schemas, because a new
  project arrives with them.
- The extensions it creates (`pgcrypto`, `pg_net`, `pg_cron`, `pg_stat_statements`, `uuid-ossp`,
  `supabase_vault`) are the ones the live project has. On Supabase they are available by default;
  `pg_cron` and `pg_net` are not available on a plain Postgres server.
- It is a snapshot of 2026-12-22. If the live schema has moved on since, it is out of date in
  exactly the way a stale migration is.

## Capturing it again

Read the catalogs of the live project and write the same sections in the same order: extensions,
tables, keys and checks, indexes, functions, triggers, row level security, policies, views, foreign
keys last. `pg_get_functiondef`, `pg_get_constraintdef`, `pg_get_triggerdef` and `pg_indexes` give
back the exact text; the table definitions are rebuilt from `information_schema.columns`.

Do not capture it from a project whose schema you have not looked at first. The point of the file is
that it matches what the game is running on, and that is only true if someone checked.
