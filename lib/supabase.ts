
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

if (!url) {
  throw new Error("Supabase URL is missing!");
}

if (!key) {
  throw new Error("Supabase Publishable Key is missing!");
}

if (!url.startsWith("https://")) {
  throw new Error("Supabase URL must start with https://");
}

/* The document around the stage frame is not the game.

   The game is drawn inside the stage frame, and this document used to boot the
   same page with its own client: two Supabase clients on one origin, each
   refreshing the same stored token and both writing it back. Once the tab has
   sat in the background the token is expired, both documents refresh it at the
   same moment, one invalidates the other, and the loser lands on the sign-in
   form - which is what a cold load after the background looks like.

   So the document around the frame never owns the session: it is built without
   one, and it only ever reads what the frame last stored, for the few things
   the shell itself needs (the phone's alert token). */
/* One read of the same question per screen.

   A screen asks for the same rows more than once: Fixtures opens with four reads of
   league_matches, three of continental_seasons and two of cup_matches, and every one of them is
   a round trip. Measured on the served build, that is 18 requests where 12 would do, and on a
   phone each round trip is a third of a second.

   This keeps the answer to an identical read for a few seconds and shares the request that is
   already in flight, so the second and third asker wait for the first instead of paying again.
   Only reads are kept: any write on the client throws the whole memory away, and a screen that
   changed something reads it back fresh. The rows a manager acts on (money, squad, listings) are
   read after the write that changed them, never from here. */
const READ_TTL_MS = 8_000;
const SHARED_READS = new Set([
  "league_matches",
  "room_results",
  "continental_seasons",
  "continental_matches",
  "cup_matches",
  "euro_seasons",
  "caf_competitions",
  "manager_prefs",
  /* the rest of what a screen asks twice: the dashboard opened with 62 reads, and every one of
     these went out two or more times (league_matches five, president_actions four, room_members
     and the training-gains call three each). Same rule as above: reads only, and a write empties
     the whole memory before it runs. */
  "manager_contracts",
  "president_actions",
  "president_notices",
  "room_members",
  "room_player_owner",
  "trophies",
  "bank_loans",
  "bank_events",
  "bank_profile",
  "friendlies",
  "friendly_notices",
  "training_sessions",
  "contract_renewals",
  "analyst_reports",
  "season_awards",
  "season_prizes",
  "transfers",
  "transfer_listings",
  "manager_careers",
  "availability_clears",
]);
const reads = new Map<string, { at: number; value: Promise<unknown> }>();
function forgetReads() {
  reads.clear();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function readOnceBuilder(builder: any): any {
  return new Proxy(builder, {
    get(target, prop) {
      if (prop === "then") {
        const method = String(target.method ?? "GET").toUpperCase();
        if (method !== "GET") {
          // a write: nothing read before it can be trusted after it
          forgetReads();
          return target.then.bind(target);
        }
        const url = target.url ? String(target.url) : "";
        if (!url) return target.then.bind(target);
        /* only the tables measured asking the same question twice on one screen: a live table
           (a match being played, a session running) keeps its own timing and is never held */
        const table = url.split("/rest/v1/")[1]?.split("?")[0] ?? "";
        if (!SHARED_READS.has(table)) return target.then.bind(target);
        const now = Date.now();
        const hit = reads.get(url);
        if (hit && now - hit.at < READ_TTL_MS) return hit.value.then.bind(hit.value);
        const value = Promise.resolve(target.then((answer: unknown) => answer));
        reads.set(url, { at: now, value });
        value.catch(() => { if (reads.get(url)?.value === value) reads.delete(url); });
        return value.then.bind(value);
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? (...args: any[]) => readOnceBuilder(value.apply(target, args)) : value;
    },
  });
}

const stageHostNow = () => {
  try {
    return typeof window !== "undefined" && window.self === window.top && window.location.pathname.startsWith("/game");
  } catch {
    return false;
  }
};

/* No request may sit open forever.

   Every screen starts by asking who is signed in, and that answer can wait on a
   token refresh; neither the auth client nor PostgREST puts a limit on a request
   that never comes back. One dead connection then leaves the page on "Opening
   your trophy cabinet..." until the player reloads it by hand, which is what a
   cabinet that sat on that line for forty seconds was doing.

   So each request gives up after a while. An aborted refresh arrives as a network
   error, not as a rejected token, so the session is kept - the page shows its own
   "could not load, try again" instead of signing the player out. */
const REQUEST_TIMEOUT_MS = 12_000;

const boundedFetch: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
};

export const supabase = createClient(url, key, {
  global: { fetch: boundedFetch },
  ...(stageHostNow() ? { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } } : {}),
});

