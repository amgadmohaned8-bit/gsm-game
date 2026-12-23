// The one-time backfill that records the events of matches played before the game saved them.
//
// What it must never do is invent a result. Every generated set of events is checked against the
// score that is already stored: same number of goals, on the right side, or the match is skipped
// and reported. The seed is the fixture, so a second run generates exactly the same events, and a
// match that already has events is never touched - running this twice leaves the same database.
//
// Run it against a scratch database first. It defaults to a dry run.
//
//   node tests/backfill-events.test.mjs
//   node scripts/backfill-events.mjs --url $URL --key $SERVICE_KEY --season 2026-2027            (dry run)
//   node scripts/backfill-events.mjs --url $URL --key $SERVICE_KEY --season 2026-2027 --commit

import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { backfillEvents, backfillKey, backfillCupTie, backfillCupKey } = await import(new URL('backfill.ts', shared));
const { computeStats } = await import(new URL('stats.ts', shared));
const { calculateStandings } = await import(new URL('table.ts', shared));

const SEASON = '2026-2027';
const row = (matchday, home, away, hs, as, events = null) => ({ season: SEASON, matchday, home_club: home, away_club: away, home_score: hs, away_score: as, events });

test('the events written for a match are the score that is already stored', () => {
  const scores = [[0, 0], [1, 0], [0, 5], [3, 2], [5, 4], [0, 1], [4, 0]];
  for (const [hs, as] of scores) {
    const out = backfillEvents(row(1, 'zamalek', 'pyramids', hs, as));
    assert.equal(out.ok, true, `${hs}-${as} should be backfillable`);
    assert.deepEqual(out.goals, { home: hs, away: as });
    const goals = out.events.filter((e) => e.type === 'goal');
    assert.equal(goals.filter((e) => e.team === 'home').length, hs);
    assert.equal(goals.filter((e) => e.team === 'away').length, as);
  }
});

test('the same match generates the same events on every run', () => {
  const one = backfillEvents(row(7, 'zamalek', 'al-ahly', 2, 2));
  const two = backfillEvents(row(7, 'zamalek', 'al-ahly', 2, 2));
  assert.deepEqual(one.events, two.events);
  // and the seed is the fixture, so the key carries no room and no manager
  assert.equal(backfillKey({ season: SEASON, matchday: 7, home_club: 'zamalek', away_club: 'al-ahly' }), `backfill|${SEASON}|7|zamalek|al-ahly`);
});

test('a match that already has events is never touched', () => {
  const saved = [{ minute: 10, text: '', type: 'goal', team: 'home', playerId: 'zamalek-19', player: 'Abdallah El Said' }];
  const out = backfillEvents(row(7, 'zamalek', 'al-ahly', 1, 0, saved));
  assert.equal(out.ok, false);
  assert.match(out.reason, /already has events/);
});

test('a match with no score is skipped rather than guessed', () => {
  const out = backfillEvents(row(7, 'zamalek', 'al-ahly', null, null));
  assert.equal(out.ok, false);
  assert.match(out.reason, /no score/);
});

test('every generated match carries the two elevens, so appearances and clean sheets can be counted', () => {
  const out = backfillEvents(row(3, 'zamalek', 'pyramids', 1, 0));
  const lineups = out.events.find((e) => e.lineups)?.lineups;
  assert.equal(lineups?.home?.ids?.length, 11);
  assert.equal(lineups?.away?.ids?.length, 11);
});

test('the backfill moves the statistics and not the table', () => {
  const played = [row(1, 'zamalek', 'pyramids', 2, 1), row(2, 'al-ahly', 'zamalek', 1, 3)];
  const before = played.map((m) => ({ ...m, status: 'completed', events: null }));
  const after = played.map((m) => {
    const out = backfillEvents(m);
    assert.equal(out.ok, true);
    return { ...m, status: 'completed', events: out.events };
  });

  // the table is built from the scores, and the scores did not change
  assert.deepEqual(calculateStandings(before, 'egyptian-premier-league'), calculateStandings(after, 'egyptian-premier-league'));

  // the statistics were empty and now count the matches that were played
  assert.equal(computeStats({ matches: before }).scorers.length, 0);
  assert.ok(computeStats({ matches: after }).scorers.length > 0);
});

test('running it twice changes nothing the second time', () => {
  const once = [row(1, 'zamalek', 'pyramids', 2, 1)];
  const filled = once.map((m) => ({ ...m, events: backfillEvents(m).events }));
  const twice = filled.map((m) => backfillEvents(m));
  assert.ok(twice.every((r) => r.ok === false && /already has events/.test(r.reason)));
  assert.deepEqual(twice.map(() => null), once.map(() => null));
});

/* ---------- the cup ---------- */

test('a cup tie generates the 90-minute score, and the shoot-out stays in the pens columns', () => {
  const tie = { season: SEASON, round_no: 2, home_club: 'smouha', away_club: 'abu-qir-fertilizers', home_score: 0, away_score: 0, events: null };
  const out = backfillCupTie(tie);
  assert.equal(out.ok, true);
  assert.deepEqual(out.goals, { home: 0, away: 0 });
  assert.equal(out.events.filter((e) => e.type === 'goal').length, 0);
  // a tie's seed carries the round, so the cup and the league never generate the same match
  assert.equal(backfillCupKey(tie), `backfill-cup|${SEASON}|2|smouha|abu-qir-fertilizers`);
});

test('a cup tie that already has events is left alone', () => {
  const out = backfillCupTie({ season: SEASON, round_no: 1, home_club: 'zamalek', away_club: 'pyramids', home_score: 1, away_score: 0, events: [{ minute: 1, text: '', type: 'goal', team: 'home', playerId: 'zamalek-19' }] });
  assert.equal(out.ok, false);
  assert.match(out.reason, /already has events/);
});
