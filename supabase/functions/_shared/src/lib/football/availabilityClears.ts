// @ts-nocheck
/**
 * Injuries lifted by hand — the cleared register.
 *
 * An injury is not a stored record: lib/football/availability.ts works it out from a hash of
 * the league key, the season and the player id. That is why the same injury shows for every
 * manager in the room and why an old match can be worked out again — and why nothing in the
 * database could take one away.
 *
 * This is the one way out. A row in public.availability_clears (supabase/064_availability_clears.sql)
 * says that a player is not injured from one matchday to another, and who lifted it. absenceOn()
 * asks here before it answers, so the squad screen, the team sheet, the club's strength and the
 * match on the server all see the same list. Ratings, fitness, cards, form and results are not
 * touched: a lifted injury is the only thing that changes.
 *
 * The register is filled once per session by components/AvailabilityClears.tsx in the browser and
 * by loadPlayerClears() in the round-playing Edge Functions, which have no browser.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type PlayerClear = {
  /** the key the injury hash is seeded with: the room id, or the manager's user id alone */
  roomId: string;
  season: string;
  playerId: string;
  /** first and last matchday the injury is lifted for, inclusive */
  from: number;
  to: number;
  clearedBy: string;
  reason: string;
};

/** One public.availability_clears row, as the register returns it. */
export type PlayerClearRow = {
  room_id: string | null;
  season: string | null;
  player_id: string | null;
  from_matchday: number | null;
  to_matchday: number | null;
  cleared_by: string | null;
  reason: string | null;
};

const LAST_DAY = 38;
const day = (n: unknown) => Math.max(1, Math.min(LAST_DAY, Math.round(Number(n) || 1)));

/** The rows as the game reads them. A row that cannot be read is dropped, not the rest of the register. */
export function buildClears(rows: PlayerClearRow[]): PlayerClear[] {
  const out: PlayerClear[] = [];
  for (const row of rows) {
    if (!row || typeof row.room_id !== "string" || typeof row.season !== "string" || typeof row.player_id !== "string") continue;
    const from = day(row.from_matchday);
    const to = Math.max(from, day(row.to_matchday));
    out.push({
      roomId: row.room_id,
      season: row.season,
      playerId: row.player_id,
      from,
      to,
      clearedBy: (row.cleared_by ?? "").trim(),
      reason: (row.reason ?? "").trim(),
    });
  }
  return out;
}

/**
 * The register of one league. Null means it could not be read at all, which is not the same as
 * an empty register: the caller keeps whatever it already had rather than wiping it.
 */
export async function loadPlayerClears(client: SupabaseClient, key: string | null | undefined): Promise<PlayerClear[] | null> {
  if (!key) return [];
  try {
    const { data, error } = await client
      .from("availability_clears")
      .select("room_id, season, player_id, from_matchday, to_matchday, cleared_by, reason")
      .eq("room_id", key);
    if (error) return null;
    return buildClears((data ?? []) as PlayerClearRow[]);
  } catch {
    return null;
  }
}

/* ---------- what the game asks ---------- */

/** Filled once per session by components/AvailabilityClears.tsx (and by the Edge Functions). */
let registry: PlayerClear[] = [];

export function setPlayerClears(list: PlayerClear[] | null) {
  registry = Array.isArray(list)
    ? list.filter((c): c is PlayerClear => !!c && typeof c.playerId === "string" && Number.isFinite(c.from) && Number.isFinite(c.to))
    : [];
}

/** The clearance that lifts this player's injury at this matchday, or null. */
export function clearOn(key: string, season: string, playerId: string, matchday: number): PlayerClear | null {
  const at = day(matchday);
  return (
    registry.find((c) => c.roomId === key && c.season === season && c.playerId === playerId && at >= c.from && at <= c.to) ?? null
  );
}
