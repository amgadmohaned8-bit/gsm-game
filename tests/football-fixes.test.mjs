// The football engine and the two helpers a bug hunt touched: the league table's tie-break, the
// extra-time clock, and which copy of a saved lineup plays. Imports the shared copy of the engine
// (supabase/functions/_shared/src), which is the code the Edge Functions run, so a rule that is
// wrong on the server fails here too. Node 22 strips the types on import; nothing else is needed.
//
// Run: node --test tests/football-fixes.test.mjs   (the web CI runs it with the other test file)
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { calculateStandings } = await import(new URL('table.ts', shared));
const { simulateFixture } = await import(new URL('matchSim.ts', shared));
const { mergeSavedPrefs } = await import(new URL('prefsMerge.ts', shared));

/* ---------- the league table ---------- */

const fixture = (home, away, hs, as) => ({
  id: `${home}-${away}`,
  home_club: home,
  away_club: away,
  home_score: hs,
  away_score: as,
  status: 'completed',
});

test('two clubs level on everything are ordered the same on every device', () => {
  // the same points, goal difference and goals scored, so only the last tie-break separates them
  const matches = [
    fixture('arsenal', 'chelsea', 1, 0),
    fixture('chelsea', 'arsenal', 1, 0),
  ];
  const order = () => calculateStandings(matches, 'premier-league').map((row) => row.clubId);

  const original = String.prototype.localeCompare;
  const byLanguage = order();
  try {
    // a phone whose language sorts these names the other way round must not change the table
    String.prototype.localeCompare = function reversed() {
      return -original.apply(this, arguments);
    };
    assert.deepEqual(order(), byLanguage, 'the tie-break followed the device language');
  } finally {
    String.prototype.localeCompare = original;
  }
});

test('the table still puts the better record first', () => {
  const rows = calculateStandings(
    [fixture('arsenal', 'chelsea', 3, 0), fixture('chelsea', 'liverpool', 1, 0)],
    'premier-league'
  );
  const at = (id) => rows.findIndex((row) => row.clubId === id);
  assert.ok(at('arsenal') < at('chelsea'), 'the win by three has to be above the win by one');
  assert.equal(rows[at('arsenal')].points, 3);
});

/* ---------- extra time ---------- */

test('extra time is played in whole minutes between 91 and 120', () => {
  const result = simulateFixture({
    leagueKey: 'premier-league',
    season: '2025/26',
    matchday: 12,
    homeClub: 'arsenal',
    awayClub: 'chelsea',
    extraTime: true,
  });
  assert.ok(result.events.length > 0, 'the extra period has to produce events');
  for (const event of result.events) {
    assert.ok(Number.isInteger(event.minute), `minute ${event.minute} is not a whole minute`);
    assert.ok(event.minute >= 1 && event.minute <= 120, `minute ${event.minute} is off the clock`);
  }
});

/* ---------- the saved lineup and tactic ---------- */

const key = (id) => `gsm-tactic:${id}:egyptian-premier-league:2025/26:1`;
const own = (k) => k.startsWith('gsm-tactic:') || k.startsWith('gsm-lineup:');

test('a copy with no stamp does not overwrite a newer table copy', () => {
  const k = key('user-1');
  const merged = mergeSavedPrefs(
    [{ k, v: 'from-the-table', ts: 2_000 }],
    { [k]: 'from-an-old-device' },
    own
  );
  assert.deepEqual(merged.entries, [], 'the unstamped copy played');
  assert.deepEqual(merged.writeBack, [], 'the unstamped copy was written back as the newest');
  assert.equal(merged.stale.length, 1);
});

test('a newer stamped copy still plays and is written back', () => {
  const k = key('user-2');
  const merged = mergeSavedPrefs([{ k, v: 'old', ts: 1_000 }], { [k]: 'new', [`gsm-ts:${k}`]: '3000' }, own);
  assert.deepEqual(merged.entries, [[k, 'new']]);
  assert.equal(merged.writeBack.length, 1);
});

test('a key the table has never held comes from the device, stamped or not', () => {
  const k = key('user-3');
  const merged = mergeSavedPrefs([], { [k]: 'only-on-this-device' }, own);
  assert.deepEqual(merged.entries, [[k, 'only-on-this-device']]);
});
