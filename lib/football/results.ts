/**
 * One read of a league's results, for every screen.
 *
 * A manager in a shared room and his friends are meant to see the same score and the same table. The
 * room keeps that shared copy (room_results) and each manager also keeps his own (league_matches, which
 * carries the schedule, the kickoff and the match detail). This module reads both and lays the room's
 * score over the manager's row, so every screen that asks here gets one answer.
 *
 * Rules, in order:
 *  - no room, no shared copy: the manager's own rows are the answer.
 *  - a room row with a score wins when it is at least as new as the manager's own result.
 *  - a room row older than his own, or a row the room has not played, leaves his own score in place,
 *    so a manager is never shown an older score than the one he has.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type ResultRow = any;
type Payload = { data: ResultRow[] | null; error: any };

/* The scoreboard columns are cheap; the events column carries every shot, goal and lineup of a
   match and is what makes a wide read slow. A screen that only needs scores and dates asks for
   the cheap set, and only a screen that reads player numbers asks for the events as well. */
const COLUMNS =
  "id, league_id, season, matchday, home_club, away_club, home_score, away_score, status, kickoff_at, played_at";
const COLUMNS_WITH_EVENTS = `${COLUMNS}, events`;

type RoomResult = {
  season: string;
  matchday: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  created_at: string | null;
};

const key = (season: string, matchday: number, home: string, away: string) => `${season}|${matchday}|${home}|${away}`;

/** the room this manager is in, asked once per session: it is the same row the contract screens use */
let roomFor: { userId: string; roomId: string | null } | null = null;
async function roomOf(client: SupabaseClient, userId: string): Promise<string | null> {
  if (roomFor && roomFor.userId === userId) return roomFor.roomId;
  try {
    const { data } = await client.from("manager_contracts").select("room_id").eq("user_id", userId).maybeSingle();
    const roomId = ((data as { room_id?: string | null } | null)?.room_id) ?? null;
    roomFor = { userId, roomId };
    return roomId;
  } catch {
    return null;
  }
}

/**
 * A manager's league rows with the room's shared score laid over them.
 * `leagueId` and `season` narrow the read; without them every row of every season comes back.
 */
export async function readResults(
  client: SupabaseClient,
  opts: { userId: string; leagueId?: string; season?: string; events?: boolean }
): Promise<Payload> {
  try {
    let own = client.from("league_matches").select(opts.events ? COLUMNS_WITH_EVENTS : COLUMNS).eq("user_id", opts.userId);
    if (opts.leagueId) own = own.eq("league_id", opts.leagueId);
    if (opts.season) own = own.eq("season", opts.season);
    const { data, error } = await own;
    if (error) return { data: null, error };

    const rows = (data ?? []) as ResultRow[];
    const roomId = await roomOf(client, opts.userId);
    if (!roomId || !rows.length) return { data: rows, error: null };

    let shared = client
      .from("room_results")
      .select("season, matchday, home_club, away_club, home_score, away_score, created_at")
      .eq("room_id", roomId);
    if (opts.season) shared = shared.eq("season", opts.season);
    const { data: roomRows, error: roomError } = await shared;
    // a room read that fails leaves the manager's own results in place: a screen never blanks for it
    if (roomError || !roomRows) return { data: rows, error: null };

    const byKey = new Map<string, RoomResult>();
    for (const r of roomRows as RoomResult[]) byKey.set(key(r.season, r.matchday, r.home_club, r.away_club), r);

    const merged = rows.map((row) => {
      const shared = byKey.get(key(row.season, row.matchday, row.home_club, row.away_club));
      if (!shared || shared.home_score === null || shared.away_score === null) return row;
      const theirs = shared.created_at ? Date.parse(shared.created_at) : 0;
      const mine = row.played_at ? Date.parse(row.played_at) : 0;
      // his own result stands when it is newer than the room's: a manager never loses a score he has
      if (mine && theirs && mine > theirs) return row;
      return {
        ...row,
        home_score: shared.home_score,
        away_score: shared.away_score,
        status: row.status === "scheduled" ? "completed" : row.status,
        /* when this result happened, so a screen can tell it from a match the manager was not here for.
           Without it the board counted the room's whole season as his: a manager who joined after
           matchday 22 was sacked on his first login by results played before he took the club. */
        played_at: row.played_at ?? shared.created_at,
      };
    });
    return { data: merged, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
