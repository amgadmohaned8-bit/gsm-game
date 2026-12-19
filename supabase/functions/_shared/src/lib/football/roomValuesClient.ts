// @ts-nocheck
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Asks the server to refresh every published squad value in the room.
 *
 * Quiet on purpose: a refresh that cannot run leaves the numbers as they were, and no page
 * waits on it. Returns false when the answer was not a clean one, so the caller can publish
 * its own club the old way instead of leaving the table stale.
 *
 * One refresh a minute is enough: a number only moves when a squad moves, and every page of the
 * game loads this, so an unthrottled call would be a round trip per screen.
 */
let last = 0;
let lastOk = false;

export async function refreshRoomValues(client: SupabaseClient): Promise<boolean> {
  const now = Date.now();
  if (now - last < 60_000) return lastOk;
  last = now;
  try {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (!token) { lastOk = false; return false; }
    const res = await fetch("/api/room-values", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    lastOk = res.ok;
    return lastOk;
  } catch {
    lastOk = false;
    return false;
  }
}
