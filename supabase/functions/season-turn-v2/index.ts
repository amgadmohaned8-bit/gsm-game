// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: turns the season over on the SERVER.
//
// The page used to build the new season itself: it worked out the fixtures in the browser and
// inserted 380 rows with the manager's own key. A double tap, a second phone or a dropped line
// could leave two fixture lists for one season, or half a season. From here the turn is one
// request: it checks the season is really finished, claims the turn with a row that can only be
// written once, takes the room's fixtures if the room already has them (whoever turns first
// decides, everyone else plays the same list), writes the manager's rows and saves the trophies.
//
// The old page code stays as the fallback: if this function is not deployed the fixtures page
// builds the season exactly as before.
//
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { nextSeason } from "../_shared/src/lib/football/season.ts";
import { buildSeasonFixtures } from "../_shared/src/lib/football/schedule.ts";
import { calculateStandings } from "../_shared/src/lib/football/table.ts";
import { getTier } from "../_shared/src/lib/football/finance.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

/** the board's target for a club, the same rule the page uses */
function objectiveFor(clubId: string) {
  const tier = getTier(clubId);
  if (tier === "elite") return { position: 1, label: "Win the league" };
  if (tier === "mid") return { position: 8, label: "Finish in the top 8" };
  return { position: 16, label: "Stay up, finish 16th or higher" };
}

const CHUNK = 190;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: u } = await asUser.auth.getUser();
    const user = u?.user;
    if (!user) return reply(401, { error: "Sign in first." });

    const body = await req.json().catch(() => ({}));
    const season = String(body.season ?? "");
    if (!season) return reply(400, { error: "Bad request." });

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league, room_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!contract?.selected_club) return reply(403, { error: "No club." });
    const club = contract.selected_club as string;
    const league = contract.selected_league as string;
    const roomId = (contract.room_id as string | null) ?? null;

    // this season's league fixtures, his rows only
    const { data: all } = await admin
      .from("league_matches")
      .select("matchday, home_club, away_club, status, home_score, away_score, kickoff_at")
      .eq("user_id", user.id)
      .eq("league_id", league)
      .eq("season", season);
    const matches = (all ?? []) as any[];
    if (!matches.length) return reply(404, { error: "No season to close." });

    const mine = matches.filter((m) => m.home_club === club || m.away_club === club);
    if (!mine.length) return reply(403, { error: "Your club does not play this season." });

    // the season has to be finished, on the server's own rows
    const open = mine.filter((m) => m.status !== "completed").length;
    if (open) return reply(409, { error: "The season is not finished.", remaining: open });

    const next = nextSeason(season);

    // already turned (a double tap, a second phone, a retry after a dropped line): say so, change nothing
    const { data: already } = await admin
      .from("league_matches")
      .select("matchday")
      .eq("user_id", user.id)
      .eq("league_id", league)
      .eq("season", next)
      .limit(1);
    if (already?.length) {
      return reply(200, { season: next, already: true, fixtures: null, room: !!roomId });
    }

    // claim the turn: the unique key makes a second request fail here instead of writing a second season
    const { error: claimError } = await admin
      .from("season_turns")
      .insert({ user_id: user.id, league_id: league, from_season: season, to_season: next, room_id: roomId });
    if (claimError) {
      if (/duplicate|unique/i.test(claimError.message)) {
        return reply(200, { season: next, already: true, fixtures: null, room: !!roomId });
      }
      return reply(500, { error: "The server could not start the new season." });
    }

    try {
      // the room's fixture list for the new season: the first manager to turn writes it,
      // everyone else plays the very same matches at the very same kickoff times
      let shared = false;
      let fixtures: any[] = [];
      if (roomId) {
        const { data: stored } = await admin
          .from("room_fixtures")
          .select("matchday, home_club, away_club, kickoff_at")
          .eq("room_id", roomId)
          .eq("season", next);
        if (stored?.length) {
          fixtures = stored as any[];
          shared = true;
        } else {
          const built = buildSeasonFixtures(user.id, league, next);
          const rows = built.map((m) => ({
            room_id: roomId,
            season: next,
            matchday: m.matchday,
            home_club: m.home_club,
            away_club: m.away_club,
            kickoff_at: m.kickoff_at,
          }));
          for (let i = 0; i < rows.length; i += CHUNK) {
            const { error } = await admin
              .from("room_fixtures")
              .upsert(rows.slice(i, i + CHUNK), { onConflict: "room_id,season,matchday,home_club", ignoreDuplicates: true });
            if (error) throw error;
          }
          // whoever stored first wins, so read back rather than trusting what this request built
          const { data: after } = await admin
            .from("room_fixtures")
            .select("matchday, home_club, away_club, kickoff_at")
            .eq("room_id", roomId)
            .eq("season", next);
          fixtures = (after ?? []) as any[];
        }
      } else {
        fixtures = buildSeasonFixtures(user.id, league, next).map((m) => ({
          matchday: m.matchday,
          home_club: m.home_club,
          away_club: m.away_club,
          kickoff_at: m.kickoff_at,
        }));
      }

      const rows = fixtures.map((m) => ({
        user_id: user.id,
        league_id: league,
        season: next,
        matchday: m.matchday,
        home_club: m.home_club,
        away_club: m.away_club,
        status: "scheduled" as const,
        home_score: null,
        away_score: null,
        kickoff_at: m.kickoff_at,
      }));
      if (!rows.length) throw new Error("no fixtures");

      for (let i = 0; i < rows.length; i += CHUNK) {
        const { error } = await admin.from("league_matches").insert(rows.slice(i, i + CHUNK));
        if (error) throw error;
      }

      // the trophies of the season just closed, read from its own matches
      const table = calculateStandings(matches as never, league);
      const position = table.findIndex((row: any) => row.clubId === club) + 1;
      const objective = objectiveFor(club);
      const medals = [
        position === 1 && { kind: "league" },
        position > 0 && position <= objective.position && { kind: "objective" },
      ].filter(Boolean) as { kind: string }[];
      if (medals.length) {
        await admin.from("trophies").upsert(
          medals.map((m) => ({ ...m, user_id: user.id, season, club_id: club, league_id: league })),
          { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true }
        );
      }

      return reply(200, {
        season: next,
        already: false,
        fixtures: rows.length,
        shared,
        room: !!roomId,
        position,
        objectiveMet: position > 0 && position <= objective.position,
        trophies: medals.map((m) => m.kind),
      });
    } catch (e) {
      // leave nothing half-done: the rows written for the new season and the claim go together
      console.error("season turn failed:", e);
      await admin.from("league_matches").delete().eq("user_id", user.id).eq("league_id", league).eq("season", next);
      await admin.from("season_turns").delete().eq("user_id", user.id).eq("league_id", league).eq("to_season", next);
      return reply(500, { error: "The server could not start the new season." });
    }
  } catch (e) {
    console.error("season-turn-v2 failed:", e);
    return reply(500, { error: "The server could not start the new season." });
  }
});
