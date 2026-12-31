// @ts-nocheck
/**
 * One read of a manager's league matches per screen.
 *
 * Three different readers on one screen each ask for the same matches: the dashboard wants
 * this season's rows, the badges want every season, and the "next match" card wants the
 * scheduled ones for one club. They were three round trips of the same table, and on a phone
 * that is most of a second before any of them can draw. This keeps the rows for a short while
 * and shares the request that is already in flight, so the table is read once per screen.
 *
 * The rows only change when a matchday is played, and every screen reloads after that, so a
 * 30 second memory is safe - the same rule the contract row uses.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { readResults } from "./results.ts";

/* the rows as supabase hands them back: every caller treats them as its own shape */
/* eslint-disable @typescript-eslint/no-explicit-any */
export type MatchRow = any;

type Payload = { data: MatchRow[] | null; error: any };
type Slot = { userId: string; at: number; value: Promise<Payload> };

const TTL = 30_000;

let slot: Slot | null = null;
/** one season's rows with the events in them, kept apart from the light list: a player's season
    numbers are read out of the lineups and goals saved in the events, and reading them for every
    season of the career at once was the one query that took seconds */
const eventSlots = new Map<string, Slot>();

/** every match of every season for this manager, read once per screen */
export function getAllMatchRows(client: SupabaseClient, userId: string): Promise<Payload> {
  const now = Date.now();
  if (slot && slot.userId === userId && now - slot.at < TTL) return slot.value;
  const value = (async (): Promise<Payload> => {
    try {
      // one accessor for results: the room's shared score over this manager's rows (lib/football/results.ts)
      const { data, error } = await readResults(client, { userId });
      if (error) return { data: null, error };
      return { data: (data ?? []) as MatchRow[], error: null };
    } catch (error) {
      return { data: null, error };
    }
  })();
  slot = { userId, at: now, value };
  return value;
}

/**
 * This season of this league, with the events of the matches already played: the screens that
 * read player numbers (apps, goals, ratings) come through here. It is one season's rows, not
 * every season of the career, which is what made the wide read slow.
 */
export async function seasonMatchRows(
  client: SupabaseClient,
  userId: string,
  leagueId: string,
  season: string,
  opts?: { events?: boolean }
): Promise<Payload> {
  /* A screen that only shows scores, the table and the form asks for the rows without the events:
     that column carries every shot, goal and lineup of a match, about 13KB a match, and the
     dashboard was reading it for all 380. The two shapes are cached apart, so a later read that
     does need the events never gets the lean rows. */
  const withEvents = opts?.events !== false;
  const key = `${userId}|${leagueId}|${season}|${withEvents ? "events" : "scores"}`;
  const now = Date.now();
  const kept = eventSlots.get(key);
  if (kept && now - kept.at < TTL) return kept.value;
  const value = (async (): Promise<Payload> => {
    try {
      const { data, error } = await readResults(client, { userId, leagueId, season, events: withEvents });
      if (error) return { data: null, error };
      return { data: (data ?? []) as MatchRow[], error: null };
    } catch (error) {
      return { data: null, error };
    }
  })();
  eventSlots.set(key, { userId, at: now, value });
  return value;
}

/**
 * The league rows a club still has to play, read straight from league_matches.
 *
 * Every other read in this file goes through readResults, which lays the room's shared score over
 * the manager's row and calls a round the room has played "completed" (lib/football/results.ts).
 * That is right for the table, the stats and the scoreboard. It is wrong for "what have I still to
 * play": the server's guard reads his own row (play-matchday-v2: "Play the earlier matchday first"),
 * so a screen that started from the merged rows offered him a round the server refused, and a
 * manager whose friends had played the round could not play it at all.
 */
async function ownScheduled(
  client: SupabaseClient,
  userId: string,
  clubId: string,
  leagueId?: string,
  season?: string
): Promise<Payload> {
  let q = client
    .from("league_matches")
    .select("id, league_id, season, matchday, home_club, away_club, status, kickoff_at, home_score, away_score, played_at")
    .eq("user_id", userId)
    .eq("status", "scheduled")
    .or(`home_club.eq.${clubId},away_club.eq.${clubId}`);
  if (leagueId) q = q.eq("league_id", leagueId);
  if (season) q = q.eq("season", season);
  const { data, error } = await q.order("matchday", { ascending: true }).limit(40);
  return { data: (data ?? []) as MatchRow[], error };
}

/** the scheduled league matches a club still has, soonest matchday first */
export async function scheduledLeagueRows(
  client: SupabaseClient,
  userId: string,
  clubId: string
): Promise<Payload> {
  const { data, error } = await ownScheduled(client, userId, clubId);
  if (error) return { data: null, error };
  return { data: (data ?? []).slice(0, 40), error: null };
}

/** the club's next match it still has to play in this league and season, soonest matchday first */
export async function nextScheduledRow(
  client: SupabaseClient,
  userId: string,
  leagueId: string,
  season: string,
  clubId: string
): Promise<Payload> {
  const { data, error } = await ownScheduled(client, userId, clubId, leagueId, season);
  if (error) return { data: null, error };
  const row = (data ?? [])[0];
  return { data: row ? [row] : [], error: null };
}

/** forget the rows, so the next screen reads them fresh */
export function forgetMatchRows() {
  slot = null;
}
