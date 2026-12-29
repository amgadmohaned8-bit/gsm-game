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
import { calculateStandings, settlementTable } from "../_shared/src/lib/football/table.ts";
import { getTier } from "../_shared/src/lib/football/finance.ts";
import { buildAwards, prizeFor } from "../_shared/src/lib/football/awards.ts";
import { seasonPrizes, knockoutWinner, superCupPlaces, cupPrizePaid } from "../_shared/src/lib/football/prizes.ts";
import { loadDeductions } from "../_shared/src/lib/football/bank.ts";
import { nextSeasonPlan } from "../_shared/src/lib/football/divisions.ts";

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
      .select("*")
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

    /* Who goes down and who comes up (lib/football/divisions). The table is the season's results
       and nothing else: not the awards' table, which also carries his bank's points deduction, so
       that the answer here is the same one his own screen works out before he presses the button
       (and the same for every member of the room). In a room the room's own scores win over his
       copy of them, which is the score every member sees. */
    let seasonRows = matches;
    if (roomId) {
      const { data: shared } = await admin
        .from("room_results")
        .select("matchday, home_club, away_club, home_score, away_score")
        .eq("room_id", roomId)
        .eq("season", season);
      const keyOf = (m: { matchday: number; home_club: string; away_club: string }) => `${m.matchday}|${m.home_club}|${m.away_club}`;
      const roomScore = new Map((shared ?? []).map((r: any) => [keyOf(r), r]));
      seasonRows = matches.map((m) => {
        const r = roomScore.get(keyOf(m)) as any;
        return r && r.home_score !== null && r.away_score !== null
          ? { ...m, home_score: r.home_score, away_score: r.away_score, status: "completed" }
          : m;
      });
    }
    const seasonTable = calculateStandings(seasonRows as never, league);
    const plan = nextSeasonPlan(league, seasonTable, season);
    /* his club has to be in the league the new season is played in. A manager whose club went down
       is one the board has already let go (lib/football/board): he takes another job, and the
       season turns for him when he has one. */
    if (!plan.clubs.includes(club)) {
      return reply(409, {
        error: "Your club was relegated. Take another job to play the next season in this league.",
        relegated: true,
        relegatedClubs: plan.relegated,
        promotedClubs: plan.promoted,
      });
    }

    /* A room's next-season list may already be stored, written by the first member to turn. If it
       does not carry his club, the season he would be given is one he cannot play: every fixture
       belongs to other clubs and his own would have none. Say so here, before anything is written,
       instead of turning the season into a dead end. */
    if (roomId) {
      const { data: stored } = await admin
        .from("room_fixtures")
        .select("home_club, away_club")
        .eq("room_id", roomId)
        .eq("season", next);
      if (stored?.length && !stored.some((m: any) => m.home_club === club || m.away_club === club)) {
        return reply(409, {
          error: "The room's new season does not include your club. The manager who started it turned the season on a different table.",
          roomFixtures: true,
        });
      }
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

    // everything this request writes for the finished season is stamped after this moment, so a
    // failure can take back exactly what it wrote and nothing that was already there
    const startedAt = new Date().toISOString();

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
          const built = buildSeasonFixtures(user.id, league, next, undefined, plan.clubs);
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
        fixtures = buildSeasonFixtures(user.id, league, next, undefined, plan.clubs).map((m) => ({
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

      // the room's own season moves with the manager who turned, so a member joining later is put
      // into the season the room is actually playing, not the one it was created in
      if (roomId) {
        const { error: roomError } = await admin.from("rooms").update({ season: next }).eq("id", roomId).lt("season", next);
        if (roomError) throw roomError;
      }

      // the finish of the season, the prizes and the awards: written here, in the same request, so a
      // manager who never opens the awards screen still banks the money and keeps the awards
      /* The table the season is settled on (lib/football/table, settlementTable): the room's official
         results - the same rows the plan above is made from and the same rows every screen ranks -
         with the points taken off, the president's for every club and the manager's own from the
         bank. The awards screen works out this same table before it saves the same season; reading
         his own copy here paid a manager for a position the room never gave him. */
      const cut = await loadDeductions(admin, user.id, league, season, false);
      let bankPoints = cut;
      let roomPoints: Record<string, number> = {};
      if (roomId) {
        const { data, error } = await asUser.rpc("room_points", { rid: roomId, the_season: season });
        if (!error && data && typeof data === "object") {
          for (const [c, pts] of Object.entries(data as Record<string, number>)) roomPoints[c] = Number(pts) || 0;
        } else {
          /* the room's own function is the one the awards screen reads. If it cannot be read, take his
             club's own deduction the old way, so a fine is never quietly handed back */
          bankPoints = await loadDeductions(admin, user.id, league, season);
        }
      }
      const table = settlementTable(seasonRows as never, league, { club, bankPoints, roomPoints });
      const position = table.findIndex((row: any) => row.clubId === club) + 1;

      const [dealRows, trainingRows, renewalRows, seatRows] = await Promise.all([
        admin.from("transfers").select("*").eq("user_id", user.id),
        admin.from("training_sessions").select("season, matchday, player_id, gain, created_at, league_id").eq("user_id", user.id),
        admin.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", user.id).order("created_at", { ascending: true }),
        /* the managers of the room, so the manager of the season carries a name when the club is run
           by a person (the awards screen reads the same names through room_managers) */
        roomId
          ? admin.from("manager_contracts").select("manager_name, selected_club").eq("room_id", roomId)
          : Promise.resolve({ data: [] as { manager_name: string | null; selected_club: string | null }[] }),
      ]);
      const managers = ((seatRows.data ?? []) as { manager_name: string | null; selected_club: string | null }[])
        .filter((m) => m.selected_club)
        .map((m) => ({ name: m.manager_name, clubId: m.selected_club as string }));
      const awards = buildAwards({
        matches: seasonRows as never,
        table,
        deals: (dealRows.data ?? []) as never,
        training: (trainingRows.data ?? []) as never,
        renewals: (renewalRows.data ?? []) as never,
        leagueKey: league,
        myClub: club,
        season,
        managers,
      });
      const { error: awardsError } = await admin.from("season_awards").insert({
        user_id: user.id,
        league_id: league,
        club_id: club,
        season,
        position,
        prize: prizeFor(position, league),
        awards,
      });
      // 23505: the awards screen already saved this season, and its row is the one that counts
      if (awardsError && awardsError.code !== "23505") throw awardsError;

      const superCup = await superCupPlaces(admin, user.id, season, roomId);
      // the cup pays itself when its final is played: the season end leaves it alone
      const cupPaid = await cupPrizePaid(admin, user.id, season, league);
      const prizes = seasonPrizes({
        season,
        table: table.map((row: any) => ({ clubId: row.clubId })),
        cupWinner: cupPaid ? null : await knockoutWinner(admin, "cup_matches", user.id, season),
        cafWinner: await knockoutWinner(admin, "continental_matches", user.id, season, ["caf-champions-league"]),
        superCupWinner: superCup.winner,
        superCupRunnerUp: superCup.runnerUp,
        superCupThird: superCup.third,
      });
      if (prizes.lines.length) {
        const { error: prizeError } = await admin.from("season_prizes").upsert(
          prizes.lines.map((line: any) => ({
            user_id: user.id,
            season,
            league_id: league,
            club_id: line.clubId,
            competition: line.competition,
            position: line.position ?? null,
            amount: line.amount,
          })),
          { onConflict: "user_id,season,league_id,club_id,competition", ignoreDuplicates: true }
        );
        if (prizeError) throw prizeError;
      }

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
        prize: prizes.lines.filter((l: any) => l.clubId === club).reduce((sum: number, l: any) => sum + Number(l.amount), 0),
        awardsSaved: !awardsError,
        relegated: plan.relegated,
        promoted: plan.promoted,
        objectiveMet: position > 0 && position <= objective.position,
        trophies: medals.map((m) => m.kind),
      });
    } catch (e) {
      // leave nothing half-done: the rows written for the new season and the claim go together
      console.error("season turn failed:", e);
      await admin.from("league_matches").delete().eq("user_id", user.id).eq("league_id", league).eq("season", next);
      await admin.from("season_turns").delete().eq("user_id", user.id).eq("league_id", league).eq("to_season", next);
      /* The prizes, the awards and the trophies are written before the fixtures are returned, and a
         failure after them used to leave a season with prize money and no fixtures. Only the rows
         this request wrote are removed: anything older (an awards screen that saved first) stays. */
      await admin.from("season_prizes").delete().eq("user_id", user.id).eq("league_id", league).eq("season", season).gte("created_at", startedAt);
      await admin.from("season_awards").delete().eq("user_id", user.id).eq("league_id", league).eq("season", season).gte("created_at", startedAt);
      await admin.from("trophies").delete().eq("user_id", user.id).eq("league_id", league).eq("season", season).gte("created_at", startedAt);
      return reply(500, { error: "The server could not start the new season." });
    }
  } catch (e) {
    console.error("season-turn-v2 failed:", e);
    return reply(500, { error: "The server could not start the new season." });
  }
});
