// What a friendly needs before it can be played: an eleven, not a saved file.
//
// The friendlies screen used to refuse the tap unless this browser held a saved lineup whose every
// starter was still in today's squad. A brand-new career has never opened the Lineups screen, so it
// holds no saved row - and it still has the best eleven that screen shows, which every other match
// plays. Anyone who signed up could not play a single friendly.
//
// Imports the shared copy of the rule (supabase/functions/_shared/src), which is the copy the Edge
// Functions carry, so the page and the server cannot drift apart on it.
//
// Run: node --test tests/friendly-lineup-guard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { friendlyEleven, savedLineupRow } = await import(new URL('friendlyLineup.ts', shared));
const { bestEleven, squadOf } = await import(new URL('squads.ts', shared));

const CLUB = 'al-ahly';
const squad = squadOf(CLUB);
const ids = (eleven) => eleven.starters;

test('a brand-new career with no saved lineup can play: the best eleven is the eleven', () => {
  const eleven = friendlyEleven(squad, null);
  assert.equal(eleven.ok, true);
  assert.equal(eleven.formation, '4-3-3');
  assert.equal(ids(eleven).length, 11);
  assert.equal(new Set(ids(eleven)).size, 11);
  assert.equal(eleven.saved, false);
  assert.deepEqual(ids(eleven), bestEleven(squad, '4-3-3').map((p) => p.id));
});

test('a saved eleven plays as it was saved', () => {
  const starters = bestEleven(squad, '4-4-2').map((p) => p.id);
  const eleven = friendlyEleven(squad, { formation: '4-4-2', starters, slots: true });
  assert.equal(eleven.ok, true);
  assert.equal(eleven.formation, '4-4-2');
  assert.equal(eleven.saved, true);
  assert.deepEqual(ids(eleven), starters);
});

test("a saved eleven whose player has left is filled from today's squad, not refused", () => {
  const starters = bestEleven(squad, '4-3-3').map((p) => p.id);
  starters[3] = 'mk-999999'; // sold, or a signing the club never shipped with
  const eleven = friendlyEleven(squad, { formation: '4-3-3', starters, slots: true });
  assert.equal(eleven.ok, true);
  assert.equal(ids(eleven).length, 11);
  assert.equal(new Set(ids(eleven)).size, 11);
  assert.equal(ids(eleven).includes('mk-999999'), false);
  // the men he picked who are still here keep their places
  for (const id of starters.filter((x) => x !== 'mk-999999')) assert.ok(ids(eleven).includes(id), id);
});

test('a lineup saved against a squad this career does not have still fields its own eleven', () => {
  const other = squadOf('zamalek').slice(0, 11).map((p) => p.id);
  const eleven = friendlyEleven(squad, { formation: '4-3-3', starters: other, slots: true });
  assert.equal(eleven.ok, true);
  assert.equal(ids(eleven).length, 11);
  for (const id of ids(eleven)) assert.ok(squad.some((p) => p.id === id), id);
});

test('a row the game cannot read falls back to the best eleven instead of blocking', () => {
  const broken = [
    { formation: '9-9-9', starters: bestEleven(squad, '4-3-3').map((p) => p.id) },
    { formation: '4-3-3', starters: bestEleven(squad, '4-3-3').map((p) => p.id).slice(0, 10) },
    { formation: '4-3-3', starters: [squad[0].id, squad[0].id, squad[1].id, squad[2].id, squad[3].id, squad[4].id, squad[5].id, squad[6].id, squad[7].id, squad[8].id, squad[9].id] },
    { formation: '4-3-3', starters: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
    { starters: bestEleven(squad, '4-3-3').map((p) => p.id) },
    'nonsense',
  ];
  for (const saved of broken) {
    assert.equal(savedLineupRow(saved), null, JSON.stringify(saved));
    const eleven = friendlyEleven(squad, saved);
    assert.equal(eleven.ok, true, JSON.stringify(saved));
    assert.equal(eleven.saved, false);
    assert.equal(ids(eleven).length, 11);
  }
});

test('a club that cannot put eleven players on the pitch has nothing to play with', () => {
  const short = squad.slice(0, 10);
  const eleven = friendlyEleven(short, null);
  assert.equal(eleven.ok, false);
  assert.equal(eleven.reason, 'short-squad');
  // and a saved row does not conjure players who are not there
  const starters = bestEleven(squad, '4-3-3').map((p) => p.id);
  assert.equal(friendlyEleven(short, { formation: '4-3-3', starters, slots: true }).ok, false);
});
