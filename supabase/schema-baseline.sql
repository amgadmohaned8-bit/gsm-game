-- GSM live schema baseline
--
-- Generated from the live Supabase project sjalvvowzcokiyozcwrc on 2026-12-22 by reading the
-- Postgres catalogs through the Supabase management API (SELECT only; no DDL was run).
-- It captures the public schema as it actually is: tables, constraints, indexes, functions,
-- triggers, RLS and policies, and the one view.
--
-- Why it exists: supabase/047 through 050 were applied by hand to the live project and were
-- never committed, so the numbered migrations in this repo cannot rebuild the schema on their
-- own. This file is the reproducible baseline for a fresh project; the numbered migrations stay
-- as the history of the existing one. Run this file alone on an empty project, not on top of
-- the migration chain.
--
-- Not included, because a new Supabase project provides them itself: schema grants to anon,
-- authenticated and service_role, and the auth/storage/realtime schemas.
--
-- Regenerate: see docs/schema-baseline.md.

set check_function_bodies = false;

begin;

-- Extensions
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;

-- Tables
create table public.achievements_unlocked (
  user_id uuid not null,
  id text not null,
  unlocked_at timestamptz default now() not null
);

create table public.admins (
  user_id uuid not null,
  note text,
  created_at timestamptz default now() not null
);

create table public.analyst_reports (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  club_id text not null,
  season text not null,
  matchday integer not null,
  opponent text not null,
  fee numeric default 5 not null,
  created_at timestamptz default now() not null
);

create table public.availability_clears (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  season text not null,
  player_id text not null,
  from_matchday integer default 1 not null,
  to_matchday integer default 38 not null,
  cleared_by text default ''::text not null,
  reason text default ''::text not null,
  created_at timestamptz default now() not null
);

create table public.bank_events (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  league_id text not null,
  loan_id uuid,
  club_id text,
  kind text not null,
  amount numeric(10,2) default 0 not null,
  debt numeric(10,2) default 0 not null,
  points integer default 0 not null,
  score_delta integer default 0 not null,
  stage integer,
  note text,
  season text,
  matchday integer,
  game_day integer,
  key text,
  created_at timestamptz default now() not null
);

create table public.bank_loans (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  league_id text not null,
  club_id text,
  request_id uuid not null,
  principal numeric(10,2) not null,
  rate numeric(5,4) not null,
  interest numeric(10,2) not null,
  fees numeric(10,2) default 0 not null,
  penalties numeric(10,2) default 0 not null,
  paid numeric(10,2) default 0 not null,
  status text default 'active'::text not null,
  taken_day integer not null,
  taken_season text not null,
  taken_matchday integer,
  due_day integer not null,
  stage integer default 0 not null,
  reschedules integer default 0 not null,
  closed_day integer,
  created_at timestamptz default now() not null,
  fixed_term boolean
);

create table public.bank_profile (
  user_id uuid not null,
  league_id text not null,
  score integer default 600 not null,
  updated_at timestamptz default now() not null
);

create table public.caf_competitions (
  id uuid default gen_random_uuid() not null,
  room_id uuid not null,
  comp_id text not null,
  season text not null,
  league_id text not null,
  status text default 'open'::text not null,
  seeded_at timestamptz,
  finished_at timestamptz,
  winner_club text,
  created_at timestamptz default now() not null
);

create table public.caf_entrants (
  id uuid default gen_random_uuid() not null,
  room_id uuid not null,
  comp_id text not null,
  season text not null,
  club_id text not null,
  manager_id uuid,
  seed integer not null,
  source text not null,
  created_at timestamptz default now() not null
);

create table public.caf_ties (
  id uuid default gen_random_uuid() not null,
  room_id uuid not null,
  comp_id text not null,
  season text not null,
  round_no integer not null,
  slot integer not null,
  home_club text not null,
  away_club text not null,
  kickoff_at timestamptz,
  status text default 'scheduled'::text not null,
  home_score integer,
  away_score integer,
  pens_home integer,
  pens_away integer,
  winner text,
  events jsonb,
  played_at timestamptz,
  created_at timestamptz default now() not null
);

create table public.club_wallets (
  user_id uuid not null,
  league_id text not null,
  balance numeric(10,1) not null,
  stamp timestamptz default now() not null
);

create table public.continental_matches (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  comp_id text not null,
  season text not null,
  round_no integer not null,
  slot integer not null,
  group_no integer,
  home_club text not null,
  away_club text not null,
  home_score integer,
  away_score integer,
  pens_home integer,
  pens_away integer,
  winner text,
  status text default 'scheduled'::text not null,
  played_at timestamptz,
  created_at timestamptz default now() not null,
  room_id uuid
);

create table public.continental_seasons (
  user_id uuid not null,
  comp_id text not null,
  season text not null,
  club_id text not null,
  egypt text[] not null,
  source text default 'standalone'::text not null,
  created_at timestamptz default now() not null,
  room_id uuid
);

create table public.contract_renewals (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  club_id text not null,
  player_id text not null,
  season text not null,
  end_year integer not null,
  wage numeric(6,2) not null,
  fee numeric(6,2) default 0 not null,
  created_at timestamptz default now() not null
);

create table public.credit_scores (
  user_id uuid not null,
  score integer default 600 not null,
  updated_at timestamptz default now() not null
);

create table public.cup_matches (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  round_no integer not null,
  slot integer not null,
  home_club text not null,
  away_club text not null,
  home_score integer,
  away_score integer,
  pens_home integer,
  pens_away integer,
  winner text,
  status text default 'scheduled'::text not null,
  kickoff_at timestamptz not null,
  played_at timestamptz,
  created_at timestamptz default now() not null,
  league_id text default 'premier-league'::text not null
);

create table public.cup_result_pins (
  match_id uuid not null,
  home_score integer not null,
  away_score integer not null,
  pens_home integer,
  pens_away integer,
  winner text not null,
  note text,
  created_at timestamptz default now() not null
);

create table public.cup_tie_events (
  room_key text not null,
  season text not null,
  league_id text not null,
  round_no integer not null,
  slot integer,
  home_club text not null,
  away_club text not null,
  home_score integer not null,
  away_score integer not null,
  pens_home integer,
  pens_away integer,
  winner text not null,
  events jsonb not null,
  home_xi jsonb,
  away_xi jsonb,
  played_at timestamptz default now() not null,
  created_at timestamptz default now() not null
);

