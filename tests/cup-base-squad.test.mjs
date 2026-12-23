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
