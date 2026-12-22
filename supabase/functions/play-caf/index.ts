// @ts-nocheck
// Supabase Edge Function: runs one of the shared African competitions for a room.
//
// The competition belongs to the room, not to a manager, so this function is the
// only writer: it seeds the entrants once from the room's final Egyptian table,
// draws the bracket once, and records one result per tie. A browser can only read.
//
// Before deploying run: node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { CONT_ROUNDS, cafCup, drawGroups, groupPairs, isGroupRound, knockoutPairs, simulateContMatch, simOptions } from "../_shared/src/lib/football/continental.ts";
import { loadSim } from "../_shared/src/lib/football/strength.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { PLACES_FROM, cafCalendarOptions, placesSeason, roomLeagueDays } from "../_shared/src/lib/football/cafShared.ts";
import { cafRoundKickoffs, leagueDayAt, tieGate } from "../_shared/src/lib/football/cafSchedule.ts";
import { seedCafPrefs } from "../_shared/src/lib/football/cafPrefs.ts";
import { leagueRounds } from "../_shared/src/lib/football/leagueGate.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

// The engine reads the manager's saved lineup and tactics from localStorage.
// On the server that is a private copy filled from manager_prefs for this request.
const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  },
});

let queue: Promise<unknown> = Promise.resolve();
const alone = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

const EGYPT = "egyptian-premier-league";
const baseLeague = (id: string | null | undefined) => String(id ?? "").split("~")[0];
const SHARED = { "caf-champions-league": [1, 2], "caf-confederation-cup": [3, 4] };

