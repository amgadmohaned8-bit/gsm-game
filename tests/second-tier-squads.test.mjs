// The second division's squads against the club pages they were read from.
//
// All twenty clubs now have a current squad list: eleven publish their players at
// <club site>/player-category/players/, Ismaily publishes a preliminary list of its own, and four
// come from the federation's registered-player table with the position taken from Sofascore, and
// the last four - Masar, Al Nasr, Team FC and Delta United - are read off Transfermarkt's 26/27
// squad pages, which print a position for every man. docs/second-tier-squads.csv is that reading, one
// row per man, with a position_source column saying where his position came from - including the
// men kept from the squad the game already carried, marked as such. This test fails if the squad in
// lib/football/secondTier ever drifts from that file - a man added, dropped, renamed, moved to
// another position or rated differently without the reading being redone.
//
// Run: node --test tests/second-tier-squads.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { secondTier, secondTierPhotos } = await import(new URL('secondTier.ts', shared));
const { squadOf } = await import(new URL('squads.ts', shared));
const players = new URL('../public/players/', import.meta.url);

const lines = readFileSync(new URL('../docs/second-tier-squads.csv', import.meta.url), 'utf8').trim().split('\n');
const head = lines[0].split(',');
const rows = lines.slice(1).map((line) => {
  const cells = line.split(',');
  assert.equal(cells.length, head.length, `a row has ${cells.length} cells: ${line}`);
  return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
});

test('the file holds the reading of every club with a squad list', () => {
  const clubs = new Set(rows.map((r) => r.club));
  assert.equal(clubs.size, 20, 'every club of the division has a squad list');
  assert.equal(rows.length, 574, 'and the men they list');
});

test('every man the club lists is in the squad, exactly as the club lists him', () => {
  const byClub = new Map();
  for (const r of rows) {
    if (!byClub.has(r.club)) byClub.set(r.club, []);
    byClub.get(r.club).push(r);
  }
  for (const [club, list] of byClub) {
    const squad = squadOf(club);
    for (const r of list) {
      const p = squad.find((x) => x.id === r.player_id);
      assert.ok(p, `${r.player_id} (${r.name}) is in ${club}'s squad`);
      assert.equal(p.name, r.name, `${r.player_id} is named as the club lists him`);
      assert.equal(p.position, r.position, `${r.player_id} plays where the club lists him`);
      assert.equal(p.nationality, r.nationality, `${r.player_id} has the nationality the club gives`);
      assert.equal(p.age, Number(r.age), `${r.player_id} has the age the club's birth date gives`);
      assert.equal(p.rating, Number(r.rating), `${r.player_id} is rated as the reading says`);
      assert.equal(p.number === null ? '-' : String(p.number), r.number, `${r.player_id} wears the club's number`);
    }
  }
});

test('the squad holds nobody the club does not list', () => {
  const byClub = new Map();
  for (const r of rows) {
    if (!byClub.has(r.club)) byClub.set(r.club, new Set());
    byClub.get(r.club).add(r.player_id);
  }
  for (const [club, ids] of byClub) {
    const squad = squadOf(club);
    assert.equal(squad.length, ids.size, `${club}: the squad is the club's list`);
    for (const p of squad) assert.ok(ids.has(p.id), `${club}: ${p.name} (${p.id}) is on the club's list`);
  }
});

test('a man the club shows a picture of wears it, and the file is there', () => {
  let shown = 0;
  for (const r of rows) {
    if (!r.photo) {
      assert.equal(secondTierPhotos[r.player_id], undefined, `${r.player_id} keeps the drawn portrait`);
      continue;
    }
    shown += 1;
    assert.equal(secondTierPhotos[r.player_id], r.photo, `${r.player_id} wears the picture the club shows`);
    assert.ok(existsSync(new URL(r.photo, players)), `${r.photo} is in public/players`);
  }
  assert.ok(shown > 130, `the clubs show a picture of ${shown} men`);
});

test('every club in the file is a club of the division below', () => {
  const known = new Set(Object.values(secondTier).flat().map((c) => c.id));
  for (const r of rows) assert.ok(known.has(r.club), `${r.club} is a club of the division`);
});
