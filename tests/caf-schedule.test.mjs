// The room's African calendar: where each continental round sits, and when a round may be played.
//
// Imports the shared copy (supabase/functions/_shared/src), which is the file the Edge Function
// bundles, so a rule that is wrong on the server fails here too. Node 22 strips the types.
//
// Run: node --test tests/caf-schedule.test.mjs   (the web CI runs it with the other test files)
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { cafRoundKickoffs, tieGate, leagueDayAt, sameHourDaysLater } = await import(new URL('cafSchedule.ts', shared));

const ZONE = 'Africa/Cairo';
const HOUR = 19;

function parts(ms) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(new Date(ms));
  const g = (t) => Number(f.find((p) => p.type === t)?.value);
  return { y: g('year'), m: g('month'), d: g('day'), h: g('hour'), min: g('minute') };
}

function instant(y, m, d, hour) {
  const want = Date.UTC(y, m - 1, d, hour, 0);
  let utc = want;
  for (let i = 0; i < 2; i++) {
    const p = parts(utc);
    utc += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return utc;
}

/** A room's league calendar the way the game builds one: one matchday a day at 19:00 Cairo,
    with the cup days inserted after matchdays 6, 12, 18, 24 and 30 (lib/football/schedule.ts). */
function roomDays(matchdays = 38) {
  const first = parts(instant(2026, 12, 23, HOUR));
  const days = [];
  for (let md = 1; md <= matchdays; md++) {
    const cupDays = [6, 12, 18, 24, 30].filter((m) => m < md).length;
    const at = instant(first.y, first.m, first.d + md - 1 + cupDays, HOUR);
    days.push({ matchday: md, kickoff_at: new Date(at).toISOString() });
  }
  return days;
}

const cairoDay = (iso) => {
  const p = parts(Date.parse(iso));
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
};

/* ---------- where the rounds sit ---------- */

test('a CAF cup places nine rounds inside the season, after matchday 7 and ten days before the end', () => {
  const days = roomDays(38);
  const rounds = cafRoundKickoffs(days, { rounds: 9 });

  assert.equal(rounds.length, 9);
  assert.ok(rounds.every((iso) => typeof iso === 'string' && Number.isFinite(Date.parse(iso))));

  // the first round is on the first league day after matchday 7
  assert.equal(leagueDayAt(days, rounds[0]), 8);
  // the last is ten league days before the last matchday
  assert.equal(leagueDayAt(days, rounds[8]), 28);
  // and the rounds run forwards
  const leagueDays = rounds.map((iso) => leagueDayAt(days, iso));
  assert.deepEqual(leagueDays, [...leagueDays].sort((a, b) => a - b));
});

test('no two rounds are on back-to-back days', () => {
  for (const matchdays of [38, 34]) {
    const days = roomDays(matchdays);
    const rounds = cafRoundKickoffs(days, { rounds: 9 });
    for (let i = 1; i < rounds.length; i++) {
      const gap = (Date.parse(rounds[i]) - Date.parse(rounds[i - 1])) / 86_400_000;
      assert.ok(gap >= 2, `round ${i} is only ${gap.toFixed(2)} days after round ${i - 1}`);
    }
  }
});

test('every round kicks off at the hour the room keeps', () => {
  for (const iso of cafRoundKickoffs(roomDays(38), { rounds: 9 })) {
    const p = parts(Date.parse(iso));
    assert.equal(p.h, HOUR);
    assert.equal(p.min, 0);
  }
});

test('the calendar is the same on every device and every call', () => {
  const days = roomDays(38);
  const once = cafRoundKickoffs(days, { rounds: 9 });
  const twice = cafRoundKickoffs([...days].reverse(), { rounds: 9 });
  assert.deepEqual(once, twice);
});

test('a room whose fixtures carry no dates gets no dates, so nothing is blocked', () => {
  const rounds = cafRoundKickoffs([], { rounds: 9 });
  assert.equal(rounds.length, 9);
  assert.ok(rounds.every((iso) => iso === null));
  // a half-written list (some rows without a kickoff) still dates every round it can
  const half = roomDays(38).map((d) => (d.matchday <= 20 ? d : { ...d, kickoff_at: null }));
  const dated = cafRoundKickoffs(half, { rounds: 9 });
  assert.ok(dated.slice(0, 6).every(Boolean));
});

test('the Super Cups come after the league is over, every other night', () => {
  const days = roomDays(38);
  const last = days[days.length - 1].kickoff_at;
  const superRounds = cafRoundKickoffs(days, { rounds: 3, afterSeason: true });

  assert.equal(superRounds.length, 3);
  assert.ok(Date.parse(superRounds[0]) > Date.parse(last));
  assert.equal(cairoDay(superRounds[0]), cairoDay(sameHourDaysLater(last, 1)));
  assert.equal(cairoDay(superRounds[1]), cairoDay(sameHourDaysLater(last, 3)));
  assert.equal(cairoDay(superRounds[2]), cairoDay(sameHourDaysLater(last, 5)));
  assert.equal(parts(Date.parse(superRounds[0])).h, HOUR);
});

test('a round keeps its hour across the clock change', () => {
  // Egypt moves the clocks in late April; a kickoff placed a week later keeps 19:00 local
  const before = instant(2027, 4, 22, HOUR);
  const after = Date.parse(sameHourDaysLater(new Date(before).toISOString(), 14));
  assert.equal(parts(after).h, HOUR);
});

/* ---------- when a round may be played ---------- */

const NOW = Date.parse('2027-01-10T12:00:00Z');

test('a round cannot be played before its kickoff, and can after it', () => {
  const early = tieGate({ kickoff: '2027-01-12T17:00:00Z', now: NOW, inRound: true });
  assert.equal(early.playable, false);
  assert.match(early.reason, /Kicks off/);

  const late = tieGate({ kickoff: '2027-01-08T17:00:00Z', now: NOW, inRound: true });
  assert.equal(late.playable, true);
  assert.equal(late.reason, null);
});

test('a tie with no date is playable, which keeps the rooms seeded before the calendar working', () => {
  const gate = tieGate({ kickoff: null, now: NOW, inRound: true });
  assert.equal(gate.playable, true);
});

test('the earlier round has to be finished first', () => {
  const gate = tieGate({ kickoff: '2027-01-01T17:00:00Z', now: NOW, inRound: true, earlierRoundOpen: true });
  assert.equal(gate.playable, false);
  assert.match(gate.reason, /earlier round/i);
});

test('a manager whose club is not in the round cannot play it', () => {
  const gate = tieGate({ kickoff: '2027-01-01T17:00:00Z', now: NOW, inRound: false });
  assert.equal(gate.playable, false);
  assert.match(gate.reason, /not in this round/i);
});

/* ---------- the league day a tie is played on ---------- */

test('a tie is read at the league day it is played on, not the last one of the season', () => {
  const days = roomDays(38);
  const rounds = cafRoundKickoffs(days, { rounds: 9 });

  assert.equal(leagueDayAt(days, rounds[0]), 8);
  assert.equal(leagueDayAt(days, rounds[4]), 18);
  // an undated tie falls back to nothing, so the server keeps its old behaviour
  assert.equal(leagueDayAt(days, null), null);
  // a tie between two league days belongs to the one before it
  const between = new Date(Date.parse(days[9].kickoff_at) + 3_600_000).toISOString();
  assert.equal(leagueDayAt(days, between), 10);
});
