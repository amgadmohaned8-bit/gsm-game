// A room's cup round is played as one server-side batch by whichever manager asks for it, and that
// manager is often one who is already out of the cup. So the tie options may not be decided by who
// pressed play: a tie that has a manager on either side is played with the career squads, his saved
// eleven and his saved tactic, which is the rule tests/cup-base-squad.test.mjs states. A tie between
// two computer clubs keeps the shipped squads.
//
// Imports the shared copy of the engine, which is the code the Edge Functions run.
//
// Run: node --test tests/cup-room-squad.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { tieSimOptions, simulateTie } = await import(new URL('cup.ts', shared));
const { clubPlan } = await import(new URL('strength.ts', shared));
const { bestEleven, squadOf } = await import(new URL('squads.ts', shared));

const HOME = 'zed';
const AWAY = 'sharqia-enppi';

/* A signing the club did not ship with: bought in the market, so his id is not in the club's squad
   and can only be in the eleven through the career squad the room keeps. */
const SIGNING = { id: 'mk-1367', club: HOME, number: null, name: 'Gamal Abdel-Hamid', position: 'FW', nationality: 'EG', age: 30, rating: 86 };

const careerSquad = () => [...squadOf(HOME), SIGNING];

/** the eleven that played: the engine files it on the final whistle of the tie */
const xiOf = (result) => result.events.find((e) => e.lineups)?.lineups.home.ids ?? [];

/** his saved eleven, with the signing in it, and his saved tactic */
function withSavedCareer(fn) {
  const starters = bestEleven(squadOf(HOME), '4-3-3').map((p) => p.id);
  starters[starters.length - 1] = SIGNING.id;
  const store = {
    [`gsm-lineup:user-zed:${HOME}`]: JSON.stringify({ formation: '4-3-3', starters, slots: true }),
    [`gsm-tactic:user-zed:${HOME}`]: JSON.stringify({ style: 'press' }),
  };
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: () => null,
    length: 0,
  };
  try {
    return fn();
  } finally {
    delete globalThis.localStorage;
  }
}

/** the room as the server builds it: the caller is out of the cup, ZED's manager is not */
function roomSim() {
  const plans = withSavedCareer(() => ({ [HOME]: clubPlan('user-zed', HOME, careerSquad()) }));
  return {
    myClub: 'al-ahly',
    bonus: {},
    squads: { [HOME]: careerSquad(), [AWAY]: squadOf(AWAY) },
    plans,
  };
}

test('a tie with a manager in it keeps the career squads when the caller is not in that tie', () => {
  const sim = roomSim();
  const options = tieSimOptions({ home_club: HOME, away_club: AWAY }, sim);
  assert.ok(options.squads, 'the career squads have to reach a tie a manager plays in');
  assert.ok(options.squads[HOME].some((p) => p.id === SIGNING.id), 'the signing is in the pool the eleven is read from');
  assert.deepEqual(options.homeXi.ids.includes(SIGNING.id), true, 'his saved eleven is the one passed');
  assert.equal(options.homeStyle, 'press', 'his saved tactic is passed');
});

test('a tie between two computer clubs keeps the shipped squads, exactly as before', () => {
  const sim = roomSim();
  const options = tieSimOptions({ home_club: AWAY, away_club: 'smouha' }, sim);
  assert.equal(options.squads, undefined);
  assert.equal(options.homeXi, undefined);
});

test('the manager who pressed play still gets his own tie as he did', () => {
  const sim = { myClub: AWAY, bonus: {}, squads: { [AWAY]: squadOf(AWAY) } };
  const options = tieSimOptions({ home_club: HOME, away_club: AWAY }, sim);
  assert.ok(options.squads, 'the caller\'s own tie keeps the day\'s squads');
});

test('a signing plays a cup tie on the fixed code, and the tie is still a sane scoreline', () => {
  const sim = roomSim();
  const options = tieSimOptions({ home_club: HOME, away_club: AWAY }, sim);
  const result = simulateTie('room-key', '2026-2027', 3, HOME, AWAY, options);
  assert.equal(xiOf(result).length, 11);
  assert.equal(xiOf(result).includes(SIGNING.id), true, 'mk-1367 is in the eleven that played');
  for (const score of [result.home_score, result.away_score]) {
    assert.equal(Number.isInteger(score), true);
    assert.ok(score >= 0 && score <= 9, `scoreline out of range: ${score}`);
  }
  assert.ok(result.home_score + result.away_score <= 12);
  assert.ok([HOME, AWAY].includes(result.winner));
  assert.ok(Array.isArray(result.events) && result.events.length > 0);
});

test('without the career squads the same eleven loses the signing to a stand-in, which was the bug', () => {
  // the guard that shipped: a caller who is in none of the ties drops the squads from all of them
  const sim = roomSim();
  const kept = tieSimOptions({ home_club: HOME, away_club: AWAY }, sim);
  const dropped = { ...kept };
  delete dropped.squads;
  const before = simulateTie('room-key', '2026-2027', 3, HOME, AWAY, kept);
  const after = simulateTie('room-key', '2026-2027', 3, HOME, AWAY, dropped);
  assert.equal(xiOf(before).includes(SIGNING.id), true);
  assert.equal(xiOf(after).includes(SIGNING.id), false);
  assert.equal(xiOf(after).every((id) => squadOf(HOME).some((p) => p.id === id)), true);
});
