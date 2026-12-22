// One rule for whether a manager can pay for a signing (supabase/080_one_money_rule.sql).
//
// The same fee goes through both paths that guard a signing: check_buyer (the manager's own page)
// and _buyer_checks (a deal between two managers). They used to have different rules, so the same
// fee could be refused by one and allowed by the other. This proves they agree, and that the case
// that matters - a stale wallet row reading higher than the truth - is refused.
//
// Run: node tests/money-rule.pglite.cjs
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const start = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

CREATE TABLE public.rooms(id uuid PRIMARY KEY, league_id text, season text);
CREATE TABLE public.room_members(room_id uuid, user_id uuid, club_id text);
CREATE TABLE public.manager_contracts(user_id uuid PRIMARY KEY, selected_club text, selected_league text, room_id uuid);
CREATE TABLE public.club_wallets(user_id uuid, league_id text, balance numeric, stamp timestamptz, PRIMARY KEY (user_id, league_id));
CREATE TABLE public.transfers(user_id uuid, league_id text, kind text, fee numeric, created_at timestamptz);
CREATE TABLE public.bank_loans(user_id uuid, league_id text, status text, stage int);

-- the real one, from supabase/schema-baseline.sql
CREATE OR REPLACE FUNCTION public._wallet_available(p_user uuid, p_league text)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select w.balance + coalesce((
    select sum(case when t.kind = 'sell' then t.fee else -t.fee end)
    from public.transfers t
    where t.user_id = p_user
      and (t.league_id = p_league or (t.league_id is null and position('~' in p_league) = 0))
      and t.created_at > w.stamp), 0)
  from public.club_wallets w where w.user_id = p_user and w.league_id = p_league
$function$;

-- the neighbours the two checks call, kept simple on purpose: this test is about the money rule
CREATE OR REPLACE FUNCTION public.window_open(md int) RETURNS boolean LANGUAGE sql AS $$ select true $$;
CREATE OR REPLACE FUNCTION public._window_open(u uuid, l text, s text) RETURNS boolean LANGUAGE sql AS $$ select true $$;
CREATE OR REPLACE FUNCTION public._signing_banned(u uuid, l text) RETURNS boolean LANGUAGE sql AS $$ select false $$;
CREATE OR REPLACE FUNCTION public.room_squad_count(r uuid, c text) RETURNS int LANGUAGE sql AS $$ select 20 $$;
`;

const me = '11111111-1111-1111-1111-111111111111';
const room = '33333333-3333-3333-3333-333333333333';
const league = 'egyptian-premier-league';
const club = 'zed';

(async () => {
  const pg = new PGlite();
  await pg.exec(start);
  await pg.exec(readFileSync(join(__dirname, '../supabase/080_one_money_rule.sql'), 'utf8'));
  await pg.query('INSERT INTO auth.users VALUES ($1)', [me]);
  await pg.query('INSERT INTO public.rooms VALUES ($1, $2, $3)', [room, league, '2026-2027']);
  await pg.query('INSERT INTO public.room_members VALUES ($1, $2, $3)', [room, me, club]);
  await pg.query('INSERT INTO public.manager_contracts VALUES ($1, $2, $3, $4)', [me, club, league, room]);
  await pg.exec(`SET request.jwt.claims = '{"sub":"${me}","role":"authenticated"}'`);

  const page = (fee, balance) => pg.query('SELECT public.check_buyer($1::uuid,$2,$3::numeric,$4::numeric,25,20)', [room, club, fee, balance]);
  const deal = (fee) => pg.query('SELECT public._buyer_checks($1::uuid,$2::uuid,$3,$4,$5,$6::numeric)', [room, me, club, league, '2026-2027', fee]);
  const wallet = (balance, ageSeconds = 0) =>
    pg.query("INSERT INTO public.club_wallets VALUES ($1,$2,$3, now() - make_interval(secs => $4)) ON CONFLICT (user_id, league_id) DO UPDATE SET balance = $3, stamp = now() - make_interval(secs => $4)", [me, league, balance, ageSeconds]);

  // A: both agree that a fee he can cover passes
  await wallet(100);
  await page(90, 100);
  await deal(90);

  // B: both agree that a fee he cannot cover is refused
  await assert.rejects(page(120, 100), { message: /cannot afford/ });
  await assert.rejects(deal(120), { message: /INSUFFICIENT_FUNDS/ });

  // C: the case that matters. The row says 100 but the page, which counts a fine the row has not
  // seen, says 40. Before this change check_buyer trusted the row while it was fresh and would
  // have let 60 through. Now the smaller of the two wins.
  await assert.rejects(page(60, 40), { message: /cannot afford/ });

  // D: a deal made after the row was written counts against it, in both paths
  await pg.query("INSERT INTO public.transfers VALUES ($1,$2,'buy',30, now() + interval '1 second')", [me, league]);
  await assert.rejects(page(80, 100), { message: /cannot afford/ });
  await assert.rejects(deal(80), { message: /INSUFFICIENT_FUNDS/ });
  await page(60, 100);
  await deal(60);

  // E: never opened the transfer page, so no row: the page's figure is the only number, and the
  // deal path says so rather than guessing
  await pg.exec('DELETE FROM public.club_wallets');
  await page(70, 80);
  await assert.rejects(deal(70), { message: /NO_WALLET/ });

  // F: no row and no figure: refused, never assumed
  await assert.rejects(page(10, null), { message: /budget is unknown/ });

  console.log('PASS: one money rule - both paths agree, a stale row cannot let a fee through, deals after the stamp count, and an unknown budget is refused.');
  await pg.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
