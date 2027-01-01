-- Match context in one call.
--
-- loadSim asked the database for the same context in nineteen round trips: the contract row, the
-- room's members and owners and their deals, the manager's transfers and listings, his training,
-- the league's training log page by page, renewals, analyst fees, awards and the bank. On a phone
-- each of those is a wait before a ball is kicked. This function returns all of it as one JSON
-- document, so the caller pays one hop instead of nineteen.
--
-- It only reads. The strength number loadSim writes back stays where it is, in the caller.
--
-- Additive: one function, no table changes, no data touched, nothing dropped. To remove it:
--   drop function if exists public.match_context(uuid, text, text, integer, text, uuid);
--
-- To prove it before keeping it, run it inside one transaction and roll back - the function is
-- created, called and removed with no trace. The queries to run with it, and what a sane document
-- looks like, are in match_context_selftest.sql.
--
-- The league's training log is the reason this has to be a function and not a wider query:
-- PostgREST caps a response at a thousand rows, which is why it is read page by page today.

create or replace function public.match_context(
  p_user uuid,
  p_club text,
  p_season text,
  p_matchday integer,
  p_league text,
  p_room uuid default null
)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  /* The room id, once. It is read with a scalar subquery everywhere below rather than joined in:
     a CTE is not visible to another CTE or to a subquery unless it is selected from, and the first
     version of this file was rejected for exactly that (42P01, missing FROM-clause entry). */
  /* Whose context this is. A signed-in caller is always themselves - the parameter is ignored, so
     nobody can read another manager's deals by passing their id - and only the service key (the
     edge functions) may name a user. auth.uid() is null for the service key. */
  with who as (
    select coalesce(auth.uid(), p_user) as id
  ),
  ctx as (
    select coalesce(
      p_room,
      (select mc.room_id from public.manager_contracts mc where mc.user_id = (select id from who) limit 1)
    ) as id
  ),
  members as (
    select rm.user_id, rm.club_id, rm.strength
    from public.room_members rm
    where rm.room_id = (select id from ctx)
  )
  select jsonb_build_object(
    'contract', jsonb_build_object('room_id', (select id from ctx)),
    'deals', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.created_at)
      from (
        select t.id, t.user_id, t.season, t.player_id, t.from_club, t.to_club, t.fee, t.kind, t.matchday, t.created_at, t.league_id
        from public.transfers t
        where t.user_id = (select id from who)
      ) t
    ), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.created_at)
      from (
        select l.id, l.user_id, l.season, l.player_id, l.asking, l.listed_matchday, l.status, l.league_id, l.created_at
        from public.transfer_listings l
        where l.user_id = (select id from who) and l.status = 'open'
      ) l
    ), '[]'::jsonb),
    'friendlies', coalesce((
      select jsonb_agg(to_jsonb(f))
      from (
        select f.after_matchday, f.home_club, f.away_club, f.home_score, f.away_score, f.income, f.league_id, f.opp_manager
        from public.friendlies f
        where f.user_id = (select id from who)
      ) f
    ), '[]'::jsonb),
    'training', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.created_at, s.player_id)
      from (
        select s.season, s.matchday, s.player_id, s.gain, s.created_at, s.league_id
        from public.training_sessions s
        where s.user_id = (select id from who)
      ) s
    ), '[]'::jsonb),
    'league_training', case when p_league is null then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at, g.player_id, g.season, g.matchday)
      from public.league_training_gains(p_league) g
    ), '[]'::jsonb) end,
    'renewals', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at)
      from (
        select x.club_id, x.player_id, x.season, x.end_year, x.wage, x.fee, x.created_at
        from public.contract_renewals x
        where x.user_id = (select id from who)
      ) x
    ), '[]'::jsonb),
    'analyst', coalesce((
      select jsonb_agg(jsonb_build_object('fee', a.fee))
      from public.analyst_reports a
      where a.user_id = (select id from who) and a.club_id = p_club
    ), '[]'::jsonb),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object('prize', a.prize, 'league_id', a.league_id))
      from public.season_awards a
      where a.user_id = (select id from who) and a.club_id = p_club
    ), '[]'::jsonb),
    'room', jsonb_build_object(
      'members', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'club_id', m.club_id, 'strength', m.strength))
        from members m
      ), '[]'::jsonb),
      'owners', coalesce((
        select jsonb_agg(jsonb_build_object('player_id', o.player_id, 'club_id', o.club_id))
        from public.room_player_owner o
        where o.room_id = (select id from ctx)
      ), '[]'::jsonb),
      'deals', coalesce((
        select jsonb_agg(to_jsonb(d) order by d.created_at)
        from (
          select t.id, t.user_id, t.season, t.player_id, t.from_club, t.to_club, t.fee, t.kind, t.matchday, t.created_at, t.league_id
          from public.transfers t
          where t.user_id <> (select id from who)
            and t.user_id in (select m.user_id from members m)
        ) d
      ), '[]'::jsonb)
    ),
    'bank', case when p_league is null then null else jsonb_build_object(
      'loans', coalesce((
        select jsonb_agg(to_jsonb(l) order by l.created_at desc)
        from public.bank_loans l
        where l.user_id = (select id from who) and l.league_id = p_league
      ), '[]'::jsonb),
      'events', coalesce((
        select jsonb_agg(to_jsonb(e) order by e.created_at desc)
        from (
          select * from public.bank_events e2
          where e2.user_id = (select id from who) and e2.league_id = p_league
          order by e2.created_at desc
          limit 200
        ) e
      ), '[]'::jsonb),
      'score', (
        select p.score from public.bank_profile p
        where p.user_id = (select id from who) and p.league_id = p_league
        limit 1
      )
    ) end
  );
$$;

-- the edge functions call it with the service key; a signed-in page calls it as itself, and the
-- function reads only that caller's own rows (see "who" above)
revoke all on function public.match_context(uuid, text, text, integer, text, uuid) from public;
-- Supabase grants EXECUTE on a new function in public to anon directly, and "revoke ... from public"
-- does not take that grant away: without this line an anonymous caller could name a manager and read
-- his bank and his deals. It was found on the live database and closed there; this keeps it closed
-- on a fresh setup.
revoke execute on function public.match_context(uuid, text, text, integer, text, uuid) from anon;
grant execute on function public.match_context(uuid, text, text, integer, text, uuid) to authenticated, service_role;
