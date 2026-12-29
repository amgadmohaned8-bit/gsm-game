/**
 * The room's chat and the comments on its results, against the rows of supabase/083.
 *
 * Every call is allowed to fail: without the table (083 not run yet) the room page still draws the
 * room, its members and its results, and only the conversation is missing. That is why these
 * helpers return a value or a small code instead of throwing where the screen can carry on.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBody, canSend, newestAt, type ChatRow, type FixtureRef } from "./roomChatRules";

export type RoomMessage = ChatRow;

/** one match of the room's season, as room_results holds it */
export type RoomResult = {
  season: string;
  matchday: number;
  home_club: string;
  away_club: string;
  home_score: number;
  away_score: number;
  created_at: string | null;
};

/** what the composer can fail with, said in the screen's own words */
export type SendProblem = "empty" | "missing" | "failed";

const COLUMNS = "id, user_id, body, season, matchday, home_club, away_club, created_at";
/** the most recent messages the thread loads: a room chat is read from the bottom up */
export const PAGE = 80;

/** the read mark for one room, kept in manager_prefs (030), which is own-row only */
const markKey = (roomId: string) => `gsm-room-read:${roomId}`;

/** The last page of the room's conversation, oldest first so the thread reads top to bottom. */
export async function loadMessages(client: SupabaseClient, roomId: string, limit = PAGE): Promise<RoomMessage[]> {
  const { data, error } = await client
    .from("room_messages")
    .select(COLUMNS)
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as RoomMessage[]).reverse();
}

/**
 * Sends one message: the room's chat when no fixture is named, a comment on that match when one is.
 * Returns null when it landed, or why it did not.
 */
export async function sendMessage(
  client: SupabaseClient,
  args: { roomId: string; me: string; body: string; fixture?: FixtureRef | null }
): Promise<SendProblem | null> {
  if (!canSend(args.body)) return "empty";
  const row: Record<string, unknown> = { room_id: args.roomId, user_id: args.me, body: cleanBody(args.body) };
  if (args.fixture) {
    row.season = args.fixture.season;
    row.matchday = args.fixture.matchday;
    row.home_club = args.fixture.home_club;
    row.away_club = args.fixture.away_club;
  }
  const { error } = await client.from("room_messages").insert(row);
  if (!error) return null;
  // 42P01 is the table itself: 083 has not been run on this project
  return /does not exist|42P01/i.test(error.message) ? "missing" : "failed";
}

/** Deletes one message. Only his own, or any in a room he owns (083 allows exactly that). */
export async function deleteMessage(client: SupabaseClient, id: string): Promise<boolean> {
  const { error } = await client.from("room_messages").delete().eq("id", id);
  return !error;
}

/** When he last read this room, or null when he never has. */
export async function readMark(client: SupabaseClient, me: string, roomId: string): Promise<string | null> {
  const { data, error } = await client
    .from("manager_prefs")
    .select("v")
    .eq("user_id", me)
    .eq("k", markKey(roomId))
    .maybeSingle();
  if (error) return null;
  return ((data as { v?: string } | null)?.v as string | undefined) ?? null;
}

/** Moves the read mark up to the newest message he has seen. */
export async function saveReadMark(client: SupabaseClient, me: string, roomId: string, at: string): Promise<void> {
  const { error } = await client
    .from("manager_prefs")
    .upsert({ user_id: me, k: markKey(roomId), v: at, ts: Date.now() }, { onConflict: "user_id,k" });
  if (error) {
    /* the dot then stays up until it can be saved: nothing else depends on this row */
  }
}

/**
 * How many messages wait for him, for the dot on the game menu.
 * Zero on any failure: a menu that cannot count must not look like it has news.
 */
export async function roomUnread(client: SupabaseClient, me: string): Promise<number> {
  try {
    const { data: contract } = await client.from("manager_contracts").select("room_id").eq("user_id", me).maybeSingle();
    const roomId = (contract as { room_id?: string | null } | null)?.room_id ?? null;
    if (!roomId) return 0;
    const mark = await readMark(client, me, roomId);
    let query = client
      .from("room_messages")
      .select("id", { count: "exact", head: true })
      .eq("room_id", roomId)
      .neq("user_id", me);
    if (mark) query = query.gt("created_at", mark);
    const { count, error } = await query;
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

/** Marks everything now in the room as read, without loading it first. */
export async function markRoomRead(client: SupabaseClient, me: string, roomId: string): Promise<string | null> {
  const { data, error } = await client
    .from("room_messages")
    .select("created_at")
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return null;
  const newest = newestAt((data ?? []) as { created_at: string }[]);
  if (newest) await saveReadMark(client, me, roomId, newest);
  return newest;
}

/**
 * The room's own results, newest matchday first, kept to the matches a member of the room played.
 * A result against a club nobody in the room manages is not the room's business.
 */
export async function loadRoomResults(
  client: SupabaseClient,
  roomId: string,
  season: string,
  memberClubs: string[],
  limit = 8
): Promise<RoomResult[]> {
  const mine = new Set(memberClubs);
  const { data, error } = await client
    .from("room_results")
    .select("season, matchday, home_club, away_club, home_score, away_score, created_at")
    .eq("room_id", roomId)
    .eq("season", season)
    .order("matchday", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(400);
  if (error) return [];
  const rows = ((data ?? []) as RoomResult[]).filter((r) => mine.has(r.home_club) || mine.has(r.away_club));
  // one row per match: the same fixture can only be played once, and the newest is the official one
  const seen = new Set<string>();
  const out: RoomResult[] = [];
  for (const r of rows) {
    const key = `${r.matchday}|${r.home_club}|${r.away_club}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
