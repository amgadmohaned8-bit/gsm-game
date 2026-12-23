// A player's season numbers are counted from that season's matches, and they do not move.
//
// This is the rule a live season broke: Abdallah El Said (zamalek-19) read as nine goals on one
// screen and six on another in season 2026-2027, while the matches themselves recorded ten. The
// cause was not a stored total that drifted - nothing stores one - it was that some screens read
// the matches without their saved events, so every match was rebuilt by the simulation, seeded by
// the room (or the manager when he is alone). One match, three different sets of scorers.
//
// Imports the shared copy of the engine, which is the code the Edge Functions run, so a rule that
// is wrong on the server fails here too. Node 22 strips the types on import.
//
// Run: node --test tests/season-stats.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { computeStats } = await import(new URL('stats.ts', shared));
const { simulateFixture } = await import(new URL('matchSim.ts', shared));
const { calculateStandings, deductionsFor } = await import(new URL('table.ts', shared));

const SEASON = '2026-2027';
const NEXT = '2027-2028';

/** A match as the game stores it: the fixture, the score, and the events it saved. */
const match = (season, matchday, home, away, hs, as, events = null) => ({
  season,
  matchday,
  home_club: home,
  away_club: away,
  home_score: hs,
  away_score: as,
  status: 'completed',
  events,
});

/** A match the engine played and saved: its events are the record of who scored. */
function played(season, matchday, home, away, hs, as) {
  const sim = simulateFixture({
    leagueKey: `test|${season}|${matchday}|${home}|${away}`,
    season,
    matchday,
    homeClub: home,
    awayClub: away,
    fixed: { home: hs, away: as },
  });
  return match(season, matchday, home, away, hs, as, sim.events);
}

/** The goals a set of saved events credits to one player. */
const goalsIn = (events, id) => (events ?? []).filter((e) => e.type === 'goal' && e.playerId === id).length;

/* ---------- a season's totals ---------- */

const seasonOne = [
  played(SEASON, 1, 'zamalek', 'pyramids', 2, 1),
  played(SEASON, 2, 'al-ahly', 'zamalek', 1, 2),
  played(SEASON, 3, 'zamalek', 'el-gouna', 3, 0),
];

test('a season is counted from the events its matches saved', () => {
  const stats = computeStats({ matches: seasonOne });
  const top = stats.scorers[0];
  assert.ok(top, 'the season has a scorer');
  const fromEvents = seasonOne.reduce((n, m) => n + goalsIn(m.events, top.id), 0);
  assert.equal(top.goals, fromEvents);
  assert.ok(fromEvents > 0);
});

test('the next season starts at zero and does not touch the season before it', () => {
  const before = computeStats({ matches: seasonOne });
  const beforeTop = before.scorers[0];

  // the new season exists now, with a matchday 1 of its own
  const seasonTwo = [played(NEXT, 1, 'zamalek', 'pyramids', 0, 0)];
  const next = computeStats({ matches: seasonTwo });

  // nobody carries a goal into it
  assert.deepEqual(next.scorers, []);
  assert.equal(next.scorers.find((p) => p.id === beforeTop.id), undefined);

  // and the season before reads exactly as it did
  const after = computeStats({ matches: seasonOne });
  assert.deepEqual(after.scorers, before.scorers);
  assert.deepEqual(after.appearances, before.appearances);
});

test('the same matches give the same numbers whatever order they arrive in', () => {
  const shuffled = [seasonOne[2], seasonOne[0], seasonOne[1]];
  assert.deepEqual(computeStats({ matches: shuffled }).scorers, computeStats({ matches: seasonOne }).scorers);
});

/* ---------- a match with no saved events ---------- */

test('a match that saved no events counts for nobody, and is not rebuilt', () => {
  const noEvents = match(SEASON, 4, 'zamalek', 'pyramids', 2, 2);
  const empty = match(SEASON, 5, 'zamalek', 'al-ahly', 1, 1, []);
  const stats = computeStats({ matches: [noEvents, empty] });
  // a rebuild would invent scorers here, and it would invent different ones for every seed
  assert.deepEqual(stats.scorers, []);
  assert.deepEqual(stats.assisters, []);
  assert.deepEqual(stats.appearances, []);
});

test('an unrecorded match does not change the totals of the matches that were recorded', () => {
  const recorded = computeStats({ matches: seasonOne });
  const withGap = computeStats({ matches: [...seasonOne, match(SEASON, 9, 'zamalek', 'pyramids', 3, 1)] });
  assert.deepEqual(withGap.scorers, recorded.scorers);
});

