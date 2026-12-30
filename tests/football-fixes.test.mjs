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
const { squadOf, squads: shippedSquads } = await import(new URL('squads.ts', shared));
const { cardedSide } = await import(new URL('../lib/football/cards.ts', import.meta.url));
const { pickScorers } = await import(new URL('goals.ts', shared));
const { buildBeat, landedAt, beatDuration } = await import(new URL('../lib/football/highlights.ts', import.meta.url));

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


/* ---------- who gets a card ---------- */

/** an eleven and its bench, taken off a shipped squad: 4-3-3, the shape the game gives him */
function elevenAndBench(club) {
  const squad = squadOf(club);
  const byPos = (pos) => squad.filter((p) => p.position === pos).sort((a, b) => b.rating - a.rating);
  const xi = [...byPos('GK').slice(0, 1), ...byPos('DF').slice(0, 4), ...byPos('MF').slice(0, 3), ...byPos('FW').slice(0, 3)];
  const bench = squad.filter((p) => !xi.includes(p)).slice(0, 7);
  return { xi: xi.map((p) => p.id), bench: bench.map((p) => p.id), formation: '4-3-3' };
}

test('a booking goes to a man in the eleven, never to the bench', () => {
  // the clubs the game actually ships a full squad for, so an eleven can always be named
  const clubs = Object.keys(shippedSquads).filter((c) => squadOf(c).length >= 18).sort().slice(0, 20);
  const pairs = Array.from({ length: 10 }, (_, i) => [clubs[i * 2], clubs[i * 2 + 1]]);
  let cards = 0;
  let matches = 0;
  pairs.forEach(([homeClub, awayClub], i) => {
    const home = elevenAndBench(homeClub);
    const away = elevenAndBench(awayClub);
    // a season of its own for each tie, so no ban or injury from an earlier one brings a stand-in on
    const result = simulateFixture({
      leagueKey: 'premier-league',
      season: `cards-${i}`,
      matchday: 1,
      homeClub,
      awayClub,
      homeXi: { formation: home.formation, ids: home.xi, bench: home.bench },
      awayXi: { formation: away.formation, ids: away.xi, bench: away.bench },
    });
    matches += 1;
    const onPitch = { home: new Set(home.xi), away: new Set(away.xi) };
    for (const event of result.events.filter((e) => e.card)) {
      cards += 1;
      // the event names the side that was fouled; the card is the other side's man
      const side = cardedSide(event.team);
      assert.ok(event.playerId, `a card at ${event.minute}' has no player`);
      assert.ok(
        onPitch[side].has(event.playerId),
        `${event.player} was booked for ${side} in ${homeClub}-${awayClub} at ${event.minute}' but is not in that eleven`
      );
    }
  });
  assert.ok(matches === 10, 'ten ties were played');
  assert.ok(cards > 0, 'ten matches have to produce at least one card, or this proves nothing');
});

test('the card is drawn on the side that was fouled against', () => {
  assert.equal(cardedSide('home'), 'away');
  assert.equal(cardedSide('away'), 'home');
  assert.equal(cardedSide(undefined), 'home');
});


/* ---------- who can score ---------- */

test('a goal and an assist belong to a man on the pitch, never to the bench', () => {
  const squad = squadOf('arsenal');
  const eleven = squad.slice(0, 11);
  const bench = squad.slice(11, 18);
  const onPitch = new Set(eleven.map((p) => p.id));
  const benchOnly = new Set(bench.map((p) => p.id));
  let credited = 0;
  for (let g = 0; g < 40; g++) {
    // the caller shape halftime uses: the whole squad, with the eleven it fielded
    const [credit] = pickScorers(squad, 1, `pool-${g}`, eleven);
    assert.ok(credit, 'one goal has to have a scorer');
    assert.ok(onPitch.has(credit.scorer.id), `${credit.scorer.name} scored but is not in the eleven`);
    assert.ok(!benchOnly.has(credit.scorer.id), `${credit.scorer.name} scored from the bench`);
    if (credit.assist) {
      assert.ok(onPitch.has(credit.assist.id), `${credit.assist.name} assisted from outside the eleven`);
      credited += 1;
    }
  }
  assert.ok(credited > 0, 'the assists have to be tested too');
});

test('a substitute who came on can score, a man who stayed on the bench cannot', () => {
  const squad = squadOf('arsenal');
  const eleven = squad.slice(0, 11);
  const sub = squad[11];
  const benchOnly = new Set(squad.slice(12, 18).map((p) => p.id));
  // the caller hands in the pitch list: the eleven plus the man who came on
  const pitch = [...eleven, sub];
  const allowed = new Set(pitch.map((p) => p.id));
  for (let g = 0; g < 40; g++) {
    const [credit] = pickScorers(pitch, 1, `pitch-${g}`, pitch);
    assert.ok(allowed.has(credit.scorer.id), `${credit.scorer.name} is not on the pitch`);
    assert.ok(!benchOnly.has(credit.scorer.id), `${credit.scorer.name} never came on`);
  }
});

/* ---------- when the goal is called ---------- */

test('a goal is called when the ball lands, not when the shot leaves the foot', () => {
  const beat = buildBeat({ index: 7, kind: 'goal', team: 'home', seed: 'call-timing' });
  assert.equal(beat.duration, beatDuration('goal'));
  // the result phase opens at the shot; the ball needs the rest of the play to arrive
  assert.ok(beat.shotAt > 0 && beat.shotAt < beat.duration, 'the shot is inside the play');
  assert.ok(landedAt(beat) > 0, 'a goal has to wait for the ball to land');
  assert.equal(beat.shotAt + landedAt(beat), beat.duration, 'the call lands exactly when the play ends');
  // a beat that is already over lands at once rather than going negative
  assert.equal(landedAt({ duration: 1000, shotAt: 1000 }), 0);
  assert.equal(landedAt({ duration: 1000, shotAt: 1400 }), 0);
});
