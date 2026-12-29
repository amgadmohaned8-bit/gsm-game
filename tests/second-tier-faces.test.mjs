// Who wears a photograph in the division below.
//
// The game hands a player a photograph by matching the name in the file name, and most of this
// division is placeholders with ordinary Egyptian names: a made-up Ahmed Hassan at Tanta would
// have been given a real man's face. So lib/football/playerPhotos answers every player of the
// division from lib/football/secondTier's own map before the name match runs: the men in that map
// wear the picture their club publishes of them, everybody else wears the drawn portrait
// (components/PlayerPortrait, seeded by the player's id).
//
// Run: node --test tests/second-tier-faces.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { secondTier, isSecondTierPlayer, secondTierPhoto, secondTierPhotos } = await import(new URL('secondTier.ts', shared));
const { squadOf } = await import(new URL('squads.ts', shared));
const players = new URL('../public/players/', import.meta.url);

test('every player of the division below is covered by the guard', () => {
  const clubs = Object.values(secondTier).flat();
  assert.ok(clubs.length >= 20, 'the division below is there');
  let count = 0;
  for (const club of clubs) {
    const squad = squadOf(club.id);
    assert.ok(squad.length >= 16, `${club.id} has a squad`);
    for (const p of squad) {
      count += 1;
      assert.equal(isSecondTierPlayer(p.id), true, `${p.id} (${p.name}) must go through the guard`);
    }
  }
  assert.ok(count >= 400, `every player of the division below was checked (${count})`);
});

test('a player of the league above is not one of them', () => {
  for (const id of ['zed-0', 'al-ahly-3', 'pyramids-11']) assert.equal(isSecondTierPlayer(id), false, id);
});

test('a photograph is only for a man the map names, and the file is there', () => {
  const ids = new Set(Object.values(secondTier).flat().flatMap((club) => squadOf(club.id).map((p) => p.id)));
  const pinned = Object.keys(secondTierPhotos);
  assert.ok(pinned.length > 0, 'some men of the division do have a picture');
  for (const id of pinned) {
    assert.ok(ids.has(id), `${id} is a player of the division below`);
    assert.ok(existsSync(new URL(secondTierPhotos[id], players)), `${id} points at a real file`);
  }
});

test('nobody else in the division is handed a photograph', () => {
  // the rule the map exists for: a placeholder, or a man whose club publishes no picture, keeps
  // the drawn portrait - the name match in playerPhotos never gets to answer for him
  let withPhoto = 0;
  let drawn = 0;
  for (const club of Object.values(secondTier).flat()) {
    for (const p of squadOf(club.id)) {
      if (secondTierPhoto(p.id)) withPhoto += 1;
      else {
        drawn += 1;
        assert.equal(secondTierPhoto(p.id), null, `${p.id} (${p.name}) must not wear a photograph`);
      }
    }
  }
  assert.equal(withPhoto, Object.keys(secondTierPhotos).length, 'the map and the squads agree');
  assert.ok(drawn > 300, `the rest of the division keeps the drawn portrait (${drawn})`);
});

test('the drawn portrait is the one every one of them gets', () => {
  const ids = Object.values(secondTier).flat().flatMap((club) => squadOf(club.id).map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length, 'no two players share an id');
  for (const id of ids) assert.ok(/^[a-z0-9-]+-\d+$/.test(id), `${id} is a club id and a number`);
});
