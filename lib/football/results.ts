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
  /** the room's account of the match: the goals and the two elevens that played */
  events?: unknown[] | null;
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
/** a room's season, read once and reused for a few seconds (see readRoom below) */
const ROOM_TTL = 30_000;
const roomCache = new Map<string, { at: number; value: Promise<{ data: unknown; error: unknown }> }>();

export async function readResults(
  client: SupabaseClient,
  opts: {
    userId: string; leagueId?: string; season?: string; events?: boolean;
    /** narrow to this club's own matches and/or this one matchday: a screen that shows one
        round does not pay for the whole season */
    club?: string; matchday?: number;
    /** the room the caller already knows, so the room is not looked up again */
    roomId?: string | null;
  }
): Promise<Payload> {
  /* the narrow read asks for the club's matches and the matchday in one filter: two conditions
     that would otherwise be two requests */
  const narrow = (q: any, cols: { home: string; away: string; matchday: string }) => {
    const parts: string[] = [];
    if (opts.club) parts.push(`${cols.home}.eq.${opts.club}`, `${cols.away}.eq.${opts.club}`);
    if (opts.matchday != null) parts.push(`${cols.matchday}.eq.${opts.matchday}`);
    return parts.length ? q.or(parts.join(",")) : q;
  };
  try {
    const readOwn = async (withEvents: boolean) => {
      let own = client.from("league_matches").select(withEvents ? COLUMNS_WITH_EVENTS : COLUMNS).eq("user_id", opts.userId);
      if (opts.leagueId) own = own.eq("league_id", opts.leagueId);
      if (opts.season) own = own.eq("season", opts.season);
      own = narrow(own, { home: "home_club", away: "away_club", matchday: "matchday" });
      return own;
    };
    /* the events column comes with supabase/040_match_events.sql: a project that has not run it
       still reads its scores, which is what every screen needs to rank anything */
    let { data, error } = await readOwn(!!opts.events);
    if (error && opts.events) ({ data, error } = await readOwn(false));
    if (error) return { data: null, error };

    const rows = (data ?? []) as ResultRow[];
    const roomId = opts.roomId !== undefined ? opts.roomId : await roomOf(client, opts.userId);
    if (!roomId || !rows.length) return { data: rows, error: null };

    /* The room keeps what happened in each match, its events included. A match another manager of
       the room played is not on this manager's own rows with its events, so without them the screens
       that read who played had nothing to read and filled the eleven in themselves. The column comes
       with supabase/039_match_events.sql: a room that has not run it still reads its scores. */
    const roomCols = (withEvents: boolean) =>
      `season, matchday, home_club, away_club, home_score, away_score, created_at${withEvents ? ", events" : ""}`;
    const readRoom = async (withEvents: boolean) => {
      let q = client.from("room_results").select(roomCols(withEvents)).eq("room_id", roomId);
      if (opts.season) q = q.eq("season", opts.season);
      q = narrow(q, { home: "home_club", away: "away_club", matchday: "matchday" });
      return q;
    };
    /* The room's whole season is the widest read any screen makes: measured at 0.6-1.1s, and it
       was paid again on every screen and again on every tap between screens. The rows only change
       when a matchday is played, and every screen reloads after that, so a short memory is safe -
       the same rule matchCache.ts already applies to league_matches. One read is shared by every
       caller that asks for the same room and the same shape while it is in flight. */
    const roomKey = `${roomId}|${opts.season ?? ""}|${!!opts.events}|${opts.club ?? ""}|${opts.matchday ?? ""}`;
    const cached = roomCache.get(roomKey);
    let roomRead: { data: unknown; error: unknown };
    if (cached && Date.now() - cached.at < ROOM_TTL) {
      roomRead = await cached.value;
    } else {
      const value = readRoom(!!opts.events);
      roomCache.set(roomKey, { at: Date.now(), value });
      roomRead = await value;
    }
    if (roomRead.error && opts.events) roomRead = await readRoom(false);
    const { data: roomRows, error: roomError } = roomRead;
    // a room read that fails leaves the manager's own results in place: a screen never blanks for it
    if (roomError || !roomRows) return { data: rows, error: null };

    const byKey = new Map<string, RoomResult>();
    for (const r of roomRows as unknown as RoomResult[]) byKey.set(key(r.season, r.matchday, r.home_club, r.away_club), r);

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
        /* the room's own account of the match, when this manager's row never carried one: the
           elevens that played and the goals are the room's, not something to be made up here */
        ...(opts.events && !(Array.isArray((row as { events?: unknown }).events) && ((row as { events?: unknown[] }).events as unknown[]).length) && Array.isArray(shared.events) && shared.events.length
          ? { events: shared.events }
          : {}),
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
