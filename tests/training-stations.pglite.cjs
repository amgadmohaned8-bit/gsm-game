// The training ground has four stations, and the database now says so too.
//
// Runs supabase/079_training_stations.sql against a local Postgres (pglite) and drives the trigger
// the way a manager's own session would: four sessions start, the fifth is refused, the same player
// cannot train twice at once, a session cannot be backdated into existence, and the server may still
// write what the game owes him. Nothing here touches the live project.
//
// Run: node tests/training-stations.pglite.cjs
let PGlite;
try {
  ({ PGlite } = require('@electric-sql/pglite'));
} catch {
  // Not a dependency of the project yet: the test runs wherever it is installed by hand
  // (npm i -D @electric-sql/pglite). Wiring it, and the rest of the tests that need one, is
  // its own piece of work; a test that quietly cannot run is better than a lockfile rewrite
  // nobody checked.
  console.log('SKIP: @electric-sql/pglite is not installed (npm i -D @electric-sql/pglite)');
  process.exit(0);
}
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
CREATE TABLE public.training_sessions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  season text NOT NULL,
  matchday integer NOT NULL,
  player_id text NOT NULL,
  gain numeric NOT NULL,
  created_at timestamptz NOT NULL,
  league_id text
);
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON public.training_sessions TO authenticated;
`;

const me = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
const league = 'egyptian-premier-league';

(async () => {
  const pg = new PGlite();
  await pg.exec(start);
  await pg.exec(readFileSync(join(__dirname, '../supabase/079_training_stations.sql'), 'utf8'));
  await pg.query('INSERT INTO auth.users VALUES ($1), ($2)', [me, other]);

  const signIn = (u) => pg.exec(`SET request.jwt.claims = '{"sub":"${u}","role":"authenticated"}'`);
  const signOut = () => pg.exec('RESET request.jwt.claims');
  const train = (u, player, { gain = 1.0, matchday = 25, startedAt = 'now()' } = {}) =>
    pg.query(
      `INSERT INTO public.training_sessions(user_id, season, matchday, player_id, gain, created_at, league_id)
       VALUES ($1, '2026-2027', $2, $3, $4, ${startedAt}, $5)`,
      [u, matchday, player, gain, league]
    );

  await signIn(me);

  // four stations are the game's rule, and they still start
  for (const player of ['mk-1', 'mk-2', 'mk-3', 'mk-4']) await train(me, player);

  // the fifth is refused: this is the hole the migration closes
  await assert.rejects(train(me, 'mk-5'), { code: 'P0001', message: /All four stations are busy/ });

  // a manager may not backdate a session into existence (it would count as finished at once)
  await assert.rejects(train(me, 'mk-6', { matchday: -1 }), { code: 'P0001', message: /cannot be backdated/ });

  // a gain the game cannot produce is still refused
  await assert.rejects(train(other, 'mk-7', { gain: 2.5 }), { code: 'P0001', message: /Impossible training gain/ });

  // the same player cannot hold two stations at once
  await signIn(other);
  await train(other, 'mk-8');
  await assert.rejects(train(other, 'mk-8'), { code: 'P0001', message: /already training/ });

  // the database sets the start time, so a client cannot pretend a session began hours ago
  await pg.exec("DELETE FROM public.training_sessions WHERE user_id = '" + other + "'");
  await train(other, 'mk-9', { startedAt: "now() - interval '9 hours'" });
  const fresh = await pg.query(
    "SELECT created_at > now() - interval '1 minute' AS fresh FROM public.training_sessions WHERE user_id = $1 AND player_id = 'mk-9'",
    [other]
  );
  assert.equal(fresh.rows[0].fresh, true);

  // the server is not a manager: a service-role write still lands on a full account
  await signOut();
  await train(me, 'mk-10');
  const five = await pg.query("SELECT count(*)::int AS n FROM public.training_sessions WHERE user_id = $1", [me]);
  assert.equal(five.rows[0].n, 5);

  console.log('PASS: four stations, one session per player, no backdating, the gain bound, a database-set start time, and the server still free to write.');
  await pg.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
