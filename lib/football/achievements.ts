/**
 * Trophies and the board's objective.
 *
 * League titles and the board objective are worked out from the season's
 * matches, so nothing extra is stored. Cup wins are read from the `trophies`
 * table (see supabase/002_profile_trophies.sql) once the cup is added.
 */

import { calculateStandings, type Match } from "@/lib/football/table";
import type { SupabaseClient } from "@supabase/supabase-js";
import { objectivesFor } from "@/lib/football/board";

export type Objective = { position: number; label: string };

/**
 * The board's objective for this club. This is the same objective the board page and the
 * sack check use (objectivesFor in board.ts): one source, so a season cannot be a success
 * for a trophy and a failure for the board at the same time.
 */
export function boardObjective(clubId: string): Objective {
  const o = objectivesFor(clubId)[0];
  return { position: o.target, label: o.title };
}

export type SeasonSummary = {
  complete: boolean;
  played: number;
  position: number;
  leagueTitle: boolean;
  objective: Objective;
  objectiveMet: boolean;
};

export function summarizeSeason(clubId: string, matches: Match[]): SeasonSummary {
  const mine = matches.filter((m) => m.home_club === clubId || m.away_club === clubId);
  const played = mine.filter((m) => m.status === "completed").length;
  const complete = mine.length > 0 && played === mine.length;
  const position = calculateStandings(matches).findIndex((row) => row.clubId === clubId) + 1;
  const objective = boardObjective(clubId);

  return {
    complete,
    played,
    position,
    leagueTitle: complete && position === 1,
    objective,
    objectiveMet: complete && position > 0 && position <= objective.position,
  };
}

/** Saves this season's league title and board objective (once each). */
export async function recordSeasonTrophies(
  client: SupabaseClient,
  userId: string,
  clubId: string,
  leagueId: string,
  season: string,
  summary: SeasonSummary
) {
  const rows = [
    summary.leagueTitle && { kind: "league" },
    summary.objectiveMet && { kind: "objective" },
  ]
    .filter(Boolean)
    .map((r) => ({ ...(r as { kind: string }), user_id: userId, season, club_id: clubId, league_id: leagueId }));

  if (rows.length === 0) return;

  try {
    await client.from("trophies").upsert(rows, { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true });
  } catch {
    /* the trophy is still counted from the season's matches */
  }
}
