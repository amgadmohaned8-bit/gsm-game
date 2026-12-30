// The plan for a room fixture whose club has no manager. What is checked here is the choice:
// which fixtures are the generator's to play, and which are never its business.
//
// The clubs below are the live room's: al-ahly, zamalek, ghazl-el-mahalla, zed and pyramids have
// a manager; al-masry, canal, petrojet, tala3-el-gaish and ittihad do not.
//
// Run: node --test tests/auto-results.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { planUnmanaged, roomResultKey } = await import(new URL('unmanagedPlan.ts', shared));

const managed = new Set(['zed', 'al-ahly', 'zamalek', 'ghazl-el-mahalla', 'pyramids']);
const fixtures = [
  { matchday: 29, home_club: 'tala3-el-gaish', away_club: 'al-masry' },
  { matchday: 30, home_club: 'petrojet', away_club: 'al-masry' },
  { matchday: 31, home_club: 'al-ahly', away_club: 'canal' },        // a manager on one side: not ours
  { matchday: 31, home_club: 'al-ittihad', away_club: 'al-masry' },
  { matchday: 31, home_club: 'zed', away_club: 'al-ahly' },          // both managed: not ours
  { matchday: 33, home_club: 'al-masry', away_club: 'canal' },       // not due yet
];
const none = () => false;

test('a due fixture neither club has a manager for is planned', () => {
  const plan = planUnmanaged(fixtures, managed, none, 31);
  assert.deepEqual(plan.map((p) => p.matchday), [29, 30, 31]);
  assert.deepEqual(plan[0], { matchday: 29, home: 'tala3-el-gaish', away: 'al-masry' });
});

test('a fixture with a manager on one side is never planned', () => {
  const plan = planUnmanaged(fixtures, managed, none, 31);
  assert.equal(plan.some((p) => p.home === 'zed'), false);
  assert.equal(plan.some((p) => p.away === 'canal'), false, 'al-ahly v canal has a manager on one side');
});

test('a fixture with an official result is never planned, even with no manager', () => {
  const played = new Set([roomResultKey(fixtures[0])]);
  const plan = planUnmanaged(fixtures, managed, (f) => played.has(roomResultKey(f)), 31);
  assert.equal(plan.some((p) => p.matchday === 29), false);
  assert.equal(plan.length, 2);
});

test('a round that is not due yet waits for its own matchday', () => {
  const plan = planUnmanaged(fixtures, managed, none, 31);
  assert.equal(plan.some((p) => p.matchday === 33), false);
  const later = planUnmanaged(fixtures, managed, none, 33);
  assert.equal(later.some((p) => p.matchday === 33), true);
});

test('the plan comes out in matchday order', () => {
  const shuffled = [fixtures[3], fixtures[0], fixtures[1]];
  const plan = planUnmanaged(shuffled, managed, none, 31);
  assert.deepEqual(plan.map((p) => p.matchday), [29, 30, 31]);
});

test('the three due al-masry fixtures are the back-fill, and al-ahly v canal is not', () => {
  const room = [
    { matchday: 29, home_club: 'tala3-el-gaish', away_club: 'al-masry' },
    { matchday: 30, home_club: 'petrojet', away_club: 'al-masry' },
    { matchday: 31, home_club: 'al-ahly', away_club: 'canal' },
    { matchday: 31, home_club: 'al-ittihad', away_club: 'al-masry' },
  ];
  const plan = planUnmanaged(room, managed, none, 31);
  assert.deepEqual(plan, [
    { matchday: 29, home: 'tala3-el-gaish', away: 'al-masry' },
    { matchday: 30, home: 'petrojet', away: 'al-masry' },
    { matchday: 31, home: 'al-ittihad', away: 'al-masry' },
  ]);
});

test('the result key is the one the room stores a result under', () => {
  assert.equal(roomResultKey({ matchday: 31, home_club: 'al-ahly', away_club: 'canal' }), '31|al-ahly|canal');
});

test('the engine plays the planned fixtures instead of replaying them as 0-0', async () => {
  const { baseSim } = await import(new URL('strength.ts', shared));
  const { simulateFixture } = await import(new URL('matchSim.ts', shared));
  const due = [
    { matchday: 29, home: 'tala3-el-gaish', away: 'al-masry' },
    { matchday: 30, home: 'petrojet', away: 'al-masry' },
    { matchday: 31, home: 'al-ittihad', away: 'al-masry' },
  ];
  let goals = 0;
  for (const f of due) {
    const sim = baseSim([{ home_club: f.home, away_club: f.away }], f.home);
    const r = simulateFixture({ leagueKey: 'egyptian-premier-league', season: '2026-2027', matchday: f.matchday, homeClub: f.home, awayClub: f.away, squads: sim.squads });
    goals += r.home_score + r.away_score;
  }
  // replayFixture would give 0-0 three times: an unplayed fixture has no saved score to replay
  assert.ok(goals > 0, `the three due fixtures must be played, not replayed (${goals} goals)`);
});
