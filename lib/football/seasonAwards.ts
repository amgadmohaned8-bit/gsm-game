/**
 * The one place a finished season's awards are worked out and saved.
 *
 * The awards page and the season rollover both come through here, so a season's
 * money cannot be written two different ways. A season that already has its row
 * is read and never rewritten: by then the manager may have seen the number.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { inCareer } from "@/lib/football/leagueIds";
import { loadDeductions } from "@/lib/football/bank";
import { calculateStandings, type Match } from "@/lib/football/table";
import { summarizeSeason } from "@/lib/football/achievements";
import { buildAwards, prevSeason, saveAwards } from "@/lib/football/awards";
import type { StatMatch } from "@/lib/football/stats";
import type { Deal } from "@/lib/football/transfers";
import type { TrainingRow } from "@/lib/football/development";
import type { Renewal } from "@/lib/football/contracts";

export async function ensureSeasonAwards(
  client: SupabaseClient,
  args: {
    userId: string;
    leagueId: string;
    clubId: string;
    /** the room or the manager: the world market differs between them */
    leagueKey: string;
    /** the newest season to look at; older ones are walked back from here */
    fromSeason: string | null;
    seasonsBack?: number;
  }
): Promise<{ added: string[]; failed: string }> {
  const added: string[] = [];
  let failed = "";

  let deals: Deal[] | null = null;
  let training: TrainingRow[] = [];
  let renewals: Renewal[] = [];
  let season = args.fromSeason;
  let guard = 0;

  while (season && guard++ < (args.seasonsBack ?? 12)) {
    const { data } = await client
      .from("league_matches")
      .select("id, home_club, away_club, home_score, away_score, status, matchday, season")
      .eq("user_id", args.userId)
      .eq("league_id", args.leagueId)
      .eq("season", season);
    const matches = (data ?? []) as Match[];
    if (!matches.length) break;

    const summary = summarizeSeason(args.clubId, matches);
    if (summary.complete) {
      const { data: existing } = await client
        .from("season_awards")
        .select("season")
        .eq("user_id", args.userId)
        .eq("league_id", args.leagueId)
        .eq("club_id", args.clubId)
        .eq("season", season)
        .maybeSingle();

      if (!existing) {
        try {
          if (!deals) {
            const [d, t, r] = await Promise.all([
              client.from("transfers").select("*").eq("user_id", args.userId),
              client.from("training_sessions").select("season, matchday, player_id, gain, created_at, league_id").eq("user_id", args.userId),
              client.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", args.userId).order("created_at", { ascending: true }),
            ]);
            deals = ((d.data ?? []) as Deal[]).filter((x) => inCareer(x.league_id, args.leagueId));
            training = ((t.data ?? []) as TrainingRow[]).filter((x) => inCareer(x.league_id, args.leagueId));
            renewals = (r.data ?? []) as Renewal[];
          }
          const cut = await loadDeductions(client, args.userId, args.leagueId, season);
          const table = calculateStandings(matches, undefined, { [args.clubId]: cut });
          const position = table.findIndex((s) => s.clubId === args.clubId) + 1;
          const awards = buildAwards({
            matches: matches as unknown as StatMatch[],
            table,
            deals,
            training,
            renewals,
            leagueKey: args.leagueKey,
            myClub: args.clubId,
            season,
          });
          const result = await saveAwards(client, { userId: args.userId, leagueId: args.leagueId, clubId: args.clubId, season, position, awards });
          if (result === "saved") added.push(season);
        } catch (e) {
          failed = e instanceof Error ? e.message : "Could not save the season awards.";
          break;
        }
      }
    }

    season = prevSeason(season);
  }

  return { added, failed };
}
