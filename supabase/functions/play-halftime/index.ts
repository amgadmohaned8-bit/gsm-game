// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function "play-halftime": changes the second half of a match just played (style only), once per match, and saves the new score.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { replayFixture } from "../_shared/src/lib/football/matchday.ts";
import { reviseSecondHalf } from "../_shared/src/lib/football/halftime.ts";
import { currentLineup, loadSim } from "../_shared/src/lib/football/strength.ts";
import { availableSquad } from "../_shared/src/lib/football/availability.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { mergeSavedPrefs, type PrefRow } from "../_shared/src/lib/football/prefsMerge.ts";
import { squadOf } from "../_shared/src/lib/football/squads.ts";
import { allClubs } from "../_shared/src/lib/football/leagueClubs.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

// the engine reads the lineup and the tactic from "localStorage": on the server it is a private, per-request copy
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

// one request at a time, so two managers never share that copy
let queue: Promise<unknown> = Promise.resolve();
const alone = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

async function handle(req: Request): Promise<Response> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: u } = await asUser.auth.getUser();
  const user = u?.user;
  if (!user) return reply(401, { error: "Sign in first." });

  const body = await req.json().catch(() => ({}));
  const matchId = String(body.match_id ?? "");
  const style = ["attack", "balanced", "defend"].includes(body.style) ? body.style : "balanced";
  if (!matchId) return reply(400, { error: "Bad request." });

  const { data: contract } = await asUser.from("manager_contracts").select("selected_club, selected_league, room_id").eq("user_id", user.id).maybeSingle();
  if (!contract?.selected_club) return reply(403, { error: "No club." });
  const myClub = contract.selected_club as string;

  const { data: match } = await admin.from("league_matches").select("*").eq("id", matchId).eq("user_id", user.id).maybeSingle();
  if (!match || (match.home_club !== myClub && match.away_club !== myClub)) return reply(404, { error: "No such match." });
  if (match.status !== "completed" || !match.played_at) return reply(409, { error: "The match is not played yet." });
  if (Date.now() - new Date(match.played_at).getTime() > 25 * 60 * 1000) return reply(409, { error: "Too late for half-time changes." });

  store.clear();
  const { data: prefs } = await asUser.from("manager_prefs").select("k, v, ts").eq("user_id", user.id);
  for (const r of prefs ?? []) store.set(r.k, r.v);
  const own = (k: string) => k.startsWith(`gsm-lineup:${user.id}:`) || k.startsWith(`gsm-tactic:${user.id}:`);
  // the newer copy of the lineup and the tactic is the one the half is revised against
  const merged = mergeSavedPrefs((prefs ?? []) as PrefRow[], (body.prefs ?? {}) as Record<string, unknown>, own);
  for (const [k, v] of merged.entries) store.set(k, v);
  if (merged.writeBack.length) {
    await asUser
      .from("manager_prefs")
      .upsert(merged.writeBack.map((r) => ({ user_id: user.id, k: r.k, v: r.v, ts: r.ts })), { onConflict: "user_id,k" });
  }

  // A ban belongs to the manager whose player was sent off, not to whoever triggers the match:
  // read every member's card log before anything asks who can play, and refuse rather than
  // revise a half with a banned player on the pitch.
  if (!(await loadRoomDiscipline(admin, contract.room_id ?? null))) {
    return reply(500, { error: "Could not read the room's card log, so the half-time changes were not made." });
  }
  // injuries lifted by hand (supabase/064_availability_clears.sql): the same register the page reads.
  // A register that cannot be read leaves the injury standing rather than clearing everyone.
  setPlayerClears((await loadPlayerClears(admin, contract.room_id ?? user.id)) ?? []);

  const leagueKey = contract.room_id ?? user.id;
  const sim = await loadSim(asUser, { userId: user.id, clubId: myClub, roomId: contract.room_id ?? null, season: match.season, matchday: match.matchday, leagueId: contract.selected_league });
  const squad = sim.squads?.[myClub] ?? squadOf(myClub);
  const day = { key: leagueKey, season: match.season, matchday: match.matchday };
  const eleven = currentLineup(user.id, myClub, squad, day).starters;
  // one set of changes per match, kept by the server
  const { error: used } = await admin.from("halftime_used").insert({ user_id: user.id, match_id: matchId });
  if (used) return reply(409, { error: used.code === "23505" ? "The half-time changes were already made." : "Could not save the changes." });

  const home = match.home_club === myClub;
  const opp = home ? match.away_club : match.home_club;
  // Use the original played events (including automatic subs), not a new XI from the request.
  const events = match.events?.length ? match.events : replayFixture(match, leagueKey, sim).events;
  const nameOf = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;
  const revised = reviseSecondHalf({
    events,
    myIsHome: home,
    style,
    seed: `${leagueKey}|${match.season}|${match.matchday}|${match.home_club}|${match.away_club}|ht|${eleven.map((p) => p.id).join(",")}|${style}`,
    myClub,
    myEleven: eleven,
    mySquad: squad,
    // the opponent's real squad for this career, not the club's default roster: that one still
    // lists players who have since been sold
    theirSquad: availableSquad(sim.squads?.[opp] ?? squadOf(opp), day.key, day.season, day.matchday),
    clubName: { mine: nameOf(myClub), theirs: nameOf(opp) },
  });

  const { error: up } = await admin.from("league_matches").update({ home_score: revised.home_score, away_score: revised.away_score, events: revised.events }).eq("id", matchId);
  if (up) return reply(500, { error: "Could not save the result." });
  if (contract.room_id) {
    /* The room's copy keeps the revised events with the revised score. It used to take the score
       alone, so the room's log still described the match as it stood before the half-time changes:
       at matchday 23 of room GFY4XV the room's row read 1-3 with a log of 1-2, and every screen that
       reads the room's copy lost a goal that was really scored. The events column comes with
       supabase/040_match_events.sql: a room that has not run it still takes the score. */
    const roomWrite = (withEvents: boolean) =>
      admin
        .from("room_results")
        .update({ home_score: revised.home_score, away_score: revised.away_score, ...(withEvents ? { events: revised.events } : {}) })
        .eq("room_id", contract.room_id).eq("season", match.season).eq("matchday", match.matchday).eq("home_club", match.home_club).eq("away_club", match.away_club);
    const roomFirst = await roomWrite(true);
    const roomErr = roomFirst.error ? (await roomWrite(false)).error : null;
    if (roomErr) console.error("play-halftime: could not update the room's result:", roomErr.message);
    /* Every manager in the room keeps his own copy of the fixture and builds his table from it, so
       revising only the caller's row left the opponent on the old score for the rest of the season:
       two managers, one match, two different tables. The same fixture is now written to every
       member's copy - the ones already played, since an unplayed copy takes the room's result when
       it is played. */
    const { data: seats } = await admin.from("room_members").select("user_id").eq("room_id", contract.room_id);
    const others = ((seats ?? []) as { user_id: string }[]).map((seat) => String(seat.user_id)).filter((id) => id !== user.id);
    if (others.length) {
      const { error: theirs } = await admin
        .from("league_matches")
        .update({ home_score: revised.home_score, away_score: revised.away_score, events: revised.events })
        .in("user_id", others)
        .eq("season", match.season)
        .eq("matchday", match.matchday)
        .eq("home_club", match.home_club)
        .eq("away_club", match.away_club)
        .eq("status", "completed");
      // the caller's own half still stands; the room's copies are reported rather than hidden
      if (theirs) console.error("play-halftime: could not update the room's copies:", theirs.message);
    }
  }
  return reply(200, revised);
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return alone(() => handle(req)).catch((e) => {
    console.error("play-halftime failed:", e);
    return reply(500, { error: "The server could not make these half-time changes." });
  });
});
