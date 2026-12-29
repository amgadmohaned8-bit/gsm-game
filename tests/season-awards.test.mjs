// The two awards that used to have no winner: the manager of the season and the goalkeeper.
//
// Run: node --test tests/season-awards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { boardTarget, buildAwards, managerOfSeason } = await import(new URL('awards.ts', shared));

const table = (clubs) => clubs.map((clubId, i) => ({ clubId, played: 38, won: 20, drawn: 10, lost: 8, goalsFor: 60, goalsAgainst: 30, gd: 30, points: 100 - i * 10 }));

test('the manager of the season is the club that finished furthest above its board target', () => {
  const rows = table(['al-ahly', 'zed', 'pyramids', 'ismaily']);
  const best = managerOfSeason(rows, []);
  assert.ok(best, 'a finished season always names a manager');

  // the winner is the best score on the board's own rule, and the rule is the one the board uses
  const scored = rows.map((row, i) => ({ club: row.clubId, position: i + 1, score: boardTarget(row.clubId) - (i + 1) }));
  const top = scored.reduce((a, b) => (b.score > a.score ? b : a));
  assert.equal(best.club, top.club);
  assert.equal(best.position, top.position);
  assert.equal(best.target, boardTarget(top.club));
  assert.equal(best.name, null, 'the game keeps no name for a computer club, so the club speaks for him');
});

test('a manager in the room carries his name, and the rule does not depend on who is playing', () => {
  const rows = table(['al-ahly', 'zed', 'pyramids']);
  const named = managerOfSeason(rows, [{ clubId: 'zed', name: 'Mohaned' }]);
  const anonymous = managerOfSeason(rows, []);
  assert.equal(named.club, anonymous.club, 'the name of a manager cannot move the award');
  assert.equal(named.name, named.club === 'zed' ? 'Mohaned' : null);

  // a blank name is no name: the club is shown instead of an empty line
  const blank = managerOfSeason(rows, [{ clubId: 'zed', name: '   ' }]);
  assert.equal(blank.name, blank.club === 'zed' ? null : blank.name);
});

test('the same table always names the same manager', () => {
  const rows = table(['al-ahly', 'zed', 'pyramids', 'ismaily', 'masry']);
  assert.deepEqual(managerOfSeason(rows, []), managerOfSeason(rows, []));
});

test('a season with nothing played names nobody, and the awards still build', () => {
  assert.equal(managerOfSeason([], []), null);
  const awards = buildAwards({ matches: [], table: [], deals: [], training: [], renewals: [], myClub: 'zed', season: '2026-2027' });
  assert.equal(awards.keeper, null, 'nobody kept a goal, so there is no goalkeeper of the season');
  assert.equal(awards.manager, null, 'no table, no manager');
});
