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
  season: string
): Promise<Payload> {
  const key = `${userId}|${leagueId}|${season}`;
  const now = Date.now();
  const kept = eventSlots.get(key);
  if (kept && now - kept.at < TTL) return kept.value;
  const value = (async (): Promise<Payload> => {
    try {
      const { data, error } = await readResults(client, { userId, leagueId, season, events: true });
      if (error) return { data: null, error };
      return { data: (data ?? []) as MatchRow[], error: null };
    } catch (error) {
      return { data: null, error };
    }
  })();
  eventSlots.set(key, { userId, at: now, value });
  return value;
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
