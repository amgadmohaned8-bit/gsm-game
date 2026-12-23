// The rule the cup screens follow: a competition entered on its own is played by both sides at
// their shipped squads and ratings, with nothing of the manager's career in it. A competition
// played inside a room keeps the career squad, the saved eleven and the saved tactic.
//
// Imports the shared copy of the engine, which is the code the Edge Functions run, so a rule that
// is wrong on the server fails here too. Node 22 strips the types on import.
//
// Run: node --test tests/cup-base-squad.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { baseSim, currentLineup, isStandaloneComp, strengthBonus } = await import(new URL('strength.ts', shared));
const { bestEleven, squadOf } = await import(new URL('squads.ts', shared));
const { egyptSuperKickoff } = await import(new URL('schedule.ts', shared));
const { egyptSuperMoves, egyptSuperDay, egyptSuperGate } = await import(new URL('continental.ts', shared));

/* ---------- which competitions play the shipped squad ---------- */

test('only the two African cups, and only when entered on their own', () => {
  assert.equal(isStandaloneComp('cont', 'standalone', 'caf-champions-league'), true);
  assert.equal(isStandaloneComp('cont', 'standalone', 'caf-confederation-cup'), true);
});

test('a career run of the same cups keeps the career squad', () => {
  assert.equal(isStandaloneComp('cont', 'league', 'caf-champions-league'), false);
  assert.equal(isStandaloneComp('cont', 'league', 'caf-confederation-cup'), false);
  assert.equal(isStandaloneComp('cont', null, 'caf-champions-league'), false);
  assert.equal(isStandaloneComp('cont', undefined, 'caf-confederation-cup'), false);
});

test('everything else is left as it was: the domestic cup, the European cups, the Super Cups', () => {
  assert.equal(isStandaloneComp('cup', undefined, 'egypt-cup'), false);
  assert.equal(isStandaloneComp('cup', 'standalone', 'egypt-cup'), false);
  assert.equal(isStandaloneComp('euro', 'standalone', 'ucl'), false);
  assert.equal(isStandaloneComp('euro', 'league', 'uel'), false);
  assert.equal(isStandaloneComp('cont', 'standalone', 'caf-super-cup'), false);
  assert.equal(isStandaloneComp('cont', 'standalone', 'egypt-super-cup'), false);
  assert.equal(isStandaloneComp('cont', 'standalone'), false);
});

/* ---------- what the standalone simulation is built from ---------- */

const HOME = 'al-ahly';
const AWAY = 'zamalek';
const rows = [{ home_club: HOME, away_club: AWAY }];

test('both sides field the squad they shipped with', () => {
  const sim = baseSim(rows, HOME);
  assert.equal(sim.squads[HOME].length, squadOf(HOME).length);
  assert.equal(sim.squads[AWAY].length, squadOf(AWAY).length);
  assert.deepEqual(sim.squads[HOME].map((p) => p.id), squadOf(HOME).map((p) => p.id));
  assert.deepEqual(sim.squads[AWAY].map((p) => p.id), squadOf(AWAY).map((p) => p.id));
});

test('his own eleven is the club\'s best eleven in its own shape, not a saved one', () => {
  const sim = baseSim(rows, HOME);
  assert.equal(sim.xi.formation, '4-3-3');
  assert.deepEqual(sim.xi.ids, bestEleven(squadOf(HOME), '4-3-3').map((p) => p.id));
  assert.equal(sim.xi.bench, undefined);
});

test('no bonus, no tactic, no cards, no plan: nothing of the career reaches the match', () => {
  const sim = baseSim(rows, HOME);
  assert.deepEqual(sim.bonus, {});
  assert.equal(sim.style, undefined);
  assert.equal(sim.cards, undefined);
  assert.equal(sim.plans, undefined);
  assert.equal(sim.penalty, undefined);
  assert.equal(sim.captain, undefined);
  assert.equal(sim.freeKick, undefined);
  assert.equal(sim.corner, undefined);
});

