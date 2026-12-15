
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

export const supabase = createClient(url, key);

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

/* Only the document that draws the game may hold the session.

   The game is drawn inside the stage frame, and the document around the frame
   used to boot the same page and the same client: two Supabase clients on one
   origin, each auto-refreshing, both writing the same auth key in localStorage.
   A near-simultaneous refresh makes one of them invalidate the other, and the
   loser lands on the sign-in form - which is what a cold load after the tab has
   sat in the background looks like.

   So the document around the frame gives the session up before the frame loads.
   It keeps a client for the public things the shell needs (the server clock),
   but it never reads, refreshes, writes or answers for the session. */
let stageHostSealed = false;

export function sealStageHost() {
  if (stageHostSealed) return;
  stageHostSealed = true;
  const auth = supabase.auth as unknown as Record<string, unknown>;
  try {
    void supabase.auth.stopAutoRefresh();
  } catch {
    /* nothing was running */
  }
  auth.getSession = async () => ({ data: { session: null }, error: null });
  auth.getUser = async () => ({ data: { user: null }, error: null });
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  auth.signOut = async () => ({ error: null });
}
