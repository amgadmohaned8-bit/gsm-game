-- Phase 4: the cartoon step, and the two caps that keep it inside the free allowance.
--
-- avatar_generation_runs is the ledger. A row is written before the model is called and corrected
-- afterwards, so a crash, a retry loop or two requests at once still cannot spend past the daily
-- cap. One row is one picture.
--
-- avatar_provider holds the Workers AI credentials for the case where they are not in the server's
-- environment. RLS is on with no policies at all, so only the service role can read it: the app's
-- server routes, never a browser, never a signed-in manager.

create table if not exists public.avatar_generation_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  neurons numeric not null default 0,
  outcome text not null default 'pending'
);

create index if not exists avatar_generation_runs_created_at_idx
  on public.avatar_generation_runs (created_at desc);

alter table public.avatar_generation_runs enable row level security;

create table if not exists public.avatar_provider (
  id smallint primary key default 1,
  account_id text not null,
  token text not null,
  updated_at timestamptz not null default now(),
  constraint avatar_provider_single_row check (id = 1)
);

alter table public.avatar_provider enable row level security;

comment on table public.avatar_generation_runs is 'One row per Workers AI call: the ledger behind the 40-a-day and 9000-neuron caps.';
comment on table public.avatar_provider is 'Workers AI credentials used only when the server environment has none. Service role only.';
