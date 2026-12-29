// The rules of the room chat live in the table (supabase/083_room_chat.sql), not only in the screen:
// who may write, into which room, on which match, and how long a message may be. This runs the
// migration against a local Postgres and proves each rule with row level security switched on.
//
// Run: node tests/room-chat.pglite.cjs
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

// the neighbours 083 leans on, as the live project has them
const start = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

CREATE TABLE public.rooms(id uuid PRIMARY KEY, code text, owner_id uuid, league_id text, season text);
CREATE TABLE public.room_members(room_id uuid, user_id uuid, club_id text, PRIMARY KEY (room_id, user_id), UNIQUE (room_id, club_id));
CREATE TABLE public.room_fixtures(room_id uuid, season text, matchday int, home_club text, away_club text, kickoff_at timestamptz, PRIMARY KEY (room_id, season, matchday, home_club));

-- the real one, from supabase/005_friends_rooms.sql
CREATE OR REPLACE FUNCTION public.is_room_member(rid uuid) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  select exists (select 1 from public.room_members where room_id = rid and user_id = auth.uid());
$$;

GRANT USAGE ON SCHEMA public TO authenticated;
`;

// room r1: anas (owner, zed), me (pyramids). room r2: other (ahly), me is not in it.
const anas = '11111111-1111-1111-1111-111111111111';
const me = '22222222-2222-2222-2222-222222222222';
const other = '33333333-3333-3333-3333-333333333333';
const r1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const r2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const season = '2026-2027';

(async () => {
  const pg = new PGlite();
  await pg.exec(start);
  await pg.exec(readFileSync(join(__dirname, '../supabase/083_room_chat.sql'), 'utf8'));
  // the service role owns the project's own reads (it bypasses RLS, it still needs the grant)
  await pg.exec('GRANT SELECT ON public.room_messages, public.room_fixtures, public.room_members TO service_role;');

  await pg.query('INSERT INTO auth.users VALUES ($1), ($2), ($3)', [anas, me, other]);
  await pg.query('INSERT INTO public.rooms VALUES ($1, $2, $3, $4, $5), ($6, $7, $8, $4, $5)', [
    r1, 'ABC123', anas, 'egyptian-premier-league', season,
    r2, 'XYZ789', other,
  ]);
  await pg.query('INSERT INTO public.room_members VALUES ($1, $2, $3), ($1, $4, $5), ($6, $7, $8)', [
    r1, anas, 'zed', me, 'pyramids', r2, other, 'al-ahly',
  ]);
  // the room's own fixture list: a match that is not on it can never be commented on
  await pg.query('INSERT INTO public.room_fixtures VALUES ($1, $2, 7, $3, $4, now()), ($1, $2, 8, $4, $3, now())', [
    r1, season, 'zed', 'pyramids',
  ]);

  /** speak as a manager: the same claims Supabase sets on a signed-in request */
  const as = async (user) => {
    await pg.exec('RESET ROLE');
    await pg.exec(`SET request.jwt.claims = '{"sub":"${user}","role":"authenticated"}'`);
    await pg.exec('SET ROLE authenticated');
  };
  const asNobody = async () => {
    await pg.exec('RESET ROLE');
    await pg.exec(`SET request.jwt.claims = ''`);
    await pg.exec('SET ROLE authenticated');
  };
  const asService = async () => {
    await pg.exec('RESET ROLE');
    await pg.exec('SET ROLE service_role');
  };

  const say = (room, body, fixture) =>
    pg.query(
      `INSERT INTO public.room_messages (room_id, body, season, matchday, home_club, away_club)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [room, body, fixture?.season ?? null, fixture?.matchday ?? null, fixture?.home_club ?? null, fixture?.away_club ?? null]
    );

  /* ---------- a member writes, and reads what he wrote ---------- */

  await as(me);
  const chat = await say(r1, 'يا جماعة أنا كسبت النهاردة');
  assert.ok(chat.rows[0].id, 'a member of the room can write in it');
  const onMatch = await say(r1, 'الجون ده كان عالمي', { season, matchday: 7, home_club: 'zed', away_club: 'pyramids' });
  assert.ok(onMatch.rows[0].id, 'a member can comment on a match the room plays');

  /* ---------- what the table refuses ---------- */

  // writing as somebody else
  await assert.rejects(
    pg.query('INSERT INTO public.room_messages (room_id, user_id, body) VALUES ($1, $2, $3)', [r1, anas, 'أنا أنس']),
    { code: '42501' }
  );
  // writing into a room he is not a member of
  await assert.rejects(say(r2, 'مش بتاعي'), { code: '42501' });
  // markup, an empty body, and a body over the limit
  await assert.rejects(say(r1, '<b>هدف</b>'), { code: '23514' });
  await assert.rejects(say(r1, '   '), { code: '23514' });
  await assert.rejects(say(r1, 'ا'.repeat(301)), { code: '23514' });
  // a comment on a match the room does not play: the round is real, the fixture is not
  await assert.rejects(
    say(r1, 'بنتكلم عن ماتش تاني', { season, matchday: 7, home_club: 'zed', away_club: 'al-ahly' }),
    { code: '42501' }
  );
  // half a fixture is not a comment either: the table's own check refuses it, or the policy does
  await assert.rejects(
    pg.query('INSERT INTO public.room_messages (room_id, body, season, matchday) VALUES ($1, $2, $3, 7)', [r1, 'ناقص', season]),
    (err) => ['23514', '42501'].includes(err.code)
  );

  /* ---------- the room is the only place it can be read ---------- */

  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 2);

  await as(other); // a member of another room
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 0, 'another room reads nothing');

  await asNobody(); // signed out
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 0, 'a stranger reads nothing');

  /* ---------- deleting ---------- */

  // a manager of another room cannot delete it, and the row is still there
  await as(other);
  await pg.query('DELETE FROM public.room_messages WHERE id = $1', [chat.rows[0].id]);
  await asService();
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 2);

  // the room's owner can: that is the moderation
  await as(anas);
  await pg.query('DELETE FROM public.room_messages WHERE id = $1', [chat.rows[0].id]);
  await asService();
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 1, 'the owner removed a message in his room');

  // and a manager can always delete his own
  await as(me);
  await pg.query('DELETE FROM public.room_messages WHERE id = $1', [onMatch.rows[0].id]);
  await asService();
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_messages')).rows[0].n, 0, 'his own message goes');

  /* ---------- the rules do not touch a single existing row ---------- */

  await asService();
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_fixtures')).rows[0].n, 2);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM public.room_members')).rows[0].n, 3);

  console.log('PASS: room chat - a member writes and reads in his room, another room and a stranger read nothing, markup / empty / over-long bodies are refused, a comment must name a fixture the room plays, and only his own message or the room owner can delete.');
  await pg.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
