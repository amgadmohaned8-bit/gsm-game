// Promotion and relegation: the bottom clubs go down, the best of the division below come up, and
// the league keeps its size and its shared fixtures.
//
// Run: node --test tests/promotion-relegation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { nextSeasonPlan, relegationSpots, promotedFrom, secondTierForm, secondTierOrder } = await import(new URL('divisions.ts', shared));
const { secondTier } = await import(new URL('secondTier.ts', shared));
const { calculateStandings } = await import(new URL('table.ts', shared));
const { clubsOfLeague, allClubs } = await import(new URL('leagueClubs.ts', shared));
const { buildSeasonFixtures } = await import(new URL('schedule.ts', shared));
const { squadOf, teamRating } = await import(new URL('squads.ts', shared));

const EGYPT = 'egyptian-premier-league';

/** a finished season of results for a league's clubs: club i beats every club below it at home and away */
function finishedSeason(leagueId, season) {
  const clubs = clubsOfLeague(leagueId).map((c) => c.id);
  const rows = [];
  let matchday = 0;
  for (let a = 0; a < clubs.length; a++) {
    for (let b = 0; b < clubs.length; b++) {
      if (a === b) continue;
      matchday = matchday % (clubs.length - 1) + 1;
      // the better placed club wins its home match, draws away
      const home = clubs[a];
      const away = clubs[b];
      const homeWins = a < b;
      rows.push({
        home_club: home,
        away_club: away,
        home_score: homeWins ? 2 : 1,
        away_score: homeWins ? 1 : 1,
        status: 'completed',
        matchday,
      });
    }
  }
  return { rows, table: calculateStandings(rows, leagueId), season };
}

test('the bottom three of the table go down and three clubs come up', () => {
  assert.equal(relegationSpots(EGYPT), 3, 'twenty clubs, three places');

  const { table } = finishedSeason(EGYPT, '2026-2027');
  assert.equal(table.length, 20, 'a whole league is ranked');
  const plan = nextSeasonPlan(EGYPT, table, '2026-2027');

  assert.equal(plan.relegated.length, 3);
  assert.equal(plan.promoted.length, 3);
  assert.equal(plan.clubs.length, 20, 'the league keeps its size');
  assert.deepEqual(plan.relegated, table.slice(-3).map((r) => r.clubId), 'the last three of the table, worst first');

  const up = new Set(secondTier[EGYPT].map((c) => c.id));
  for (const id of plan.promoted) assert.ok(up.has(id), `${id} came up from the division below`);
  for (const id of plan.relegated) {
    assert.ok(!plan.clubs.includes(id), `${id} is not in the league any more`);
    assert.ok(!up.has(id), `${id} was not in the division below`);
  }
  assert.equal(new Set(plan.clubs).size, 20, 'nobody is in the league twice');
});

test('the same season gives the same clubs on every device, in every room', () => {
  const { table } = finishedSeason(EGYPT, '2026-2027');
  const a = nextSeasonPlan(EGYPT, table, '2026-2027');
  const b = nextSeasonPlan(EGYPT, table.map((r) => ({ ...r })), '2026-2027');
  assert.deepEqual(a, b, 'the plan is worked out from the table and the season, nothing else');

  // a table given as plain ids in finishing order is the same answer
  const ids = nextSeasonPlan(EGYPT, table.map((r) => r.clubId), '2026-2027');
  assert.deepEqual(ids, a);

  // and the form that decides the division below is stable, and inside its band
  for (const club of secondTier[EGYPT]) {
    const form = secondTierForm('2026-2027', club.id);
    assert.equal(form, secondTierForm('2026-2027', club.id));
    assert.ok(form >= -3 && form <= 3, `${club.id} form ${form} inside -3..3`);
    assert.equal(form, Math.round(form), 'whole points');
  }
});

test('who comes up moves with the season, so the same three are not always promoted', () => {
  const upFor = (season) => promotedFrom(EGYPT, season, 3).join(',');
  const seasons = ['2026-2027', '2027-2028', '2028-2029', '2029-2030', '2030-2031'];
  const answers = new Set(seasons.map(upFor));
  assert.ok(answers.size > 1, `the promoted three change with the season: ${[...answers].join(' | ')}`);

  // the order is the division's own: level plus the season's form, and nothing that can drift
  const order = secondTierOrder(EGYPT, '2026-2027').map((r) => r.club.id);
  assert.deepEqual(promotedFrom(EGYPT, '2026-2027', 3), order.slice(0, 3));
});

test('a league with no division below it moves nobody', () => {
  const { table } = finishedSeason('premier-league', '2026-2027');
  const plan = nextSeasonPlan('premier-league', table, '2026-2027');
  assert.deepEqual(plan.relegated, []);
  assert.deepEqual(plan.promoted, []);
  assert.deepEqual(plan.clubs, table.map((r) => r.clubId), 'the league is the one it always was');
});

test('a table too short to be a season moves nobody', () => {
  const plan = nextSeasonPlan(EGYPT, ['zed', 'al-ahly', 'pyramids'], '2026-2027');
  assert.deepEqual(plan.relegated, []);
  assert.deepEqual(plan.promoted, []);
});

test('the next season is built from the new clubs, and a promoted club can play', () => {
  const { table } = finishedSeason(EGYPT, '2026-2027');
  const plan = nextSeasonPlan(EGYPT, table, '2026-2027');

  const rows = buildSeasonFixtures('test-user', EGYPT, '2027-2028', new Date('2027-07-01T12:00:00Z'), plan.clubs);
  const named = new Set(rows.flatMap((m) => [m.home_club, m.away_club]));
  assert.equal(named.size, 20, 'twenty clubs play the new season');
  for (const id of plan.promoted) assert.ok(named.has(id), `${id} plays in the league it came up to`);
  for (const id of plan.relegated) assert.ok(!named.has(id), `${id} does not play in it`);

  // every club of the division below has a squad and can field an eleven: a promoted club that
  // cannot play would break the season for the whole room
  for (const club of secondTier[EGYPT]) {
    const squad = squadOf(club.id);
    assert.ok(squad.length >= 16, `${club.id} has a squad (${squad.length})`);
    assert.ok(teamRating(squad) >= 45, `${club.id} is a football team, not a bye`);
    assert.ok(allClubs.some((c) => c.id === club.id), `${club.id} has a name and a crest to draw`);
  }
});

test('the table of a season is the clubs that play it', () => {
  const { table } = finishedSeason(EGYPT, '2026-2027');
  const plan = nextSeasonPlan(EGYPT, table, '2026-2027');
  const rows = buildSeasonFixtures('test-user', EGYPT, '2027-2028', new Date('2027-07-01T12:00:00Z'), plan.clubs);
  const next = calculateStandings(rows.map((m) => ({ ...m, status: 'completed', home_score: 1, away_score: 1 })), EGYPT);
  assert.equal(next.length, 20);
  for (const id of plan.promoted) assert.ok(next.some((r) => r.clubId === id), `${id} is in the new table`);
  for (const id of plan.relegated) assert.ok(!next.some((r) => r.clubId === id), `${id} is not`);
});
