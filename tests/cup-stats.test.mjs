// The cup's three rows: top scorer, most assists, the team that scored the most.
// Counted from the events a tie saved, and only from those.
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { computeCupStats } = await import(new URL('cupStats.ts', shared));

const goal = (team, playerId, player, assistId, assist) => ({ minute: 10, text: '', type: 'goal', team, playerId, player, assistId, assist });
const tie = (home, away, hs, as, events) => ({ home_club: home, away_club: away, home_score: hs, away_score: as, events });

test('a cup goal lands on the right player and the right club', () => {
  const stats = computeCupStats([tie('zamalek', 'pyramids', 2, 1, [
    goal('home', 'zamalek-19', 'Abdallah El Said', 'zamalek-5', 'Ahmed Hossam'),
    goal('home', 'zamalek-19', 'Abdallah El Said'),
    goal('away', 'pyramids-26', 'Mostafa Fathi', 'pyramids-3', 'Someone'),
  ])]);
  assert.equal(stats.counted, 1);
  assert.equal(stats.scorer.id, 'zamalek-19');
  assert.equal(stats.scorer.club, 'zamalek');
  assert.equal(stats.assists.id, 'zamalek-5');
  assert.equal(stats.assists.club, 'zamalek');
  assert.equal(stats.bestAttack.club, 'zamalek');
  assert.equal(stats.bestAttack.goals, 2);
});

test('a tie that saved no events counts for nobody', () => {
  const stats = computeCupStats([tie('zamalek', 'pyramids', 3, 0, null), tie('zamalek', 'pyramids', 1, 1, [])]);
  assert.equal(stats.counted, 0);
  assert.equal(stats.scorer, null);
  assert.equal(stats.assists, null);
  assert.equal(stats.bestAttack, null);
});

test('the rows are the same on every device, and the same twice', () => {
  const ties = [
    tie('zamalek', 'pyramids', 1, 0, [goal('home', 'zamalek-19', 'Abdallah El Said')]),
    tie('al-ahly', 'zamalek', 2, 2, [goal('away', 'zamalek-19', 'Abdallah El Said'), goal('home', 'al-ahly-17', 'Imam Ashour')]),
  ];
  const one = computeCupStats(ties);
  const original = String.prototype.localeCompare;
  try {
    String.prototype.localeCompare = function reversed() { return -original.apply(this, arguments); };
    assert.deepEqual(computeCupStats(ties), one);
  } finally {
    String.prototype.localeCompare = original;
  }
  assert.equal(one.scorer.value, 2);
  // three goals for zamalek across the two ties, two for al-ahly
  assert.equal(one.bestAttack.club, 'zamalek');
  assert.equal(one.bestAttack.goals, 3);
});
