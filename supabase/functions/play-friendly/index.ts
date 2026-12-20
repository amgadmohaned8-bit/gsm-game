// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function "play-friendly": plays a friendly on the SERVER (venue, shine and score are decided here) and saves it.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { simulateFixture } from "../_shared/src/lib/football/matchSim.ts";
import { FRIENDLIES_PER_ROUND } from "../_shared/src/lib/football/friendlies.ts";
import { currentLineup, loadSim, strengthBonus } from "../_shared/src/lib/football/strength.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { mergeSavedPrefs, type PrefRow } from "../_shared/src/lib/football/prefsMerge.ts";
import { aiStyle, matchup, readTactic } from "../_shared/src/lib/football/tactics.ts";
import { sessionGain } from "../_shared/src/lib/football/development.ts";
import { squadOf } from "../_shared/src/lib/football/squads.ts";
import { clubsOfLeague } from "../_shared/src/lib/football/leagueClubs.ts";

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
  const season = String(body.season ?? "");
  const opponent = String(body.opponent ?? "");
  const slot = Number(body.slot);
  if (!season || !opponent || !Number.isInteger(slot) || slot < 1) return reply(400, { error: "Bad request." });

  const { data: contract } = await asUser.from("manager_contracts").select("selected_club, selected_league, room_id").eq("user_id", user.id).maybeSingle();
  if (!contract?.selected_club) return reply(403, { error: "No club." });
  const myClub = contract.selected_club as string;
  const leagueId = contract.selected_league || "premier-league";
  if (opponent === myClub) return reply(400, { error: "Pick another club." });

  // the opponent is a club of this league, and the round is the one open now
  const { data: rows } = await admin.from("league_matches").select("home_club, away_club, matchday, status").eq("user_id", user.id).eq("league_id", leagueId).eq("season", season);
  const list = (rows ?? []) as { home_club: string; away_club: string; matchday: number; status: string }[];
  const known = new Set([...list.flatMap((m) => [m.home_club, m.away_club]), ...clubsOfLeague(leagueId).map((c) => c.id)]);
  if (!known.has(opponent)) return reply(400, { error: "That club is not in your league." });
  const open = list.filter((m) => m.status === "scheduled").map((m) => m.matchday);
  const openSlot = open.length ? Math.min(...open) : list.length === 0 ? 1 : null;
  if (openSlot === null || openSlot !== slot) return reply(409, { error: "This round is not open for friendlies." });

  const { data: played } = await admin.from("friendlies").select("home_club, away_club").eq("user_id", user.id).eq("season", season).eq("after_matchday", slot).eq("league_id", leagueId);
  const done = (played ?? []) as { home_club: string; away_club: string }[];
  if (done.length >= FRIENDLIES_PER_ROUND) return reply(409, { error: "No more friendlies this round." });
  if (done.some((f) => f.home_club === opponent || f.away_club === opponent)) return reply(409, { error: "You already played this club this round." });

  store.clear();
  const { data: prefs, error: prefsError } = await asUser.from("manager_prefs").select("k, v, ts").eq("user_id", user.id);
  if (prefsError) return reply(500, { error: "Could not load your saved lineup and tactics." });
  for (const r of prefs ?? []) store.set(r.k, r.v);
  // the newer copy of the lineup and the tactic plays, whichever side it is on
  const own = (k: string) => k.startsWith(`gsm-lineup:${user.id}:`) || k.startsWith(`gsm-tactic:${user.id}:`);
  const merged = mergeSavedPrefs((prefs ?? []) as PrefRow[], (body.prefs ?? {}) as Record<string, unknown>, own);
  for (const [k, v] of merged.entries) store.set(k, v);

  // The copy that actually played is the copy every other screen reads, stamped with its own time.
  if (merged.writeBack.length) {
    await asUser
      .from("manager_prefs")
      .upsert(merged.writeBack.map((r) => ({ user_id: user.id, k: r.k, v: r.v, ts: r.ts })), { onConflict: "user_id,k" });
  }
  // A ban belongs to the manager whose player was sent off, not to whoever triggers the match:
  // read every member's card log before the match is simulated, and refuse to play without it.
  if (!(await loadRoomDiscipline(admin, contract.room_id ?? null))) {
    return reply(500, { error: "Could not read the room's card log, so the match was not played." });
  }
  // injuries lifted by hand (supabase/064_availability_clears.sql): the same register the page reads.
  // A register that cannot be read leaves the injury standing rather than clearing everyone.
  setPlayerClears((await loadPlayerClears(admin, contract.room_id ?? user.id)) ?? []);

  const sim = await loadSim(asUser, { userId: user.id, clubId: myClub, roomId: null, season, matchday: slot, leagueId, friendly: true });

  // a friend's club plays as the friend set it up: his squad (with his sales), his lineup and his tactic
  let oppBonus = sim.bonus[opponent] ?? 0;
  let oppStyle = aiStyle(opponent);
  let friendStyle = false;
  let oppXi: { formation: string; ids: string[] } | undefined;
  const oppUser = typeof body.opp_user === "string" ? body.opp_user : "";
  if (oppUser) {
    const { data: mine } = await admin.from("manager_contracts").select("room_id").eq("user_id", user.id).maybeSingle();
    const { data: mem } = mine?.room_id ? await admin.from("room_members").select("club_id").eq("room_id", mine.room_id).eq("user_id", oppUser).maybeSingle() : { data: null };
    if (mem?.club_id === opponent) {
      const { data: fp } = await admin.from("manager_prefs").select("k, v").eq("user_id", oppUser);
      for (const r of fp ?? []) store.set(r.k, r.v);
      try {
        const fsim = await loadSim(admin, { userId: oppUser, clubId: opponent, roomId: null, season, matchday: slot, leagueId, friendly: true });
        if (fsim.squads?.[opponent]) sim.squads = { ...(sim.squads ?? {}), [opponent]: fsim.squads[opponent] };
        oppBonus = fsim.bonus[opponent] ?? oppBonus;
        oppXi = fsim.xi;
        const st = readTactic(oppUser, opponent)?.style;
        if (st) { oppStyle = st; friendStyle = true; }
      } catch { /* the friend's club plays at its normal strength */ }
    }
  }
  const myStyle = sim.style;
  const home = Math.random() < 0.5; // only the venue is random
  const shine = 4 + Math.floor(Math.random() * 4);
  const homeClub = home ? myClub : opponent;
  const awayClub = home ? opponent : myClub;
  const count = done.length;
  const result = simulateFixture({
    leagueKey: `friendly|${user.id}`,
    season,
    matchday: 100 + slot + count * 1000,
    homeClub,
    awayClub,
    homeBonus: (homeClub === myClub ? (sim.bonus[myClub] ?? 0) + shine + (myStyle ? matchup(myStyle, oppStyle) : 0) : oppBonus + (friendStyle && myStyle ? matchup(oppStyle, myStyle) : 0)),
    awayBonus: (awayClub === myClub ? (sim.bonus[myClub] ?? 0) + shine + (myStyle ? matchup(myStyle, oppStyle) : 0) : oppBonus + (friendStyle && myStyle ? matchup(oppStyle, myStyle) : 0)),
    ...(myStyle ? { homeStyle: homeClub === myClub ? myStyle : oppStyle, awayStyle: awayClub === myClub ? myStyle : oppStyle } : {}),
    ...(sim.penalty ? (homeClub === myClub ? { homePen: sim.penalty } : { awayPen: sim.penalty }) : {}),
    // the free-kick and corner takers, the same two the league and the cup pass to the engine
    ...(sim.freeKick ? (homeClub === myClub ? { homeFK: sim.freeKick } : { awayFK: sim.freeKick }) : {}),
    ...(sim.corner ? (homeClub === myClub ? { homeCO: sim.corner } : { awayCO: sim.corner }) : {}),
    ...(sim.xi ? (homeClub === myClub ? { homeXi: sim.xi } : { awayXi: sim.xi }) : {}),
    ...(oppXi ? (homeClub === myClub ? { awayXi: oppXi } : { homeXi: oppXi }) : {}),
    squads: sim.squads,
  });

  const oppManager = typeof body.opp_manager === "string" ? body.opp_manager.slice(0, 40) : null;
  const row = {
    user_id: user.id, season, after_matchday: slot, home_club: homeClub, away_club: awayClub,
    home_score: result.home_score, away_score: result.away_score, income: 0, league_id: leagueId, opp_manager: oppManager,
  };
  let { error: ins } = await admin.from("friendlies").insert({ ...row, events: result.events });
  // supabase/042_friendly_events.sql may not be run yet: the friendly still counts
  if (ins) ({ error: ins } = await admin.from("friendlies").insert(row));
  if (ins) return reply(500, { error: "Could not save the friendly." });

  return reply(200, { home: homeClub, away: awayClub, result });
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return alone(() => handle(req)).catch((e) => {
    console.error("play-friendly failed:", e);
    return reply(500, { error: "The server could not play this friendly." });
  });
});
