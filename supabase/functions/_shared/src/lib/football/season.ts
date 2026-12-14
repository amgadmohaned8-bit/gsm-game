// @ts-nocheck
/**
 * Seasons. The first one is 2026-2027 and every new season adds a year.
 * Nothing is stored for this: the current season is the newest one that has
 * matches in the database.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const FIRST_SEASON = "2026-2027";

export function nextSeason(season: string): string {
  const start = parseInt(season.split("-")[0], 10);
  return Number.isFinite(start) ? `${start + 1}-${start + 2}` : FIRST_SEASON;
}

/** "2026-2027" -> "2026/27" */
export function seasonLabel(season: string): string {
  const [a, b] = season.split("-");
  return b ? `${a}/${b.slice(2)}` : season;
}

async function newest(client: SupabaseClient, userId: string, leagueId?: string) {
  let query = client.from("league_matches").select("season").eq("user_id", userId);
  if (leagueId) query = query.eq("league_id", leagueId);
  const { data } = await query.order("season", { ascending: false }).limit(1);
  return (data?.[0]?.season as string | undefined) ?? null;
}

/**
 * The season a manager is playing in this league. If the league has no
 * matches yet but the manager has played elsewhere, the new league starts the
 * following season.
 */
/** one promise per manager and league for the life of the page: three helpers ask for the
    season during a single dashboard load, and each ask was a round trip of its own */
const seasonCache = new Map<string, Promise<string>>();

export async function activeSeason(
  client: SupabaseClient,
  userId: string,
  leagueId: string
): Promise<string> {
  const key = `${userId}|${leagueId}`;
  const cached = seasonCache.get(key);
  if (cached) return cached;
  const work = (async () => {
    const inLeague = await newest(client, userId, leagueId);
    if (inLeague) return inLeague;
    const anywhere = await newest(client, userId);
    return anywhere ? nextSeason(anywhere) : FIRST_SEASON;
  })();
  seasonCache.set(key, work);
  work.catch(() => seasonCache.delete(key));
  return work;
}

/**
 * The label the header shows: the season the manager is actually playing, read from the
 * data. One promise for the whole session, so a page that opens the header does not pay
 * for it twice, and a page that already knows its season still passes its own.
 */
let headerSeason: Promise<string> | null = null;

export function activeSeasonLabel(client: SupabaseClient): Promise<string> {
  if (headerSeason) return headerSeason;
  headerSeason = (async () => {
    try {
      const { data: auth } = await client.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) return "";
      const { data } = await client
        .from("manager_contracts")
        .select("selected_league")
        .eq("user_id", userId)
        .maybeSingle();
      const season = await activeSeason(client, userId, (data?.selected_league as string | null) ?? "premier-league");
      return seasonLabel(season);
    } catch {
      headerSeason = null; // a failure is not cached: the next page tries again
      return "";
    }
  })();
  return headerSeason;
}
