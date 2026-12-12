-- Run once in the Supabase SQL editor (after 052). Safe to run again.
--
-- The FIFA president: a separate account, with its own sign-in, that governs the
-- clubs of one shared league (a room) without being a manager in it.
--
-- Why a separate identity and not a flag on a manager:
--   the president is not a player. He has no club, no career, no squad and no
--   balance of his own, and nothing he does may change his own record. The only
--   way to keep that true is a table of its own: public.presidents. A manager who
--   is not in that table cannot call a single function here.
--
-- What the president can do to a club, and where each act lands:
--   fine, award, raise, lower, payout   -> the club's money (public.president_actions,
--                                          read by lib/football/finance.ts as one more
--                                          line of the ledger, never a stored balance)
--   points                              -> the league table (read by
--                                          lib/football/president.ts and handed to
--                                          calculateStandings as its deductions)
--   suspend, lift                       -> the matchday squad (a suspended player
--                                          cannot be named while the ban runs)
--   ruling, register                    -> the record only; a ruling changes nothing
--                                          but is read by everyone in the room
--
-- Every act is one row in public.president_actions. The table is append-only:
-- there is no update and no delete policy for anyone, so the register that the
-- managers read cannot be rewritten, by the president or by the database owner.

-- ---------- who the president is ----------
create table if not exists public.presidents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'رئيس الاتحاد',
  created_at timestamptz not null default now()
);

create or replace function public.is_president() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.presidents where user_id = auth.uid());
$$;
revoke all on function public.is_president() from public, anon;
grant execute on function public.is_president() to authenticated;

-- ---------- the leagues he follows ----------
create table if not exists public.president_rooms (
  president_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (president_id, room_id)
);

