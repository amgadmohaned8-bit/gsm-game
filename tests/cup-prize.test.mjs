// The cup's money: paid the moment the final is played, to the winner and to the club it beat.
//
// Imports the shared copy (supabase/functions/_shared/src), which is the code the Edge Functions
// run, so a rule that is wrong on the server fails here too.
//
// Run: node --test tests/cup-prize.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { PRIZE_MONEY, CUP_PRIZE_FROM, payCupPrizes, cupPrizePaid, loadSeasonPrizes, seasonPrizeLines } = await import(new URL('prizes.ts', shared));
const { recordCupWin } = await import(new URL('cup.ts', shared));

/* A stand-in for the Supabase client: it records what would have been written. */
function fakeClient() {
  const writes = [];
  return {
    writes,
    from(table) {
      return {
        upsert: async (rows, options) => {
          writes.push({ table, rows: Array.isArray(rows) ? rows : [rows], options });
          return { error: null };
        },
      };
    },
  };
}

const finalTie = (playedAt, winner = 'zamalek') => ({
  id: 'tie-final',
  user_id: 'manager',
  season: '2027-2028',
  league_id: 'egyptian-premier-league',
  round_no: 4,
  slot: 0,
  home_club: 'zamalek',
  away_club: 'zed',
  home_score: 2,
  away_score: 1,
  pens_home: null,
  pens_away: null,
  winner,
  status: 'completed',
  kickoff_at: playedAt,
  played_at: playedAt,
  created_at: playedAt,
});

const AFTER = '2027-01-20T17:00:00.000Z';
const BEFORE = '2026-12-22T19:00:00.000Z'; // a final from an earlier round, before the cup paid its own money

/* ---------- the money itself ---------- */

test('the cup pays its winner and the club it beat, and nothing else', async () => {
  const db = fakeClient();
  await payCupPrizes(db, { userId: 'manager', leagueId: 'egyptian-premier-league', season: '2027-2028', winner: 'zamalek', runnerUp: 'zed' });

  assert.equal(db.writes.length, 1);
  const [{ table, rows, options }] = db.writes;
  assert.equal(table, 'season_prizes');
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => [r.club_id, r.competition, r.amount]),
    [
      ['zamalek', 'cup', PRIZE_MONEY.cup],
      ['zed', 'cup', PRIZE_MONEY.cupRunnerUp],
    ]
  );
  assert.equal(PRIZE_MONEY.cup, 20_000_000);
  assert.equal(PRIZE_MONEY.cupRunnerUp, 10_000_000);
  // one row per club per season: the same final can never be paid twice
  assert.equal(options.onConflict, 'user_id,season,league_id,club_id,competition');
  assert.equal(options.ignoreDuplicates, true);
  // the row carries the season it belongs to, so the balance of that season counts it
  assert.ok(rows.every((r) => r.season === '2027-2028' && r.user_id === 'manager' && r.position === null));
});

test('a final with no winner writes no money', async () => {
  const db = fakeClient();
  await payCupPrizes(db, { userId: 'manager', leagueId: 'egyptian-premier-league', season: '2027-2028', winner: null, runnerUp: null });
  assert.equal(db.writes.length, 0);
});

/* ---------- when it is paid ---------- */

test('a final played under the new rule pays both clubs, and the winner still gets his trophy', async () => {
  const db = fakeClient();
  await recordCupWin(db, 'manager', '2027-2028', 'zamalek', [finalTie(AFTER)], 'egyptian-premier-league');

  const money = db.writes.find((w) => w.table === 'season_prizes');
  assert.ok(money, 'the final should pay the prize money');
  assert.deepEqual(money.rows.map((r) => [r.club_id, r.amount]), [
    ['zamalek', 20_000_000],
    ['zed', 10_000_000],
  ]);
  const trophy = db.writes.find((w) => w.table === 'trophies');
  assert.ok(trophy, 'the winner keeps his trophy');
  assert.equal(trophy.rows[0].kind, 'league_cup');
});

test('a final played before the rule pays no new money, and the winner keeps his trophy', async () => {
  const db = fakeClient();
  await recordCupWin(db, 'manager', '2026-2027', 'zamalek', [finalTie(BEFORE)], 'egyptian-premier-league');

  assert.equal(db.writes.find((w) => w.table === 'season_prizes'), undefined, 'the old final must not be paid again');
  const trophy = db.writes.find((w) => w.table === 'trophies');
  assert.ok(trophy, 'the trophy he already won is still recorded');
  assert.ok(Date.parse(BEFORE) < Date.parse(CUP_PRIZE_FROM));
});

test('the club that lost the final is paid too, and gets no trophy', async () => {
  const db = fakeClient();
  await recordCupWin(db, 'manager', '2027-2028', 'zed', [finalTie(AFTER)], 'egyptian-premier-league');

  const money = db.writes.find((w) => w.table === 'season_prizes');
  assert.ok(money);
  assert.deepEqual(money.rows.map((r) => [r.club_id, r.amount]), [
    ['zamalek', 20_000_000],
    ['zed', 10_000_000],
  ]);
  assert.equal(db.writes.find((w) => w.table === 'trophies'), undefined, 'the runner-up gets no cup');
});

test('a final still to be played pays nothing at all', async () => {
  const db = fakeClient();
  const scheduled = { ...finalTie(AFTER), status: 'scheduled', winner: null, home_score: null, away_score: null, played_at: null };
  await recordCupWin(db, 'manager', '2027-2028', 'zamalek', [scheduled], 'egyptian-premier-league');
  assert.equal(db.writes.length, 0);
});

/* ---------- what the season-end card calls it ---------- */

test('the season-end card names the runners-up line as runners-up, not as the winner', async () => {
  const rows = [
    { club_id: 'zamalek', competition: 'cup', position: null, amount: 20_000_000 },
    { club_id: 'zed', competition: 'cup', position: null, amount: 10_000_000 },
  ];
  const db = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: async () => ({ data: rows }),
          }),
        }),
      }),
    }),
  };
  const prizes = await loadSeasonPrizes(db, 'manager', '2027-2028', 'egyptian-premier-league');
  assert.deepEqual(prizes.lines.map((l) => [l.clubId, l.label]), [
    ['zamalek', 'Cup winner'],
    ['zed', 'Cup runners-up'],
  ]);
  assert.equal(prizes.total, 30_000_000);
});

/* ---------- the season end leaves a cup that already paid ---------- */

test('a season whose cup already paid is left alone at the season end', async () => {
  const withCup = {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: 'row' }] }) }) }) }) }) }),
    }),
  };
  const withoutCup = {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [] }) }) }) }) }) }),
    }),
  };
  assert.equal(await cupPrizePaid(withCup, 'manager', '2026-2027', 'egyptian-premier-league'), true);
  assert.equal(await cupPrizePaid(withoutCup, 'manager', '2026-2027', 'egyptian-premier-league'), false);
});

test('the cup line the season end would write is dropped when the final already paid it', async () => {
  const table = [{ clubId: 'zamalek' }, { clubId: 'zed' }];
  const paid = seasonPrizeLines({ season: '2026-2027', table, cupWinner: null });
  assert.equal(paid.filter((l) => l.competition === 'cup').length, 0, 'nothing for the cup at the season end');
  const unpaid = seasonPrizeLines({ season: '2026-2027', table, cupWinner: 'zamalek' });
  assert.equal(unpaid.filter((l) => l.competition === 'cup').length, 1, 'a cup nobody paid still pays its winner');
});