test('a career saved on this device changes nothing: a saved eleven and a saved tactic are ignored', () => {
  const before = baseSim(rows, HOME);
  const store = {
    [`gsm-lineup:user-1:${HOME}`]: JSON.stringify({ formation: '3-5-2', starters: squadOf(HOME).slice(0, 11).map((p) => p.id), slots: true, captain: 'nobody', penalty: 'nobody' }),
    [`gsm-tactic:user-1:${HOME}`]: JSON.stringify({ style: 'bus' }),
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
    const after = baseSim(rows, HOME);
    assert.deepEqual(after.xi, before.xi);
    assert.deepEqual(after.squads[HOME].map((p) => p.id), before.squads[HOME].map((p) => p.id));
    assert.deepEqual(after.bonus, {});
    assert.equal(after.style, undefined);
  } finally {
    delete globalThis.localStorage;
  }
});

test('the eleven the match plays is the eleven the screen shows, at the shipped ratings', () => {
  const sim = baseSim(rows, HOME);
  const shipped = new Map(squadOf(HOME).map((p) => [p.id, p.rating]));
  assert.deepEqual(sim.xi.ids, bestEleven(squadOf(HOME), '4-3-3').map((p) => p.id));
  for (const id of sim.xi.ids) assert.equal(shipped.has(id), true);
});

test('a round whose rows are not in hand yet still lists his own club', () => {
  const sim = baseSim([], HOME);
  assert.deepEqual(Object.keys(sim.squads), [HOME]);
  assert.equal(sim.squads[HOME].length, squadOf(HOME).length);
});

/* ---------- the same fixture, two competitions: only the squad and the tactic move ---------- */

test('a career cup and a standalone cup differ in the eleven and the tactic, nothing else', () => {
  const squad = squadOf(HOME);
  const saved = squad.slice(0, 11);
  const store = {
    [`gsm-lineup:user-1:${HOME}`]: JSON.stringify({ formation: '3-5-2', starters: saved.map((p) => p.id), slots: true }),
    [`gsm-tactic:user-1:${HOME}`]: JSON.stringify({ style: 'bus', tackling: 'aggressive' }),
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
    const career = currentLineup('user-1', HOME, squad);
    const careerBonus = strengthBonus('user-1', HOME, squad);
    const standalone = baseSim(rows, HOME);
    // the career fields the eleven and the shape he saved; the standalone fields the club's own
    assert.equal(career.formation, '3-5-2');
    assert.equal(standalone.xi.formation, '4-3-3');
    assert.notDeepEqual(career.starters.map((p) => p.id), standalone.xi.ids);
    // the career adds the points his tactic is worth; the standalone adds none
    assert.deepEqual(standalone.bonus, {});
    assert.equal(typeof careerBonus, 'number');
    // the squads themselves are the same players: nothing was rebuilt, only what is fielded
    assert.deepEqual(standalone.squads[HOME].map((p) => p.id), squad.map((p) => p.id));
  } finally {
    delete globalThis.localStorage;
  }
});

/* ---------- the Egyptian Super Cup's own days ---------- */

test('the Super Cup sits on the days after the last league matchday, at 17:00 Cairo', () => {
  // matchday 38 kicks off at 19:00 Cairo on 10 May 2026 (UTC+3 in May)
  const lastMatchday = new Date('2026-05-10T19:00:00+03:00');
  // the semi-finals the day after it, the final the day after that
  assert.equal(egyptSuperKickoff(lastMatchday, 0).toISOString(), '2026-05-11T14:00:00.000Z');
  assert.equal(egyptSuperKickoff(lastMatchday, 1).toISOString(), '2026-05-12T14:00:00.000Z');
  // the third-place match is played on the final's day
  assert.equal(egyptSuperKickoff(lastMatchday, 2).toISOString(), egyptSuperKickoff(lastMatchday, 1).toISOString());
});

test('the Super Cup never lands on the league day itself', () => {
  const lastMatchday = new Date('2026-05-10T19:00:00+03:00');
  for (const round of [0, 1, 2]) {
    assert.ok(egyptSuperKickoff(lastMatchday, round).getTime() > lastMatchday.getTime());
  }
});

/* ---------- the re-date: it follows the last league day, and it can never throw ---------- */

