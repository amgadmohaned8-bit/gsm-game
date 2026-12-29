// The engine's balance rules: a better eleven has to tell, and the style match-up is a duel.
//
// Imports the shared copy of the engine (supabase/functions/_shared/src), which is the code the
// Edge Functions run, so a rule that is wrong on the server fails here too.
//
// Run: node --test tests/engine-balance.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { simulateFixture } = await import(new URL('matchSim.ts', shared));
const { simOptionsFor } = await import(new URL('tieOptions.ts', shared));
const { aiStyle, matchup } = await import(new URL('tactics.ts', shared));

/* ---------- the style match-up belongs to both clubs ---------- */

const room = {
  myClub: 'zed',
  style: 'press',
  bonus: { zed: 11, 'al-ahly': 8.2, pyramids: 9.1 },
  plans: { 'al-ahly': { style: 'bus' } },
};

test('a manager and another manager both carry the match-up, from the styles they really play', () => {
  const options = simOptionsFor('zed', 'al-ahly', room);
  assert.equal(options.homeBonus, 11 + matchup('press', 'bus'));
  assert.equal(options.awayBonus, 8.2 + matchup('bus', 'press'));
  // the two swings are the same swing: one club's gain is the other's loss
  assert.equal(options.homeBonus - 11 + (options.awayBonus - 8.2), 0);
});

test('a club with no manager carries it too, from the style it always plays', () => {
  const options = simOptionsFor('pyramids', 'zed', room);
  assert.equal(options.homeBonus, 9.1 + matchup(aiStyle('pyramids'), 'press'));
  assert.equal(options.awayBonus, 11 + matchup('press', aiStyle('pyramids')));
});

/* ---------- a score that is already played never moves ---------- */

const eleven = (club, rating) => {
  const out = [];
  let n = 0;
  for (const [position, count] of Object.entries({ GK: 1, DF: 4, MF: 3, FW: 3 })) {
    for (let i = 0; i < count; i++) out.push({ id: `${club}-${n++}`, name: `${club} ${n}`, position, rating, age: 27 });
  }
  for (const position of ['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW']) {
    out.push({ id: `${club}-${n++}`, name: `${club} ${n}`, position, rating: rating - 6, age: 27 });
  }
  return out;
};

test('a saved score is the score the engine draws again, whatever the strength rule is', () => {
  const squads = { pyramids: eleven('pyramids', 82.4), zed: eleven('zed', 87.1) };
  for (const [home, away] of [[0, 3], [2, 0], [3, 1], [0, 2], [0, 0], [2, 1]]) {
    const again = simulateFixture({
      leagueKey: 'fcf75cc9-a08e-4481-abd6-e66a4c5e0e37',
      season: '2026-2027',
      matchday: 24,
      homeClub: 'pyramids',
      awayClub: 'zed',
      fixed: { home, away },
      squads,
    });
    assert.equal(again.home_score, home);
    assert.equal(again.away_score, away);
  }
});

/* ---------- a better eleven tells ---------- */

test('six rating points of eleven are worth more than a coin toss at home', () => {
  const squads = { strong: eleven('strong', 88), weak: eleven('weak', 82) };
  let wins = 0;
  const games = 400;
  for (let matchday = 1; matchday <= games; matchday++) {
    const result = simulateFixture({ leagueKey: 'check', season: '2026-2027', matchday, homeClub: 'strong', awayClub: 'weak', homeBonus: 0, awayBonus: 0, squads });
    if (result.home_score > result.away_score) wins++;
  }
  // the old 0.9 rule won about 58% of these; a built squad has to be worth more than that
  assert.ok(wins / games > 0.64, `${Math.round((wins / games) * 100)}% of ${games}`);
});

/* ---------- a cup final is played on neutral ground ---------- */

test('the neutral flag takes the home advantage away', () => {
  const squads = { home: eleven('home', 88), away: eleven('away', 88) };
  const play = (neutral) => {
    let wins = 0;
    for (let matchday = 1; matchday <= 400; matchday++) {
      const result = simulateFixture({ leagueKey: 'neutral-check', season: '2026-2027', matchday, homeClub: 'home', awayClub: 'away', homeBonus: 0, awayBonus: 0, neutral, squads });
      if (result.home_score > result.away_score) wins++;
    }
    return wins;
  };
  const atHome = play(false);
  const neutral = play(true);
  assert.ok(neutral < atHome, `neutral ${neutral} vs at home ${atHome}`);
});
