/**
 * The match a screen should name when it says "next".
 *
 * One saved eleven and one saved tactic serve every competition, so the screens
 * that set them have to say which match they are setting up for. The league, the
 * cup and a continental tie all live in different tables with their own kick-off
 * times, so the answer is whichever of them starts first - and it has to be the
 * same answer on the tactics screen, the lineup screen and the dashboard card,
 * which is why it is computed in one place.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { CUP_ROUNDS } from "@/lib/football/cup";
import { CUP_AFTER_MATCHDAYS } from "@/lib/football/schedule";
import { cupTitle } from "@/lib/football/competitionNames";

/** `matchday` is the day the engine counts absences against for that match, not the league's
    matchday: a cup round counts them at its own place in the season, exactly as the cup engine
    does when it plays the tie, so a screen and the match can never disagree about who is out. */
export type NextMatch = { club: string; comp: string | null; when: number; matchday: number };

type Cand = NextMatch;

/** The rows of the newest season present: an unfinished older season is not the one being played. */
function newestSeason<T extends { season?: string }>(rows: T[]): T[] {
  const newest = rows.reduce((best, r) => (r.season && r.season > best ? r.season : best), "");
  return newest ? rows.filter((r) => !r.season || r.season === newest) : rows;
}

export async function resolveNextMatch(
  client: SupabaseClient,
  opts: { userId: string; clubId: string; leagueId?: string | null }
): Promise<NextMatch | null> {
  const { userId, clubId } = opts;
  const cands: Cand[] = [];

  const mine = `home_club.eq.${clubId},away_club.eq.${clubId}`;
  const { data } = await client
    .from("league_matches")
    .select("home_club, away_club, kickoff_at, matchday, season")
    .eq("user_id", userId)
    .eq("status", "scheduled")
    .or(mine)
    .order("matchday", { ascending: true })
    .limit(40);
  // a career can carry an unfinished older season: only the newest one that still has
  // matches can be "next", or a leftover row from last season would be named
  const next = newestSeason(((data ?? []) as { home_club: string; away_club: string; kickoff_at?: string | null; matchday?: number; season?: string }[])).find(
    (m) => m.home_club === clubId || m.away_club === clubId
  );
  if (next) {
    cands.push({
      club: next.home_club === clubId ? next.away_club : next.home_club,
      when: Date.parse(next.kickoff_at ?? "") || Number.POSITIVE_INFINITY,
      comp: null,
      matchday: Number(next.matchday ?? 1),
    });
  }

  const { data: cupData } = await client
    .from("cup_matches")
    .select("home_club, away_club, round_no, kickoff_at, season")
    .eq("user_id", userId)
    .eq("status", "scheduled")
    .or(mine)
    .order("round_no", { ascending: true })
    .limit(40);
  const tie = newestSeason(((cupData ?? []) as { home_club: string; away_club: string; round_no: number; kickoff_at: string; season?: string }[])).find(
    (m) => m.home_club === clubId || m.away_club === clubId
  );
  if (tie) {
    cands.push({
      club: tie.home_club === clubId ? tie.away_club : tie.home_club,
      when: Date.parse(tie.kickoff_at) || Number.POSITIVE_INFINITY,
      comp: `${cupTitle(opts.leagueId)} · ${CUP_ROUNDS[tie.round_no]?.label ?? "Cup"}`,
      // the cup engine counts absences at the round's own day (lib/football/cup.ts)
      matchday: CUP_AFTER_MATCHDAYS[tie.round_no] ?? 1,
    });
  }

  for (const table of ["continental_matches", "euro_matches"] as const) {
    const { data: ties } = await client
      .from(table)
      .select("home_club, away_club, round_no")
      .eq("user_id", userId)
      .eq("status", "scheduled")
      .or(mine)
      .order("round_no", { ascending: true })
      .limit(40);
    const row = ((ties ?? []) as { home_club: string; away_club: string; round_no?: number }[]).find(
      (m) => m.home_club === clubId || m.away_club === clubId
    );
    if (row) {
      const round = Number(row.round_no ?? 0);
      cands.push({
        club: row.home_club === clubId ? row.away_club : row.home_club,
        when: Number.POSITIVE_INFINITY,
        comp: table === "euro_matches" ? "European tie" : "Continental tie",
        // continental plays 200 + round, europe 300 + round, with no absence day of its own
        matchday: table === "euro_matches" ? 300 + round : 200 + round,
      });
    }
  }

  return cands.sort((a, b) => a.when - b.when)[0] ?? null;
}
