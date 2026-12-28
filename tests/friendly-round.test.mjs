// Which round the five friendlies belong to. Imports the shared copy of the rule
// (supabase/functions/_shared/src), which is the code the Edge Function runs, so a round the page
// and the server disagree about fails here. Node 22 strips the types on import; nothing else is
// needed.
//
// Run: node --test tests/friendly-round.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { openLeagueSlot, friendlyRound, friendlyDayOf, FRIENDLY_CUP_BASE } = await import(new URL('friendlyRound.ts', shared));

const at = (day) => Date.UTC(2026, 8, day, 17, 0);
const league25 = at(25);
const cupBefore = at(24);
const cupAfter = at(31);

test('with no cup tie the five belong to the next league round', () => {
  assert.equal(friendlyRound({ leagueSlot: 25, nextLeagueKickoff: league25, cup: null }), 25);
});

test('a cup tie that comes before the league match takes the round, in its own band', () => {
  assert.equal(
    friendlyRound({ leagueSlot: 25, nextLeagueKickoff: league25, cup: { roundNo: 3, kickoff: cupBefore } }),
    FRIENDLY_CUP_BASE + 3
  );
});

test('a cup tie after the league match does not take it', () => {
  assert.equal(
    friendlyRound({ leagueSlot: 25, nextLeagueKickoff: league25, cup: { roundNo: 4, kickoff: cupAfter } }),
    25
  );
});

test('a tie with no kickoff cannot be shown to come first, so the league round keeps the five', () => {
  // this is the state that left matchday 25 with no friendlies: the page read a scheduled tie with
  // no date, claimed the cup round, and never opened the league round behind it
  assert.equal(friendlyRound({ leagueSlot: 25, nextLeagueKickoff: league25, cup: { roundNo: 4, kickoff: null } }), 25);
});

test('a league match with no kickoff gives the round to the league, not to the cup', () => {
  assert.equal(friendlyRound({ leagueSlot: 25, nextLeagueKickoff: null, cup: { roundNo: 4, kickoff: cupAfter } }), 25);
});

test('a tie at the same moment as the league match counts as before it', () => {
  assert.equal(
    friendlyRound({ leagueSlot: 25, nextLeagueKickoff: league25, cup: { roundNo: 1, kickoff: league25 } }),
    FRIENDLY_CUP_BASE + 1
  );
});

test('no league round left means no friendlies at all', () => {
  assert.equal(friendlyRound({ leagueSlot: null, nextLeagueKickoff: null, cup: { roundNo: 4, kickoff: cupAfter } }), null);
});

test('a cup round counts at its own place in the season for fitness and bans', () => {
  const cupDays = [6, 12, 18, 24, 30];
  assert.equal(friendlyDayOf(FRIENDLY_CUP_BASE + 2, cupDays), 18);
  assert.equal(friendlyDayOf(25, cupDays), 25);
  assert.equal(friendlyDayOf(FRIENDLY_CUP_BASE + 9, cupDays), 1);
});

const row = (matchday, day, status = 'scheduled') => ({ matchday, status, kickoff_at: new Date(at(day)).toISOString() });

test('an old match nobody played does not hold the round', () => {
  assert.equal(openLeagueSlot([row(3, 3), row(25, 25), row(26, 26)], at(25)), 25);
  assert.equal(openLeagueSlot([row(3, 3), row(25, 25), row(26, 26)], at(26)), 26);
});

test('a cup tie whose day has passed gives the round back to the league', () => {
  assert.equal(friendlyRound({ now: at(27), leagueSlot: 27, nextLeagueKickoff: at(27), cup: { roundNo: 3, kickoff: cupBefore } }), 27);
});

test('another club\'s unplayed match does not hold the club\'s round', async () => {
  const { clubRound } = await import('../lib/football/friendlyRound.ts');
  const rows = [
    { matchday: 28, status: 'scheduled', home_club: 'x', away_club: 'y' },
    { matchday: 29, status: 'completed', home_club: 'zed', away_club: 'x' },
    { matchday: 30, status: 'scheduled', home_club: 'y', away_club: 'zed' },
  ];
  assert.equal(clubRound(rows, 'zed', at(1)), 30);
  assert.equal(clubRound([], 'zed', at(1)), 1);
  assert.equal(clubRound([rows[1]], 'zed', at(1)), null);
});