async function handle(req: Request): Promise<Response> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: u, error: authError } = await asUser.auth.getUser();
  const user = u?.user;
  if (authError || !user) return reply(401, { error: "Sign in first." });

  const body = await req.json().catch(() => ({}));
  const roomId = String(body.room_id ?? "");
  const compId = String(body.comp_id ?? "");
  const season = String(body.season ?? "");
  const action = String(body.action ?? "ensure");
  const roundNo = Number.isInteger(body.round_no) ? Number(body.round_no) : null;

  if (!roomId || !compId || !season) return reply(400, { error: "Bad request." });

  // the caller must be in the room; the competition is the room's, not theirs
  const { data: members, error: memberError } = await admin
    .from("room_members")
    .select("user_id, club_id")
    .eq("room_id", roomId);
  if (memberError) return reply(500, { error: "Could not read the room." });
  if (!(members ?? []).some((m) => m.user_id === user.id)) return reply(403, { error: "You are not in this room." });

  const { data: room } = await admin.from("rooms").select("league_id").eq("id", roomId).maybeSingle();
  const leagueId = String(room?.league_id ?? "");
  if (baseLeague(leagueId) !== EGYPT) return reply(400, { error: "The African competitions are for the Egyptian league." });

  /* The room's own league calendar, which every round is placed on. A room built before the
     fixtures carried kickoffs gets an empty list, and every round stays undated (playable). */
  const leagueDays = await roomLeagueDays(admin, roomId, season);
  const roundDates = cafRoundKickoffs(leagueDays, cafCalendarOptions(compId));
  const roundDate = (no: number) => roundDates[no] ?? null;

  return await alone(async () => {
    // one competition row per room, competition and season
    let { data: comp } = await admin.from("caf_competitions").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).maybeSingle();
    if (!comp) {
      const ins = await admin.from("caf_competitions").insert({ room_id: roomId, comp_id: compId, season, league_id: leagueId }).select("*").maybeSingle();
      if (ins.error) return reply(500, { error: "Could not open the competition." });
      comp = ins.data;
    }

    const { data: entrants } = await admin.from("caf_entrants").select("club_id, manager_id, seed, source").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("seed");
    let field = entrants ?? [];

    // A room seeded under the old halfway rule is corrected while nothing has been
    // played: the four now come from the final table, so the old entrants and the
    // unplayed semis are cleared and the seeding block below writes them again.
    if (action === "ensure" && compId === "egypt-super-cup" && field.length > 0 && field.some((e) => e.source === "halfway")) {
      const { data: playedTies } = await admin.from("caf_ties").select("id").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).eq("status", "completed").limit(1);
      if (!(playedTies ?? []).length) {
        await admin.from("caf_ties").delete().eq("room_id", roomId).eq("comp_id", compId).eq("season", season);
        await admin.from("caf_entrants").delete().eq("room_id", roomId).eq("comp_id", compId).eq("season", season);
        field = [];
      }
    }

    // the two Super Cups are single matches seeded from results, not from a draw
    if (action === "ensure" && field.length === 0 && (compId === "egypt-super-cup" || compId === "caf-super-cup")) {
      const managerOf = (club: string) => (members ?? []).find((m) => m.club_id === club)?.user_id ?? null;
      let seeds: { club: string; source: string }[] = [];
      if (compId === "egypt-super-cup") {
        // the four come from the final table: 1v4 and 2v3, then the final
        const { data: curFixtures } = await admin.from("room_fixtures").select("matchday").eq("room_id", roomId).eq("season", season);
        const curRounds = new Set((curFixtures ?? []).map((f) => f.matchday)).size;
        const { data: table, error: tableError } = await admin.rpc("caf_final_table", { p_room_id: roomId, p_league_id: leagueId, p_season: season, p_upto_matchday: null });
        if (tableError) return reply(500, { error: "Could not read the room's table." });
        const rows = (table ?? []) as { club_id: string; played: number }[];
        if (rows.length < 4 || Math.min(...rows.map((r) => r.played)) < curRounds) return reply(409, { error: "The league season has to finish before the Super Cup four are decided." });
        seeds = rows.slice(0, 4).map((r, i) => ({ club: r.club_id, source: "final" }));
        const pairs: [string, string][] = [[seeds[0].club, seeds[3].club], [seeds[1].club, seeds[2].club]];
        // the semi-finals are dated on the room's calendar, the night after the league ends
        await admin.from("caf_entrants").upsert(seeds.map((s2, i) => ({ room_id: roomId, comp_id: compId, season, club_id: s2.club, manager_id: managerOf(s2.club), seed: i + 1, source: s2.source })), { onConflict: "room_id,comp_id,season,club_id", ignoreDuplicates: true });
        await admin.from("caf_ties").upsert(pairs.map(([home, away], slot) => ({ room_id: roomId, comp_id: compId, season, round_no: 0, slot, home_club: home, away_club: away, kickoff_at: roundDate(0), status: "scheduled" })), { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
      } else {
        // the two winners of last season's African cups, paired automatically
        const prev = placesSeason(season);
        const { data: comps } = await admin.from("caf_competitions").select("comp_id, winner_club").eq("room_id", roomId).eq("season", prev).in("comp_id", ["caf-champions-league", "caf-confederation-cup"]);
        const cl = (comps ?? []).find((c) => c.comp_id === "caf-champions-league")?.winner_club;
        const cc = (comps ?? []).find((c) => c.comp_id === "caf-confederation-cup")?.winner_club;
        if (!cl || !cc) return reply(409, { error: "Both African cups have to be won first." });
        seeds = [{ club: cl, source: "champions" }, { club: cc, source: "confederation" }];
        await admin.from("caf_entrants").upsert(seeds.map((s2, i) => ({ room_id: roomId, comp_id: compId, season, club_id: s2.club, manager_id: managerOf(s2.club), seed: i + 1, source: s2.source })), { onConflict: "room_id,comp_id,season,club_id", ignoreDuplicates: true });
        await admin.from("caf_ties").upsert([{ room_id: roomId, comp_id: compId, season, round_no: 0, slot: 0, home_club: cl, away_club: cc, status: "scheduled" }], { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
      }
      await admin.from("caf_competitions").update({ status: "running", seeded_at: new Date().toISOString() }).eq("id", comp.id);
      const { data: made } = await admin.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season);
      return reply(200, { seeded: seeds.length, ties: made ?? [] });
    }

    if (action === "ensure" && field.length === 0) {
      // the places come from this season's final table, once every matchday is played
      // the places come from the last finished season by default; PLACES_FROM in lib/football/cafShared.ts is the switch
      const sourceSeason = placesSeason(season);
      const { data: fixtures } = await admin.from("room_fixtures").select("matchday").eq("room_id", roomId).eq("season", sourceSeason);
      const totalRounds = new Set((fixtures ?? []).map((f) => f.matchday)).size;
      const upto = PLACES_FROM === "halfway" ? Math.ceil(totalRounds / 2) : totalRounds;
      const { data: table, error: tableError } = await admin.rpc("caf_final_table", { p_room_id: roomId, p_league_id: leagueId, p_season: sourceSeason, p_upto_matchday: PLACES_FROM === "halfway" ? upto : null });
      if (tableError) return reply(500, { error: "Could not read the room's table." });
      const rows = (table ?? []) as { club_id: string; played: number; points: number; goal_difference: number }[];
      const cup = cafCup(compId);
      const played = rows.length ? Math.min(...rows.map((r) => r.played)) : 0;
      const need = PLACES_FROM === "halfway" ? Math.ceil(totalRounds / 2) : totalRounds;
      if (!rows.length || played < need) return reply(409, { error: PLACES_FROM === "last-season" ? "No finished season to qualify from yet." : PLACES_FROM === "halfway" ? "The first half of the season is not finished yet." : "The league season is not finished yet." });

      const places = SHARED[compId] ?? [];
      const humans = places.map((p) => rows[p - 1]?.club_id).filter(Boolean) as string[];
      const managerOf = (club: string) => (members ?? []).find((m) => m.club_id === club)?.user_id ?? null;
      const pool = (cup?.clubs ?? []).map((c) => c.id).filter((id) => !humans.includes(id));
      const filler = pool.slice(0, Math.max(0, 16 - humans.length));

      const seeded = [
        ...humans.map((club, i) => ({ room_id: roomId, comp_id: compId, season, club_id: club, manager_id: managerOf(club), seed: i + 1, source: "league" })),
        ...filler.map((club, i) => ({ room_id: roomId, comp_id: compId, season, club_id: club, manager_id: null, seed: humans.length + i + 1, source: "computer" })),
      ];
      const ins = await admin.from("caf_entrants").upsert(seeded, { onConflict: "room_id,comp_id,season,club_id", ignoreDuplicates: true });
      if (ins.error) return reply(500, { error: "Could not save the entrants." });
      field = seeded.map((s) => ({ club_id: s.club_id, manager_id: s.manager_id, seed: s.seed, source: s.source }));

      // the draw is seeded by the room, so every member sees the same groups
      const groups = drawGroups(roomId, season, compId, humans);
      const rowsToInsert = CONT_ROUNDS.filter((r) => r.no <= 5).flatMap((r) =>
        groupPairs(groups[0], r.no).length
          ? groups.flatMap((group, gi) => groupPairs(group, r.no).map(([home, away], k) => ({
              room_id: roomId, comp_id: compId, season, round_no: r.no, slot: gi * 2 + k, home_club: home, away_club: away, kickoff_at: roundDate(r.no), status: "scheduled",
            })))
          : []
      );
      const tiesIns = await admin.from("caf_ties").upsert(rowsToInsert, { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
      if (tiesIns.error) return reply(500, { error: "Could not save the draw." });
      await admin.from("caf_competitions").update({ status: "running", seeded_at: new Date().toISOString() }).eq("id", comp.id);
      const { data: created } = await admin.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season);
      return reply(200, { seeded: seeded.length, ties: created ?? [] });
    }

    const { data: ties } = await admin.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("round_no").order("slot");
    const all = ties ?? [];

    /* A room seeded before the calendar existed has ties with no kickoff. Give each round its
       date once, here, so an old room picks the schedule up on its next visit instead of needing
       a migration that would have to re-implement the placement in SQL. */
    const undated = [...new Set(all.filter((t) => !t.kickoff_at && roundDate(t.round_no)).map((t) => Number(t.round_no)))];
    if (undated.length) {
      for (const no of undated) {
        await admin
          .from("caf_ties")
          .update({ kickoff_at: roundDate(no) })
          .eq("room_id", roomId)
          .eq("comp_id", compId)
          .eq("season", season)
          .eq("round_no", no)
          .is("kickoff_at", null);
      }
      const { data: again } = await admin.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("round_no").order("slot");
      all.splice(0, all.length, ...(again ?? []));
    }

    if (action !== "play") return reply(200, { competition: comp, entrants: field, ties: all });

    const lastRound = compId === "egypt-super-cup" ? 1 : compId === "caf-super-cup" ? 0 : CONT_ROUNDS.length - 1;
    if (roundNo === null || roundNo < 0 || roundNo > lastRound) return reply(400, { error: "Bad round." });

    // The Egyptian Super Cup is seeded and played at the end of the season: the four come
    // from the final table and the two matches follow back to back. Every surface has to say
    // the same thing, so the server is the one that enforces it.
    if (compId === "egypt-super-cup") {
      const { data: fx } = await admin.from("room_fixtures").select("matchday").eq("room_id", roomId).eq("season", season);
      const totalRounds = new Set((fx ?? []).map((f) => f.matchday)).size;
      const { data: tbl, error: tblError } = await admin.rpc("caf_final_table", { p_room_id: roomId, p_league_id: leagueId, p_season: season, p_upto_matchday: totalRounds });
      if (tblError) return reply(500, { error: "Could not read the room's table." });
      const playedRows = (tbl ?? []) as { played: number }[];
      if (!playedRows.length || Math.min(...playedRows.map((r) => r.played)) < totalRounds) {
        return reply(409, { error: "The league season has to finish before the Super Cup is played." });
      }
    }
    const mine = all.filter((t) => t.round_no === roundNo && t.status === "scheduled");
    if (!mine.length) return reply(200, { scores: [], results: {} });

    /* The three rules a manager meets, in order: his club is in the round, the earlier round is
       done, and the round's kickoff has passed. A room with no dated calendar has null dates here
       and stays playable, exactly as it was. */
    const callerClub = (members ?? []).find((m) => m.user_id === user.id)?.club_id ?? null;
    const inRound = !!callerClub && mine.some((t) => t.home_club === callerClub || t.away_club === callerClub);
    const earlierRoundOpen = roundNo > 0 && all.some((t) => t.round_no === roundNo - 1 && t.status === "scheduled");
    const gate = tieGate({
      kickoff: mine.find((t) => t.kickoff_at)?.kickoff_at ?? roundDate(roundNo),
      now: Date.now(),
      inRound,
      earlierRoundOpen,
    });
    if (!gate.playable) return reply(409, { error: gate.reason ?? "This round cannot be played yet.", kickoff: gate.kickoff });

    // a manager in the room plays with their saved eleven and tactics, loaded here
    const prefs = await admin.from("manager_prefs").select("user_id, k, v").in("user_id", (members ?? []).map((m) => m.user_id));
    const byManager = new Map<string, Map<string, string>>();
    for (const row of prefs.data ?? []) {
      if (!byManager.has(row.user_id)) byManager.set(row.user_id, new Map());
      byManager.get(row.user_id)!.set(row.k, row.v);
    }

    const scores: { id: string; hs: number; as: number }[] = [];
    const results: Record<string, unknown> = {};
    for (const tie of mine) {
      const homeMgr = (members ?? []).find((m) => m.club_id === tie.home_club)?.user_id ?? null;
      const awayMgr = (members ?? []).find((m) => m.club_id === tie.away_club)?.user_id ?? null;
      /* The league day this tie is played on, which is the day its injuries and bans are read at:
         a man sent off in the league round before the tie misses it, and one sent off in that
         round misses the next. An undated room keeps the old reading (the last league matchday). */
      const absenceDay = leagueDayAt(leagueDays, tie.kickoff_at ?? roundDate(roundNo)) ?? leagueRounds(leagueId);
      // each real manager fields the eleven and the style they saved; the rest is the computer's
      let options = {};
      for (const [mgr, club] of [[homeMgr, tie.home_club], [awayMgr, tie.away_club]] as [string | null, string][]) {
        if (!mgr) continue;
        store.clear();
        // the competition has its own saved eleven and tactic; the league copy stands in when
        // he has not set one, so a tie is never played with nobody's plan
        seedCafPrefs(store, byManager.get(mgr) ?? new Map(), mgr, club);
        try {
          // A ban belongs to the manager whose player was sent off, not to whoever triggers the round:
  // read every member's card log before the match is simulated, and refuse to play without it.
  if (!(await loadRoomDiscipline(admin, roomId))) {
    return reply(500, { error: "Could not read the room's card log, so the round was not played." });
  }
  // injuries lifted by hand (supabase/064_availability_clears.sql): the same register the page reads.
  // A register that cannot be read leaves the injury standing rather than clearing everyone.
  setPlayerClears((await loadPlayerClears(admin, roomId)) ?? []);

  const sim = await loadSim(admin, { userId: mgr, clubId: club, roomId, season, matchday: null, leagueId, readOnly: true });
          options = { ...options, ...simOptions(tie.home_club, tie.away_club, sim) };
        } catch {
          /* the computer's eleven stands in for this side */
        }
      }
      // A tie borrows the league's injuries and bans, the way a cup tie does, and the league of a
      // room is keyed by the room: a man out for his league is out of this too, and back in when he
      // is available. The competition opens once the league season is over, so the day the round
      // sits after is the league's last one.
      const result = simulateContMatch(roomId, season, compId, roundNo, tie.home_club, tie.away_club, {
        ...(options as object),
        absenceKey: roomId,
        absenceMatchday: absenceDay,
      } as never);
      // one authoritative write: the row must still be scheduled
      const upd = await admin.from("caf_ties").update({
        status: "completed",
        home_score: result.home_score,
        away_score: result.away_score,
        pens_home: result.pens_home ?? null,
        pens_away: result.pens_away ?? null,
        winner: result.winner,
        events: result.events ?? null,
        played_at: new Date().toISOString(),
      }).eq("id", tie.id).eq("status", "scheduled").select("id");
      if (!upd.error && (upd.data ?? []).length) {
        scores.push({ id: tie.id, hs: result.home_score, as: result.away_score });
        results[tie.id] = result;
      }
    }
    // keep the bracket moving: the next round exists only once this one is finished
    const { data: afterPlay } = await admin.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("round_no").order("slot");
    const rowsNow = afterPlay ?? [];
    // a group match can end level, and the group table is built to carry the draw, so a
    // group round is done once every tie in it is completed, winner or not. A knockout
    // tie is always decided (a shoot-out settles a level one), so those still need a winner.
    // the cup lands in the cabinet of whoever manages the club that won it. The server
    // writes it because nobody has write access to these tables, which is also what
    // stops a manager awarding himself a trophy.
    const awardTrophy = async (winnerClub: string) => {
      const owners = (members ?? []).filter((m) => m.club_id === winnerClub);
      if (!owners.length) return;
      await admin.from("trophies").upsert(owners.map((m) => ({ user_id: m.user_id, kind: "continental_cup", season, club_id: winnerClub, league_id: compId })), { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true });
    };

    const roundDone = (no: number) => {
      const list = rowsNow.filter((t) => t.round_no === no);
      return list.length > 0 && list.every((t) => t.status === "completed" && (isGroupRound(no) || !!t.winner));
    };

    if (compId === "egypt-super-cup") {
      if (roundDone(0) && !rowsNow.some((t) => t.round_no === 1)) {
        const semis = rowsNow.filter((t) => t.round_no === 0).sort((a, b) => a.slot - b.slot);
        await admin.from("caf_ties").upsert([{ room_id: roomId, comp_id: compId, season, round_no: 1, slot: 0, home_club: semis[0].winner, away_club: semis[1].winner, kickoff_at: roundDate(1), status: "scheduled" }], { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
      }
      // the two beaten semi-finalists play the third-place match
      if (roundDone(0) && !rowsNow.some((t) => t.round_no === 2)) {
        const semis = rowsNow.filter((t) => t.round_no === 0).sort((a, b) => a.slot - b.slot);
        const beaten = semis.map((m) => (m.winner === m.home_club ? m.away_club : m.home_club));
        if (beaten.length === 2 && beaten.every(Boolean)) {
          await admin.from("caf_ties").upsert([{ room_id: roomId, comp_id: compId, season, round_no: 2, slot: 0, home_club: beaten[0], away_club: beaten[1], kickoff_at: roundDate(2), status: "scheduled" }], { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
        }
      }
      const final = rowsNow.find((t) => t.round_no === 1 && t.status === "completed");
      if (final?.winner) {
        await admin.from("caf_competitions").update({ status: "done", winner_club: final.winner, finished_at: new Date().toISOString() }).eq("id", comp.id);
        await awardTrophy(final.winner);
      }
    } else if (compId === "caf-super-cup") {
      const only = rowsNow.find((t) => t.round_no === 0);
      if (only?.status === "completed" && only.winner) {
        await admin.from("caf_competitions").update({ status: "done", winner_club: only.winner, finished_at: new Date().toISOString() }).eq("id", comp.id);
        await awardTrophy(only.winner);
      }
    } else {
      const groups = drawGroups(roomId, season, compId, field.filter((e) => e.source === "league").map((e) => e.club_id));
      const writeRound = async (no: number) => {
        const pairs = knockoutPairs(no, rowsNow as never, groups);
        if (!pairs) return;
        await admin.from("caf_ties").upsert(pairs.map(([home, away], slot) => ({ room_id: roomId, comp_id: compId, season, round_no: no, slot, home_club: home, away_club: away, kickoff_at: roundDate(no), status: "scheduled" })), { onConflict: "room_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
      };
      // several managers share the room and need not play the matchdays in order, so the
      // knockout opens as soon as the six group rounds are all in, whichever round this call
      // played. The round_no check and the unique key keep each round's ties written once.
      const groupOver = [0, 1, 2, 3, 4, 5].every(roundDone);
      if (groupOver && !rowsNow.some((t) => t.round_no === 6)) await writeRound(6);
      // then each knockout round opens the next, and only once this one is decided
      if (roundNo >= 6 && roundDone(roundNo)) {
        const nextNo = roundNo + 1;
        if (nextNo <= CONT_ROUNDS.length - 1 && !rowsNow.some((t) => t.round_no === nextNo)) await writeRound(nextNo);
      }
      if (roundDone(CONT_ROUNDS.length - 1)) {
        const final = rowsNow.find((t) => t.round_no === CONT_ROUNDS.length - 1);
        if (final?.winner) {
          await admin.from("caf_competitions").update({ status: "done", winner_club: final.winner, finished_at: new Date().toISOString() }).eq("id", comp.id);
          await awardTrophy(final.winner);
        }
      }
    }

    return reply(200, { scores, results, playedAt: new Date().toISOString() });
  });
}

Deno.serve((req) => (req.method === "OPTIONS" ? new Response("ok", { headers: cors }) : handle(req).catch((e) => reply(500, { error: String(e?.message ?? e) }))));
