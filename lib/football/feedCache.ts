/**
 * The feed this device already built, kept under the round it belongs to.
 *
 * The Incagram screen is assembled in the browser: the club's season, the round it is on, the
 * press quotes, the transfer log and then every journalist and round post. On a first visit that
 * work sat between the player and the screen, and the screen stayed on its loading line for it.
 *
 * So the built feed is kept here, stamped with the club, the league, the season and the round it
 * was built for. A visit that finds the same stamp paints it and builds nothing at all; a visit
 * that finds an older round paints what it has and builds the new one behind the paint. A stamp
 * that does not match the club or the season is not used: a feed of the wrong club is worse than
 * a loading line.
 *
 * Storage is passed in, so this module never touches the browser and a test can hand it a fake.
 */

export type FeedStamp = { club: string; league: string; season: string; round: number };

export type FeedCacheEntry<T> = { v: number; stamp: FeedStamp; at: number; feed: T };

/** bump when the shape of a Feed changes: an old entry then misses instead of breaking a screen */
export const FEED_CACHE_VERSION = 2;

export const FEED_CACHE_KEY = "gsm-social-feed";

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem?(key: string): void };

const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The stamp a feed belongs to. An empty club or season is no stamp at all. */
export function feedStamp(stamp: Partial<FeedStamp> | null | undefined): FeedStamp | null {
  if (!stamp) return null;
  const club = clean(stamp.club);
  const season = clean(stamp.season);
  const league = clean(stamp.league);
  const round = Number(stamp.round);
  if (!club || !season) return null;
  return { club, league, season, round: Number.isFinite(round) && round > 0 ? Math.floor(round) : 0 };
}

/** Same club, same league, same season, same round: nothing to build. */
export function sameRound(a: FeedStamp | null | undefined, b: FeedStamp | null | undefined): boolean {
  const left = feedStamp(a);
  const right = feedStamp(b);
  if (!left || !right) return false;
  return left.club === right.club && left.league === right.league && left.season === right.season && left.round === right.round;
}

function parse<T>(raw: string | null): FeedCacheEntry<T> | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as FeedCacheEntry<T>;
    if (!value || typeof value !== "object") return null;
    if (value.v !== FEED_CACHE_VERSION) return null;
    const stamp = feedStamp(value.stamp);
    if (!stamp) return null;
    const feed = value.feed as { posts?: unknown } | null;
    if (!feed || !Array.isArray(feed.posts) || !feed.posts.length) return null;
    return { v: FEED_CACHE_VERSION, stamp, at: Number(value.at) || 0, feed: value.feed };
  } catch {
    return null;
  }
}

/** The feed kept for this exact club, league, season and round, or null. */
export function readFeedCache<T>(store: Store, stamp: Partial<FeedStamp> | null | undefined): FeedCacheEntry<T> | null {
  const want = feedStamp(stamp);
  if (!want) return null;
  const held = parse<T>(read(store));
  if (!held) return null;
  return sameRound(held.stamp, want) ? held : null;
}

/** Whatever this device kept last, for the paint before the build. */
export function readAnyFeedCache<T>(store: Store): FeedCacheEntry<T> | null {
  return parse<T>(read(store));
}

/** A storage the browser keeps shut (private mode, a full disk) is the same as no cache. */
function read(store: Store): string | null {
  try {
    return store.getItem(FEED_CACHE_KEY);
  } catch {
    return null;
  }
}

/** Keep a built feed. A store that is full or shut is not an error: the next visit just builds. */
export function writeFeedCache<T>(store: Store, stamp: Partial<FeedStamp> | null | undefined, feed: T): boolean {
  const held = feedStamp(stamp);
  if (!held) return false;
  try {
    const entry: FeedCacheEntry<T> = { v: FEED_CACHE_VERSION, stamp: held, at: Date.now(), feed };
    store.setItem(FEED_CACHE_KEY, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function clearFeedCache(store: Store): void {
  try {
    store.removeItem?.(FEED_CACHE_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** The furthest round the club's own season has reached, from the rows the page already reads. */
export function roundFromRows(rows: { matchday?: number | null; status?: string | null }[] | null | undefined): number {
  let round = 0;
  for (const row of rows ?? []) {
    if (row?.status && row.status !== "completed") continue;
    const day = Number(row?.matchday);
    if (Number.isFinite(day) && day > round) round = Math.floor(day);
  }
  return round;
}

/** Hand the thread back to the browser so the paint lands before the build starts. */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
    if (typeof raf === "function") raf(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });
}
