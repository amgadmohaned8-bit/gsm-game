// Every player of the division below wears the drawn portrait, never a stranger's photograph.
//
// The game hands a player a photograph by matching the name in the file name, and the squads of
// the second division are placeholders with ordinary Egyptian names: a made-up Ahmed Hassan at
// Tanta would have been given a real man's face. lib/football/playerPhotos answers every one of
// them before the name match runs, so the drawn portrait (components/PlayerPortrait, seeded by
// the player's id) is what a squad or a player screen shows.
//
// Run: node --test tests/second-tier-faces.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { secondTier, isSecondTierPlayer } = await import(new URL('secondTier.ts', shared));
const { squadOf } = await import(new URL('squads.ts', shared));

test('no second-tier player is given a photograph', () => {
  const clubs = Object.values(secondTier).flat();
  assert.ok(clubs.length >= 20, 'the division below is there');
  let players = 0;
  for (const club of clubs) {
    const squad = squadOf(club.id);
    assert.ok(squad.length >= 16, `${club.id} has a squad`);
    for (const p of squad) {
      players++;
      assert.equal(isSecondTierPlayer(p.id), true, `${p.id} (${p.name}) must not be handed a photograph`);
    }
  }
  assert.ok(players >= 300, `every player of the division below was checked (${players})`);
});

test('a player of the league above is not one of them', () => {
  // the guard must not silence the real squads: the Premier League keeps its photographs
  for (const id of ['zed-0', 'al-ahly-3', 'pyramids-11']) assert.equal(isSecondTierPlayer(id), false, id);
});

test('the drawn portrait is the one every one of them gets', () => {
  // the portrait is built from the id, so two players never share a face: the ids are all different
  const ids = Object.values(secondTier).flat().flatMap((club) => squadOf(club.id).map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length, 'no two players share an id');
  for (const id of ids) assert.ok(/^[a-z0-9-]+-\d+$/.test(id), `${id} is a club id and a number`);
});