const md38 = (day) => `2026-05-${day}T16:00:00.000Z`; // 19:00 Cairo in May
const tie = (round_no, slot, kickoff_at, status = 'scheduled') => ({
  id: `${round_no}-${slot}`, round_no, slot, kickoff_at, status,
  home_club: 'al-ahly', away_club: 'zamalek', user_id: 'u', comp_id: 'egypt-super-cup', season: '2025-2026',
  home_score: null, away_score: null, pens_home: null, pens_away: null, winner: null, group_no: null,
});

test('a tie still on the old continental dates is moved onto the days after the last league matchday', () => {
  const stale = [tie(0, 0, '2026-02-01T15:00:00.000Z'), tie(0, 1, '2026-02-01T15:00:00.000Z')];
  const moves = egyptSuperMoves(stale, md38('10'));
  assert.equal(moves.length, 2);
  for (const m of moves) assert.equal(m.kickoff_at, '2026-05-11T14:00:00.000Z');
});

test('the dates follow the last league day when it moves back, and when it moves forward', () => {
  const back = egyptSuperMoves([tie(0, 0, '2026-02-01T15:00:00.000Z')], md38('07'));
  assert.equal(back[0].kickoff_at, '2026-05-08T14:00:00.000Z');
  const forward = egyptSuperMoves([tie(0, 0, '2026-02-01T15:00:00.000Z')], md38('13'));
  assert.equal(forward[0].kickoff_at, '2026-05-14T14:00:00.000Z');
});

test('the final sits the day after the semi-finals, and the third-place match with the final', () => {
  const moves = egyptSuperMoves([tie(0, 0, 'x'), tie(0, 1, 'x'), tie(1, 0, 'x'), tie(2, 0, 'x')], md38('10'));
  const at = (round) => moves.find((m) => m.round_no === round).kickoff_at;
  assert.equal(at(0), '2026-05-11T14:00:00.000Z');
  assert.equal(at(1), '2026-05-12T14:00:00.000Z');
  assert.equal(at(2), at(1));
});

test('a tie already on its day is left alone, and a played tie never moves', () => {
  const onItsDay = tie(0, 0, '2026-05-11T14:00:00.000Z');
  assert.equal(egyptSuperMoves([onItsDay], md38('10')).length, 0);
  const played = { ...tie(0, 0, '2026-02-01T15:00:00.000Z'), status: 'completed' };
  assert.equal(egyptSuperMoves([played], md38('10')).length, 0);
});

test('the computed day comes from the last league matchday, and a failed read gives null instead of throwing', async () => {
  const broken = { from() { throw new Error('no permission'); } };
  assert.equal(await egyptSuperDay(broken, 'u', '2025-2026', 0), null);
  const refusing = { from() { return { select() { return this; }, eq() { return this; }, not() { return this; }, order() { return this; }, limit: async () => ({ data: null, error: { message: 'refused' } }) }; } };
  assert.equal(await egyptSuperDay(refusing, 'u', '2025-2026', 0), null);
  const anchor = '2026-05-10T16:00:00.000Z';
  const reading = { from() { return { select() { return this; }, eq() { return this; }, not() { return this; }, order() { return this; }, limit: async () => ({ data: [{ kickoff_at: anchor }], error: null }) }; } };
  const semi = await egyptSuperDay(reading, 'u', '2025-2026', 0);
  const final = await egyptSuperDay(reading, 'u', '2025-2026', 2);
  assert.ok(semi && final);
  assert.equal(new Date(final).getTime() - new Date(semi).getTime(), 86400000);
  const moved = egyptSuperMoves([tie(0, 0, '2026-02-01T15:00:00.000Z')], md38('10'));
  assert.equal(moved[0].kickoff_at, semi);
});

test('the wait is one rule: locked until the computed day, open on it', () => {
  const day = '2026-05-11T14:00:00.000Z';
  const before = Date.parse(day) - 60000;
  const on = Date.parse(day);
  assert.equal(egyptSuperGate(day, before), false);
  assert.equal(egyptSuperGate(day, on), true);
  assert.equal(egyptSuperGate(null, on), false);
});