create table public.device_push_tokens (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  token text not null,
  platform text default 'android'::text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table public.euro_matches (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  comp_id text not null,
  season text not null,
  round_no integer not null,
  slot integer not null,
  home_club text not null,
  away_club text not null,
  home_score integer,
  away_score integer,
  pens_home integer,
  pens_away integer,
  winner text,
  status text default 'scheduled'::text not null,
  played_at timestamptz,
  created_at timestamptz default now() not null
);

create table public.euro_seasons (
  user_id uuid not null,
  comp_id text not null,
  season text not null,
  club_id text not null,
  english text[] not null,
  source text default 'league'::text not null,
  created_at timestamptz default now() not null
);

create table public.friendlies (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  after_matchday integer not null,
  home_club text not null,
  away_club text not null,
  home_score integer not null,
  away_score integer not null,
  income numeric(6,2) default 0 not null,
  created_at timestamptz default now() not null,
  league_id text default 'premier-league'::text not null,
  opp_manager text,
  events jsonb
);

create table public.friendly_notices (
  id uuid default gen_random_uuid() not null,
  to_user uuid not null,
  from_user uuid not null,
  from_name text,
  season text not null,
  home_club text not null,
  away_club text not null,
  home_score integer not null,
  away_score integer not null,
  seen boolean default false not null,
  created_at timestamptz default now() not null,
  kind text default 'friendly'::text not null,
  matchday integer
);

create table public.friendships (
  id uuid default gen_random_uuid() not null,
  requester uuid not null,
  addressee uuid not null,
  status text default 'pending'::text not null,
  created_at timestamptz default now() not null
);

create table public.halftime_used (
  user_id uuid not null,
  match_id uuid not null,
  used_at timestamptz default now() not null
);

create table public.league_matches (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  league_id text default 'premier-league'::text not null,
  season text default '2026-2027'::text not null,
  matchday integer not null,
  home_club text not null,
  away_club text not null,
  home_score integer,
  away_score integer,
  status text default 'scheduled'::text not null,
  played_at timestamptz,
  created_at timestamptz default now() not null,
  kickoff_at timestamptz,
  events jsonb
);

create table public.loan_penalties (
  id uuid default gen_random_uuid() not null,
  loan_id uuid not null,
  user_id uuid not null,
  stage integer not null,
  kind text not null,
  amount numeric default 0 not null,
  points_deducted integer default 0 not null,
  game_day integer not null,
  created_at timestamptz default now() not null
);

create table public.loan_reschedules (
  id uuid default gen_random_uuid() not null,
  loan_id uuid not null,
  user_id uuid not null,
  old_due_day integer not null,
  new_due_day integer not null,
  extend_days integer not null,
  fee numeric not null,
  game_day integer not null,
  created_at timestamptz default now() not null
);

create table public.loan_transactions (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  loan_id uuid,
  kind text not null,
  amount numeric not null,
  cash_delta numeric default 0 not null,
  cash_applied boolean default false not null,
  game_day integer not null,
  season text,
  idempotency_key text not null,
  created_at timestamptz default now() not null
);

create table public.loans (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  club_id text,
  season text not null,
  principal numeric not null,
  interest_rate numeric not null,
  interest_amount numeric not null,
  fines_amount numeric default 0 not null,
  reschedule_fees numeric default 0 not null,
  paid_amount numeric default 0 not null,
  start_game_day integer not null,
  due_game_day integer not null,
  penalty_stage integer default 0 not null,
  status text default 'active'::text not null,
  created_at timestamptz default now() not null,
  paid_at timestamptz
);

create table public.manager_careers (
  user_id uuid not null,
  league_id text not null,
  club_id text not null,
  room_id uuid,
  appointed_at timestamptz default now() not null
);

create table public.manager_contracts (
  user_id uuid not null,
  manager_name text not null,
  avatar text default '👔'::text not null,
  experience text default 'C'::text not null,
  signature_data text,
  signed_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  selected_league text,
  selected_club text,
  club_appointed_at timestamptz,
  room_id uuid
);

/* manager_directory is a view over manager_contracts, defined with the other views at the end of
   this file. A bare table of the same name was listed here as well; both cannot exist in one
   schema, and the view is the live object (supabase/074_manager_directory_security.sql reads it
   through the caller's rights), so that duplicate entry is gone. */

create table public.manager_listings (
  id uuid default gen_random_uuid() not null,
  room_id uuid not null,
  seller_id uuid not null,
  seller_club text not null,
  player_id text not null,
  asking numeric(8,1) not null,
  status text default 'open'::text not null,
  created_at timestamptz default now() not null
);

create table public.manager_offers (
  id uuid default gen_random_uuid() not null,
  room_id uuid not null,
  buyer_id uuid not null,
  buyer_club text not null,
  seller_id uuid not null,
  seller_club text not null,
  player_id text not null,
  amount numeric(8,1) not null,
  counter numeric(8,1),
  status text default 'open'::text not null,
  season text default ''::text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  buyer_balance numeric
);

create table public.manager_prefs (
  user_id uuid not null,
  k text not null,
  v text not null,
  ts bigint default 0 not null
);

create table public.manager_trophies (
  id uuid default gen_random_uuid() not null,
  manager_id uuid not null,
  trophy_type text not null,
  season integer not null,
  club_id text not null,
  club_name text not null,
  competition_id text,
  awarded_at timestamptz default now() not null
);

create table public.match_lineups (
  user_id uuid not null,
  season text not null,
  matchday integer not null,
  club_id text not null,
  starters text[] not null
);

create table public.player_base_club (
  player_id text not null,
  club_id text not null
);

create table public.player_base_owner (
  player_id text not null,
  club_id text not null,
  pos text not null
);

create table public.president_actions (
  id uuid default gen_random_uuid() not null,
  president_id uuid not null,
  room_id uuid not null,
  season text not null,
  matchday integer,
  act text not null,
  club_id text,
  amount numeric(14,2) default 0 not null,
  debt numeric(14,2) default 0 not null,
  points integer default 0 not null,
  matches integer,
  player_id text,
  reason text default ''::text not null,
  created_at timestamptz default now() not null,
  rate numeric(5,2) default 0 not null
);

create table public.president_notices (
  id uuid default gen_random_uuid() not null,
  to_user uuid not null,
  room_id uuid not null,
  action_id uuid,
  kind text not null,
  club_id text,
  title text not null,
  body text default ''::text not null,
  season text,
  matchday integer,
  seen boolean default false not null,
  created_at timestamptz default now() not null
);

create table public.president_rooms (
  president_id uuid not null,
  room_id uuid not null,
  joined_at timestamptz default now() not null
);

create table public.presidents (
  user_id uuid not null,
  display_name text default 'رئيس الاتحاد'::text not null,
  created_at timestamptz default now() not null
);

create table public.press_quotes (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  room_id uuid,
  manager_name text,
  club_id text not null,
  opponent_id text not null,
  season text not null,
  kind text default 'league'::text not null,
  matchday integer not null,
  quotes jsonb not null,
  created_at timestamptz default now() not null
);

create table public.push_tokens (
  token text not null,
  user_id uuid not null,
  platform text default 'android'::text not null,
  updated_at timestamptz default now() not null
);

create table public.room_fixtures (
  room_id uuid not null,
  season text not null,
  matchday integer not null,
  home_club text not null,
  away_club text not null,
  kickoff_at timestamptz not null
);

create table public.room_members (
  room_id uuid not null,
  user_id uuid not null,
  club_id text not null,
  joined_at timestamptz default now() not null,
  strength numeric default 0 not null
);

create table public.room_player_owner (
  room_id uuid not null,
  player_id text not null,
  club_id text not null,
  user_id uuid,
  updated_at timestamptz default now() not null
);

create table public.room_results (
  room_id uuid not null,
  season text not null,
  matchday integer not null,
  home_club text not null,
  away_club text not null,
  home_score integer not null,
  away_score integer not null,
  created_at timestamptz default now() not null,
  events jsonb
);

create table public.room_squad_values (
  room_id uuid not null,
  club_id text not null,
  user_id uuid not null,
  players integer not null,
  value numeric not null,
  updated_at timestamptz default now() not null
);

create table public.room_transfers (
  id uuid default gen_random_uuid() not null,
  seq bigint generated always as identity not null,
  room_id uuid not null,
  season text not null,
  matchday integer default 0 not null,
  player_id text not null,
  from_club text not null,
  to_club text not null,
  seller_id uuid,
  buyer_id uuid,
  fee numeric(8,1) not null,
  kind text not null,
  prev_id uuid,
  created_at timestamptz default clock_timestamp() not null
);

create table public.rooms (
  id uuid default gen_random_uuid() not null,
  code text not null,
  owner_id uuid not null,
  league_id text not null,
  season text not null,
  created_at timestamptz default now() not null
);

create table public.round_tifos (
  id uuid default gen_random_uuid() not null,
  owner_user_id uuid,
  room_id uuid,
  league_id text not null,
  season text not null,
  matchday integer not null,
  club_id text not null,
  section text not null,
  object_path text not null,
  tifo_version uuid,
  has_tifo boolean default false not null,
  captured_by uuid,
  created_at timestamptz default now() not null
);

create table public.season_awards (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  league_id text not null,
  club_id text not null,
  season text not null,
  "position" integer not null,
  prize numeric default 0 not null,
  awards jsonb default '{}'::jsonb not null,
  created_at timestamptz default now() not null,
  closing_balance numeric
);

create table public.season_prizes (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  league_id text not null,
  club_id text not null,
  competition text not null,
  "position" integer,
  amount bigint not null,
  created_at timestamptz default now() not null
);

create table public.season_turns (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  league_id text not null,
  from_season text not null,
  to_season text not null,
  room_id uuid,
  created_at timestamptz default now() not null
);

create table public.social_comments (
  id uuid default gen_random_uuid() not null,
  post_id uuid not null,
  user_id uuid not null,
  author_name text,
  parent_id uuid,
  reply_to text,
  body text not null,
  created_at timestamptz default now() not null
);

create table public.social_likes (
  post_id uuid not null,
  user_id uuid not null,
  created_at timestamptz default now() not null
);

create table public.social_posts (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  kind text not null,
  caption text default ''::text not null,
  image_url text,
  bg text,
  club_id text,
  author_name text,
  created_at timestamptz default now() not null
);

create table public.social_reactions (
  id uuid default gen_random_uuid() not null,
  post_key text not null,
  user_id uuid default auth.uid() not null,
  kind text not null,
  body text,
  parent_id uuid,
  reply_to text,
  author_name text,
  created_at timestamptz default now() not null
);

create table public.stadium_tifos (
  id uuid default gen_random_uuid() not null,
  owner_user_id uuid,
  room_id uuid,
  league_id text not null,
  club_id text not null,
  section text not null,
  object_path text not null,
  artwork_hash text not null,
  version uuid default gen_random_uuid() not null,
  updated_by uuid,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  style text default 'cloth'::text not null
);

create table public.training_sessions (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  matchday integer not null,
  player_id text not null,
  gain numeric(4,2) default 0 not null,
  created_at timestamptz default now() not null,
  league_id text
);

create table public.transfer_listings (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  player_id text not null,
  asking numeric(8,1) not null,
  listed_matchday integer default 0 not null,
  status text default 'open'::text not null,
  created_at timestamptz default now() not null,
  league_id text,
  buy_now_price numeric(8,1)
);

create table public.transfers (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  season text not null,
  player_id text not null,
  from_club text not null,
  to_club text not null,
  fee numeric(8,1) not null,
  kind text not null,
  matchday integer default 0 not null,
  created_at timestamptz default now() not null,
  league_id text
);

create table public.trophies (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  kind text not null,
  season text not null,
  club_id text,
  league_id text default 'premier-league'::text not null,
  created_at timestamptz default now() not null
);

-- Keys, uniques and checks
alter table public.achievements_unlocked add constraint achievements_unlocked_pkey PRIMARY KEY (user_id, id);
alter table public.admins add constraint admins_pkey PRIMARY KEY (user_id);
alter table public.analyst_reports add constraint analyst_reports_pkey PRIMARY KEY (id);
alter table public.analyst_reports add constraint analyst_reports_user_id_club_id_season_matchday_key UNIQUE (user_id, club_id, season, matchday);
alter table public.availability_clears add constraint availability_clears_to_matchday_check CHECK (((to_matchday >= 1) AND (to_matchday <= 38)));
alter table public.availability_clears add constraint availability_clears_from_matchday_check CHECK (((from_matchday >= 1) AND (from_matchday <= 38)));
alter table public.availability_clears add constraint availability_clears_pkey PRIMARY KEY (id);
alter table public.bank_events add constraint bank_events_pkey PRIMARY KEY (id);
alter table public.bank_events add constraint bank_events_loan_id_key_key UNIQUE (loan_id, key);
alter table public.bank_loans add constraint bank_loans_principal_check CHECK ((principal > (0)::numeric));
alter table public.bank_loans add constraint bank_loans_status_check CHECK ((status = ANY (ARRAY['active'::text, 'repaid'::text])));
alter table public.bank_loans add constraint bank_loans_pkey PRIMARY KEY (id);
alter table public.bank_loans add constraint bank_loans_user_id_request_id_key UNIQUE (user_id, request_id);
alter table public.bank_profile add constraint bank_profile_score_check CHECK (((score >= 0) AND (score <= 1000)));
alter table public.bank_profile add constraint bank_profile_pkey PRIMARY KEY (user_id, league_id);
alter table public.caf_competitions add constraint caf_competitions_pkey PRIMARY KEY (id);
alter table public.caf_competitions add constraint caf_competitions_room_id_comp_id_season_key UNIQUE (room_id, comp_id, season);
alter table public.caf_entrants add constraint caf_entrants_pkey PRIMARY KEY (id);
alter table public.caf_entrants add constraint caf_entrants_room_id_comp_id_season_club_id_key UNIQUE (room_id, comp_id, season, club_id);
alter table public.caf_ties add constraint caf_ties_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text])));
alter table public.caf_ties add constraint caf_ties_pkey PRIMARY KEY (id);
alter table public.caf_ties add constraint caf_ties_room_id_comp_id_season_round_no_slot_key UNIQUE (room_id, comp_id, season, round_no, slot);
alter table public.club_wallets add constraint club_wallets_pkey PRIMARY KEY (user_id, league_id);
alter table public.continental_matches add constraint continental_matches_round_no_check CHECK (((round_no >= 0) AND (round_no <= 8)));
alter table public.continental_matches add constraint continental_matches_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text])));
alter table public.continental_matches add constraint continental_matches_pkey PRIMARY KEY (id);
alter table public.continental_matches add constraint continental_matches_user_id_comp_id_season_round_no_slot_key UNIQUE (user_id, comp_id, season, round_no, slot);
alter table public.continental_seasons add constraint continental_seasons_source_check CHECK ((source = ANY (ARRAY['standalone'::text, 'league'::text, 'room'::text])));
alter table public.continental_seasons add constraint continental_seasons_pkey PRIMARY KEY (user_id, comp_id, season);
alter table public.contract_renewals add constraint contract_renewals_pkey PRIMARY KEY (id);
alter table public.credit_scores add constraint credit_scores_score_check CHECK (((score >= 0) AND (score <= 1000)));
alter table public.credit_scores add constraint credit_scores_pkey PRIMARY KEY (user_id);
alter table public.cup_matches add constraint cup_matches_round_no_check CHECK (((round_no >= 0) AND (round_no <= 4)));
alter table public.cup_matches add constraint cup_matches_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text])));
alter table public.cup_matches add constraint cup_matches_pkey PRIMARY KEY (id);
alter table public.cup_matches add constraint cup_matches_user_league_season_round_slot_key UNIQUE (user_id, league_id, season, round_no, slot);
alter table public.cup_result_pins add constraint cup_result_pins_home_score_check CHECK (((home_score >= 0) AND (home_score <= 20)));
alter table public.cup_result_pins add constraint cup_result_pins_away_score_check CHECK (((away_score >= 0) AND (away_score <= 20)));
alter table public.cup_result_pins add constraint cup_result_pins_pkey PRIMARY KEY (match_id);
alter table public.cup_tie_events add constraint cup_tie_events_pkey PRIMARY KEY (room_key, season, league_id, round_no, home_club, away_club);
alter table public.device_push_tokens add constraint device_push_tokens_pkey PRIMARY KEY (id);
alter table public.device_push_tokens add constraint device_push_tokens_user_id_token_key UNIQUE (user_id, token);
alter table public.euro_matches add constraint euro_matches_round_no_check CHECK (((round_no >= 0) AND (round_no <= 16)));
alter table public.euro_matches add constraint euro_matches_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text])));
alter table public.euro_matches add constraint euro_matches_comp_id_check CHECK ((comp_id = ANY (ARRAY['ucl'::text, 'uel'::text])));
alter table public.euro_matches add constraint euro_matches_pkey PRIMARY KEY (id);
alter table public.euro_matches add constraint euro_matches_user_id_comp_id_season_round_no_slot_key UNIQUE (user_id, comp_id, season, round_no, slot);
alter table public.euro_seasons add constraint euro_seasons_comp_id_check CHECK ((comp_id = ANY (ARRAY['ucl'::text, 'uel'::text])));
alter table public.euro_seasons add constraint euro_seasons_pkey PRIMARY KEY (user_id, comp_id, season);
alter table public.friendlies add constraint friendlies_pkey PRIMARY KEY (id);
alter table public.friendly_notices add constraint friendly_notices_pkey PRIMARY KEY (id);
alter table public.friendships add constraint friendships_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text])));
alter table public.friendships add constraint friendships_check CHECK ((requester <> addressee));
alter table public.friendships add constraint friendships_pkey PRIMARY KEY (id);
alter table public.halftime_used add constraint halftime_used_pkey PRIMARY KEY (user_id, match_id);
alter table public.league_matches add constraint different_clubs CHECK ((home_club <> away_club));
alter table public.league_matches add constraint league_matches_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text])));
alter table public.league_matches add constraint valid_scores CHECK ((((home_score IS NULL) AND (away_score IS NULL)) OR ((home_score >= 0) AND (away_score >= 0))));
alter table public.league_matches add constraint league_matches_matchday_check CHECK (((matchday >= 1) AND (matchday <= 38)));
alter table public.league_matches add constraint league_matches_pkey PRIMARY KEY (id);
alter table public.league_matches add constraint unique_league_fixture UNIQUE (user_id, league_id, season, matchday, home_club, away_club);
alter table public.loan_penalties add constraint loan_penalties_stage_check CHECK (((stage >= 1) AND (stage <= 5)));
alter table public.loan_penalties add constraint loan_penalties_pkey PRIMARY KEY (id);
alter table public.loan_penalties add constraint loan_penalties_loan_id_stage_key UNIQUE (loan_id, stage);
alter table public.loan_reschedules add constraint loan_reschedules_pkey PRIMARY KEY (id);
alter table public.loan_transactions add constraint loan_transactions_kind_check CHECK ((kind = ANY (ARRAY['disburse'::text, 'repay'::text, 'reschedule_fee'::text, 'fine'::text])));
alter table public.loan_transactions add constraint loan_transactions_pkey PRIMARY KEY (id);
alter table public.loan_transactions add constraint loan_transactions_user_id_idempotency_key_key UNIQUE (user_id, idempotency_key);
alter table public.loans add constraint loans_penalty_stage_check CHECK (((penalty_stage >= 0) AND (penalty_stage <= 5)));
alter table public.loans add constraint loans_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paid'::text])));
alter table public.loans add constraint loans_principal_check CHECK ((principal > (0)::numeric));
alter table public.loans add constraint loans_pkey PRIMARY KEY (id);
alter table public.manager_careers add constraint manager_careers_pkey PRIMARY KEY (user_id, league_id);
alter table public.manager_contracts add constraint manager_contracts_pkey PRIMARY KEY (user_id);
alter table public.manager_listings add constraint manager_listings_status_check CHECK ((status = ANY (ARRAY['open'::text, 'sold'::text, 'withdrawn'::text])));
alter table public.manager_listings add constraint manager_listings_asking_check CHECK ((asking > (0)::numeric));
alter table public.manager_listings add constraint manager_listings_pkey PRIMARY KEY (id);
alter table public.manager_offers add constraint manager_offers_amount_check CHECK ((amount > (0)::numeric));
alter table public.manager_offers add constraint manager_offers_counter_check CHECK (((counter IS NULL) OR (counter > (0)::numeric)));
alter table public.manager_offers add constraint manager_offers_status_check CHECK ((status = ANY (ARRAY['open'::text, 'countered'::text, 'accepted'::text, 'rejected'::text, 'withdrawn'::text])));
alter table public.manager_offers add constraint manager_offers_pkey PRIMARY KEY (id);
alter table public.manager_prefs add constraint manager_prefs_pkey PRIMARY KEY (user_id, k);
alter table public.manager_trophies add constraint manager_trophies_trophy_type_check CHECK ((trophy_type ~ '^[a-z0-9_]+$'::text));
alter table public.manager_trophies add constraint manager_trophies_season_check CHECK (((season >= 1900) AND (season <= 3000)));
alter table public.manager_trophies add constraint manager_trophies_pkey PRIMARY KEY (id);
alter table public.manager_trophies add constraint manager_trophies_manager_id_trophy_type_season_club_id_key UNIQUE (manager_id, trophy_type, season, club_id);
alter table public.match_lineups add constraint match_lineups_pkey PRIMARY KEY (user_id, season, matchday);
alter table public.player_base_club add constraint player_base_club_pkey PRIMARY KEY (player_id);
alter table public.player_base_owner add constraint player_base_owner_pos_check CHECK ((pos = ANY (ARRAY['GK'::text, 'DF'::text, 'MF'::text, 'FW'::text])));
alter table public.player_base_owner add constraint player_base_owner_pkey PRIMARY KEY (player_id);
alter table public.president_actions add constraint president_actions_act_check CHECK ((act = ANY (ARRAY['fine'::text, 'award'::text, 'raise'::text, 'lower'::text, 'payout'::text, 'points'::text, 'suspend'::text, 'lift'::text, 'ruling'::text, 'register'::text, 'interest'::text])));
alter table public.president_actions add constraint president_actions_pkey PRIMARY KEY (id);
alter table public.president_notices add constraint president_notices_pkey PRIMARY KEY (id);
alter table public.president_rooms add constraint president_rooms_pkey PRIMARY KEY (president_id, room_id);
alter table public.presidents add constraint presidents_pkey PRIMARY KEY (user_id);
alter table public.press_quotes add constraint press_quotes_pkey PRIMARY KEY (id);
alter table public.press_quotes add constraint press_quotes_user_id_season_kind_matchday_key UNIQUE (user_id, season, kind, matchday);
alter table public.push_tokens add constraint push_tokens_pkey PRIMARY KEY (token);
alter table public.room_fixtures add constraint room_fixtures_pkey PRIMARY KEY (room_id, season, matchday, home_club);
alter table public.room_members add constraint room_members_pkey PRIMARY KEY (room_id, user_id);
alter table public.room_members add constraint room_members_room_id_club_id_key UNIQUE (room_id, club_id);
alter table public.room_player_owner add constraint room_player_owner_pkey PRIMARY KEY (room_id, player_id);
alter table public.room_results add constraint room_results_pkey PRIMARY KEY (room_id, season, matchday, home_club, away_club);
alter table public.room_squad_values add constraint room_squad_values_pkey PRIMARY KEY (room_id, club_id);
alter table public.room_transfers add constraint room_transfers_fee_check CHECK ((fee >= (0)::numeric));
alter table public.room_transfers add constraint room_transfers_kind_check CHECK ((kind = ANY (ARRAY['listing'::text, 'offer'::text, 'counter'::text, 'market'::text, 'club_buy'::text, 'club_sell'::text, 'abroad'::text, 'legacy'::text])));
alter table public.room_transfers add constraint room_transfers_pkey PRIMARY KEY (id);
alter table public.rooms add constraint rooms_pkey PRIMARY KEY (id);
alter table public.rooms add constraint rooms_code_key UNIQUE (code);
alter table public.round_tifos add constraint round_tifos_check CHECK (((owner_user_id IS NULL) <> (room_id IS NULL)));
alter table public.round_tifos add constraint round_tifos_section_check CHECK ((section = ANY (ARRAY['goal_end'::text, 'left_sideline'::text, 'right_sideline'::text])));
alter table public.round_tifos add constraint round_tifos_object_path_check CHECK ((object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}.webp$'::text));
alter table public.round_tifos add constraint round_tifos_matchday_check CHECK (((matchday >= 1) AND (matchday <= 99)));
alter table public.round_tifos add constraint round_tifos_pkey PRIMARY KEY (id);
alter table public.round_tifos add constraint round_tifos_object_path_key UNIQUE (object_path);
alter table public.season_awards add constraint season_awards_pkey PRIMARY KEY (id);
alter table public.season_awards add constraint season_awards_user_id_league_id_club_id_season_key UNIQUE (user_id, league_id, club_id, season);
alter table public.season_prizes add constraint season_prizes_competition_check CHECK ((competition = ANY (ARRAY['league'::text, 'cup'::text, 'caf'::text, 'supercup'::text])));
alter table public.season_prizes add constraint season_prizes_amount_check CHECK ((amount >= 0));
alter table public.season_prizes add constraint season_prizes_pkey PRIMARY KEY (id);
alter table public.season_prizes add constraint season_prizes_user_id_season_league_id_club_id_competition_key UNIQUE (user_id, season, league_id, club_id, competition);
alter table public.season_turns add constraint season_turns_pkey PRIMARY KEY (id);
alter table public.season_turns add constraint season_turns_user_id_league_id_to_season_key UNIQUE (user_id, league_id, to_season);
alter table public.social_comments add constraint social_comments_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 300)));
alter table public.social_comments add constraint social_comments_pkey PRIMARY KEY (id);
alter table public.social_likes add constraint social_likes_pkey PRIMARY KEY (post_id, user_id);
alter table public.social_posts add constraint social_posts_check CHECK (((char_length(caption) > 0) OR (image_url IS NOT NULL)));
alter table public.social_posts add constraint social_posts_kind_check CHECK ((kind = ANY (ARRAY['post'::text, 'story'::text])));
alter table public.social_posts add constraint social_posts_caption_check CHECK ((char_length(caption) <= 500));
alter table public.social_posts add constraint social_posts_pkey PRIMARY KEY (id);
alter table public.social_reactions add constraint social_reactions_check CHECK ((((kind = 'like'::text) AND (body IS NULL)) OR ((kind = 'comment'::text) AND (body IS NOT NULL))));
alter table public.social_reactions add constraint social_reactions_kind_check CHECK ((kind = ANY (ARRAY['like'::text, 'comment'::text])));
alter table public.social_reactions add constraint social_reactions_pkey PRIMARY KEY (id);
alter table public.stadium_tifos add constraint stadium_tifos_section_check CHECK ((section = ANY (ARRAY['goal_end'::text, 'left_sideline'::text, 'right_sideline'::text])));
alter table public.stadium_tifos add constraint stadium_tifos_style_check CHECK ((style = ANY (ARRAY['cloth'::text, 'cutout'::text])));
alter table public.stadium_tifos add constraint stadium_tifos_artwork_hash_check CHECK ((artwork_hash ~ '^[0-9a-f]{64}$'::text));
alter table public.stadium_tifos add constraint stadium_tifos_check CHECK (((owner_user_id IS NULL) <> (room_id IS NULL)));
alter table public.stadium_tifos add constraint stadium_tifos_object_path_check CHECK ((object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'::text));
alter table public.stadium_tifos add constraint stadium_tifos_pkey PRIMARY KEY (id);
alter table public.stadium_tifos add constraint stadium_tifos_object_path_key UNIQUE (object_path);
alter table public.training_sessions add constraint training_sessions_pkey PRIMARY KEY (id);
alter table public.transfer_listings add constraint transfer_listings_asking_check CHECK ((asking > (0)::numeric));
alter table public.transfer_listings add constraint transfer_listings_status_check CHECK ((status = ANY (ARRAY['open'::text, 'sold'::text, 'withdrawn'::text])));
alter table public.transfer_listings add constraint transfer_listings_check CHECK ((buy_now_price > asking));
alter table public.transfer_listings add constraint transfer_listings_pkey PRIMARY KEY (id);
alter table public.transfers add constraint transfers_fee_check CHECK ((fee >= (0)::numeric));
alter table public.transfers add constraint transfers_kind_check CHECK ((kind = ANY (ARRAY['buy'::text, 'sell'::text])));
alter table public.transfers add constraint transfers_pkey PRIMARY KEY (id);
alter table public.trophies add constraint trophies_pkey PRIMARY KEY (id);
alter table public.trophies add constraint trophies_user_kind_season_league_key UNIQUE (user_id, kind, season, league_id);

-- Indexes (the ones that do not back a constraint)
CREATE INDEX availability_clears_lookup ON public.availability_clears USING btree (room_id, season, player_id);
CREATE INDEX bank_events_user_idx ON public.bank_events USING btree (user_id, league_id, created_at DESC);
CREATE INDEX bank_loans_user_idx ON public.bank_loans USING btree (user_id, league_id, status);
CREATE INDEX caf_entrants_room_idx ON public.caf_entrants USING btree (room_id, comp_id, season);
CREATE INDEX caf_ties_room_idx ON public.caf_ties USING btree (room_id, comp_id, season, round_no);
CREATE INDEX continental_matches_idx ON public.continental_matches USING btree (user_id, comp_id, season, round_no);
CREATE UNIQUE INDEX continental_matches_room_key ON public.continental_matches USING btree (room_id, comp_id, season, round_no, slot) WHERE (room_id IS NOT NULL);
CREATE INDEX continental_matches_room_read ON public.continental_matches USING btree (room_id, comp_id, season, round_no);
CREATE UNIQUE INDEX continental_seasons_room_key ON public.continental_seasons USING btree (room_id, comp_id, season) WHERE (room_id IS NOT NULL);
CREATE INDEX cup_matches_user_league_season_idx ON public.cup_matches USING btree (user_id, league_id, season, round_no);
CREATE UNIQUE INDEX cup_matches_user_league_season_round_slot_uidx ON public.cup_matches USING btree (user_id, league_id, season, round_no, slot);
CREATE INDEX cup_matches_user_season_idx ON public.cup_matches USING btree (user_id, season, round_no);
CREATE INDEX cup_tie_events_lookup ON public.cup_tie_events USING btree (room_key, season, league_id, round_no);
CREATE INDEX euro_matches_idx ON public.euro_matches USING btree (user_id, comp_id, season, round_no);
CREATE INDEX friendlies_scope_idx ON public.friendlies USING btree (user_id, league_id, season);
CREATE UNIQUE INDEX friendships_pair ON public.friendships USING btree (LEAST(requester, addressee), GREATEST(requester, addressee));
CREATE INDEX league_matches_kickoff ON public.league_matches USING btree (user_id, status, kickoff_at);
CREATE INDEX league_matches_lookup ON public.league_matches USING btree (user_id, league_id, season, matchday);
CREATE INDEX league_matches_user_season_idx ON public.league_matches USING btree (user_id, league_id, season, status);
CREATE INDEX loans_user_status_idx ON public.loans USING btree (user_id, status);
CREATE UNIQUE INDEX manager_listings_open_idx ON public.manager_listings USING btree (seller_id, player_id) WHERE (status = 'open'::text);
CREATE UNIQUE INDEX manager_offers_live_idx ON public.manager_offers USING btree (buyer_id, player_id) WHERE (status = ANY (ARRAY['open'::text, 'countered'::text]));
CREATE INDEX manager_trophies_manager_idx ON public.manager_trophies USING btree (manager_id, season);
CREATE INDEX president_actions_club ON public.president_actions USING btree (room_id, club_id);
CREATE INDEX president_actions_room ON public.president_actions USING btree (room_id, season, created_at DESC);
CREATE INDEX president_notices_user ON public.president_notices USING btree (to_user, created_at DESC);
CREATE INDEX push_tokens_user_idx ON public.push_tokens USING btree (user_id);
CREATE UNIQUE INDEX room_transfers_chain_idx ON public.room_transfers USING btree (room_id, player_id, COALESCE(prev_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX room_transfers_player_idx ON public.room_transfers USING btree (room_id, player_id, seq DESC);
CREATE INDEX room_transfers_room_idx ON public.room_transfers USING btree (room_id, seq DESC);
CREATE UNIQUE INDEX round_tifos_room ON public.round_tifos USING btree (room_id, season, matchday, club_id, section) WHERE (room_id IS NOT NULL);
CREATE UNIQUE INDEX round_tifos_solo ON public.round_tifos USING btree (owner_user_id, league_id, season, matchday, club_id, section) WHERE (owner_user_id IS NOT NULL);
CREATE INDEX season_prizes_club_idx ON public.season_prizes USING btree (user_id, club_id);
CREATE INDEX social_comments_post_idx ON public.social_comments USING btree (post_id, created_at);
CREATE INDEX social_posts_time_idx ON public.social_posts USING btree (created_at DESC);
CREATE INDEX social_posts_user_idx ON public.social_posts USING btree (user_id, created_at DESC);
CREATE UNIQUE INDEX social_reactions_one_like ON public.social_reactions USING btree (post_key, user_id) WHERE (kind = 'like'::text);
CREATE INDEX social_reactions_post_idx ON public.social_reactions USING btree (post_key, created_at);
CREATE INDEX social_reactions_user_idx ON public.social_reactions USING btree (user_id);
CREATE UNIQUE INDEX stadium_tifos_room_art ON public.stadium_tifos USING btree (room_id, club_id, artwork_hash) WHERE (room_id IS NOT NULL);
CREATE UNIQUE INDEX stadium_tifos_room_section ON public.stadium_tifos USING btree (room_id, club_id, section) WHERE (room_id IS NOT NULL);
CREATE UNIQUE INDEX stadium_tifos_solo_art ON public.stadium_tifos USING btree (owner_user_id, league_id, club_id, artwork_hash) WHERE (room_id IS NULL);
CREATE UNIQUE INDEX stadium_tifos_solo_section ON public.stadium_tifos USING btree (owner_user_id, league_id, club_id, section) WHERE (room_id IS NULL);
CREATE INDEX training_sessions_user_created_idx ON public.training_sessions USING btree (user_id, created_at);
CREATE UNIQUE INDEX transfer_listings_open_idx ON public.transfer_listings USING btree (user_id, player_id) WHERE (status = 'open'::text);
CREATE INDEX transfers_user_idx ON public.transfers USING btree (user_id, created_at);
CREATE INDEX transfers_user_league_idx ON public.transfers USING btree (user_id, league_id);

-- Functions
CREATE OR REPLACE FUNCTION public._bank_begin()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'NOT_AUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtext('bank:' || u::text));   -- يمنع السباق والتكرار
  insert into credit_scores(user_id) values (u) on conflict (user_id) do nothing;
  return u;
end $function$;

CREATE OR REPLACE FUNCTION public._bank_score(u uuid, delta integer)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update credit_scores
     set score = greatest(0, least(1000, score + delta)), updated_at = now()
   where user_id = u
$function$;

CREATE OR REPLACE FUNCTION public._buyer_checks(p_room uuid, p_buyer uuid, p_club text, p_league text, p_season text, p_fee numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_avail numeric;
begin
  if not public._window_open(p_buyer, p_league, p_season) then
    raise exception 'WINDOW_CLOSED: the transfer window is closed for the buyer';
  end if;
  if public._signing_banned(p_buyer, p_league) then
    raise exception 'SIGNING_BANNED: the bank has banned signings for the buyer';
  end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || p_buyer::text || ':' || p_league));
  v_avail := public._wallet_available(p_buyer, p_league);
  if v_avail is null then raise exception 'NO_WALLET: the buyer has not opened the transfer page yet, so his budget is unknown'; end if;
  if p_fee > v_avail then raise exception 'INSUFFICIENT_FUNDS: the buyer cannot afford this'; end if;
  if public.room_squad_count(p_room, p_club) > 35 then raise exception 'SQUAD_FULL: the buyer''s squad is full (35)'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public._check_from(p_room uuid, p_player text, p_from text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare last_to text; base text;
begin
  select t.to_club into last_to from public.room_transfers t
    where t.room_id = p_room and t.player_id = p_player order by t.seq desc limit 1;
  if found then
    if last_to <> p_from then raise exception 'PLAYER_MOVED: he is not at % any more', p_from; end if;
    return;
  end if;
  select b.club_id into base from public.player_base_owner b where b.player_id = p_player;
  if base is null then raise exception 'UNKNOWN_PLAYER: player % is not in player_base_owner (run 025_base_squads.sql)', p_player; end if;
  if public._is_human_club(p_room, base) then
    if p_from <> base then raise exception 'PLAYER_MOVED: he is not at % any more', p_from; end if;
  elsif base = 'market' then
    if p_from <> 'market' then raise exception 'PLAYER_MOVED: he is not at % any more', p_from; end if;
  else
    -- a computer club's player: the computer clubs trade among themselves, so any computer club may be his club
    if p_from = 'market' or public._is_human_club(p_room, p_from) then
      raise exception 'PLAYER_MOVED: he is not at % any more', p_from;
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public._is_human_club(p_room uuid, p_club text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.room_members where room_id = p_room and club_id = p_club)
$function$;

CREATE OR REPLACE FUNCTION public._room_move(p_room uuid, p_player text, p_from text, p_to text, p_seller uuid, p_buyer uuid, p_fee numeric, p_kind text, p_season text, p_matchday integer, p_keep_listing uuid, p_keep_offer uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_prev uuid;
begin
  perform pg_advisory_xact_lock(hashtext('room-player:' || p_room::text || ':' || p_player));
  perform public._check_from(p_room, p_player, p_from);
  select t.id into v_prev from public.room_transfers t
    where t.room_id = p_room and t.player_id = p_player order by t.seq desc limit 1;
  insert into public.room_transfers (room_id, season, matchday, player_id, from_club, to_club, seller_id, buyer_id, fee, kind, prev_id)
    values (p_room, p_season, coalesce(p_matchday, 0), p_player, p_from, p_to, p_seller, p_buyer, round(p_fee, 1), p_kind, v_prev);
  update public.manager_listings set status = 'withdrawn'
    where room_id = p_room and player_id = p_player and status = 'open' and id is distinct from p_keep_listing;
  update public.manager_offers set status = 'rejected', updated_at = now()
    where room_id = p_room and player_id = p_player and status in ('open', 'countered') and id is distinct from p_keep_offer;
  if p_seller is not null then
    update public.transfer_listings set status = 'sold' where user_id = p_seller and player_id = p_player and status = 'open';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public._seller_checks(p_room uuid, p_club text, p_player text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pos text; v_min int;
begin
  select pos into v_pos from public.player_base_owner where player_id = p_player;
  v_min := case v_pos when 'GK' then 2 when 'DF' then 5 when 'MF' then 5 else 3 end;
  if public.room_squad_count(p_room, p_club, v_pos) < v_min then
    raise exception 'SQUAD_TOO_SMALL: the seller would have too few % players', v_pos;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public._signing_banned(p_user uuid, p_league text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if to_regclass('public.bank_loans') is null then return false; end if;
  return exists (select 1 from public.bank_loans
    where user_id = p_user and league_id = p_league and status = 'active' and stage >= 3);
end $function$;

CREATE OR REPLACE FUNCTION public._wallet_available(p_user uuid, p_league text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select w.balance + coalesce((
    select sum(case when t.kind = 'sell' then t.fee else -t.fee end)
    from public.transfers t
    where t.user_id = p_user
      and (t.league_id = p_league or (t.league_id is null and position('~' in p_league) = 0))
      and t.created_at > w.stamp), 0)
  from public.club_wallets w where w.user_id = p_user and w.league_id = p_league
$function$;

CREATE OR REPLACE FUNCTION public._window_open(p_user uuid, p_league text, p_season text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int; md int;
begin
  select count(*), min(matchday) filter (where status = 'scheduled') into n, md
    from public.league_matches where user_id = p_user and league_id = p_league and season = p_season;
  if n = 0 then md := 1; end if;
  return md is null or md <= 10 or (md >= 20 and md <= 26);
end $function$;

CREATE OR REPLACE FUNCTION public.accept_manager_offer(p_offer uuid, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); o public.manager_offers; price numeric(8, 1);
begin
  select * into o from public.manager_offers where id = p_offer;
  if o.id is null then raise exception 'Offer not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(o.room_id::text || '|' || o.player_id, 0));
  select * into o from public.manager_offers where id = p_offer for update;
  if o.status = 'open' then
    if o.seller_id <> uid then raise exception 'Only the seller can accept this offer'; end if;
    price := o.amount;
  elsif o.status = 'countered' then
    if o.buyer_id <> uid then raise exception 'Only the buyer can accept the counter price'; end if;
    price := o.counter;
  else
    raise exception 'This offer is closed';
  end if;
  if public.room_owner(o.room_id, o.player_id) <> o.seller_club then raise exception 'The seller no longer owns this player'; end if;
  -- the buyer's money and squad are checked with the buyer's own figures
  if not exists (select 1 from public.room_members where room_id = o.room_id and user_id = o.buyer_id and club_id = o.buyer_club) then
    raise exception 'The buyer has left this club';
  end if;
  if uid = o.buyer_id then
    perform public.check_buyer(o.room_id, o.buyer_club, price, p_balance, p_matchday, p_squad);
  else
    if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
    -- the seller cannot see the buyer's books: use the balance the buyer had when he made the offer,
    -- less what he has signed since then
    if o.buyer_balance is not null and price > o.buyer_balance - coalesce((
         select sum(case when t.kind = 'buy' then t.fee else -t.fee end) from public.transfers t
         where t.user_id = o.buyer_id and t.created_at > o.created_at), 0) then
      raise exception 'The buying club cannot afford this fee any more';
    end if;
  end if;
  perform public.finish_deal(o.room_id, o.player_id, o.seller_id, o.seller_club, o.buyer_id, o.buyer_club, price, p_season, p_matchday);
  update public.manager_offers set status = 'accepted', updated_at = now() where id = o.id;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_manager_detail(uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'contract', (select to_jsonb(c) from public.manager_contracts c where c.user_id = uid),
    'email',    (select email from auth.users where id = uid),
    'careers',  coalesce((select jsonb_agg(to_jsonb(k)) from public.manager_careers k where k.user_id = uid), '[]'::jsonb),
    'trophies', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from public.trophies t where t.user_id = uid), '[]'::jsonb),
    'transfers', coalesce((select jsonb_agg(to_jsonb(x)) from (select player_id, from_club, to_club, fee, kind, season, created_at from public.transfers where user_id = uid order by created_at desc limit 25) x), '[]'::jsonb),
    'matches',  coalesce((select jsonb_agg(to_jsonb(m)) from (
                  select lm.season, lm.matchday, lm.home_club, lm.away_club, lm.home_score, lm.away_score, lm.played_at
                  from public.league_matches lm
                  join public.manager_contracts c on c.user_id = lm.user_id
                  where lm.user_id = uid and lm.status = 'completed' and (lm.home_club = c.selected_club or lm.away_club = c.selected_club)
                  order by lm.played_at desc nulls last limit 20) m), '[]'::jsonb),
    'flags',    coalesce((select jsonb_agg(to_jsonb(f)) from public.admin_suspects_raw() f where f.user_id = uid), '[]'::jsonb)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_managers()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.last_sign_in desc nulls last)
    from (
      select u.id as user_id, u.email, c.manager_name, c.selected_league as league, c.selected_club as club, c.room_id,
             u.last_sign_in_at as last_sign_in, u.created_at as signed_up,
             coalesce(m.played, 0) as played, coalesce(m.won, 0) as won,
             (select count(*) from public.trophies t where t.user_id = u.id) as trophies,
             (select count(*) from public.transfers x where x.user_id = u.id) as transfers
      from auth.users u
      left join public.manager_contracts c on c.user_id = u.id
      left join lateral (
        select count(*) filter (where lm.status = 'completed') as played,
               count(*) filter (where lm.status = 'completed' and (
                 (lm.home_club = c.selected_club and lm.home_score > lm.away_score) or
                 (lm.away_club = c.selected_club and lm.away_score > lm.home_score))) as won
        from public.league_matches lm
        where lm.user_id = u.id and (lm.home_club = c.selected_club or lm.away_club = c.selected_club)
      ) m on true
      order by u.last_sign_in_at desc nulls last
      limit 2000
    ) r
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_money(uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  c record;
  the_season text;
  loans jsonb := '[]'::jsonb;
  score int := 600;
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select * into c from public.manager_contracts where user_id = uid;
  if c is null or c.selected_club is null or c.selected_league is null then
    return jsonb_build_object('ok', false, 'reason', 'no career');
  end if;

  -- the season that manager is playing: the newest one with matches in this league
  select max(m.season) into the_season
  from public.league_matches m
  where m.user_id = uid and m.league_id = c.selected_league;
  the_season := coalesce(the_season, '2026-2027');

  -- the bank tables are optional: without 022_bank.sql the club simply has no loan
  if to_regclass('public.bank_loans') is not null then
    execute 'select coalesce(jsonb_agg(to_jsonb(l)), ''[]''::jsonb) from public.bank_loans l where l.user_id = $1 and l.league_id = $2'
      into loans using uid, c.selected_league;
    execute 'select coalesce((select p.score from public.bank_profile p where p.user_id = $1 and p.league_id = $2), 600)'
      into score using uid, c.selected_league;
  end if;

  return jsonb_build_object(
    'ok', true,
    'club', c.selected_club,
    'league', c.selected_league,
    'season', the_season,
    'manager_name', c.manager_name,
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', m.matchday, 'home_club', m.home_club, 'away_club', m.away_club,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status) order by m.matchday)
      from public.league_matches m
      where m.user_id = uid and m.league_id = c.selected_league and m.season = the_season
    ), '[]'::jsonb),
    -- the four pieces of the transfer line, the same four lib/football/transfers.ts adds up
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object('from_club', t.from_club, 'to_club', t.to_club, 'fee', t.fee))
      from public.transfers t
      where t.user_id = uid and (t.league_id is null or t.league_id = c.selected_league)
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select sum(f.income) from public.friendlies f
      where f.user_id = uid and (f.home_club = c.selected_club or f.away_club = c.selected_club)
    ), 0),
    'awards', coalesce((
      select sum(w.prize) from public.season_awards w
      where w.user_id = uid and w.club_id = c.selected_club
    ), 0),
    'renewals', coalesce((
      select sum(r.fee) from public.contract_renewals r
      where r.user_id = uid and r.club_id = c.selected_club
    ), 0) + coalesce((
      select sum(a.fee) from public.analyst_reports a
      where a.user_id = uid and a.club_id = c.selected_club
    ), 0),
    'loans', loans,
    'score', score
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_money_all()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  out jsonb;
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;

  with base as (
    select c.user_id,
           c.manager_name,
           c.selected_club as club,
           c.selected_league as league,
           coalesce((select max(m.season) from public.league_matches m
                     where m.user_id = c.user_id and m.league_id = c.selected_league), '2026-2027') as season
    from public.manager_contracts c
    where c.selected_club is not null and c.selected_league is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'uid', b.user_id,
    'ok', true,
    'score', coalesce((select p.score from public.bank_profile p
                       where p.user_id = b.user_id and p.league_id = b.league), 600),
    'manager_name', b.manager_name,
    'club', b.club,
    'league', b.league,
    'season', b.season,
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', m.matchday, 'home_club', m.home_club, 'away_club', m.away_club,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status) order by m.matchday)
      from public.league_matches m
      where m.user_id = b.user_id and m.league_id = b.league and m.season = b.season
    ), '[]'::jsonb),
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object('from_club', t.from_club, 'to_club', t.to_club, 'fee', t.fee))
      from public.transfers t
      where t.user_id = b.user_id and (t.league_id is null or t.league_id = b.league)
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select sum(f.income) from public.friendlies f
      where f.user_id = b.user_id and (f.home_club = b.club or f.away_club = b.club)
    ), 0),
    'awards', coalesce((
      select sum(w.prize) from public.season_awards w
      where w.user_id = b.user_id and w.club_id = b.club
    ), 0),
    'renewals', coalesce((
      select sum(r.fee) from public.contract_renewals r
      where r.user_id = b.user_id and r.club_id = b.club
    ), 0) + coalesce((
      select sum(a.fee) from public.analyst_reports a
      where a.user_id = b.user_id and a.club_id = b.club
    ), 0),
    'loans', coalesce((
      select jsonb_agg(to_jsonb(l))
      from public.bank_loans l
      where l.user_id = b.user_id and l.league_id = b.league
    ), '[]'::jsonb)
  ) order by b.manager_name nulls last), '[]'::jsonb) into out
  from base b;

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'managers',       (select count(*) from public.manager_contracts),
    'accounts',       (select count(*) from auth.users),
    'active_24h',     (select count(*) from auth.users where last_sign_in_at > now() - interval '1 day'),
    'active_7d',      (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'new_7d',         (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'rooms',          (select count(*) from public.rooms),
    'room_members',   (select count(*) from public.room_members),
    'matches_done',   (select count(*) from public.room_results),
    'transfers_24h',  (select count(*) from public.transfers where created_at > now() - interval '1 day'),
    'trophies',       (select count(*) from public.trophies),
    'suspects',       (select count(distinct user_id) from public.admin_suspects_raw())
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_rooms()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.created_at desc)
    from (
      select rm.id, rm.code, rm.league_id, rm.season, rm.created_at,
             (select manager_name from public.manager_contracts where user_id = rm.owner_id) as owner,
             (select coalesce(max(matchday), 0) from public.room_results rr where rr.room_id = rm.id and rr.season = rm.season) as matchday,
             (select count(*) from public.room_results rr where rr.room_id = rm.id) as results,
             (select max(created_at) from public.room_results rr where rr.room_id = rm.id) as last_result,
             coalesce((
               select jsonb_agg(jsonb_build_object('user_id', mm.user_id, 'club', mm.club_id, 'name', c.manager_name, 'last_sign_in', u.last_sign_in_at) order by mm.joined_at)
               from public.room_members mm
               left join public.manager_contracts c on c.user_id = mm.user_id
               left join auth.users u on u.id = mm.user_id
               where mm.room_id = rm.id), '[]'::jsonb) as members
      from public.rooms rm
      order by rm.created_at desc
      limit 500
    ) r
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_suspects()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.severity desc, r.seen_at desc)
    from (
      select f.user_id, c.manager_name, u.email, f.rule, f.severity, f.detail, f.seen_at
      from public.admin_suspects_raw() f
      left join public.manager_contracts c on c.user_id = f.user_id
      left join auth.users u on u.id = f.user_id
      order by f.severity desc, f.seen_at desc
      limit 500
    ) r
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_suspects_raw()
 RETURNS TABLE(user_id uuid, rule text, severity integer, detail text, seen_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query

  -- 1. matches marked played before their kickoff time (clock tricks)  [high]
  select lm.user_id, 'Played before kickoff'::text, 3,
         format('%s match(es) played before kickoff, e.g. matchday %s, %s min early', count(*), min(lm.matchday),
                max(round(extract(epoch from (lm.kickoff_at - lm.played_at)) / 60))),
         max(lm.played_at)
  from public.league_matches lm
  where lm.status = 'completed' and lm.played_at is not null and lm.kickoff_at is not null
    and lm.played_at < lm.kickoff_at - interval '10 minutes'
  group by lm.user_id

  union all
  -- 2. scores that should not happen (9+ goals by one side)  [high]
  select lm.user_id, 'Impossible score', 3,
         format('%s match(es) with 9+ goals by one side, e.g. matchday %s', count(*), min(lm.matchday)),
         max(coalesce(lm.played_at, now()))
  from public.league_matches lm
  where lm.status = 'completed' and (lm.home_score >= 9 or lm.away_score >= 9)
  group by lm.user_id

  union all
  -- 3. a perfect record: 15+ matches and 90%+ wins  [medium]
  select s.user_id, 'Almost never loses', 2,
         format('%s wins from %s matches (%s%%)', s.won, s.played, round(100.0 * s.won / s.played)),
         now()
  from (
    select c.user_id,
           count(*) as played,
           count(*) filter (where (lm.home_club = c.selected_club and lm.home_score > lm.away_score)
                              or (lm.away_club = c.selected_club and lm.away_score > lm.home_score)) as won
    from public.manager_contracts c
    join public.league_matches lm on lm.user_id = c.user_id and lm.status = 'completed'
         and (lm.home_club = c.selected_club or lm.away_club = c.selected_club)
    group by c.user_id
  ) s
  where s.played >= 15 and s.won::numeric / s.played >= 0.9

  union all
  -- 4. a burst of transfers: 25+ in one day  [medium]
  select t.user_id, 'Transfer burst', 2, format('%s transfers in the last 24 hours', t.n), now()
  from (select x.user_id, count(*) as n from public.transfers x where x.created_at > now() - interval '1 day' group by x.user_id) t
  where t.n >= 25

  union all
  -- 5. a very large fee (200M or more)  [medium]
  select x.user_id, 'Very large fee', 2,
         format('%s %s: %sM (%s to %s)', x.kind, x.player_id, x.fee, x.from_club, x.to_club), x.created_at
  from public.transfers x
  where x.fee >= 200

  union all
  -- 6. the same two managers trading three or more accepted offers in a week (money passing between friends)  [medium]
  select p.buyer_id, 'Repeated trades with one manager', 2,
         format('%s accepted offers with the same seller in 7 days (total %sM)', p.n, p.total), now()
  from (
    select o.buyer_id, o.seller_id, count(*) as n, sum(coalesce(o.counter, o.amount)) as total
    from public.manager_offers o
    where o.status = 'accepted' and o.updated_at > now() - interval '7 days'
    group by o.buyer_id, o.seller_id
  ) p
  where p.n >= 3

  union all
  -- 7. an accepted offer far from the usual price (over 150M)  [low]
  select o.buyer_id, 'Huge manager-to-manager price', 1,
         format('%s: %sM between %s and %s', o.player_id, coalesce(o.counter, o.amount), o.buyer_club, o.seller_club), o.updated_at
  from public.manager_offers o
  where o.status = 'accepted' and coalesce(o.counter, o.amount) >= 150;
end $function$;

CREATE OR REPLACE FUNCTION public.analyst_fee(p_user uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
AS $function$
  select case public.club_tier((select selected_club from public.manager_contracts where user_id = p_user))
    when 'elite' then 8
    when 'small' then 2
    else 4
  end
$function$;

CREATE OR REPLACE FUNCTION public.analyst_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  new.fee := public.analyst_fee(new.user_id);
  new.created_at := now();
  if (select count(*) from public.analyst_reports where user_id = new.user_id and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Too many requests, wait a moment' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.answer_room_offer(p_offer uuid, p_action text, p_counter numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o public.manager_offers; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select * into o from public.manager_offers where id = p_offer for update;
  if o.id is null then raise exception 'NOT_AVAILABLE: offer not found'; end if;
  if p_action = 'reject' then
    if o.seller_id <> v_uid or o.status <> 'open' then raise exception 'NOT_ALLOWED: you cannot refuse this offer'; end if;
    update public.manager_offers set status = 'rejected', updated_at = now() where id = o.id;
  elsif p_action = 'counter' then
    if o.seller_id <> v_uid or o.status <> 'open' then raise exception 'NOT_ALLOWED: you cannot answer this offer'; end if;
    if p_counter is null or p_counter <= 0 or p_counter > 9999 then raise exception 'NOT_ALLOWED: bad price'; end if;
    perform public._check_from(o.room_id, o.player_id, o.seller_club);
    update public.manager_offers set status = 'countered', counter = round(p_counter, 1), updated_at = now() where id = o.id;
  elsif p_action = 'withdraw' then
    if o.buyer_id <> v_uid or o.status not in ('open', 'countered') then raise exception 'NOT_ALLOWED: you cannot withdraw this offer'; end if;
    update public.manager_offers set status = 'withdrawn', updated_at = now() where id = o.id;
  else
    raise exception 'NOT_ALLOWED: unknown action';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.assert_can_register(p_club text, p_season text, p_matchday integer, p_room uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare msg text := public.club_registration_ban(p_club, p_season, p_matchday, p_room);
begin
  if msg is not null then raise exception '%', msg; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.award_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  new.created_at := now();
  if new.position < 1 or new.position > 24 then
    raise exception 'Impossible position' using errcode = 'P0001';
  end if;
  -- only a finished season pays: this club has played matches and none is left
  if not exists (
       select 1 from public.league_matches lm
       where lm.user_id = new.user_id and lm.league_id = new.league_id and lm.season = new.season
         and (lm.home_club = new.club_id or lm.away_club = new.club_id) and lm.status = 'completed'
     )
     or exists (
       select 1 from public.league_matches lm
       where lm.user_id = new.user_id and lm.league_id = new.league_id and lm.season = new.season
         and (lm.home_club = new.club_id or lm.away_club = new.club_id) and lm.status <> 'completed'
     ) then
    raise exception 'The season is not over yet' using errcode = 'P0001';
  end if;
  new.prize := public.award_prize(new.position, new.league_id);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.award_prize(p_position integer, p_league text)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$ select (case when p_position = 1 then 35 when p_position = 2 then 20 when p_position = 3 then 10 when p_position = 4 then 5 else 0 end)::numeric $function$;

CREATE OR REPLACE FUNCTION public.award_trophy(p_manager_id uuid, p_trophy_type text, p_season integer, p_club_id text, p_club_name text, p_competition_id text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.manager_trophies
    (manager_id, trophy_type, season, club_id, club_name, competition_id)
  values
    (p_manager_id, p_trophy_type, p_season, p_club_id, p_club_name, p_competition_id)
  on conflict (manager_id, trophy_type, season, club_id) do nothing;

  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.awards_update_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.bank_add_rounds(p_day integer, p_count integer, p_league text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE STRICT
AS $function$
  select target / rounds * 38 + target % rounds
  from (select public.bank_played_round(p_day, r) + p_count as target, r as rounds
        from public.bank_term_rounds(p_league) as r) as projected;
$function$;

CREATE OR REPLACE FUNCTION public.bank_bump(p_user uuid, p_league text, p_delta integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.bank_profile (user_id, league_id) values (p_user, p_league) on conflict do nothing;
  update public.bank_profile set score = greatest(0, least(1000, score + p_delta)), updated_at = now()
    where user_id = p_user and league_id = p_league;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_close_if_paid(p_loan uuid, p_day integer, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l public.bank_loans; bonus int;
begin
  select * into l from public.bank_loans where id = p_loan for update;
  if l.status <> 'active' or public.bank_owed(l) > 0.004 then return; end if;
  bonus := case when public.bank_loan_days_left(l, p_day) >= 5 then 80 when public.bank_loan_days_left(l, p_day) >= 0 then 60 else 10 end;
  update public.bank_loans set status = 'repaid', closed_day = p_day, stage = 0 where id = l.id;
  perform public.bank_bump(l.user_id, l.league_id, bonus);
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, score_delta, note, season, matchday, game_day, key)
    values (l.user_id, l.league_id, l.id, l.club_id, 'cleared', bonus,
            case when public.bank_loan_days_left(l, p_day) >= 0 then 'Loan repaid on time' else 'Loan repaid late' end,
            p_season, p_matchday, p_day, 'cleared')
    on conflict (loan_id, key) do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_forced_sale(p_loan uuid, p_round integer, p_amount numeric, p_player text, p_day integer, p_season text, p_matchday integer)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.bank_loans; amt numeric;
begin
  if uid is null then return 0; end if;
  select * into l from public.bank_loans where id = p_loan and user_id = uid for update;
  if l.id is null or l.status <> 'active' or l.stage < 4 then return 0; end if;
  if exists (select 1 from public.bank_events where loan_id = l.id and key = 'forced:' || p_round) then return 0; end if;
  amt := least(round(p_amount, 2), public.bank_owed(l));
  if amt <= 0 then return 0; end if;
  update public.bank_loans set paid = paid + amt where id = l.id;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, l.league_id, l.id, l.club_id, 'forced_sale', -amt, -amt, 'Forced sale: ' || p_player, p_season, p_matchday, p_day, 'forced:' || p_round);
  perform public.bank_close_if_paid(l.id, p_day, p_season, p_matchday);
  return amt;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_limit(p_score integer)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case when p_score >= 750 then 300 when p_score >= 650 then 250 when p_score >= 550 then 200
              when p_score >= 450 then 120 when p_score >= 350 then 60 when p_score >= 200 then 25 else 0 end::numeric
$function$;

CREATE OR REPLACE FUNCTION public.bank_loan_days_left(l bank_loans, p_day integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE STRICT
AS $function$
  select case when l.fixed_term then
    public.bank_played_round(l.due_day, public.bank_term_rounds(l.league_id)) -
    public.bank_played_round(p_day, public.bank_term_rounds(l.league_id))
  else l.due_day - p_day end;
$function$;

CREATE OR REPLACE FUNCTION public.bank_owed(l bank_loans)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select l.principal + l.interest + l.fees + l.penalties - l.paid
$function$;

CREATE OR REPLACE FUNCTION public.bank_played_round(p_day integer, p_rounds integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE STRICT
AS $function$
  select p_day / 38 * p_rounds + least(p_day % 38, p_rounds);
$function$;

CREATE OR REPLACE FUNCTION public.bank_rate(p_principal numeric, p_score integer)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select (case when p_principal <= 50 then 0.10 when p_principal <= 100 then 0.15 when p_principal <= 200 then 0.20 else 0.25 end)
       + (case when p_score >= 850 then -0.03 when p_score >= 750 then -0.02 when p_score >= 650 then -0.01
               when p_score >= 550 then 0 when p_score >= 450 then 0.01 when p_score >= 350 then 0.02 else 0.03 end)
$function$;

CREATE OR REPLACE FUNCTION public.bank_repay(p_loan uuid, p_request uuid, p_amount numeric, p_day integer, p_season text, p_matchday integer)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.bank_loans; amt numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.bank_loans where id = p_loan and user_id = uid for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if exists (select 1 from public.bank_events where loan_id = l.id and key = 'pay:' || p_request) then return 0; end if;
  if l.status <> 'active' then raise exception 'This loan is already repaid'; end if;
  amt := least(round(p_amount, 2), public.bank_owed(l));
  if amt <= 0 then raise exception 'Nothing to pay'; end if;
  update public.bank_loans set paid = paid + amt where id = l.id;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, l.league_id, l.id, l.club_id, 'repay', -amt, -amt,
            case when public.bank_loan_days_left(l, p_day) > 0 then 'Early payment' else 'Payment' end, p_season, p_matchday, p_day, 'pay:' || p_request);
  perform public.bank_close_if_paid(l.id, p_day, p_season, p_matchday);
  return amt;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_reschedule(p_loan uuid, p_request uuid, p_days integer, p_day integer, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.bank_loans; fee numeric; nd int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.bank_loans where id = p_loan and user_id = uid for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if exists (select 1 from public.bank_events where loan_id = l.id and key = 'rs:' || p_request) then return; end if;
  if l.status <> 'active' then raise exception 'This loan is already repaid'; end if;
  if p_days not in (10, 19, 38) then raise exception 'Choose 10, 19 or 38 days'; end if;
  if l.stage >= 2 then raise exception 'The bank no longer reschedules a loan this late'; end if;
  if l.reschedules >= 2 then raise exception 'A loan can be rescheduled twice at most'; end if;
  fee := round(public.bank_owed(l) * (case p_days when 10 then 0.04 when 19 then 0.08 else 0.15 end), 2);
  nd := case when l.fixed_term then public.bank_add_rounds(greatest(l.due_day, p_day), p_days, l.league_id)
             else greatest(l.due_day, p_day) + p_days end;
  update public.bank_loans set fees = fees + fee, due_day = nd, stage = 0, reschedules = reschedules + 1 where id = l.id;
  perform public.bank_bump(uid, l.league_id, -10);
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, debt, score_delta, note, season, matchday, game_day, key)
    values (uid, l.league_id, l.id, l.club_id, 'reschedule', fee, -10, 'Rescheduled by ' || p_days || ' days', p_season, p_matchday, p_day, 'rs:' || p_request);
end $function$;

CREATE OR REPLACE FUNCTION public.bank_rewind(p_league text, p_day integer, p_season text, p_matchday integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.bank_loans; e record; right_stage int; undone int := 0; sd int := 0;
begin
  if uid is null then return 0; end if;
  for l in select * from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' for update loop
    right_stage := case when -public.bank_loan_days_left(l, p_day) >= 45 then 5 when -public.bank_loan_days_left(l, p_day) >= 31 then 4
                        when -public.bank_loan_days_left(l, p_day) >= 16 then 3 when -public.bank_loan_days_left(l, p_day) >= 8 then 2
                        when -public.bank_loan_days_left(l, p_day) >= 1 then 1 else 0 end;
    for e in select * from public.bank_events where loan_id = l.id and key ~ '^stage[1-5]$' and stage > right_stage loop
      update public.bank_loans set penalties = greatest(0, penalties - e.debt) where id = l.id;
      sd := sd + e.score_delta;
      delete from public.bank_events where id = e.id;
      undone := undone + 1;
    end loop;
    update public.bank_loans set stage = least(stage, right_stage) where id = l.id;
  end loop;
  if sd <> 0 then perform public.bank_bump(uid, p_league, -sd); end if;
  return undone;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_sync(p_league text, p_day integer, p_season text, p_matchday integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.bank_loans; late int; target int; s int; fine numeric; sd int; pts int; k text; note text; applied int := 0;
begin
  if uid is null then return 0; end if;
  for l in select * from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' and public.bank_loan_days_left(bank_loans, p_day) < 0 order by created_at for update loop
    late := -public.bank_loan_days_left(l, p_day);
    target := case when late >= 45 then 5 when late >= 31 then 4 when late >= 16 then 3 when late >= 8 then 2 else 1 end;
    s := l.stage;
    while s < target loop
      s := s + 1;
      fine := l.principal * (case s when 1 then 0.05 when 2 then 0.10 when 3 then 0.10 else 0 end);
      sd := case s when 1 then -30 when 2 then -60 when 3 then -80 when 4 then -120 else -100 end;
      pts := case s when 5 then 6 else 0 end;
      k := case s when 1 then 'warning' when 2 then 'restriction' when 3 then 'freeze' when 4 then 'crisis' else 'points' end;
      note := case s
        when 1 then 'Official warning: payment is late. A 5% fine was added.'
        when 2 then 'A further 10% fine. New loans are blocked and your credit rating drops.'
        when 3 then 'Half of your transfer budget is frozen and signing players is banned. A 10% fine was added.'
        when 4 then 'The club is in a financial crisis. The bank may force a player sale.'
        else 'Extreme default: 6 league points were taken away.' end;
      insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, debt, points, score_delta, stage, note, season, matchday, game_day, key)
        values (uid, p_league, l.id, l.club_id, k, round(fine, 2), pts, sd, s, note, p_season, p_matchday, p_day, 'stage' || s)
        on conflict (loan_id, key) do nothing;
      if found then
        update public.bank_loans set penalties = penalties + round(fine, 2) where id = l.id;
        perform public.bank_bump(uid, p_league, sd);
        applied := applied + 1;
      end if;
    end loop;
    update public.bank_loans set stage = greatest(stage, s) where id = l.id;
  end loop;
  return applied;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_take_fixed_loan(p_league text, p_request uuid, p_principal numeric, p_day integer, p_season text, p_matchday integer, p_club text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); sc int; r numeric; out_now numeric; lid uuid; intr numeric; due int; rounds int;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  if p_principal < 10 or p_principal > 300 then raise exception 'Loans run from 10M to 300M'; end if;
  rounds := public.bank_term_rounds(p_league);
  if p_season is null or p_season !~ '^[0-9]{4}-[0-9]{4}$' or p_matchday is not null and (p_matchday < 1 or p_matchday > rounds) then
    raise exception 'Invalid bank game day';
  end if;
  if p_day is distinct from greatest(0, split_part(p_season, '-', 1)::int - 2026) * 38 + coalesce(p_matchday - 1, 38) then
    raise exception 'Invalid bank game day';
  end if;
  insert into public.bank_profile (user_id, league_id) values (uid, p_league) on conflict do nothing;
  select score into sc from public.bank_profile where user_id = uid and league_id = p_league for update;

  select due_day into due from public.bank_loans where user_id = uid and request_id = p_request;
  if found then return due; end if;
  due := public.bank_add_rounds(p_day, 24, p_league);

  if exists (select 1 from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' and stage >= 2) then
    raise exception 'The bank has blocked new loans until your overdue debt is paid';
  end if;
  select coalesce(sum(principal), 0) into out_now from public.bank_loans
    where user_id = uid and league_id = p_league and status = 'active';
  if out_now + p_principal > public.bank_limit(sc) then
    raise exception 'Your credit rating allows % M in loans at most', public.bank_limit(sc);
  end if;

  r := public.bank_rate(p_principal, sc);
  intr := round(p_principal * r, 2);
  insert into public.bank_loans (user_id, league_id, club_id, request_id, principal, rate, interest,
                                 taken_day, taken_season, taken_matchday, due_day, fixed_term)
    values (uid, p_league, p_club, p_request, p_principal, r, intr, p_day, p_season, p_matchday, due, true)
    returning id into lid;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, p_league, lid, p_club, 'loan', p_principal, p_principal + intr,
            'Loan approved at ' || round(r * 100, 1) || '%', p_season, p_matchday, p_day, 'loan');
  return due;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_take_loan(p_league text, p_request uuid, p_principal numeric, p_due_day integer, p_day integer, p_season text, p_matchday integer, p_club text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); sc int; r numeric; out_now numeric; lid uuid; intr numeric;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select id into lid from public.bank_loans where user_id = uid and request_id = p_request;
  if lid is not null then return lid; end if;

  if p_principal < 10 or p_principal > 300 then raise exception 'Loans run from 10M to 300M'; end if;
  if p_due_day <= p_day then raise exception 'The due date must be in the future'; end if;

  insert into public.bank_profile (user_id, league_id) values (uid, p_league) on conflict do nothing;
  select score into sc from public.bank_profile where user_id = uid and league_id = p_league for update;

  if exists (select 1 from public.bank_loans where user_id = uid and league_id = p_league and status = 'active' and stage >= 2) then
    raise exception 'The bank has blocked new loans until your overdue debt is paid';
  end if;
  select coalesce(sum(principal), 0) into out_now from public.bank_loans
    where user_id = uid and league_id = p_league and status = 'active';
  if out_now + p_principal > public.bank_limit(sc) then
    raise exception 'Your credit rating allows % M in loans at most', public.bank_limit(sc);
  end if;

  r := public.bank_rate(p_principal, sc);
  intr := round(p_principal * r, 2);
  insert into public.bank_loans (user_id, league_id, club_id, request_id, principal, rate, interest,
                                 taken_day, taken_season, taken_matchday, due_day)
    values (uid, p_league, p_club, p_request, p_principal, r, intr, p_day, p_season, p_matchday, p_due_day)
    returning id into lid;
  insert into public.bank_events (user_id, league_id, loan_id, club_id, kind, amount, debt, note, season, matchday, game_day, key)
    values (uid, p_league, lid, p_club, 'loan', p_principal, p_principal + intr,
            'Loan approved at ' || round(r * 100, 1) || '%', p_season, p_matchday, p_day, 'loan');
  return lid;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_term_rounds(p_league text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE STRICT
AS $function$
  select case when split_part(p_league, '~', 1) = 'bundesliga' then 34 else 38 end;
$function$;

CREATE OR REPLACE FUNCTION public.buy_manager_listing(p_listing uuid, p_buyer_club text, p_from_club text, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l public.manager_listings;
begin
  select * into l from public.manager_listings where id = p_listing for update;
  if l.id is null or l.status <> 'open' then raise exception 'Listing is not available'; end if;
  if l.seller_id = auth.uid() then raise exception 'You cannot buy your own player'; end if;
  if not public.is_room_member(l.room_id) then raise exception 'Not in this league'; end if;

  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday)
    values (auth.uid(), p_season, l.player_id, p_from_club, p_buyer_club, l.asking, 'buy', p_matchday);
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday)
    values (l.seller_id, p_season, l.player_id, l.seller_club, p_buyer_club, l.asking, 'sell', p_matchday);
  update public.manager_listings set status = 'sold' where id = l.id;
end $function$;

CREATE OR REPLACE FUNCTION public.buy_manager_listing(p_listing uuid, p_buyer_club text, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); l public.manager_listings;
begin
  select * into l from public.manager_listings where id = p_listing;
  if l.id is null then raise exception 'This listing is gone'; end if;
  perform pg_advisory_xact_lock(hashtextextended(l.room_id::text || '|' || l.player_id, 0));
  select * into l from public.manager_listings where id = p_listing for update;
  if l.status <> 'open' then raise exception 'This player was just sold'; end if;
  if l.seller_id = uid then raise exception 'You cannot buy your own player'; end if;
  if not public.is_room_member(l.room_id) then raise exception 'Not in this league'; end if;
  perform public.check_buyer(l.room_id, p_buyer_club, l.asking, p_balance, p_matchday, p_squad);
  if public.room_owner(l.room_id, l.player_id) <> l.seller_club then raise exception 'The seller no longer owns this player'; end if;
  perform public.finish_deal(l.room_id, l.player_id, l.seller_id, l.seller_club, uid, p_buyer_club, l.asking, p_season, p_matchday);
end $function$;

CREATE OR REPLACE FUNCTION public.buy_player_now(p_listing_id uuid, p_buyer_id uuid, p_buyer_club text, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_listing public.transfer_listings;
BEGIN
  -- قفل الصف (Row Locking) لمنع أي شخص آخر من شرائه في نفس اللحظة
  SELECT * INTO v_listing FROM public.transfer_listings WHERE id = p_listing_id FOR UPDATE;

  IF v_listing.id IS NULL OR v_listing.status <> 'open' THEN
    RAISE EXCEPTION 'اللاعب غير معروض للبيع أو تم بيعه بالفعل';
  END IF;

  -- 1. تسجيل الصفقة
  INSERT INTO public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday)
  VALUES (p_buyer_id, p_season, v_listing.player_id, 'UNKNOWN_SELLER_CLUB', p_buyer_club, v_listing.buy_now_price, 'buy', p_matchday);

  -- 2. تحديث الحالة
  UPDATE public.transfer_listings SET status = 'sold' WHERE id = p_listing_id;

  -- 3. إلغاء أي عروض أخرى معلقة لنفس اللاعب
  UPDATE public.manager_offers SET status = 'rejected'
  WHERE player_id = v_listing.player_id AND status IN ('open', 'countered');
END $function$;

CREATE OR REPLACE FUNCTION public.caf_final_table(p_room_id uuid, p_league_id text, p_season text, p_upto_matchday integer DEFAULT NULL::integer)
 RETURNS TABLE(club_id text, played integer, points integer, goal_difference integer, goals_for integer)
 LANGUAGE sql
 STABLE
AS $function$
  with rows as (
    -- a row exists only once the match has been played, so every row counts
    select m.home_club as club, m.home_score as gf, m.away_score as ga
    from public.room_results m
    where m.room_id = p_room_id and m.season = p_season
      and (p_upto_matchday is null or m.matchday <= p_upto_matchday)
    union all
    select m.away_club as club, m.away_score as gf, m.home_score as ga
    from public.room_results m
    where m.room_id = p_room_id and m.season = p_season
      and (p_upto_matchday is null or m.matchday <= p_upto_matchday)
  )
  select club as club_id,
         count(*)::int as played,
         (sum(case when gf > ga then 3 when gf = ga then 1 else 0 end))::int as points,
         (sum(gf) - sum(ga))::int as goal_difference,
         (sum(gf))::int as goals_for
  from rows
  group by club
  order by points desc, goal_difference desc, goals_for desc, club asc;
$function$;

CREATE OR REPLACE FUNCTION public.check_buyer(p_room uuid, p_club text, p_fee numeric, p_balance numeric, p_matchday integer, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); lg text; v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room and user_id = uid and club_id = p_club) then
    raise exception 'That is not your club in this league';
  end if;
  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if p_squad >= 35 then raise exception 'Your squad is full (35 players)'; end if;
  select league_id into lg from public.rooms where id = p_room;
  if lg is not null and public.wallet_fresh(uid, lg) then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  if p_fee > v_bal then raise exception 'Your club cannot afford this fee'; end if;
  if to_regclass('public.bank_loans') is not null then
    if exists (select 1 from public.bank_loans where user_id = uid and status = 'active' and stage >= 3) then
      raise exception 'The bank has banned signings until your debt is paid';
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.club_registration_ban(p_club text, p_season text, p_matchday integer, p_room uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_day int;
  v_act text;
  v_matches int;
  v_season text;
  v_md int;
  v_from int;
  v_to int;
  v_end int;
  v_now int;
  v_later text := '';
begin
  if p_club is null then return null; end if;

  v_now := coalesce(nullif(substring(coalesce(p_season, '') from '^[0-9]{4}'), '')::int, 2026);
  v_day := v_now * 38 + greatest(1, least(38, coalesce(p_matchday, 1))) - 1;

  -- the newest decision on this club wins: a lift ends the ban
  select act, matches, season, matchday into v_act, v_matches, v_season, v_md
    from public.president_actions
   where club_id = p_club
     and player_id is null
     and act in ('suspend', 'lift')
     and (p_room is null or room_id = p_room or room_id is null)
   order by created_at desc
   limit 1;
  if v_act is null or v_act <> 'suspend' then return null; end if;

  v_matches := greatest(1, round(coalesce(v_matches, 1))::int);
  v_from := coalesce(nullif(substring(coalesce(v_season, '') from '^[0-9]{4}'), '')::int, 2026) * 38
            + greatest(1, least(38, coalesce(v_md, 1))) - 1;
  v_to := v_from + v_matches - 1;
  if v_day > v_to then return null; end if;

  v_end := (v_to % 38) + 1;
  if floor(v_to / 38.0) <> v_now then v_later := ', next season'; end if;

  return format(
    'The federation has suspended this club''s registration: no new signings for %s match%s (until matchday %s%s). Selling players is still allowed.',
    v_matches, case when v_matches = 1 then '' else 'es' end, v_end, v_later);
end $function$;

CREATE OR REPLACE FUNCTION public.club_tier(p_club text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case p_club
    when 'abu-qir-fertilizers' then 'small'
    when 'al-ahly' then 'elite'
    when 'al-ittihad' then 'mid'
    when 'al-masry' then 'mid'
    when 'arab-contractors' then 'mid'
    when 'arsenal' then 'elite'
    when 'aston-villa' then 'mid'
    when 'bournemouth' then 'mid'
    when 'brentford' then 'mid'
    when 'brighton' then 'mid'
    when 'canal' then 'small'
    when 'ceramica-cleopatra' then 'mid'
    when 'chelsea' then 'elite'
    when 'coventry' then 'small'
    when 'crystal-palace' then 'mid'
    when 'el-gouna' then 'small'
    when 'everton' then 'mid'
    when 'fulham' then 'mid'
    when 'ghazl-el-mahalla' then 'small'
    when 'hull-city' then 'small'
    when 'ipswich' then 'small'
    when 'leeds' then 'mid'
    when 'liverpool' then 'elite'
    when 'man-city' then 'elite'
    when 'man-united' then 'elite'
    when 'modern-sport' then 'mid'
    when 'national-bank' then 'mid'
    when 'newcastle' then 'mid'
    when 'nottingham-forest' then 'mid'
    when 'petrojet' then 'small'
    when 'petrol-asyut' then 'small'
    when 'pyramids' then 'elite'
    when 'sharqia-enppi' then 'small'
    when 'smouha' then 'mid'
    when 'sunderland' then 'small'
    when 'tala3-el-gaish' then 'small'
    when 'tottenham' then 'elite'
    when 'wadi-degla' then 'small'
    when 'zamalek' then 'elite'
    when 'zed' then 'mid'
    else 'mid'
  end
$function$;

CREATE OR REPLACE FUNCTION public.competition_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  if old.status = 'scheduled' and new.status = 'completed' then
    raise exception 'Matches are played by the server' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.competition_match_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  kick_old text;
  kick_new text;
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    new.status := 'scheduled';
    new.home_score := null;
    new.away_score := null;
    new.pens_home := null;
    new.pens_away := null;
    new.winner := null;
    new.played_at := null;
    return new;
  end if;

  if new.user_id <> old.user_id or new.season is distinct from old.season
     or new.round_no is distinct from old.round_no or new.slot is distinct from old.slot
     or new.home_club is distinct from old.home_club or new.away_club is distinct from old.away_club then
    raise exception 'A tie cannot change who plays' using errcode = 'P0001';
  end if;

  kick_old := to_jsonb(old) ->> 'kickoff_at';
  kick_new := to_jsonb(new) ->> 'kickoff_at';
  if kick_old is distinct from kick_new then
    raise exception 'The kickoff cannot be changed' using errcode = 'P0001';
  end if;

  if old.status = 'completed' then
    if new.status <> 'completed' or new.played_at is distinct from old.played_at then
      raise exception 'A played match cannot be reopened' using errcode = 'P0001';
    end if;
    if new.home_score is distinct from old.home_score or new.away_score is distinct from old.away_score
       or new.pens_home is distinct from old.pens_home or new.pens_away is distinct from old.pens_away
       or new.winner is distinct from old.winner then
      if old.played_at is null or now() - old.played_at > interval '30 minutes' then
        raise exception 'A played match cannot change its result' using errcode = 'P0001';
      end if;
    end if;
  elsif new.status = 'completed' then
    if kick_old is not null and now() < kick_old::timestamptz then
      raise exception 'This match has not kicked off yet' using errcode = 'P0001';
    end if;
    new.played_at := now();
  else
    if new.home_score is not null or new.away_score is not null or new.winner is not null or new.played_at is not null then
      raise exception 'An unplayed match has no result' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.home_score is null or new.away_score is null
     or new.home_score not between 0 and 12 or new.away_score not between 0 and 12 then
    raise exception 'Impossible score' using errcode = 'P0001';
  end if;
  if (new.pens_home is not null and new.pens_home not between 0 and 20)
     or (new.pens_away is not null and new.pens_away not between 0 and 20) then
    raise exception 'Impossible penalty score' using errcode = 'P0001';
  end if;
  if new.winner is not null and new.winner <> new.home_club and new.winner <> new.away_club then
    raise exception 'The winner must be one of the two clubs' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.create_room(p_league text, p_season text, p_club text)
 RETURNS TABLE(id uuid, code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
  rid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rooms r where r.code = c);
  end loop;
  insert into public.rooms (code, owner_id, league_id, season)
    values (c, auth.uid(), p_league, p_season) returning rooms.id into rid;
  insert into public.room_members (room_id, user_id, club_id) values (rid, auth.uid(), p_club);
  update public.manager_contracts set room_id = rid where user_id = auth.uid();
  return query select rid, c;
end $function$;

CREATE OR REPLACE FUNCTION public.finish_deal(p_room uuid, p_player text, p_seller uuid, p_seller_club text, p_buyer uuid, p_buyer_club text, p_fee numeric, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare lg text;
begin
  perform set_config('gsm.deal', '1', true);
  -- the club that ends up with the player must be allowed to register him
  perform public.assert_can_register(p_buyer_club, p_season, p_matchday, p_room);
  select league_id into lg from public.rooms where id = p_room;
  update public.manager_listings set status = 'sold' where room_id = p_room and player_id = p_player and status = 'open';
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (p_buyer, p_season, p_player, p_seller_club, p_buyer_club, p_fee, 'buy', p_matchday, lg);
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (p_seller, p_season, p_player, p_seller_club, p_buyer_club, p_fee, 'sell', p_matchday, lg);
  insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
    values (p_room, p_player, p_buyer_club, p_buyer, now())
    on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = excluded.user_id, updated_at = now();
  -- everything else still open for this player is over
  update public.manager_offers set status = 'rejected', updated_at = now()
    where room_id = p_room and player_id = p_player and status in ('open', 'countered');
end $function$;

CREATE OR REPLACE FUNCTION public.friendly_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  new.created_at := now();
  if new.income <> 0 then
    raise exception 'Impossible friendly income' using errcode = 'P0001';
  end if;
  if new.home_score not between 0 and 12 or new.away_score not between 0 and 12 then
    raise exception 'Impossible score' using errcode = 'P0001';
  end if;
  if (select count(*) from public.friendlies
      where user_id = new.user_id and season = new.season and after_matchday = new.after_matchday) >= 5 then
    raise exception 'Five friendlies is the most before a matchday' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.friendly_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  raise exception 'Friendlies are played by the server' using errcode = 'P0001';
end $function$;

CREATE OR REPLACE FUNCTION public.in_room_career(p_user uuid, p_league text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where m.user_id = p_user
      and (r.league_id = p_league or (p_league is null and position('~' in r.league_id) = 0)))
$function$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.admins where user_id = auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.is_player()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$ select auth.uid() is not null $function$;

CREATE OR REPLACE FUNCTION public.is_president()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.presidents where user_id = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.is_room_member(rid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.room_members where room_id = rid and user_id = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.join_room(p_code text, p_club text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.rooms;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room not found'; end if;
  if exists (select 1 from public.room_members where room_id = r.id and club_id = p_club and user_id <> auth.uid()) then
    raise exception 'club taken';
  end if;
  insert into public.room_members (room_id, user_id, club_id) values (r.id, auth.uid(), p_club)
    on conflict (room_id, user_id) do update set club_id = excluded.club_id;
  update public.manager_contracts
    set room_id = r.id,
        selected_league = r.league_id,
        selected_club = p_club,
        club_appointed_at = case
          when selected_club is distinct from p_club or club_appointed_at is null then now()
          else club_appointed_at
        end
    where user_id = auth.uid();
  return r.id;
end $function$;

CREATE OR REPLACE FUNCTION public.league_match_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    -- a new fixture is always unplayed, and cannot be dated in the past (except the shared fixtures of a league)
    new.status := 'scheduled';
    new.home_score := null;
    new.away_score := null;
    new.played_at := null;
    if new.kickoff_at is not null
       and new.kickoff_at < now() - interval '15 minutes' + greatest(new.matchday - 1, 0) * interval '1 day' then
      if not exists (
        select 1
        from public.room_fixtures rf
        join public.room_members rm on rm.room_id = rf.room_id and rm.user_id = auth.uid()
        where rf.season = new.season and rf.matchday = new.matchday
          and rf.home_club = new.home_club and rf.away_club = new.away_club
      ) then
        raise exception 'Kickoff too early for matchday %', new.matchday using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;

  -- an update
  if new.user_id <> old.user_id or new.league_id is distinct from old.league_id
     or new.season is distinct from old.season or new.matchday is distinct from old.matchday
     or new.home_club is distinct from old.home_club or new.away_club is distinct from old.away_club then
    raise exception 'A fixture cannot change who plays or when in the season' using errcode = 'P0001';
  end if;

  -- the kickoff never moves; an old fixture without one may get its first
  if old.kickoff_at is not null and new.kickoff_at is distinct from old.kickoff_at then
    raise exception 'The kickoff of a fixture cannot be changed' using errcode = 'P0001';
  end if;
  if old.kickoff_at is null and new.kickoff_at is not null and new.kickoff_at < now() - interval '1 day' then
    raise exception 'Kickoff in the past' using errcode = 'P0001';
  end if;

  if old.status = 'completed' then
    if new.status <> 'completed' or new.played_at is distinct from old.played_at then
      raise exception 'A played match cannot be reopened' using errcode = 'P0001';
    end if;
    if new.home_score is distinct from old.home_score or new.away_score is distinct from old.away_score then
      -- only the half-time changes revise a score, within minutes of the match
      if old.played_at is null or now() - old.played_at > interval '30 minutes' then
        raise exception 'A played match cannot change its score' using errcode = 'P0001';
      end if;
      if new.home_score is null or new.away_score is null
         or new.home_score not between 0 and 12 or new.away_score not between 0 and 12 then
        raise exception 'Impossible score' using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;

  if new.status = 'completed' then
    if old.kickoff_at is not null and now() < old.kickoff_at then
      raise exception 'This match has not kicked off yet' using errcode = 'P0001';
    end if;
    if new.home_score is null or new.away_score is null
       or new.home_score not between 0 and 12 or new.away_score not between 0 and 12 then
      raise exception 'Impossible score' using errcode = 'P0001';
    end if;
    new.played_at := now();
    return new;
  end if;

  -- still unplayed: nothing about the result may be written
  if new.home_score is not null or new.away_score is not null or new.played_at is not null then
    raise exception 'An unplayed match has no result' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.league_match_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  if old.status = 'scheduled' and new.status = 'completed' then
    raise exception 'Matches are played by the server' using errcode = 'P0001';
  end if;
  if old.status = 'completed'
     and (new.home_score is distinct from old.home_score or new.away_score is distinct from old.away_score) then
    raise exception 'Scores are changed by the server' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.league_training_gains(p_league text)
 RETURNS TABLE(player_id text, season text, matchday integer, gain integer, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.player_id, t.season, t.matchday, t.gain, t.created_at
  from public.training_sessions t
  where t.league_id = p_league;
$function$;

CREATE OR REPLACE FUNCTION public.list_room_player(p_room uuid, p_player text, p_asking numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_club text; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select club_id into v_club from public.room_members where room_id = p_room and user_id = auth.uid();
  if v_club is null then raise exception 'NOT_ALLOWED: you are not in this league'; end if;
  if p_asking is null or p_asking <= 0 or p_asking > 9999 then raise exception 'NOT_ALLOWED: bad asking price'; end if;
  perform pg_advisory_xact_lock(hashtext('room-player:' || p_room::text || ':' || p_player));
  perform public._check_from(p_room, p_player, v_club);
  insert into public.manager_listings (room_id, seller_id, seller_club, player_id, asking)
    values (p_room, auth.uid(), v_club, p_player, round(p_asking, 1)) returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.listing_create(p_room uuid, p_player text, p_asking numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); club text; lid uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select club_id into club from public.room_members where room_id = p_room and user_id = uid;
  if club is null then raise exception 'Not in this league'; end if;
  if p_asking is null or p_asking <= 0 then raise exception 'Set an asking price'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_room::text || '|' || p_player, 0));
  if public.room_owner(p_room, p_player) <> club then raise exception 'He is not in your squad'; end if;
  update public.manager_listings set status = 'withdrawn' where room_id = p_room and player_id = p_player and status = 'open' and seller_id = uid;
  insert into public.manager_listings (room_id, seller_id, seller_club, player_id, asking) values (p_room, uid, club, p_player, round(p_asking, 1))
    returning id into lid;
  return lid;
end $function$;

CREATE OR REPLACE FUNCTION public.listing_sell_to_computer(p_listing uuid, p_club text, p_fee numeric, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.listing_sell_to_computer_as(auth.uid(), p_listing, p_club, p_fee, p_season, p_matchday);
end $function$;

CREATE OR REPLACE FUNCTION public.listing_sell_to_computer_as(p_seller uuid, p_listing uuid, p_club text, p_fee numeric, p_season text, p_matchday integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l public.manager_listings; lg text;
begin
  if p_seller is null then raise exception 'Sign in first'; end if;
  select * into l from public.manager_listings where id = p_listing;
  if l.id is null or l.seller_id <> p_seller then raise exception 'This listing is gone'; end if;
  perform pg_advisory_xact_lock(hashtextextended(l.room_id::text || '|' || l.player_id, 0));
  select * into l from public.manager_listings where id = p_listing for update;
  if l.status <> 'open' then raise exception 'This player was just sold'; end if;
  if exists (select 1 from public.room_members where room_id = l.room_id and club_id = p_club) then
    raise exception 'That club is run by a manager';
  end if;
  if p_fee is null or p_fee <= 0 or p_fee > l.asking then raise exception 'That price is not allowed'; end if;
  if public.room_owner(l.room_id, l.player_id) <> l.seller_club then raise exception 'He is not in your squad'; end if;

  perform set_config('gsm.deal', '1', true);
  select league_id into lg from public.rooms where id = l.room_id;
  update public.manager_listings set status = 'sold' where id = l.id;
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (p_seller, p_season, l.player_id, l.seller_club, p_club, round(p_fee, 1), 'sell', p_matchday, lg);
  insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
    values (l.room_id, l.player_id, p_club, null, now())
    on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = null, updated_at = now();
  update public.manager_offers set status = 'rejected', updated_at = now()
    where room_id = l.room_id and player_id = l.player_id and status in ('open', 'countered');
end $function$;

CREATE OR REPLACE FUNCTION public.listing_withdraw(p_listing uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.manager_listings set status = 'withdrawn' where id = p_listing and seller_id = auth.uid() and status = 'open';
end $function$;

CREATE OR REPLACE FUNCTION public.offer_answer(p_offer uuid, p_action text, p_counter numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); o public.manager_offers;
begin
  select * into o from public.manager_offers where id = p_offer;
  if o.id is null then raise exception 'Offer not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(o.room_id::text || '|' || o.player_id, 0));
  select * into o from public.manager_offers where id = p_offer for update;
  if o.status not in ('open', 'countered') then raise exception 'This offer is closed'; end if;
  if p_action = 'counter' then
    if o.status <> 'open' or o.seller_id <> uid then raise exception 'Only the seller can counter an open offer'; end if;
    if p_counter is null or p_counter <= 0 then raise exception 'Enter a counter price'; end if;
    update public.manager_offers set status = 'countered', counter = round(p_counter, 1), updated_at = now() where id = o.id;
  elsif p_action = 'reject' then
    if not ((o.status = 'open' and o.seller_id = uid) or (o.status = 'countered' and o.buyer_id = uid)) then raise exception 'It is not your turn to answer'; end if;
    update public.manager_offers set status = 'rejected', updated_at = now() where id = o.id;
  elsif p_action = 'withdraw' then
    if o.buyer_id <> uid then raise exception 'Only the buyer can withdraw an offer'; end if;
    update public.manager_offers set status = 'withdrawn', updated_at = now() where id = o.id;
  else
    raise exception 'Unknown action';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.offer_send(p_room uuid, p_player text, p_amount numeric, p_season text, p_balance numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); mine text; owner text; sid uuid; oid uuid; lg text; v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select club_id into mine from public.room_members where room_id = p_room and user_id = uid;
  if mine is null then raise exception 'Not in this league'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a price'; end if;
  owner := public.room_owner(p_room, p_player);
  if owner = mine then raise exception 'He is already your player'; end if;
  select user_id into sid from public.room_members where room_id = p_room and club_id = owner;
  if sid is null then raise exception 'That club is run by the computer: use the normal bid'; end if;
  select league_id into lg from public.rooms where id = p_room;
  if lg is not null and public.wallet_fresh(uid, lg) then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  insert into public.manager_offers (room_id, buyer_id, buyer_club, seller_id, seller_club, player_id, amount, season, buyer_balance)
    values (p_room, uid, mine, sid, owner, p_player, round(p_amount, 1), coalesce(p_season, ''), v_bal)
    returning id into oid;
  return oid;
exception when unique_violation then
  raise exception 'You already have an offer open for this player';
end $function$;

CREATE OR REPLACE FUNCTION public.president_act(p_room uuid, p_act text, p_club text DEFAULT NULL::text, p_amount numeric DEFAULT 0, p_debt numeric DEFAULT 0, p_points integer DEFAULT 0, p_matches integer DEFAULT NULL::integer, p_player text DEFAULT NULL::text, p_reason text DEFAULT ''::text, p_matchday integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  r record;
  act_id uuid;
  the_season text;
  the_club text;
  the_manager uuid;
  label text;
  body text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select league_id, season into r from public.rooms where id = p_room;
  the_season := coalesce(r.season, '2026-2027');

  if p_act not in ('fine','award','raise','lower','payout','points','suspend','lift','ruling','register') then
    raise exception 'Unknown act' using errcode = '22023';
  end if;

  -- every act except a league-wide ruling names one club of this league
  if p_club is not null then
    select club_id, user_id into the_club, the_manager
    from public.room_members where room_id = p_room and club_id = p_club;
    if the_club is null then
      raise exception 'That club is not in this league' using errcode = '22023';
    end if;
  end if;

  insert into public.president_actions
    (president_id, room_id, season, matchday, act, club_id, amount, debt, points, matches, player_id, reason)
  values
    (auth.uid(), p_room, the_season, p_matchday, p_act, p_club,
     greatest(coalesce(p_amount, 0), 0), greatest(coalesce(p_debt, 0), 0),
     coalesce(p_points, 0), p_matches, p_player, coalesce(p_reason, ''))
  returning id into act_id;

  -- the manager hears about it, in his own notice list
  if the_manager is not null then
    label := case p_act
      when 'fine' then 'غرامة'
      when 'award' then 'مكافأة'
      when 'raise' then 'رفع ميزانية'
      when 'lower' then 'خفض ميزانية'
      when 'payout' then 'صرف من خزينة الاتحاد'
      when 'points' then 'خصم نقاط'
      -- a ban with no player named is the club's own registration, and says so
      when 'suspend' then case when p_player is null then 'إيقاف قيد النادي' else 'إيقاف قيد' end
      when 'lift' then case when p_player is null then 'رفع إيقاف قيد النادي' else 'رفع إيقاف القيد' end
      when 'ruling' then 'قرار'
      else 'تسجيل'
    end;

    body := coalesce(p_reason, '');
    if coalesce(p_amount, 0) <> 0 then
      body := body || case when body = '' then '' else ' · ' end || 'المبلغ: ' || trim(to_char(round(p_amount / 1000000, 1), 'FM999,999,999.0')) || ' مليون يورو';
    end if;
    if coalesce(p_debt, 0) > 0 then
      body := body || ' · ' || 'متبقٍ مستحق على النادي: ' || trim(to_char(round(p_debt / 1000000, 1), 'FM999,999,999.0')) || ' مليون يورو';
    end if;
    if coalesce(p_points, 0) <> 0 then
      body := body || ' · ' || p_points || ' نقاط';
    end if;
    if p_matches is not null then
      body := body || ' · ' || p_matches || ' مباريات';
    end if;

    insert into public.president_notices (to_user, room_id, action_id, kind, club_id, title, body, season, matchday)
    values (the_manager, p_room, act_id, p_act, p_club, label, body, the_season, p_matchday);
  end if;

  return jsonb_build_object('ok', true, 'id', act_id);
end $function$;

CREATE OR REPLACE FUNCTION public.president_debt(p_room uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare out jsonb;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', m.club_id,
    'user_id', m.user_id,
    'manager_name', c.manager_name,
    'debt', coalesce((
      select sum(l.principal + l.interest + l.fees + l.penalties - l.paid)
      from public.bank_loans l
      where l.user_id = m.user_id and l.status = 'active'
    ), 0),
    'loans', coalesce((
      select count(*) from public.bank_loans l
      where l.user_id = m.user_id and l.status = 'active'
    ), 0)
  ) order by c.manager_name nulls last), '[]'::jsonb) into out
  from public.room_members m
  left join public.manager_contracts c on c.user_id = m.user_id
  where m.room_id = p_room;

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.president_interest(p_room uuid, p_club text, p_rate numeric, p_reason text DEFAULT ''::text, p_matchday integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_manager uuid;
  v_league text;
  v_season text;
  v_debt numeric;
  v_charge numeric;
  v_after numeric;
  v_diff numeric;
  v_act uuid;
  v_body text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;
  if p_rate is null or p_rate < 1 or p_rate > 50 then
    raise exception 'The rate must be between 1 and 50' using errcode = '22023';
  end if;

  select league_id, season into v_league, v_season from public.rooms where id = p_room;

  select user_id into v_manager from public.room_members where room_id = p_room and club_id = p_club;
  if v_manager is null then
    raise exception 'That club is not in this league' using errcode = '22023';
  end if;

  select coalesce(sum(l.principal + l.interest + l.fees + l.penalties - l.paid), 0)
    into v_debt
  from public.bank_loans l
  where l.user_id = v_manager and l.status = 'active';

  -- nothing owed, nothing to charge: the office says so plainly instead of writing a zero act
  if v_debt <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_debt', 'debt', 0);
  end if;

  v_charge := round(v_debt * p_rate / 100.0, 2);

  -- spread the charge over the loans in proportion to what each one owes
  update public.bank_loans l
     set penalties = l.penalties + round(v_charge * ((l.principal + l.interest + l.fees + l.penalties - l.paid) / v_debt), 2)
   where l.user_id = v_manager and l.status = 'active';

  -- proportional rounding can lose a cent: put the difference on the largest loan
  select coalesce(sum(l.principal + l.interest + l.fees + l.penalties - l.paid), 0)
    into v_after
  from public.bank_loans l
  where l.user_id = v_manager and l.status = 'active';

  v_diff := round(v_debt + v_charge - v_after, 2);
  if v_diff <> 0 then
    update public.bank_loans
       set penalties = penalties + v_diff
     where id = (
       select l.id from public.bank_loans l
       where l.user_id = v_manager and l.status = 'active'
       order by (l.principal + l.interest + l.fees + l.penalties - l.paid) desc
       limit 1
     );
    v_after := v_after + v_diff;
  end if;

  -- the bank's own ledger records why the debt grew
  insert into public.bank_events (user_id, league_id, club_id, kind, amount, debt, note, season, matchday)
  values (v_manager, v_league, p_club, 'president_interest', 0, v_charge,
          'فائدة على الدين · ' || trim(trailing '.' from to_char(p_rate, 'FM999.9')) || '%', v_season, p_matchday);

  insert into public.president_actions
    (president_id, room_id, season, matchday, act, club_id, amount, debt, points, rate, reason)
  values
    (auth.uid(), p_room, v_season, p_matchday, 'interest', p_club,
     round(v_charge * 1000000, 2), 0, 0, p_rate, coalesce(p_reason, ''))
  returning id into v_act;

  v_body := 'فائدة ' || trim(trailing '.' from to_char(p_rate, 'FM999.9')) || '% على الدين: ' ||
            trim(trailing '.' from to_char(v_charge, 'FM999,999,999.99')) || ' مليون يورو. الدين من ' ||
            trim(trailing '.' from to_char(v_debt, 'FM999,999,999.99')) || ' إلى ' ||
            trim(trailing '.' from to_char(v_after, 'FM999,999,999.99')) || ' مليون يورو';
  if coalesce(p_reason, '') <> '' then
    v_body := p_reason || ' · ' || v_body;
  end if;

  insert into public.president_notices (to_user, room_id, action_id, kind, club_id, title, body, season, matchday)
  values (v_manager, p_room, v_act, 'interest', p_club, 'فائدة على الدين', v_body, v_season, p_matchday);

  return jsonb_build_object('ok', true, 'id', v_act, 'debt_before', v_debt, 'charge', v_charge, 'debt_after', v_after);
end $function$;

CREATE OR REPLACE FUNCTION public.president_join(the_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  r record;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select id, league_id, season into r from public.rooms where upper(code) = upper(trim(the_code));
  if r is null then
    return jsonb_build_object('ok', false, 'reason', 'no league with that code');
  end if;

  insert into public.president_rooms (president_id, room_id) values (auth.uid(), r.id)
    on conflict do nothing;

  return jsonb_build_object('ok', true, 'room_id', r.id, 'league_id', r.league_id, 'season', r.season);
end $function$;

CREATE OR REPLACE FUNCTION public.president_mark_seen(p_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  update public.president_notices set seen = true where id = p_id and to_user = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.president_money(p_room uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  out jsonb;
  r record;
  the_season text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select league_id, season into r from public.rooms where id = p_room;
  the_season := coalesce(r.season, '2026-2027');

  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', m.club_id,
    'user_id', m.user_id,
    'manager_name', c.manager_name,
    'score', coalesce((select p.score from public.bank_profile p
                       where p.user_id = m.user_id and p.league_id = r.league_id), 600),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', lm.matchday, 'home_club', lm.home_club, 'away_club', lm.away_club,
        'home_score', lm.home_score, 'away_score', lm.away_score, 'status', lm.status)
        order by lm.matchday)
      from public.league_matches lm
      where lm.user_id = m.user_id and lm.league_id = r.league_id and lm.season = the_season
    ), '[]'::jsonb),
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object('from_club', t.from_club, 'to_club', t.to_club, 'fee', t.fee))
      from public.transfers t
      where t.user_id = m.user_id and (t.league_id is null or t.league_id = r.league_id)
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select sum(f.income) from public.friendlies f
      where f.user_id = m.user_id and (f.home_club = m.club_id or f.away_club = m.club_id)
    ), 0),
    'awards', coalesce((
      select sum(w.prize) from public.season_awards w
      where w.user_id = m.user_id and w.club_id = m.club_id
    ), 0),
    'renewals', coalesce((
      select sum(rr.fee) from public.contract_renewals rr
      where rr.user_id = m.user_id and rr.club_id = m.club_id
    ), 0) + coalesce((
      select sum(a.fee) from public.analyst_reports a
      where a.user_id = m.user_id and a.club_id = m.club_id
    ), 0),
    'loans', coalesce((
      select jsonb_agg(to_jsonb(l)) from public.bank_loans l
      where l.user_id = m.user_id and l.league_id = r.league_id
    ), '[]'::jsonb)
  ) order by c.manager_name nulls last), '[]'::jsonb) into out
  from public.room_members m
  left join public.manager_contracts c on c.user_id = m.user_id
  where m.room_id = p_room;

  return jsonb_build_object('ok', true, 'season', the_season, 'league_id', r.league_id, 'clubs', out);
end $function$;

CREATE OR REPLACE FUNCTION public.president_rooms()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare out jsonb;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', r.id,
    'code', r.code,
    'league_id', r.league_id,
    'season', r.season,
    'joined_at', pr.joined_at
  ) order by pr.joined_at desc), '[]'::jsonb) into out
  from public.president_rooms pr
  join public.rooms r on r.id = pr.room_id
  where pr.president_id = auth.uid();

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.president_state(p_room uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  out jsonb;
  r record;
  the_season text;
begin
  if not public.is_president() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.president_rooms where president_id = auth.uid() and room_id = p_room) then
    raise exception 'Not your league' using errcode = '42501';
  end if;

  select league_id, season into r from public.rooms where id = p_room;
  the_season := coalesce(r.season, '2026-2027');

  select jsonb_build_object(
    'ok', true,
    'room_id', p_room,
    'league_id', r.league_id,
    'season', the_season,
    'clubs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'club_id', m.club_id,
        'user_id', m.user_id,
        'manager_name', c.manager_name,
        'avatar', c.avatar) order by c.manager_name nulls last)
      from public.room_members m
      left join public.manager_contracts c on c.user_id = m.user_id
      where m.room_id = p_room
    ), '[]'::jsonb),
    'fixtures', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', f.matchday, 'home_club', f.home_club,
        'away_club', f.away_club, 'kickoff_at', f.kickoff_at) order by f.matchday, f.kickoff_at)
      from public.room_fixtures f
      where f.room_id = p_room and f.season = the_season
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'matchday', lm.matchday, 'home_club', lm.home_club, 'away_club', lm.away_club,
        'home_score', lm.home_score, 'away_score', lm.away_score, 'status', lm.status))
      from public.league_matches lm
      join public.room_members m on m.user_id = lm.user_id and m.room_id = p_room
      where lm.season = the_season
    ), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'act', a.act, 'club_id', a.club_id, 'amount', a.amount,
        'debt', a.debt, 'points', a.points, 'matches', a.matches,
        'player_id', a.player_id, 'reason', a.reason,
        'matchday', a.matchday, 'season', a.season, 'created_at', a.created_at)
        order by a.created_at desc)
      from public.president_actions a
      where a.room_id = p_room
    ), '[]'::jsonb)
  ) into out;

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.process_loan_penalties(p_game_day integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u uuid := _bank_begin();
  l loans; late int; target int; s int;
  v_fine numeric; v_pts int; v_delta int; v_out jsonb := '[]'::jsonb;
begin
  for l in select * from loans
            where user_id = u and status = 'active' and due_game_day < p_game_day
            for update
  loop
    late   := p_game_day - l.due_game_day;
    target := case when late >= 46 then 5 when late >= 31 then 4
                   when late >= 16 then 3 when late >= 8  then 2 else 1 end;
    s := l.penalty_stage;
    while s < target loop
      s := s + 1;
      v_fine  := (case s when 1 then 0.05 when 2 then 0.10 when 3 then 0.05 else 0 end) * l.principal;
      v_pts   := case when s = 5 then 3 else 0 end;
      v_delta := case s when 1 then -30 when 2 then -60 when 3 then -100 when 4 then -150 else -100 end;

      insert into loan_penalties(loan_id, user_id, stage, kind, amount, points_deducted, game_day)
      values (l.id, u, s,
              (array['late_fine_1','late_fine_2','transfer_freeze','financial_crisis','points_deduction'])[s],
              v_fine, v_pts, p_game_day)
      on conflict (loan_id, stage) do nothing;

      if found then
        update loans set penalty_stage = s, fines_amount = fines_amount + v_fine where id = l.id;
        perform _bank_score(u, v_delta);
        v_out := v_out || jsonb_build_object('loan_id', l.id, 'stage', s, 'fine', v_fine, 'points', v_pts);
      end if;
    end loop;
  end loop;
  return jsonb_build_object('new_stages', v_out);
end $function$;

CREATE OR REPLACE FUNCTION public.quote_loan(p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid := auth.uid(); v_score int; v_rate numeric; v_int numeric;
begin
  if u is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select coalesce((select score from credit_scores where user_id = u), 600) into v_score;
  v_rate := bank_rate(p_amount, v_score);
  v_int  := round(p_amount * v_rate / 100);
  return jsonb_build_object('rate', v_rate, 'interest', v_int,
                            'total_due', p_amount + v_int, 'credit_score', v_score);
end $function$;

CREATE OR REPLACE FUNCTION public.quote_reschedule(p_loan uuid, p_days integer, p_game_day integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid := auth.uid(); l loans; v_out numeric; v_fee numeric; v_new int;
begin
  select * into l from loans where id = p_loan and user_id = u and status = 'active';
  if not found then raise exception 'LOAN_NOT_FOUND'; end if;
  v_out := l.principal + l.interest_amount + l.fines_amount + l.reschedule_fees - l.paid_amount;
  v_fee := bank_reschedule_fee(v_out, p_days);
  if v_fee is null then raise exception 'BAD_EXTENSION'; end if;   -- المسموح 15 / 30 / 60 يوم
  v_new := greatest(l.due_game_day, p_game_day) + p_days;
  return jsonb_build_object('fee', v_fee, 'old_due_day', l.due_game_day, 'new_due_day', v_new,
                            'new_total_outstanding', v_out + v_fee);
end $function$;

CREATE OR REPLACE FUNCTION public.renewal_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is null then return new; end if;
  new.created_at := now();
  if new.wage < 0 or new.wage > 60 then
    raise exception 'Impossible wage' using errcode = 'P0001';
  end if;
  new.fee := round(new.wage * 0.5, 2);
  if (select count(*) from public.contract_renewals where user_id = new.user_id and created_at > now() - interval '1 minute') >= 12 then
    raise exception 'Too many requests, wait a moment' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.repay_loan(p_loan uuid, p_amount numeric, p_game_day integer, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u uuid := _bank_begin();
  v_tx loan_transactions; l loans; v_out numeric; v_pay numeric; v_left numeric;
begin
  select * into v_tx from loan_transactions where user_id = u and idempotency_key = p_key;
  if found then
    return jsonb_build_object('applied', false, 'loan_id', v_tx.loan_id);
  end if;

  select * into l from loans where id = p_loan and user_id = u and status = 'active' for update;
  if not found then raise exception 'LOAN_NOT_FOUND'; end if;

  v_out := l.principal + l.interest_amount + l.fines_amount + l.reschedule_fees - l.paid_amount;
  v_pay := least(p_amount, v_out);
  if v_pay <= 0 then raise exception 'BAD_AMOUNT'; end if;
  v_left := v_out - v_pay;

  update loans
     set paid_amount = paid_amount + v_pay,
         status  = case when v_left <= 0 then 'paid' else 'active' end,
         paid_at = case when v_left <= 0 then now() else null end
   where id = l.id;

  insert into loan_transactions(user_id, loan_id, kind, amount, cash_delta, game_day, season, idempotency_key)
  values (u, l.id, 'repay', v_pay, -v_pay, p_game_day, l.season, p_key);

  if v_left <= 0 then   -- سداد كامل: القيود بتزول لوحدها لأنها مبنية على القروض النشطة
    perform _bank_score(u, case when p_game_day <= l.due_game_day then 40 else 10 end);
  end if;

  return jsonb_build_object('applied', true, 'paid', v_pay, 'remaining', v_left,
                            'cash_delta', -v_pay, 'fully_paid', v_left <= 0);
end $function$;

CREATE OR REPLACE FUNCTION public.report_balance(p_league text, p_balance numeric, p_stamp timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.club_wallets (user_id, league_id, balance, stamp)
    values (auth.uid(), p_league, round(p_balance, 1), least(coalesce(p_stamp, now()), now()))
  on conflict (user_id, league_id) do update
    set balance = excluded.balance, stamp = excluded.stamp
    where excluded.stamp >= public.club_wallets.stamp;
end $function$;

CREATE OR REPLACE FUNCTION public.request_loan(p_amount numeric, p_season text, p_club text, p_game_day integer, p_mid_day integer, p_season_len integer, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u uuid := _bank_begin();
  v_tx loan_transactions; v_score int; v_rate numeric; v_int numeric; v_due int; v_id uuid;
begin
  select * into v_tx from loan_transactions where user_id = u and idempotency_key = p_key;
  if found then
    return jsonb_build_object('applied', false, 'loan_id', v_tx.loan_id);
  end if;

  if exists (select 1 from loans where user_id = u and status = 'active' and penalty_stage >= 2) then
    raise exception 'LOANS_BLOCKED';
  end if;
  if p_amount < 10 * bank_unit() or p_amount > 300 * bank_unit() then
    raise exception 'AMOUNT_OUT_OF_RANGE';
  end if;
  if p_season_len is null or p_season_len <= 0 then raise exception 'BAD_CALENDAR'; end if;

  select score into v_score from credit_scores where user_id = u;
  if v_score < 300 and p_amount > 50 * bank_unit() then raise exception 'LIMIT_BY_CREDIT'; end if;

  v_rate := bank_rate(p_amount, v_score);
  v_int  := round(p_amount * v_rate / 100);          -- فائدة مرة واحدة على الأصل
  -- قبل منتصف الموسم => منتصف الموسم الحالي، وإلا => منتصف الموسم التالي
  v_due  := case when p_game_day < p_mid_day then p_mid_day else p_mid_day + p_season_len end;

  insert into loans(user_id, club_id, season, principal, interest_rate, interest_amount,
                    start_game_day, due_game_day)
  values (u, p_club, p_season, p_amount, v_rate, v_int, p_game_day, v_due)
  returning id into v_id;

  insert into loan_transactions(user_id, loan_id, kind, amount, cash_delta, game_day, season, idempotency_key)
  values (u, v_id, 'disburse', p_amount, p_amount, p_game_day, p_season, p_key);

  return jsonb_build_object('applied', true, 'loan_id', v_id, 'rate', v_rate,
         'interest', v_int, 'total_due', p_amount + v_int,
         'due_game_day', v_due, 'cash_delta', p_amount);
end $function$;

CREATE OR REPLACE FUNCTION public.reschedule_loan(p_loan uuid, p_days integer, p_game_day integer, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u uuid := _bank_begin();
  v_tx loan_transactions; l loans; v_out numeric; v_fee numeric; v_new int;
begin
  select * into v_tx from loan_transactions where user_id = u and idempotency_key = p_key;
  if found then return jsonb_build_object('applied', false, 'loan_id', v_tx.loan_id); end if;

  select * into l from loans where id = p_loan and user_id = u and status = 'active' for update;
  if not found then raise exception 'LOAN_NOT_FOUND'; end if;
  if l.penalty_stage >= 2 then raise exception 'RESCHEDULE_NOT_ALLOWED'; end if;

  v_out := l.principal + l.interest_amount + l.fines_amount + l.reschedule_fees - l.paid_amount;
  v_fee := bank_reschedule_fee(v_out, p_days);
  if v_fee is null then raise exception 'BAD_EXTENSION'; end if;
  v_new := greatest(l.due_game_day, p_game_day) + p_days;

  update loans set due_game_day = v_new, reschedule_fees = reschedule_fees + v_fee where id = l.id;
  insert into loan_reschedules(loan_id, user_id, old_due_day, new_due_day, extend_days, fee, game_day)
  values (l.id, u, l.due_game_day, v_new, p_days, v_fee, p_game_day);
  insert into loan_transactions(user_id, loan_id, kind, amount, cash_delta, game_day, season, idempotency_key)
  values (u, l.id, 'reschedule_fee', v_fee, 0, p_game_day, l.season, p_key);   -- الرسوم بتتضاف للدين

  return jsonb_build_object('applied', true, 'fee', v_fee, 'new_due_day', v_new);
end $function$;

CREATE OR REPLACE FUNCTION public.room_member_deals()
 RETURNS TABLE(id uuid, user_id uuid, season text, player_id text, from_club text, to_club text, fee numeric, kind text, matchday integer, created_at timestamp with time zone, league_id text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.user_id, t.season, t.player_id, t.from_club, t.to_club, t.fee, t.kind, t.matchday, t.created_at, t.league_id
  from public.transfers t
  where t.user_id <> auth.uid()
    and t.user_id in (
      select rm.user_id from public.room_members rm
      where rm.room_id in (select room_id from public.room_members where user_id = auth.uid())
    )
$function$;

CREATE OR REPLACE FUNCTION public.room_owner(p_room uuid, p_player text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o text;
begin
  o := public.room_signed_owner(p_room, p_player);
  if o is not null then return o; end if;
  select club_id into o from public.player_base_club where player_id = p_player;
  return coalesce(o, 'market');
end $function$;

CREATE OR REPLACE FUNCTION public.room_points(rid uuid, the_season text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb;
begin
  if not public.is_room_member(rid) then raise exception 'Not allowed' using errcode = '42501'; end if;

  select coalesce(jsonb_object_agg(club_id, pts), '{}'::jsonb) into out
  from (
    select club_id, sum(points)::int as pts
    from public.president_actions
    where room_id = rid and season = the_season and act = 'points' and club_id is not null
    group by club_id
  ) s;

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.room_preview(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.rooms;
begin
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then return null; end if;
  return json_build_object(
    'id', r.id, 'code', r.code, 'league_id', r.league_id, 'season', r.season,
    'owner', (select manager_name from public.manager_contracts where user_id = r.owner_id),
    'members', coalesce((
      select json_agg(json_build_object('user_id', m.user_id, 'club_id', m.club_id,
        'name', c.manager_name, 'avatar', c.avatar))
      from public.room_members m left join public.manager_contracts c on c.user_id = m.user_id
      where m.room_id = r.id), '[]'::json));
end $function$;

CREATE OR REPLACE FUNCTION public.room_record_deal(p_season text, p_player text, p_from text, p_to text, p_fee numeric, p_kind text, p_matchday integer, p_league text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_room uuid; v_club text; v_lg text;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_fee is null or p_fee < 0 or p_kind not in ('buy', 'sell') then raise exception 'NOT_ALLOWED: bad deal'; end if;
  select r.id, m.club_id, r.league_id into v_room, v_club, v_lg
    from public.rooms r join public.room_members m on m.room_id = r.id
    where m.user_id = v_uid and (r.league_id = p_league or (p_league is null and position('~' in r.league_id) = 0))
    limit 1;
  if v_room is null then
    insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
      values (v_uid, p_season, p_player, p_from, p_to, p_fee, p_kind, coalesce(p_matchday, 0), p_league);
    return 'solo';
  end if;

  if p_kind = 'buy' then
    if p_to <> v_club then raise exception 'NOT_ALLOWED: you can only sign players for your own club'; end if;
    if public._is_human_club(v_room, p_from) then raise exception 'NOT_ALLOWED: a player of another manager is bought through an offer'; end if;
    perform public._room_move(v_room, p_player, p_from, v_club, null, v_uid, p_fee,
      case when p_from = 'market' then 'market' else 'club_buy' end, p_season, p_matchday, null, null);
    perform public._buyer_checks(v_room, v_uid, v_club, v_lg, p_season, p_fee);
  else
    if p_from <> v_club then raise exception 'NOT_ALLOWED: you can only sell your own players'; end if;
    if public._is_human_club(v_room, p_to) then raise exception 'NOT_ALLOWED: sell to another manager through a listing'; end if;
    perform public._room_move(v_room, p_player, v_club, p_to, v_uid, null, p_fee,
      case when p_to = 'abroad' then 'abroad' else 'club_sell' end, p_season, p_matchday, null, null);
    if p_to <> 'abroad' then perform public._seller_checks(v_room, v_club, p_player); end if;
  end if;

  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id, created_at)
    values (v_uid, p_season, p_player, p_from, p_to, p_fee, p_kind, coalesce(p_matchday, 0), v_lg, clock_timestamp());
  return 'room';
end $function$;

CREATE OR REPLACE FUNCTION public.room_sign(p_room uuid, p_player text, p_from_club text, p_fee numeric, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); mine text; owner text; lg text; human boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select club_id into mine from public.room_members where room_id = p_room and user_id = uid;
  perform pg_advisory_xact_lock(hashtextextended(p_room::text || '|' || p_player, 0));
  perform set_config('gsm.deal', '1', true);
  perform public.check_buyer(p_room, coalesce(mine, ''), p_fee, p_balance, p_matchday, p_squad);
  -- the federation's registration ban, checked here so no button can step around it
  perform public.assert_can_register(mine, p_season, p_matchday, p_room);
  select league_id into lg from public.rooms where id = p_room;
  select exists (select 1 from public.room_members where room_id = p_room and club_id = p_from_club) into human;
  if human then raise exception 'That club is run by a manager: send an offer'; end if;
  -- a player somebody in this league already moved is not where this app thinks he is
  owner := public.room_signed_owner(p_room, p_player);
  if owner is not null and owner <> p_from_club then raise exception 'This player was just signed by another club'; end if;
  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (uid, p_season, p_player, p_from_club, mine, p_fee, 'buy', p_matchday, lg);
  insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
    values (p_room, p_player, mine, uid, now())
    on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = excluded.user_id, updated_at = now();
  update public.manager_listings set status = 'withdrawn' where room_id = p_room and player_id = p_player and status = 'open';
end $function$;

CREATE OR REPLACE FUNCTION public.room_signed_owner(p_room uuid, p_player text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o text; lg text;
begin
  select club_id into o from public.room_player_owner where room_id = p_room and player_id = p_player;
  if o is not null then return o; end if;
  select league_id into lg from public.rooms where id = p_room;
  select t.to_club into o from public.transfers t
    where t.player_id = p_player
      and t.user_id in (select user_id from public.room_members where room_id = p_room)
      and (t.league_id is null or split_part(t.league_id, '~', 1) = split_part(lg, '~', 1))
    order by t.created_at desc limit 1;
  return o;
end $function$;

CREATE OR REPLACE FUNCTION public.room_squad_count(p_room uuid, p_club text, p_pos text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with last as (
    select distinct on (player_id) player_id, to_club
    from public.room_transfers where room_id = p_room order by player_id, seq desc
  )
  select count(*)::int from (
    select b.player_id, b.pos from public.player_base_owner b
      where b.club_id = p_club and not exists (select 1 from last l where l.player_id = b.player_id)
    union all
    select l.player_id, b.pos from last l join public.player_base_owner b on b.player_id = l.player_id
      where l.to_club = p_club
  ) s where p_pos is null or s.pos = p_pos
$function$;

CREATE OR REPLACE FUNCTION public.room_transfer_log(p_room uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, season text, player_id text, from_club text, to_club text, fee numeric, matchday integer, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.season, t.player_id, t.from_club, t.to_club, t.fee, t.matchday, t.created_at
  from public.transfers t, public.rooms r
  where r.id = p_room and public.is_room_member(p_room)
    and (t.kind = 'buy' or t.to_club not in (select club_id from public.room_members where room_id = p_room))
    and t.user_id in (select user_id from public.room_members where room_id = p_room)
    and (t.league_id is null or split_part(t.league_id, '~', 1) = split_part(r.league_id, '~', 1))
  order by t.created_at desc
  limit least(p_limit, 500)
$function$;

CREATE OR REPLACE FUNCTION public.save_push_token(p_token text, p_platform text DEFAULT 'android'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), coalesce(p_platform, 'android'), now())
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.send_room_offer(p_room uuid, p_seller_club text, p_player text, p_amount numeric, p_season text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_club text; v_seller uuid; v_lg text; v_avail numeric; v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select club_id into v_club from public.room_members where room_id = p_room and user_id = v_uid;
  if v_club is null then raise exception 'NOT_ALLOWED: you are not in this league'; end if;
  select user_id into v_seller from public.room_members where room_id = p_room and club_id = p_seller_club;
  if v_seller is null then raise exception 'NOT_ALLOWED: that club has no manager'; end if;
  if v_seller = v_uid then raise exception 'NOT_ALLOWED: you cannot make an offer to yourself'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 9999 then raise exception 'NOT_ALLOWED: bad offer'; end if;
  select league_id into v_lg from public.rooms where id = p_room;
  perform public._check_from(p_room, p_player, p_seller_club);
  if not public._window_open(v_uid, v_lg, p_season) then raise exception 'WINDOW_CLOSED: the transfer window is closed'; end if;
  if public._signing_banned(v_uid, v_lg) then raise exception 'SIGNING_BANNED: the bank has banned signings'; end if;
  v_avail := public._wallet_available(v_uid, v_lg);
  if v_avail is not null and p_amount > v_avail then raise exception 'INSUFFICIENT_FUNDS: you cannot afford this offer'; end if;
  insert into public.manager_offers (room_id, buyer_id, buyer_club, seller_id, seller_club, player_id, amount, season)
    values (p_room, v_uid, v_club, v_seller, p_seller_club, p_player, round(p_amount, 1), p_season) returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.server_now()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
AS $function$ select now() $function$;

CREATE OR REPLACE FUNCTION public.social_parent_ok(pid uuid, parent uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select parent is null or exists (select 1 from public.social_comments c where c.id = parent and c.post_id = pid)
$function$;

CREATE OR REPLACE FUNCTION public.social_post_visible(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.social_posts p where p.id = pid and public.social_sees(p.user_id))
$function$;

CREATE OR REPLACE FUNCTION public.social_reaction_parent_ok(pkey text, parent uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select parent is null or exists (
    select 1 from public.social_reactions r
    where r.id = parent and r.post_key = pkey and r.kind = 'comment')
$function$;

CREATE OR REPLACE FUNCTION public.social_sees(author uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select author = auth.uid()
    or exists (
      select 1 from public.room_members a join public.room_members b on a.room_id = b.room_id
      where a.user_id = auth.uid() and b.user_id = author)
    or exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester = auth.uid() and f.addressee = author) or (f.addressee = auth.uid() and f.requester = author)))
$function$;

CREATE OR REPLACE FUNCTION public.solo_sign(p_player text, p_from_club text, p_fee numeric, p_season text, p_matchday integer, p_balance numeric, p_squad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  mine text;
  lg text;
  v_bal numeric := p_balance;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_fee is null or p_fee < 0 then raise exception 'Bad fee'; end if;

  select selected_club, selected_league into mine, lg
    from public.manager_contracts where user_id = uid;
  if mine is null then raise exception 'No club'; end if;

  -- this is the manager's own career: a shared league signs through room_sign, not here
  if exists (select 1 from public.manager_contracts where user_id = uid and room_id is not null) then
    raise exception 'Use the shared league path';
  end if;

  if not public.window_open(p_matchday) then raise exception 'The transfer window is closed'; end if;
  if coalesce(p_squad, 0) >= 35 then raise exception 'Your squad is full (35 players)'; end if;

  -- the money is the server's own number whenever the wallet it wrote is still fresh
  if public.wallet_fresh(uid, lg) then
    v_bal := coalesce(public._wallet_available(uid, lg), p_balance);
  end if;
  if v_bal is null or p_fee > v_bal then raise exception 'Your club cannot afford this fee'; end if;

  if to_regclass('public.bank_loans') is not null then
    if exists (select 1 from public.bank_loans where user_id = uid and status = 'active' and stage >= 3) then
      raise exception 'The bank has banned signings until your debt is paid';
    end if;
  end if;

  -- the federation's registration ban, the same check the shared league makes
  perform public.assert_can_register(mine, p_season, p_matchday, null);

  insert into public.transfers (user_id, season, player_id, from_club, to_club, fee, kind, matchday, league_id)
    values (uid, p_season, p_player, p_from_club, mine, p_fee, 'buy', p_matchday, lg);
end $function$;

CREATE OR REPLACE FUNCTION public.stadium_tifo_change(p_user uuid, p_league text, p_club text, p_room uuid, p_section text, p_version uuid, p_path text, p_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a record; existing public.stadium_tifos; saved public.stadium_tifos;
begin
  select selected_league, selected_club, room_id into a from public.manager_contracts
  where user_id = p_user for share;
  if not found or a.selected_league is distinct from p_league or a.selected_club is distinct from p_club
    or a.room_id is distinct from p_room then
    raise exception using errcode = '42501', message = 'Stadium career changed';
  end if;
  if p_room is not null then
    perform 1 from public.room_members as m join public.rooms as r on r.id = m.room_id
      where m.room_id = p_room and m.user_id = p_user and m.club_id = p_club and r.league_id = p_league for share of m, r;
    if not found then raise exception using errcode = '42501', message = 'Stadium club membership changed'; end if;
  end if;
  if p_section is null or p_section not in ('goal_end', 'left_sideline', 'right_sideline') then
    raise exception using errcode = '22023', message = 'Invalid section';
  end if;
  if p_path is not null and (p_hash is null or split_part(p_path, '/', 1) is distinct from p_user::text) then
    raise exception using errcode = '22023', message = 'Invalid artwork path';
  end if;

  -- Serialize across the club's three sections; version and deduplication are checked below.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_room, case when p_room is null then p_user end, p_league, p_club)::text, 0));
  select * into existing from public.stadium_tifos t where t.club_id = p_club and t.league_id = p_league
    and t.room_id is not distinct from p_room and t.section = p_section
    and t.owner_user_id is not distinct from (case when p_room is null then p_user end);
  if p_version is distinct from existing.version then
    raise exception using errcode = '40001', message = 'Stadium artwork changed';
  end if;
  if p_path is null then
    if existing.id is null then raise exception using errcode = '22023', message = 'No artwork to remove'; end if;
    delete from public.stadium_tifos where id = existing.id;
  elsif existing.id is null then
    insert into public.stadium_tifos (owner_user_id, room_id, league_id, club_id, section, object_path, artwork_hash, updated_by)
    values (case when p_room is null then p_user end, p_room, p_league, p_club, p_section, p_path, p_hash, p_user) returning * into saved;
  else
    update public.stadium_tifos set object_path = p_path, artwork_hash = p_hash, version = gen_random_uuid(),
      updated_at = now(), updated_by = p_user where id = existing.id returning * into saved;
  end if;
  return jsonb_build_object('previous_path', existing.object_path, 'row', case when saved.id is null then null else to_jsonb(saved) end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.training_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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

CREATE OR REPLACE FUNCTION public.transfers_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record;
begin
  if coalesce(current_setting('gsm.deal', true), '') = '1' then return new; end if;
  for r in
    select rm.room_id from public.room_members rm join public.rooms ro on ro.id = rm.room_id
    where rm.user_id = new.user_id
      and (new.league_id is null or split_part(ro.league_id, '~', 1) = split_part(new.league_id, '~', 1))
  loop
    if new.kind = 'buy' then raise exception 'In a shared league, signings go through the transfer market'; end if;
    if public.room_owner(r.room_id, new.player_id) <> new.from_club then
      raise exception 'He is not at your club any more';
    end if;
  end loop;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.transfers_one_per_club()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.kind <> 'buy' then return new; end if;
  if new.from_club is null or new.from_club in ('', 'market') then return new; end if;

  -- one lock per buyer and club: two signings cannot pass the check at the same moment
  perform pg_advisory_xact_lock(hashtextextended('oneclub|' || new.user_id::text || '|' || new.from_club, 0));

  if exists (
    select 1 from public.transfers t
    where t.user_id = new.user_id
      and t.kind = 'buy'
      and t.from_club = new.from_club
      and t.season = new.season
      and coalesce(t.matchday, 0) = coalesce(new.matchday, 0)
      and split_part(coalesce(t.league_id, ''), '~', 1) = split_part(coalesce(new.league_id, ''), '~', 1)
  ) then
    raise exception 'You already signed a player from this club in this matchday';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.transfers_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; holder uuid;
begin
  for r in
    select rm.room_id from public.room_members rm join public.rooms ro on ro.id = rm.room_id
    where rm.user_id = new.user_id
      and (new.league_id is null or split_part(ro.league_id, '~', 1) = split_part(new.league_id, '~', 1))
  loop
    if new.kind = 'buy' then holder := new.user_id;
    else select user_id into holder from public.room_members where room_id = r.room_id and club_id = new.to_club;
    end if;
    insert into public.room_player_owner (room_id, player_id, club_id, user_id, updated_at)
      values (r.room_id, new.player_id, new.to_club, holder, now())
      on conflict (room_id, player_id) do update set club_id = excluded.club_id, user_id = excluded.user_id, updated_at = now();
    update public.manager_listings set status = 'withdrawn' where room_id = r.room_id and player_id = new.player_id and status = 'open';
    update public.manager_offers set status = 'rejected', updated_at = now()
      where room_id = r.room_id and player_id = new.player_id and status in ('open', 'countered');
  end loop;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.transfers_unowned()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.room_player_owner where player_id = old.player_id and club_id = old.to_club
    and room_id in (select room_id from public.room_members where user_id = old.user_id);
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.wallet_fresh(p_user uuid, p_league text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.club_wallets w
    where w.user_id = p_user and w.league_id = p_league and w.stamp > now() - interval '2 minutes'
  )
$function$;

CREATE OR REPLACE FUNCTION public.wallet_stamp()
 RETURNS timestamp with time zone
 LANGUAGE sql
AS $function$ select clock_timestamp() $function$;

CREATE OR REPLACE FUNCTION public.window_open(p_matchday integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select true
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_room_listing(p_listing uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.manager_listings set status = 'withdrawn'
    where id = p_listing and seller_id = auth.uid() and status = 'open';
  if not found then raise exception 'NOT_AVAILABLE: that listing is not open any more'; end if;
end $function$;

-- Triggers
CREATE TRIGGER analyst_guard_trg BEFORE INSERT ON public.analyst_reports FOR EACH ROW EXECUTE FUNCTION analyst_guard();
CREATE TRIGGER competition_lock_trg BEFORE UPDATE ON public.continental_matches FOR EACH ROW EXECUTE FUNCTION competition_lock();
CREATE TRIGGER continental_matches_guard_trg BEFORE INSERT OR UPDATE ON public.continental_matches FOR EACH ROW EXECUTE FUNCTION competition_match_guard();
CREATE TRIGGER renewal_guard_trg BEFORE INSERT ON public.contract_renewals FOR EACH ROW EXECUTE FUNCTION renewal_guard();
CREATE TRIGGER competition_lock_trg BEFORE UPDATE ON public.cup_matches FOR EACH ROW EXECUTE FUNCTION competition_lock();
CREATE TRIGGER cup_matches_guard_trg BEFORE INSERT OR UPDATE ON public.cup_matches FOR EACH ROW EXECUTE FUNCTION competition_match_guard();
CREATE TRIGGER competition_lock_trg BEFORE UPDATE ON public.euro_matches FOR EACH ROW EXECUTE FUNCTION competition_lock();
CREATE TRIGGER euro_matches_guard_trg BEFORE INSERT OR UPDATE ON public.euro_matches FOR EACH ROW EXECUTE FUNCTION competition_match_guard();
CREATE TRIGGER friendly_guard_trg BEFORE INSERT ON public.friendlies FOR EACH ROW EXECUTE FUNCTION friendly_guard();
CREATE TRIGGER friendly_lock_trg BEFORE INSERT ON public.friendlies FOR EACH ROW EXECUTE FUNCTION friendly_lock();
CREATE TRIGGER "friend-message-push" AFTER INSERT ON public.friendly_notices FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request('https://sjalvvowzcokiyozcwrc.supabase.co/functions/v1/send-push', 'POST', '{"Content-type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqYWx2dm93emNva2l5b3pjd3JjIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MzU1NTI3OSwiZXhwIjoyMTA5MTMxMjc5fQ.NXr8uBBO0rmdiuA1AKIfRJxBwBoG13Umvb3cKw8V3hw"}', '{}', '5000');
CREATE TRIGGER league_match_guard_trg BEFORE INSERT OR UPDATE ON public.league_matches FOR EACH ROW EXECUTE FUNCTION league_match_guard();
CREATE TRIGGER league_match_lock_trg BEFORE UPDATE ON public.league_matches FOR EACH ROW EXECUTE FUNCTION league_match_lock();
CREATE TRIGGER award_guard_trg BEFORE INSERT ON public.season_awards FOR EACH ROW EXECUTE FUNCTION award_guard();
CREATE TRIGGER awards_update_guard_trg BEFORE UPDATE ON public.season_awards FOR EACH ROW EXECUTE FUNCTION awards_update_guard();
CREATE TRIGGER training_guard_trg BEFORE INSERT ON public.training_sessions FOR EACH ROW EXECUTE FUNCTION training_guard();
CREATE TRIGGER transfers_guard_trg BEFORE INSERT ON public.transfers FOR EACH ROW EXECUTE FUNCTION transfers_guard();
CREATE TRIGGER transfers_one_per_club_trg BEFORE INSERT ON public.transfers FOR EACH ROW EXECUTE FUNCTION transfers_one_per_club();
CREATE TRIGGER transfers_owner_trg AFTER INSERT ON public.transfers FOR EACH ROW EXECUTE FUNCTION transfers_owner();
CREATE TRIGGER transfers_unowned_trg AFTER DELETE ON public.transfers FOR EACH ROW EXECUTE FUNCTION transfers_unowned();

-- Row level security
alter table public.achievements_unlocked enable row level security;
alter table public.admins enable row level security;
alter table public.analyst_reports enable row level security;
alter table public.availability_clears enable row level security;
alter table public.bank_events enable row level security;
alter table public.bank_loans enable row level security;
alter table public.bank_profile enable row level security;
alter table public.caf_competitions enable row level security;
alter table public.caf_entrants enable row level security;
alter table public.caf_ties enable row level security;
alter table public.club_wallets enable row level security;
alter table public.continental_matches enable row level security;
alter table public.continental_seasons enable row level security;
alter table public.contract_renewals enable row level security;
alter table public.credit_scores enable row level security;
alter table public.cup_matches enable row level security;
alter table public.cup_result_pins enable row level security;
alter table public.cup_tie_events enable row level security;
alter table public.device_push_tokens enable row level security;
alter table public.euro_matches enable row level security;
alter table public.euro_seasons enable row level security;
alter table public.friendlies enable row level security;
alter table public.friendly_notices enable row level security;
alter table public.friendships enable row level security;
alter table public.halftime_used enable row level security;
alter table public.league_matches enable row level security;
alter table public.loan_penalties enable row level security;
alter table public.loan_reschedules enable row level security;
alter table public.loan_transactions enable row level security;
alter table public.loans enable row level security;
alter table public.manager_careers enable row level security;
alter table public.manager_contracts enable row level security;
alter table public.manager_listings enable row level security;
alter table public.manager_offers enable row level security;
alter table public.manager_prefs enable row level security;
alter table public.manager_trophies enable row level security;
alter table public.match_lineups enable row level security;
alter table public.player_base_club enable row level security;
alter table public.player_base_owner enable row level security;
alter table public.president_actions enable row level security;
alter table public.president_notices enable row level security;
alter table public.president_rooms enable row level security;
alter table public.presidents enable row level security;
alter table public.press_quotes enable row level security;
alter table public.push_tokens enable row level security;
alter table public.room_fixtures enable row level security;
alter table public.room_members enable row level security;
alter table public.room_player_owner enable row level security;
alter table public.room_results enable row level security;
alter table public.room_squad_values enable row level security;
alter table public.room_transfers enable row level security;
alter table public.rooms enable row level security;
alter table public.round_tifos enable row level security;
alter table public.season_awards enable row level security;
alter table public.season_prizes enable row level security;
alter table public.season_turns enable row level security;
alter table public.social_comments enable row level security;
alter table public.social_likes enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_reactions enable row level security;
alter table public.stadium_tifos enable row level security;
alter table public.training_sessions enable row level security;
alter table public.transfer_listings enable row level security;
alter table public.transfers enable row level security;
alter table public.trophies enable row level security;

-- Policies
create policy "ach add" on public.achievements_unlocked as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "ach read" on public.achievements_unlocked as permissive for select to authenticated using (auth.uid() = user_id);
create policy "analyst add own" on public.analyst_reports as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "analyst delete own" on public.analyst_reports as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "analyst read own" on public.analyst_reports as permissive for select to authenticated using (auth.uid() = user_id);
create policy "availability clears read" on public.availability_clears as permissive for select to authenticated using true;
create policy "bank events read" on public.bank_events as permissive for select to authenticated using (auth.uid() = user_id);
create policy "bank loans read" on public.bank_loans as permissive for select to authenticated using (auth.uid() = user_id);
create policy "bank profile read" on public.bank_profile as permissive for select to authenticated using (auth.uid() = user_id);
create policy "room reads caf competitions" on public.caf_competitions as permissive for select to authenticated using is_room_member(room_id);
create policy "room reads caf entrants" on public.caf_entrants as permissive for select to authenticated using is_room_member(room_id);
create policy "room reads caf ties" on public.caf_ties as permissive for select to authenticated using is_room_member(room_id);
create policy "wallet read" on public.club_wallets as permissive for select to authenticated using (auth.uid() = user_id);
create policy "own deletes" on public.continental_matches as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "own rows" on public.continental_matches as permissive for select to authenticated using ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "own updates" on public.continental_matches as permissive for update to authenticated using ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "own writes" on public.continental_matches as permissive for insert to authenticated with check ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "own deletes" on public.continental_seasons as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "own rows" on public.continental_seasons as permissive for select to authenticated using ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "own updates" on public.continental_seasons as permissive for update to authenticated using ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "own writes" on public.continental_seasons as permissive for insert to authenticated with check ((auth.uid() = user_id) OR (room_id IN ( SELECT room_members.room_id    FROM room_members   WHERE (room_members.user_id = auth.uid()))));
create policy "career reset" on public.contract_renewals as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "renewals add" on public.contract_renewals as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "renewals read" on public.contract_renewals as permissive for select to authenticated using (auth.uid() = user_id);
create policy "credit read own" on public.credit_scores as permissive for select to public using (auth.uid() = user_id);
create policy "Managers add own cup ties" on public.cup_matches as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers can delete own cup matches" on public.cup_matches as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "Managers play own cup ties" on public.cup_matches as permissive for update to authenticated using ((auth.uid() = user_id) AND (now() >= kickoff_at)) with check (auth.uid() = user_id);
create policy "Managers read own cup" on public.cup_matches as permissive for select to authenticated using (auth.uid() = user_id);
create policy "cup tie events add" on public.cup_tie_events as permissive for insert to authenticated with check true;
create policy "cup tie events read" on public.cup_tie_events as permissive for select to authenticated using true;
create policy "Users can add own push tokens" on public.device_push_tokens as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can delete own push tokens" on public.device_push_tokens as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "Users can update own push tokens" on public.device_push_tokens as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can view own push tokens" on public.device_push_tokens as permissive for select to authenticated using (auth.uid() = user_id);
create policy "own rows" on public.euro_matches as permissive for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows" on public.euro_seasons as permissive for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "career reset" on public.friendlies as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "friendlies add" on public.friendlies as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "friendlies delete" on public.friendlies as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "friendlies read" on public.friendlies as permissive for select to authenticated using (auth.uid() = user_id);
create policy "notices read" on public.friendly_notices as permissive for select to authenticated using (auth.uid() = to_user);
create policy "notices seen" on public.friendly_notices as permissive for update to authenticated using (auth.uid() = to_user) with check (auth.uid() = to_user);
create policy "notices send" on public.friendly_notices as permissive for insert to authenticated with check ((auth.uid() = from_user) AND (EXISTS ( SELECT 1    FROM (room_members a      JOIN room_members b ON ((a.room_id = b.room_id)))   WHERE ((a.user_id = auth.uid()) AND (b.user_id = friendly_notices.to_user)))));
create policy "friends answer" on public.friendships as permissive for update to authenticated using (auth.uid() = addressee) with check (auth.uid() = addressee);
create policy "friends read" on public.friendships as permissive for select to authenticated using ((auth.uid() = requester) OR (auth.uid() = addressee));
create policy "friends remove" on public.friendships as permissive for delete to authenticated using ((auth.uid() = requester) OR (auth.uid() = addressee));
create policy "friends request" on public.friendships as permissive for insert to authenticated with check ((auth.uid() = requester) AND (status = 'pending'::text));
create policy "Managers can delete own matches" on public.league_matches as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "Managers can insert own matches" on public.league_matches as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers can update own matches" on public.league_matches as permissive for update to authenticated using ((auth.uid() = user_id) AND ((kickoff_at IS NULL) OR (now() >= kickoff_at))) with check (auth.uid() = user_id);
create policy "Managers can view own matches" on public.league_matches as permissive for select to authenticated using (auth.uid() = user_id);
create policy "Users can create their own league matches" on public.league_matches as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own league matches" on public.league_matches as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can view their own league matches" on public.league_matches as permissive for select to authenticated using (auth.uid() = user_id);
create policy "pen read own" on public.loan_penalties as permissive for select to public using (auth.uid() = user_id);
create policy "resch read own" on public.loan_reschedules as permissive for select to public using (auth.uid() = user_id);
create policy "tx read own" on public.loan_transactions as permissive for select to public using (auth.uid() = user_id);
create policy "loans read own" on public.loans as permissive for select to public using (auth.uid() = user_id);
create policy "career reset" on public.manager_careers as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "careers add" on public.manager_careers as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "careers edit" on public.manager_careers as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "careers read" on public.manager_careers as permissive for select to authenticated using (auth.uid() = user_id);
create policy "Managers can create their own contracts" on public.manager_contracts as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers can update their own contracts" on public.manager_contracts as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Managers can view their own contracts" on public.manager_contracts as permissive for select to authenticated using (auth.uid() = user_id);
create policy "Managers update own contract" on public.manager_contracts as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "mlist add" on public.manager_listings as permissive for insert to authenticated with check ((auth.uid() = seller_id) AND is_room_member(room_id));
create policy "mlist edit" on public.manager_listings as permissive for update to authenticated using (auth.uid() = seller_id) with check (auth.uid() = seller_id);
create policy "mlist read" on public.manager_listings as permissive for select to authenticated using is_room_member(room_id);
create policy "offers delete" on public.manager_offers as permissive for delete to authenticated using ((auth.uid() = buyer_id) OR (auth.uid() = seller_id));
create policy "offers read" on public.manager_offers as permissive for select to authenticated using ((auth.uid() = buyer_id) OR (auth.uid() = seller_id));
create policy "prefs add own" on public.manager_prefs as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "prefs change own" on public.manager_prefs as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "prefs delete own" on public.manager_prefs as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "prefs read own" on public.manager_prefs as permissive for select to authenticated using (auth.uid() = user_id);
create policy manager_trophies_read on public.manager_trophies as permissive for select to authenticated using true;
create policy "career reset" on public.match_lineups as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "lineups add" on public.match_lineups as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "lineups edit" on public.match_lineups as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "lineups read" on public.match_lineups as permissive for select to authenticated using (auth.uid() = user_id);
create policy "base club read" on public.player_base_club as permissive for select to authenticated using true;
create policy "base owner read" on public.player_base_owner as permissive for select to authenticated using true;
create policy "president actions append" on public.president_actions as permissive for insert to authenticated with check (auth.uid() = president_id);
create policy "president actions read" on public.president_actions as permissive for select to authenticated using ((auth.uid() = president_id) OR is_room_member(room_id));
create policy "president notices read" on public.president_notices as permissive for select to authenticated using (auth.uid() = to_user);
create policy "president notices seen" on public.president_notices as permissive for update to authenticated using (auth.uid() = to_user) with check (auth.uid() = to_user);
create policy "president rooms read" on public.president_rooms as permissive for select to authenticated using (auth.uid() = president_id);
create policy "president self" on public.presidents as permissive for select to authenticated using (auth.uid() = user_id);
create policy "career reset" on public.press_quotes as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "press add" on public.press_quotes as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "press edit" on public.press_quotes as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "press read" on public.press_quotes as permissive for select to authenticated using ((auth.uid() = user_id) OR ((room_id IS NOT NULL) AND is_room_member(room_id)));
create policy "push own" on public.push_tokens as permissive for select to authenticated using (auth.uid() = user_id);
create policy "fixtures add" on public.room_fixtures as permissive for insert to authenticated with check is_room_member(room_id);
create policy "fixtures read" on public.room_fixtures as permissive for select to authenticated using is_room_member(room_id);
create policy "members leave" on public.room_members as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "members read" on public.room_members as permissive for select to authenticated using is_room_member(room_id);
create policy "members update own" on public.room_members as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner read" on public.room_player_owner as permissive for select to authenticated using is_room_member(room_id);
create policy "results add" on public.room_results as permissive for insert to authenticated with check is_room_member(room_id);
create policy "results read" on public.room_results as permissive for select to authenticated using is_room_member(room_id);
create policy "results update" on public.room_results as permissive for update to authenticated using is_room_member(room_id) with check is_room_member(room_id);
create policy "squad values add" on public.room_squad_values as permissive for insert to authenticated with check (is_room_member(room_id) AND (user_id = auth.uid()));
create policy "squad values change" on public.room_squad_values as permissive for update to authenticated using (is_room_member(room_id) AND (user_id = auth.uid())) with check (is_room_member(room_id) AND (user_id = auth.uid()));
create policy "squad values read" on public.room_squad_values as permissive for select to authenticated using is_room_member(room_id);
create policy "room deals read" on public.room_transfers as permissive for select to authenticated using is_room_member(room_id);
create policy "rooms read" on public.rooms as permissive for select to authenticated using is_room_member(id);
create policy "awards add own" on public.season_awards as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "awards delete own" on public.season_awards as permissive for delete to authenticated using ((auth.uid() = user_id) AND (NOT (EXISTS ( SELECT 1    FROM league_matches lm   WHERE ((lm.user_id = season_awards.user_id) AND (lm.league_id = season_awards.league_id) AND (lm.season = season_awards.season))))));
create policy "awards read own" on public.season_awards as permissive for select to authenticated using (auth.uid() = user_id);
create policy "awards save closing own" on public.season_awards as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy season_prizes_read on public.season_prizes as permissive for select to authenticated using (auth.uid() = user_id);
create policy season_prizes_write on public.season_prizes as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "own turns read" on public.season_turns as permissive for select to authenticated using (auth.uid() = user_id);
create policy "social comments add" on public.social_comments as permissive for insert to authenticated with check ((auth.uid() = user_id) AND social_post_visible(post_id) AND social_parent_ok(post_id, parent_id));
create policy "social comments delete" on public.social_comments as permissive for delete to authenticated using ((auth.uid() = user_id) OR (EXISTS ( SELECT 1    FROM social_posts p   WHERE ((p.id = social_comments.post_id) AND (p.user_id = auth.uid())))));
create policy "social comments read" on public.social_comments as permissive for select to authenticated using social_post_visible(post_id);
create policy "social likes add" on public.social_likes as permissive for insert to authenticated with check ((auth.uid() = user_id) AND social_post_visible(post_id));
create policy "social likes delete" on public.social_likes as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "social likes read" on public.social_likes as permissive for select to authenticated using social_post_visible(post_id);
create policy "social posts add" on public.social_posts as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "social posts delete" on public.social_posts as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "social posts read" on public.social_posts as permissive for select to authenticated using social_sees(user_id);
create policy "social reactions add" on public.social_reactions as permissive for insert to authenticated with check ((auth.uid() = user_id) AND ((kind = 'like'::text) OR ((kind = 'comment'::text) AND ((length(body) >= 1) AND (length(body) <= 300)))) AND social_reaction_parent_ok(post_key, parent_id));
create policy "social reactions delete" on public.social_reactions as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "social reactions read" on public.social_reactions as permissive for select to authenticated using social_sees(user_id);
create policy "career reset" on public.training_sessions as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "training add" on public.training_sessions as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "training read" on public.training_sessions as permissive for select to authenticated using (auth.uid() = user_id);
create policy "Managers add own listings" on public.transfer_listings as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers change own listings" on public.transfer_listings as permissive for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Managers read own listings" on public.transfer_listings as permissive for select to authenticated using (auth.uid() = user_id);
create policy "career reset" on public.transfer_listings as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "listings delete own" on public.transfer_listings as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "Managers add own transfers" on public.transfers as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers read own transfers" on public.transfers as permissive for select to authenticated using (auth.uid() = user_id);
create policy "career reset" on public.transfers as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "transfers delete own" on public.transfers as permissive for delete to authenticated using (auth.uid() = user_id);
create policy "Managers add own trophies" on public.trophies as permissive for insert to authenticated with check (auth.uid() = user_id);
create policy "Managers read own trophies" on public.trophies as permissive for select to authenticated using (auth.uid() = user_id);

-- Views
create or replace view public.manager_directory as
SELECT user_id,     manager_name,     avatar,     selected_club,     selected_league    FROM manager_contracts   WHERE ((manager_name IS NOT NULL) AND (signed_at IS NOT NULL));

-- Foreign keys last, so table order above does not matter
alter table public.achievements_unlocked add constraint achievements_unlocked_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.admins add constraint admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.analyst_reports add constraint analyst_reports_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.bank_events add constraint bank_events_loan_id_fkey FOREIGN KEY (loan_id) REFERENCES bank_loans(id) ON DELETE CASCADE;
alter table public.bank_events add constraint bank_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.bank_loans add constraint bank_loans_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.bank_profile add constraint bank_profile_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.caf_competitions add constraint caf_competitions_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.caf_entrants add constraint caf_entrants_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.caf_ties add constraint caf_ties_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.club_wallets add constraint club_wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.continental_matches add constraint continental_matches_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.continental_seasons add constraint continental_seasons_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.contract_renewals add constraint contract_renewals_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.credit_scores add constraint credit_scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.cup_matches add constraint cup_matches_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.device_push_tokens add constraint device_push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.euro_matches add constraint euro_matches_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.euro_seasons add constraint euro_seasons_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.friendlies add constraint friendlies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.friendly_notices add constraint friendly_notices_to_user_fkey FOREIGN KEY (to_user) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.friendly_notices add constraint friendly_notices_from_user_fkey FOREIGN KEY (from_user) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.friendships add constraint friendships_addressee_fkey FOREIGN KEY (addressee) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.friendships add constraint friendships_requester_fkey FOREIGN KEY (requester) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.league_matches add constraint league_matches_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.loan_penalties add constraint loan_penalties_loan_id_fkey FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE;
alter table public.loan_penalties add constraint loan_penalties_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.loan_reschedules add constraint loan_reschedules_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.loan_reschedules add constraint loan_reschedules_loan_id_fkey FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE;
alter table public.loan_transactions add constraint loan_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.loan_transactions add constraint loan_transactions_loan_id_fkey FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE SET NULL;
alter table public.loans add constraint loans_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_careers add constraint manager_careers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_contracts add constraint manager_contracts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_listings add constraint manager_listings_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_listings add constraint manager_listings_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.manager_offers add constraint manager_offers_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_offers add constraint manager_offers_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.manager_offers add constraint manager_offers_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_prefs add constraint manager_prefs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.manager_trophies add constraint manager_trophies_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.match_lineups add constraint match_lineups_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.president_actions add constraint president_actions_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.president_actions add constraint president_actions_president_id_fkey FOREIGN KEY (president_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.president_notices add constraint president_notices_action_id_fkey FOREIGN KEY (action_id) REFERENCES president_actions(id) ON DELETE CASCADE;
alter table public.president_notices add constraint president_notices_to_user_fkey FOREIGN KEY (to_user) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.president_notices add constraint president_notices_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.president_rooms add constraint president_rooms_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.president_rooms add constraint president_rooms_president_id_fkey FOREIGN KEY (president_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.presidents add constraint presidents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.press_quotes add constraint press_quotes_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL;
alter table public.press_quotes add constraint press_quotes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.push_tokens add constraint push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.room_fixtures add constraint room_fixtures_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_members add constraint room_members_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_members add constraint room_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.room_player_owner add constraint room_player_owner_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_player_owner add constraint room_player_owner_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.room_results add constraint room_results_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_squad_values add constraint room_squad_values_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_transfers add constraint room_transfers_prev_id_fkey FOREIGN KEY (prev_id) REFERENCES room_transfers(id);
alter table public.room_transfers add constraint room_transfers_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.room_transfers add constraint room_transfers_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.room_transfers add constraint room_transfers_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.rooms add constraint rooms_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.round_tifos add constraint round_tifos_captured_by_fkey FOREIGN KEY (captured_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.round_tifos add constraint round_tifos_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.round_tifos add constraint round_tifos_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.season_awards add constraint season_awards_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.season_prizes add constraint season_prizes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.season_turns add constraint season_turns_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.social_comments add constraint social_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES social_posts(id) ON DELETE CASCADE;
alter table public.social_comments add constraint social_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES social_comments(id) ON DELETE CASCADE;
alter table public.social_comments add constraint social_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.social_likes add constraint social_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.social_likes add constraint social_likes_post_id_fkey FOREIGN KEY (post_id) REFERENCES social_posts(id) ON DELETE CASCADE;
alter table public.social_posts add constraint social_posts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.social_reactions add constraint social_reactions_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES social_reactions(id) ON DELETE CASCADE;
alter table public.stadium_tifos add constraint stadium_tifos_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.stadium_tifos add constraint stadium_tifos_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.stadium_tifos add constraint stadium_tifos_room_id_fkey FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
alter table public.training_sessions add constraint training_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.transfer_listings add constraint transfer_listings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.transfers add constraint transfers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.trophies add constraint trophies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

commit;
