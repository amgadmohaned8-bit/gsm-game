// A room message is trimmed, one line, plain text, at most 300 characters, and the unread mark is
// counted the same way the thread draws it. These are the rules the composer and the screen share
// with the test; supabase/083 holds the same limits at the table.
//
// Run: node --test tests/room-chat-rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const rules = new URL('../lib/football/roomChatRules.ts', import.meta.url);
const {
  MAX_BODY, cleanBody, canSend, fixtureKey, rowFixture, unreadRows, unreadCount,
  firstUnreadId, newestAt, dayLabel, clockOf, dayKey,
} = await import(rules);

test('what he typed is what is stored: trimmed, one space, no markup', () => {
  assert.equal(cleanBody('  يا جماعة   أنا كسبت  '), 'يا جماعة أنا كسبت');
  assert.equal(cleanBody('سطر\nتحت\nسطر'), 'سطر تحت سطر');
  assert.equal(cleanBody('a\tb'), 'a b');
  assert.equal(cleanBody('<b>هدف</b>'), 'bهدف/b');
  assert.equal(cleanBody('   '), '');
  assert.equal(cleanBody(''), '');
  assert.equal(cleanBody(undefined), '');
});

test('a body never exceeds the limit the table keeps', () => {
  const long = 'ا'.repeat(MAX_BODY + 80);
  assert.equal(cleanBody(long).length, MAX_BODY);
  assert.equal(MAX_BODY, 300);
  // a cut that leaves a trailing space is trimmed again
  assert.equal(cleanBody(`${'ا'.repeat(MAX_BODY - 1)} ب`), 'ا'.repeat(MAX_BODY - 1));
});

test('nothing to say cannot be sent', () => {
  assert.equal(canSend(''), false);
  assert.equal(canSend('    '), false);
  assert.equal(canSend('< >'), false);
  assert.equal(canSend('هلا'), true);
  assert.equal(canSend('ا'.repeat(MAX_BODY)), true);
});

test('a comment knows the match it is about', () => {
  const match = { season: '2026-2027', matchday: 7, home_club: 'zed', away_club: 'pyramids' };
  assert.equal(fixtureKey(match), '2026-2027|7|zed|pyramids');
  assert.equal(fixtureKey(null), '');
  assert.deepEqual(rowFixture({ season: match.season, matchday: 7, home_club: 'zed', away_club: 'pyramids' }), match);
  // plain room chat names no match
  assert.equal(rowFixture({ season: null, matchday: null, home_club: null, away_club: null }), null);
  // a half-named fixture is not a comment
  assert.equal(rowFixture({ season: '2026-2027', matchday: null, home_club: 'zed', away_club: 'pyramids' }), null);
});

const msg = (id, user_id, created_at) => ({ id, user_id, created_at, body: 'x', season: null, matchday: null, home_club: null, away_club: null });
const me = 'me-0000';
const pal = 'pal-0000';
const rows = [
  msg('m1', pal, '2026-12-29T18:00:00+00:00'),
  msg('m2', me, '2026-12-29T18:01:00+00:00'),
  msg('m3', pal, '2026-12-29T18:02:00+00:00'),
  msg('m4', pal, '2026-12-29T18:03:00+00:00'),
];

test('the unread mark counts a friend, never himself', () => {
  assert.deepEqual(unreadRows(rows, me, null).map((r) => r.id), ['m1', 'm3', 'm4']);
  assert.deepEqual(unreadRows(rows, me, '2026-12-29T18:01:00+00:00').map((r) => r.id), ['m3', 'm4']);
  assert.deepEqual(unreadRows(rows, me, '2026-12-29T18:03:00+00:00'), []);
  assert.equal(unreadCount(rows, me, '2026-12-29T18:01:00+00:00'), 2);
  // a mark written by the server with a different offset is still the same instant
  assert.deepEqual(unreadRows(rows, me, '2026-12-29T21:02:00+03:00').map((r) => r.id), ['m4']);
});

test('the new line sits above the first message he has not read', () => {
  assert.equal(firstUnreadId(rows, me, '2026-12-29T18:01:00+00:00'), 'm3');
  assert.equal(firstUnreadId(rows, me, '2026-12-29T18:03:00+00:00'), null);
});

test('the read mark moves to the newest message in the page', () => {
  assert.equal(newestAt(rows), '2026-12-29T18:03:00+00:00');
  assert.equal(newestAt([]), null);
  assert.equal(newestAt([{ created_at: 'bad' }, { created_at: '2026-12-29T18:03:00+00:00' }]), '2026-12-29T18:03:00+00:00');
});

test('a day of messages is named in Arabic', () => {
  const now = new Date(2026, 11, 29, 21, 0, 0);
  assert.equal(dayLabel(new Date(2026, 11, 29, 9, 0, 0).toISOString(), now), 'النهاردة');
  assert.equal(dayLabel(new Date(2026, 11, 28, 23, 0, 0).toISOString(), now), 'امبارح');
  assert.match(dayLabel(new Date(2026, 11, 20, 9, 0, 0).toISOString(), now), /ديسمبر/);
  assert.equal(dayKey(new Date(2026, 11, 29, 9, 0, 0).toISOString()), '2026-12-29');
});

test('the clock on a message is his own', () => {
  assert.equal(clockOf(new Date(2026, 11, 29, 21, 5, 0).toISOString()), '9:05 م');
  assert.equal(clockOf(new Date(2026, 11, 29, 9, 30, 0).toISOString()), '9:30 ص');
  assert.equal(clockOf(new Date(2026, 11, 29, 0, 0, 0).toISOString()), '12:00 ص');
  assert.equal(clockOf('nonsense'), '');
});