test('goals and assists are counted by the same pass, and neither is the other', () => {
  const events = [
    { minute: 10, text: '', type: 'goal', team: 'home', playerId: 'zamalek-19', player: 'Abdallah El Said', assistId: 'zamalek-5', assist: 'Ahmed Hossam' },
    { minute: 30, text: '', type: 'goal', team: 'home', playerId: 'zamalek-5', player: 'Ahmed Hossam', assistId: 'zamalek-19', assist: 'Abdallah El Said' },
  ];
  const stats = computeStats({ matches: [match(SEASON, 10, 'zamalek', 'pyramids', 2, 0, events)] });
  const him = stats.scorers.find((p) => p.id === 'zamalek-19');
  assert.equal(him?.goals, 1);
  assert.equal(him?.assists, 1);
  assert.equal(him?.total, 2);
  const assister = stats.assisters.find((p) => p.id === 'zamalek-19');
  assert.equal(assister?.assists, 1);
  assert.equal(assister?.goals, 1);
});

/* ---------- what a match credits ---------- */

test('a booking goes to the man who committed the foul, not the side that was fouled', () => {
  const events = [
    { minute: 12, text: '', type: 'goal', team: 'home', playerId: 'zamalek-19', player: 'Abdallah El Said' },
    // the away side was fouled, so the home side committed it: the card is zamalek-19's
    { minute: 30, text: '', type: 'foul', team: 'away', playerId: 'zamalek-19', player: 'Abdallah El Said', card: 'yellow' },
    { minute: 90, text: '', type: 'whistle', lineups: { home: { ids: ['zamalek-0', 'zamalek-19'] }, away: { ids: ['pyramids-0'] } } },
  ];
  const stats = computeStats({ matches: [match(SEASON, 6, 'zamalek', 'pyramids', 1, 0, events)] });
  const him = stats.carded.find((p) => p.id === 'zamalek-19');
  assert.equal(him?.yellow, 1);
  assert.equal(him?.red, 0);
});

test('a clean sheet belongs to the keeper who started', () => {
  const events = [
    { minute: 12, text: '', type: 'goal', team: 'home', playerId: 'zamalek-19', player: 'Abdallah El Said' },
    { minute: 90, text: '', type: 'whistle', lineups: { home: { ids: ['zamalek-0', 'zamalek-19'] }, away: { ids: ['pyramids-0'] } } },
  ];
  const clean = computeStats({ matches: [match(SEASON, 7, 'zamalek', 'pyramids', 1, 0, events)] });
  assert.equal(clean.keepers[0]?.id, 'zamalek-0');
  assert.equal(clean.keepers[0]?.cleanSheets, 1);

  const conceded = computeStats({ matches: [match(SEASON, 8, 'zamalek', 'pyramids', 1, 1, events)] });
  assert.equal(conceded.keepers.length, 0, 'a keeper who let one in has no clean sheet');
});

/* ---------- the league table ---------- */

const result = (home, away, hs, as) => match(SEASON, 1, home, away, hs, as);

test('three for a win, one for a draw, and goal difference decides', () => {
  const table = calculateStandings([result('zamalek', 'pyramids', 3, 0), result('al-ahly', 'el-gouna', 1, 1)], 'egyptian-premier-league');
  const row = (id) => table.find((r) => r.clubId === id);
  assert.equal(row('zamalek').points, 3);
  assert.equal(row('pyramids').points, 0);
  assert.equal(row('al-ahly').points, 1);
  assert.equal(row('zamalek').gd, 3);
  assert.equal(table[0].clubId, 'zamalek');
});

test('a club that has played fewer matches is ranked on its points, not on its games', () => {
  const table = calculateStandings([result('zamalek', 'pyramids', 1, 0), result('al-ahly', 'el-gouna', 5, 0), result('al-ahly', 'pyramids', 1, 0)], 'egyptian-premier-league');
  const ids = table.map((r) => r.clubId);
  assert.ok(ids.indexOf('al-ahly') < ids.indexOf('zamalek'), 'six points beat three, however many games each took');
});

test('two clubs level on everything are separated by club id, the same on every device', () => {
  const matches = [result('arsenal', 'chelsea', 1, 0), result('chelsea', 'arsenal', 1, 0)];
  const byLanguage = calculateStandings(matches, 'premier-league').map((r) => r.clubId);
  const original = String.prototype.localeCompare;
  try {
    String.prototype.localeCompare = function reversed() {
      return -original.apply(this, arguments);
    };
    assert.deepEqual(calculateStandings(matches, 'premier-league').map((r) => r.clubId), byLanguage);
  } finally {
    String.prototype.localeCompare = original;
  }
});

test('the president takes points off any club, the bank only off your own', () => {
  const deductions = deductionsFor({ 'al-ahly': 6 }, 'zamalek', 3);
  assert.deepEqual(deductions, { 'al-ahly': 6, zamalek: 3 });

  const table = calculateStandings([result('zamalek', 'pyramids', 3, 0), result('al-ahly', 'el-gouna', 3, 0)], 'egyptian-premier-league', deductions);
  assert.equal(table.find((r) => r.clubId === 'zamalek').points, 0);
  assert.equal(table.find((r) => r.clubId === 'al-ahly').points, -3);
  // a club that took nothing off keeps its points; the two that did are level on nothing
  assert.equal(table[0].clubId, 'zamalek', 'level on points, and the better goal difference wins');
  assert.equal(table.find((r) => r.clubId === 'pyramids').points, 0);
});
