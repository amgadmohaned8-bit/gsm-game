// The Incagram feed cache: what a visit is allowed to paint, and when a build is skipped.
//
// Run: node --test tests/feed-cache.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  FEED_CACHE_KEY, FEED_CACHE_VERSION, feedStamp, sameRound, readFeedCache, readAnyFeedCache,
  writeFeedCache, clearFeedCache, roundFromRows,
} = await import(new URL('../lib/football/feedCache.ts', import.meta.url));

const store = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    size: () => map.size,
  };
};

const feed = (tag) => ({ posts: [{ id: tag, matchday: 4 }], stories: [] });
const stamp = { club: 'zed', league: 'egyptian-premier-league', season: '2026-2027', round: 4 };

test('nothing kept is a miss, and a broken store is a miss, never a throw', () => {
  assert.equal(readFeedCache(store(), stamp), null);
  assert.equal(readAnyFeedCache(store()), null);
  const shut = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(readFeedCache(shut, stamp), null);
  assert.equal(readAnyFeedCache(shut), null);
});

test('a built feed is read back for the same club, season and round, and builds nothing', () => {
  const s = store();
  assert.equal(writeFeedCache(s, stamp, feed('round-4')), true);
  const hit = readFeedCache(s, { ...stamp });
  assert.ok(hit);
  assert.equal(hit.feed.posts[0].id, 'round-4');
  assert.equal(hit.stamp.round, 4);
});

test('a new round is a miss, so the visit builds once and keeps the new one', () => {
  const s = store();
  writeFeedCache(s, stamp, feed('round-4'));
  assert.equal(readFeedCache(s, { ...stamp, round: 5 }), null);
  // what is kept is still painted while the new round builds
  assert.equal(readAnyFeedCache(s).feed.posts[0].id, 'round-4');
  writeFeedCache(s, { ...stamp, round: 5 }, feed('round-5'));
  assert.equal(readFeedCache(s, { ...stamp, round: 5 }).feed.posts[0].id, 'round-5');
});

test('another club or another season never reads as a hit: a feed of the wrong club is worse than none', () => {
  const s = store();
  writeFeedCache(s, stamp, feed('zed'));
  assert.equal(readFeedCache(s, { ...stamp, club: 'al-ahly' }), null);
  assert.equal(readFeedCache(s, { ...stamp, season: '2027-2028' }), null);
  assert.equal(readFeedCache(s, { ...stamp, league: 'la-liga' }), null);
});

test('an entry from another version of the feed is dropped, not drawn', () => {
  const s = store();
  s.setItem(FEED_CACHE_KEY, JSON.stringify({ v: FEED_CACHE_VERSION - 1, stamp, at: Date.now(), feed: feed('old') }));
  assert.equal(readFeedCache(s, stamp), null);
  assert.equal(readAnyFeedCache(s), null);
});

test('a corrupt entry, an empty feed or one with no posts is no cache at all', () => {
  const s = store();
  s.setItem(FEED_CACHE_KEY, '{not json');
  assert.equal(readAnyFeedCache(s), null);
  s.setItem(FEED_CACHE_KEY, JSON.stringify({ v: FEED_CACHE_VERSION, stamp, at: Date.now(), feed: { posts: [] } }));
  assert.equal(readAnyFeedCache(s), null);
  s.setItem(FEED_CACHE_KEY, JSON.stringify({ v: FEED_CACHE_VERSION, stamp, at: Date.now() }));
  assert.equal(readAnyFeedCache(s), null);
});

test('a stamp with no club or no season is never written and never matched', () => {
  const s = store();
  assert.equal(writeFeedCache(s, { ...stamp, club: '' }, feed('x')), false);
  assert.equal(writeFeedCache(s, { ...stamp, season: '   ' }, feed('x')), false);
  assert.equal(s.size(), 0);
  assert.equal(feedStamp({ club: 'zed', season: '2026-2027', round: '7' }).round, 7);
  assert.equal(feedStamp({ club: 'zed', season: '2026-2027', round: -2 }).round, 0);
  assert.equal(sameRound(stamp, { ...stamp }), true);
  assert.equal(sameRound(stamp, { ...stamp, round: 5 }), false);
});

test('clearing the cache leaves the store empty', () => {
  const s = store();
  writeFeedCache(s, stamp, feed('x'));
  clearFeedCache(s);
  assert.equal(readAnyFeedCache(s), null);
});

test('the round comes from the furthest completed matchday, and nothing else counts', () => {
  assert.equal(roundFromRows([]), 0);
  assert.equal(roundFromRows(null), 0);
  assert.equal(roundFromRows([{ matchday: 3, status: 'completed' }, { matchday: 9, status: 'scheduled' }]), 3);
  assert.equal(roundFromRows([{ matchday: 3, status: 'completed' }, { matchday: 8, status: 'completed' }]), 8);
  assert.equal(roundFromRows([{ matchday: null }, { matchday: 'x' }]), 0);
});