/* Every table read on this client goes through the short memory above. Writes are untouched:
   they still go straight to the server and throw the memory away first. */
const realFrom = supabase.from.bind(supabase);
(supabase as unknown as { from: typeof realFrom }).from = ((table: Parameters<typeof realFrom>[0]) =>
  readOnceBuilder(realFrom(table))) as typeof realFrom;

/* One session read per screen.
   A screen asks who is signed in from several places at once: the page itself,
   the friend notices, the room modals, the kickoff notifier. Each ask was its
   own round trip to Supabase, and on a cold load those round trips sit between
   the player and their club. The answer is shared between callers for a minute
   and dropped the moment the session changes. */
type SessionUser = Awaited<ReturnType<typeof supabase.auth.getUser>>;

const authClient = supabase.auth as unknown as {
  getUser: () => Promise<SessionUser>;
  __gsmMemo?: boolean;
};

if (!authClient.__gsmMemo) {
  const realGetUser = supabase.auth.getUser.bind(supabase.auth);
  const KEEP_MS = 60_000;
  let held: { at: number; value: SessionUser } | null = null;
  let running: Promise<SessionUser> | null = null;

  /* One read that found nobody is not a verdict: a cold load, a suspended tab
     or a dropped connection all produce an empty answer, and every game page
     answers an empty one by sending the player to the sign-in form. So the
     second read is the one that decides, and only an answer with a user is
     ever kept - an empty one is not allowed to sit in the cache for a minute. */
  const readUser = async (): Promise<SessionUser> => {
    let first: SessionUser | null = null;
    try {
      first = await realGetUser();
      if (first?.data?.user) {
        held = { at: Date.now(), value: first };
        return first;
      }
    } catch {
      /* fall through to the one retry */
    }
    const second = await realGetUser();
    if (second?.data?.user) held = { at: Date.now(), value: second };
    return second;
  };

  authClient.getUser = () => {
    if (held && Date.now() - held.at < KEEP_MS) return Promise.resolve(held.value);
    if (running) return running;
    running = readUser().finally(() => { running = null; });
    return running;
  };

  supabase.auth.onAuthStateChange(() => {
    held = null;
    running = null;
  });

  authClient.__gsmMemo = true;
}

/** Did the server reject the session, or did we simply fail to reach it?

    Only the server's own word may cost the player their session. A timeout, a cold
    start on a phone, a dead connection on the underground: all of those come back as
    an error too, and signing out on one of them is how a session disappears while the
    player did nothing. 401/403 and the token complaints are rejections; everything
    else is "try again". */
export function authRejected(error: { status?: number; message?: string; name?: string } | null | undefined): boolean {
  if (!error) return false;
  const status = Number(error.status ?? 0);
  if (status === 401 || status === 403) return true;
  const text = `${error.message ?? ""} ${error.name ?? ""}`;
  return /invalid (jwt|token|claim)|jwt expired|token (is )?expired|refresh token|user not found|session not found|invalid credentials/i.test(text);
}

/** the session exactly as the frame last wrote it: read, never refreshed */
function storedSession(): { user?: unknown } | null {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const name = localStorage.key(i);
      if (!name || !name.startsWith("sb-") || !name.endsWith("-auth-token")) continue;
      const raw = localStorage.getItem(name);
      if (!raw) continue;
      const value = JSON.parse(raw);
      if (value && typeof value === "object" && value.user) return value as { user?: unknown };
    }
  } catch {
    /* a storage the browser keeps shut is the same as no session here */
  }
  return null;
}

let stageSessionGivenUp = false;

/** This document stops owning the session: the page inside the stage does.

    Called when the document turns out to be the stage, which also covers a tab
    that signed in on the landing page and then walked into the game without a
    reload. Reading stays possible so the shell can still say who is signed in;
    refreshing, writing and signing out do not, because a second client doing
    any of those is what signs the player out. */
export function giveUpStageSession() {
  if (stageSessionGivenUp) return;
  stageSessionGivenUp = true;
  const auth = supabase.auth as unknown as Record<string, unknown>;
  try {
    void supabase.auth.stopAutoRefresh();
  } catch {
    /* nothing was running */
  }
  auth.getSession = async () => ({ data: { session: storedSession() }, error: null });
  auth.getUser = async () => ({ data: { user: storedSession()?.user ?? null }, error: null });
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  auth.signOut = async () => ({ error: null });
}

if (stageHostNow()) giveUpStageSession();
