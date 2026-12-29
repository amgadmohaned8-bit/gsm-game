// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function "play-friendly": plays a friendly on the SERVER (venue, shine and score are decided here) and saves it.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { simulateFixture } from "../_shared/src/lib/football/matchSim.ts";
import { FRIENDLIES_PER_ROUND, friendlyDay, friendlyRound, openLeagueSlot } from "../_shared/src/lib/football/friendlies.ts";
import { currentLineup, loadSim, savedExtras, strengthBonus } from "../_shared/src/lib/football/strength.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { mergeSavedPrefs, type PrefRow } from "../_shared/src/lib/football/prefsMerge.ts";
import { aiStyle, cardShape, matchup, readTactic } from "../_shared/src/lib/football/tactics.ts";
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
  if (!season || !opponent) return reply(400, { error: "Bad request." });

  const { data: contract } = await asUser.from("manager_contracts").select("selected_club, selected_league, room_id").eq("user_id", user.id).maybeSingle();
  if (!contract?.selected_club) return reply(403, { error: "No club." });
  const myClub = contract.selected_club as string;
  const leagueId = contract.selected_league || "premier-league";
  if (opponent === myClub) return reply(400, { error: "Pick another club." });

  // the opponent is a club of this league, and the round is the one open now
  const { data: rows } = await admin.from("league_matches").select("home_club, away_club, matchday, status, kickoff_at").eq("user_id", user.id).eq("league_id", leagueId).eq("season", season);
  const list = (rows ?? []) as { home_club: string; away_club: string; matchday: number; status: string; kickoff_at?: string | null }[];
  const known = new Set([...list.flatMap((m) => [m.home_club, m.away_club]), ...clubsOfLeague(leagueId).map((c) => c.id)]);
  if (!known.has(opponent)) return reply(400, { error: "That club is not in your league." });

  /* The round a friendly counts against has to be the round his own screens call "next", or the two
     disagree and every friendly he asks for is refused. The screens read the league through
     `readResults` (lib/football/results.ts): the room's shared score is laid over the manager's own
     row, so a matchday the room has already played is behind him even while his own row still says
     scheduled - which is the state of a manager who has not opened the game for a day. The server
     counted those days as still to come, so the page said "before matchday 25" and this function
     said 23, and the friendly was refused as "not open" (Ghazl El Mahalla and Al Ahly, Dec 21).
     Read the room's results here too, and count the same round the page counts. */
  const { data: shared } = contract.room_id
    ? await admin.from("room_results").select("matchday, home_club, away_club, home_score, away_score").eq("room_id", contract.room_id).eq("season", season)
    : { data: null };
  const playedByRoom = new Set(
    ((shared ?? []) as { matchday: number; home_club: string; away_club: string; home_score: number | null; away_score: number | null }[])
      .filter((r) => r.home_score !== null && r.away_score !== null)
      .map((r) => `${r.matchday}|${r.home_club}|${r.away_club}`)
  );
  if (playedByRoom.size) {
    for (const m of list) if (m.status === "scheduled" && playedByRoom.has(`${m.matchday}|${m.home_club}|${m.away_club}`)) m.status = "completed";
  }
  // his own club's matches only: another club's unplayed fixture must not hold his round
  const leagueSlot = openLeagueSlot(list.filter((m) => m.home_club === myClub || m.away_club === myClub), Date.now());

  /* The five friendlies belong to the next match he plays. A cup tie that comes before the next
     league match is that match, and it counts in a band of its own (100 + the round, the band the
     analyst's report uses), so the five played before the cup and the five played before the league
     round behind it are two different sets - and they can be played before the tie instead of being
     stopped until the cup is done. The count used to be read from the league calendar alone, so a
     manager could spend his five and never notice the cup tie sitting there. */
  const nextLeague = list
    .filter((m) => m.status === "scheduled" && leagueSlot !== null && m.matchday >= leagueSlot && (m.home_club === myClub || m.away_club === myClub))
    .sort((a, b) => a.matchday - b.matchday)[0];
  const leagueWhen = nextLeague?.kickoff_at ? Date.parse(nextLeague.kickoff_at) || 0 : 0;
  let cupTie: { roundNo: number; kickoff: number | null } | null = null;
  {
    // this season's cup, this league's cup: a row left scheduled in an earlier season is not
    // this round, and used to claim it for ever
    const { data: ties } = await admin
      .from("cup_matches")
      .select("round_no, kickoff_at")
      .eq("user_id", user.id)
      .eq("season", season)
      .eq("league_id", leagueId)
      .eq("status", "scheduled")
      .or(`home_club.eq.${myClub},away_club.eq.${myClub}`)
      .order("kickoff_at", { ascending: true })
      .limit(5);
    const tie = ((ties ?? []) as { round_no: number; kickoff_at?: string | null }[]).find(
      (r) => Number.isInteger(Number(r.round_no)) && Number(r.round_no) >= 0
    );
    if (tie) cupTie = { roundNo: Number(tie.round_no), kickoff: Date.parse(tie.kickoff_at ?? "") || null };
  }
  /* One rule, shared with the page (lib/football/friendlyRound.ts): the cup tie only takes the
     round when it is known to come before the next league match. */
  const openSlot = friendlyRound({ now: Date.now(), leagueSlot, nextLeagueKickoff: leagueWhen || null, cup: cupTie });
  /* The server's own count is the one that counts. A page a build behind, or one that worked the round
     out a step differently, still plays: the round it played is sent back with the result so the page
     can show it. Nothing the caller sends can move the round, so this cannot be used to play more than
     five in a round. */
  if (openSlot === null) return reply(409, { error: "The season is over. Friendlies come back with the new one." });
  const round = openSlot;

  const { data: played } = await admin.from("friendlies").select("home_club, away_club").eq("user_id", user.id).eq("season", season).eq("after_matchday", round).eq("league_id", leagueId);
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

  const sim = await loadSim(asUser, { userId: user.id, clubId: myClub, roomId: null, season, matchday: friendlyDay(round), leagueId, friendly: true });

  // a friend's club plays as the friend set it up: his squad (with his sales), his lineup and his tactic
  let oppBonus = sim.bonus[opponent] ?? 0;
  let oppStyle = aiStyle(opponent);
  let friendStyle = false;
  let oppXi: { formation: string; ids: string[] } | undefined;
  let oppCards: ReturnType<typeof cardShape> | undefined;
  let oppPen: string | undefined;
  let oppFK: string | undefined;
  let oppCO: string | undefined;
  /* who runs that club: the page sends it, and when it does not, the seat in the room answers. A
     friendly against a manager's club is played with that manager's plan either way. */
  let oppUser = typeof body.opp_user === "string" ? body.opp_user : "";
  {
    const { data: mine } = await admin.from("manager_contracts").select("room_id").eq("user_id", user.id).maybeSingle();
    if (mine?.room_id) {
      if (!oppUser) {
        const { data: seat } = await admin
          .from("room_members")
          .select("user_id")
          .eq("room_id", mine.room_id)
          .eq("club_id", opponent)
          .maybeSingle();
        if (seat?.user_id) oppUser = String(seat.user_id);
      }
      const { data: mem } = oppUser
        ? await admin.from("room_members").select("club_id").eq("room_id", mine.room_id).eq("user_id", oppUser).maybeSingle()
        : { data: null };
      if (mem?.club_id === opponent) {
        const { data: fp } = await admin.from("manager_prefs").select("k, v").eq("user_id", oppUser);
        for (const r of fp ?? []) store.set(r.k, r.v);
        try {
          const fsim = await loadSim(admin, { userId: oppUser, clubId: opponent, roomId: null, season, matchday: friendlyDay(round), leagueId, friendly: true });
          if (fsim.squads?.[opponent]) sim.squads = { ...(sim.squads ?? {}), [opponent]: fsim.squads[opponent] };
          oppBonus = fsim.bonus[opponent] ?? oppBonus;
          oppXi = fsim.xi;
          const tactic = readTactic(oppUser, opponent);
          const st = tactic?.style;
          if (st) { oppStyle = st; friendStyle = true; }
          // his card settings and his jobs, the same ones his own screens play with
          oppCards = cardShape(tactic);
          const jobs = savedExtras(oppUser, opponent);
          oppPen = jobs.penalty;
          oppFK = jobs.freeKick;
          oppCO = jobs.corner;
        } catch { /* the friend's club plays at its normal strength */ }
      }
    }
  }
  const myStyle = sim.style;
  const home = Math.random() < 0.5; // only the venue is random
  const shine = 4 + Math.floor(Math.random() * 4);
  const homeClub = home ? myClub : opponent;
  const awayClub = home ? opponent : myClub;
  const count = done.length;
  /* each side plays the style its own manager set, and the match-up is between the two of them:
     the friend's style no longer depends on the manager having saved one of his own */
  const styleOf = (club: string) => (club === myClub ? myStyle : friendStyle ? oppStyle : aiStyle(club));
  const points = (club: string) => {
    const own = (club === myClub ? (sim.bonus[myClub] ?? 0) : oppBonus) + (club === myClub ? shine : 0);
    /* Both sides carry the match-up, each from the style it really plays. A friend whose club has
       no saved tactic still plays its own style, and leaving his half of the duel out gave the
       manager's side a one-sided edge here, the same defect the league and the cup had. */
    return own + matchup(styleOf(club), styleOf(club === homeClub ? awayClub : homeClub));
  };
  const result = simulateFixture({
    leagueKey: `friendly|${user.id}`,
    season,
    matchday: 100 + round + count * 1000,
    homeClub,
    awayClub,
    homeBonus: points(homeClub),
    awayBonus: points(awayClub),
    ...(myStyle || friendStyle ? { homeStyle: styleOf(homeClub), awayStyle: styleOf(awayClub) } : {}),
    /* the friend's card settings count in his match, like the manager's own do */
    ...(friendStyle && oppCards ? (homeClub === myClub ? { awayCards: oppCards } : { homeCards: oppCards }) : {}),
    ...(sim.cards ? (homeClub === myClub ? { homeCards: sim.cards } : { awayCards: sim.cards }) : {}),
    ...(oppPen ? (homeClub === myClub ? { awayPen: oppPen } : { homePen: oppPen }) : {}),
    ...(oppFK ? (homeClub === myClub ? { awayFK: oppFK } : { homeFK: oppFK }) : {}),
    ...(oppCO ? (homeClub === myClub ? { awayCO: oppCO } : { homeCO: oppCO }) : {}),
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
    user_id: user.id, season, after_matchday: round, home_club: homeClub, away_club: awayClub,
    home_score: result.home_score, away_score: result.away_score, income: 0, league_id: leagueId, opp_manager: oppManager,
  };
  let { error: ins } = await admin.from("friendlies").insert({ ...row, events: result.events });
  // supabase/042_friendly_events.sql may not be run yet: the friendly still counts
  if (ins) ({ error: ins } = await admin.from("friendlies").insert(row));
  if (ins) return reply(500, { error: "Could not save the friendly." });

  return reply(200, { home: homeClub, away: awayClub, result, slot: round });
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return alone(() => handle(req)).catch((e) => {
    console.error("play-friendly failed:", e);
    return reply(500, { error: "The server could not play this friendly." });
  });
});
