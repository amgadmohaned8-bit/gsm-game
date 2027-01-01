// @ts-nocheck
/**
 * The context a simulation needs, in one call: "match_context" returns the manager's deals and
 * listings, his training and the league's, his renewals, the room's members and owners and their
 * deals, and the bank, as one JSON document. It replaces nineteen round trips on a phone.
 *
 * It only reads, and it is optional: a database without the function answers with an error and
 * every caller falls back to the reads it used before, so the code and the migration can land in
 * either order and either one can be rolled back without breaking the other.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type MatchContext = {
  contract: { room_id: string | null } | null;
  deals: any[];
  listings: any[];
  friendlies: any[];
  training: any[];
  league_training: any[];
  renewals: any[];
  analyst: { fee: number | string }[];
  awards: { prize: number | string; league_id: string | null }[];
  room: {
    members: { user_id: string; club_id: string; strength: number | null }[];
    owners: { player_id: string; club_id: string }[];
    deals: any[];
  };
  bank: { loans: any[]; events: any[]; score: number | null } | null;
};

export async function fetchMatchContext(
  client: SupabaseClient,
  a: { userId: string; clubId: string; season: string; matchday: number | null; leagueId?: string | null; roomId?: string | null }
): Promise<MatchContext | null> {
  try {
    const { data, error } = await client.rpc("match_context", {
      p_user: a.userId,
      p_club: a.clubId,
      p_season: a.season,
      p_matchday: a.matchday ?? 0,
      p_league: a.leagueId ?? null,
      p_room: a.roomId ?? null,
    });
    if (error || !data) return null;
    return data as MatchContext;
  } catch {
    return null;
  }
}
