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
import { readResults } from "./results";

/* the rows as supabase hands them back: every caller treats them as its own shape */
/* eslint-disable @typescript-eslint/no-explicit-any */
export type MatchRow = any;

type Payload = { data: MatchRow[] | null; error: any };
type Slot = { userId: string; at: number; value: Promise<Payload> };

const TTL = 30_000;
/** the widest set the readers need: the dashboard's ids and times, the badges' league and season,
    and the events - a player's season numbers are read out of the lineups and goals saved in them,
    so a cache without events left every player reading "has not played this season yet" */
const COLUMNS =
  "id, league_id, season, matchday, home_club, away_club, home_score, away_score, status, kickoff_at, played_at, events";

let slot: Slot | null = null;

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

/** this season of this league, taken from the same read */
export async function seasonMatchRows(
  client: SupabaseClient,
  userId: string,
  leagueId: string,
  season: string
): Promise<Payload> {
  const { data, error } = await getAllMatchRows(client, userId);
  if (error) return { data: null, error };
  return { data: (data ?? []).filter((r) => r.league_id === leagueId && r.season === season), error: null };
}

/** the scheduled league matches a club still has, soonest matchday first */
export async function scheduledLeagueRows(
  client: SupabaseClient,
  userId: string,
  clubId: string
): Promise<Payload> {
  const { data, error } = await getAllMatchRows(client, userId);
  if (error) return { data: null, error };
  const rows = (data ?? [])
    .filter((r) => r.status === "scheduled" && (r.home_club === clubId || r.away_club === clubId))
    .sort((a, b) => Number(a.matchday ?? 0) - Number(b.matchday ?? 0))
    .slice(0, 40);
  return { data: rows, error: null };
}

/** the club's next scheduled match in this league and season, soonest matchday first */
export async function nextScheduledRow(
  client: SupabaseClient,
  userId: string,
  leagueId: string,
  season: string,
  clubId: string
): Promise<Payload> {
  const { data, error } = await seasonMatchRows(client, userId, leagueId, season);
  if (error) return { data: null, error };
  const row = (data ?? [])
    .filter((r) => r.status === "scheduled" && (r.home_club === clubId || r.away_club === clubId))
    .sort((a, b) => Number(a.matchday ?? 0) - Number(b.matchday ?? 0))[0];
  return { data: row ? [row] : [], error: null };
}

/** forget the rows, so the next screen reads them fresh */
export function forgetMatchRows() {
  slot = null;
}
