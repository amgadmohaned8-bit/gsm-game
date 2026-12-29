// Set pieces: a job nobody was given is still taken, and the manager's own choice still wins.
//
// Imports the shared copy of the engine (supabase/functions/_shared/src), which is the code the
// Edge Functions run, so a rule that is wrong on the server fails here too.
//
// Run: node --test tests/set-pieces.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { simulateFixture } = await import(new URL('matchSim.ts', shared));
const { defaultSpecialist } = await import(new URL('setPieces.ts', shared));

/* an eleven with no injuries, no bans and no history: the same men every run */
const eleven = (club, base) => {
  const out = [];
  const add = (position, count, from) => {
    for (let i = 0; i < count; i++) {
      out.push({ id: `${club}-${position}${i}`, club, number: out.length + 1, name: `${club} ${position} ${i}`, position, nationality: 'EG', age: 25, rating: from - i * 2 });
    }
  };
  add('GK', 1, base - 4);
  add('DF', 4, base - 2);
  add('MF', 3, base);
  add('FW', 3, base + 2);
  return out;
};

const squads = { home: eleven('home', 80), away: eleven('away', 78) };
const match = (extra = {}) =>
  simulateFixture({ leagueKey: 'test-league', season: '2026-2027', matchday: 12, homeClub: 'home', awayClub: 'away', squads, ...extra });

const freeKickOf = (result, side = 'home') => result.events.find((e) => e.team === side && e.text.includes('stands over a free kick'));
const cornerOf = (result, side = 'home') => result.events.find((e) => e.team === side && e.text.startsWith('Corner from'));

test('a free kick and a corner are taken even when the manager named nobody', () => {
  const result = match();
  const fk = freeKickOf(result);
  const co = cornerOf(result);
  assert.ok(fk, 'the free kick still has a taker');
  assert.ok(co, 'the corner still has a taker');

  // and it is the best man of the eleven at the job, not an arbitrary one
  const homeXI = squads.home;
  const bestFK = defaultSpecialist(homeXI, 'freeKick');
  const bestCO = defaultSpecialist(homeXI, 'corner');
  assert.ok(fk.text.startsWith(`${bestFK.name} `), `${fk.text} should be taken by ${bestFK.name}`);
  assert.ok(co.text.startsWith(`Corner from ${bestCO.name} `), `${co.text} should be taken by ${bestCO.name}`);
});

test("the manager's own choice takes the job instead of the default", () => {
  const named = squads.home.find((p) => p.position === 'DF');
  const fallback = defaultSpecialist(squads.home, 'freeKick');
  assert.notEqual(named.id, fallback.id, 'the test needs a man the default would not pick');

  const result = match({ homeFK: named.id });
  const fk = freeKickOf(result);
  assert.ok(fk, 'the free kick is taken');
  assert.ok(fk.text.startsWith(`${named.name} `), `${fk.text} should be taken by the man he named`);
});

test('a job nobody can take (a squad with no outfield player) does not break the match', () => {
  const keeperOnly = { home: [squads.home[0]], away: squads.away };
  assert.equal(defaultSpecialist(keeperOnly.home, 'freeKick'), undefined);
  const result = simulateFixture({ leagueKey: 'test-league', season: '2026-2027', matchday: 12, homeClub: 'home', awayClub: 'away', squads: keeperOnly });
  assert.equal(typeof result.home_score, 'number');
  assert.ok(Number.isFinite(result.home_score) && Number.isFinite(result.away_score));
});

test('the same fixture gives the same result every time', () => {
  const once = match();
  const again = match();
  assert.equal(once.home_score, again.home_score);
  assert.equal(once.away_score, again.away_score);
  assert.deepEqual(
    once.events.map((e) => e.text),
    again.events.map((e) => e.text)
  );
});