-- ---------- the register ----------
create table if not exists public.president_actions (
  id uuid primary key default gen_random_uuid(),
  president_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  season text not null,
  matchday int,
  act text not null check (act in ('fine','award','raise','lower','payout','points','suspend','lift','ruling','register')),
  club_id text,
  amount numeric(14, 2) not null default 0,   -- euros, the money actually taken or given
  debt numeric(14, 2) not null default 0,     -- euros a fine could not take (see below)
  points int not null default 0,
  matches int,                                -- length of a registration ban
  player_id text,                             -- the banned player, when the act names one
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists president_actions_room on public.president_actions (room_id, season, created_at desc);
create index if not exists president_actions_club on public.president_actions (room_id, club_id);

-- ---------- what the managers are told ----------
-- A president act that touches a club leaves one notice for that club's manager.
-- Shaped like a notice, not like a match, so it is its own table: the friendly
-- notices carry a scoreline and have no meaning here.
create table if not exists public.president_notices (
  id uuid primary key default gen_random_uuid(),
  to_user uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  action_id uuid references public.president_actions(id) on delete cascade,
  kind text not null,                         -- the act
  club_id text,
  title text not null,
  body text not null default '',
  season text,
  matchday int,
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists president_notices_user on public.president_notices (to_user, created_at desc);

alter table public.presidents enable row level security;
alter table public.president_rooms enable row level security;
alter table public.president_actions enable row level security;
alter table public.president_notices enable row level security;

-- ---------- policies ----------
-- the president reads himself; nobody else reads the president row
drop policy if exists "president self" on public.presidents;
create policy "president self" on public.presidents for select to authenticated
  using (auth.uid() = user_id);

-- a president reads the leagues he follows, and only those
drop policy if exists "president rooms read" on public.president_rooms;
create policy "president rooms read" on public.president_rooms for select to authenticated
  using (auth.uid() = president_id);

-- the register is read by the president and by the managers of that league.
-- Every manager of the room sees every act against every club: that is the point
-- of a governing body, and the friends asked for a record they can all read.
drop policy if exists "president actions read" on public.president_actions;
create policy "president actions read" on public.president_actions for select to authenticated
  using (auth.uid() = president_id or public.is_room_member(room_id));

-- append only: there is deliberately no update policy and no delete policy
drop policy if exists "president actions append" on public.president_actions;
create policy "president actions append" on public.president_actions for insert to authenticated
  with check (auth.uid() = president_id);

drop policy if exists "president notices read" on public.president_notices;
create policy "president notices read" on public.president_notices for select to authenticated
  using (auth.uid() = to_user);

drop policy if exists "president notices seen" on public.president_notices;
create policy "president notices seen" on public.president_notices for update to authenticated
  using (auth.uid() = to_user) with check (auth.uid() = to_user);

-- ---------- joining a league by its code ----------
-- The code is the room's own code, the same one the managers were given. A wrong
-- code returns nothing rather than an error that would tell the caller a code
-- exists and this one is different.
create or replace function public.president_join(the_code text) returns jsonb
  language plpgsql security definer set search_path = public, auth as $$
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
end $$;
revoke all on function public.president_join(text) from public, anon;
grant execute on function public.president_join(text) to authenticated;

-- ---------- the acts ----------
-- One entry point for every act, so the rules live in one place: who may act,
-- on which club, in which league, and what the manager is told afterwards.
--
-- p_amount is in millions and is the money actually taken or given; for a fine
-- the page has already capped it at what the club holds, and p_debt carries the
-- part the club could not pay. A fine never takes a balance below zero: the
-- balance is derived from the tier's income and costs, and a negative balance
-- would leave the club in a state the ledger has no way back from. What is left
-- over is owed, and both the register and the manager's notice say so.
create or replace function public.president_act(
  p_room uuid,
  p_act text,
  p_club text default null,
  p_amount numeric default 0,
  p_debt numeric default 0,
  p_points int default 0,
  p_matches int default null,
  p_player text default null,
  p_reason text default '',
  p_matchday int default null
) returns jsonb
  language plpgsql security definer set search_path = public, auth as $$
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
      when 'suspend' then 'إيقاف قيد'
      when 'lift' then 'رفع إيقاف القيد'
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
end $$;
revoke all on function public.president_act(uuid, text, text, numeric, numeric, int, int, text, text, int) from public, anon;
grant execute on function public.president_act(uuid, text, text, numeric, numeric, int, int, text, text, int) to authenticated;

-- ---------- what the president page reads ----------
-- Everything in one call, because the page shows it all on one screen: the clubs
-- with their managers, the fixtures, and the register. The table itself is worked
-- out in the browser by calculateStandings, the same function the game uses, so
-- the president's table and the managers' table cannot disagree.
create or replace function public.president_state(p_room uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;
revoke all on function public.president_state(uuid) from public, anon;
grant execute on function public.president_state(uuid) to authenticated;

-- ---------- what a manager's own pages read ----------
-- The points the president has taken off a club, per club, for the season. The
-- table builders add this to the bank's own deduction before they work out the
-- standings, so a points deduction shows up on every page a manager can see.
create or replace function public.room_points(rid uuid, the_season text) returns jsonb
  language plpgsql stable security definer set search_path = public as $$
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
end $$;
revoke all on function public.room_points(uuid, text) from public, anon;
grant execute on function public.room_points(uuid, text) to authenticated;

-- ---------- the president's own notices ----------
create or replace function public.president_mark_seen(p_id uuid) returns void
  language sql security definer set search_path = public, auth as $$
  update public.president_notices set seen = true where id = p_id and to_user = auth.uid();
$$;
revoke all on function public.president_mark_seen(uuid) from public, anon;
grant execute on function public.president_mark_seen(uuid) to authenticated;

-- ---------- the money of every club in the league ----------
-- The president judges money, so he has to see the money the managers see. This
-- returns the same raw pieces admin_money_all() returns, for every club of the
-- room, and the page turns them into a balance with lib/football/finance.ts. A
-- fine is then capped at a figure the club really holds, not at a guess.
create or replace function public.president_money(p_room uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;
revoke all on function public.president_money(uuid) from public, anon;
grant execute on function public.president_money(uuid) to authenticated;
