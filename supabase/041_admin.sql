-- Run once in the Supabase SQL editor (after 040). Safe to run again.
--
-- Admin dashboard: who the admins are, and read-only reports only they can call.
-- Nothing here can be reached by a normal player: the admins table has no policy at all,
-- and every report checks is_admin() on the database before it returns a single row.
--
-- AFTER running this file, make yourself an admin (replace the email with yours):
--   insert into public.admins (user_id, note)
--   select id, 'owner' from auth.users where email = 'YOUR-EMAIL@example.com';

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------- overview numbers ----------
create or replace function public.admin_overview() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

-- ---------- every manager ----------
create or replace function public.admin_managers() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

-- ---------- one manager in detail ----------
create or replace function public.admin_manager_detail(uid uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

-- ---------- leagues and rooms ----------
create or replace function public.admin_rooms() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

-- ---------- cheat checks ----------
-- Each rule looks at data the server already holds. A flag is a reason to look, not a verdict.
-- Change the numbers below to make a rule stricter or looser.
create or replace function public.admin_suspects_raw()
  returns table (user_id uuid, rule text, severity int, detail text, seen_at timestamptz)
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

create or replace function public.admin_suspects() returns jsonb
  language plpgsql stable security definer set search_path = public, auth as $$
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
end $$;

revoke all on function public.admin_overview(), public.admin_managers(), public.admin_manager_detail(uuid),
  public.admin_rooms(), public.admin_suspects(), public.admin_suspects_raw() from public, anon;
grant execute on function public.admin_overview(), public.admin_managers(), public.admin_manager_detail(uuid),
  public.admin_rooms(), public.admin_suspects(), public.admin_suspects_raw() to authenticated;
