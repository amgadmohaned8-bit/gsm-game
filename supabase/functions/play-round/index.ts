// @ts-nocheck
// Supabase Edge Function: plays a round of the league cup, the European cups or the CAF cups on the SERVER.
// Before deploying run: node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { playCupRound, fetchCup, type CupPin } from "../_shared/src/lib/football/cup.ts";
import { playEuroRound, fetchEuro } from "../_shared/src/lib/football/europe.ts";
import { playContRound, fetchCont } from "../_shared/src/lib/football/continental.ts";
import { leagueRounds } from "../_shared/src/lib/football/leagueGate.ts";
import { baseSim, clubPlan, isStandaloneComp, loadSim, strengthBonus, type ClubPlan } from "../_shared/src/lib/football/strength.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { mergeSavedPrefs, type PrefRow } from "../_shared/src/lib/football/prefsMerge.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });

// The engine reads lineup/tactic data from localStorage. On the server this is
// a private, per-request copy populated from manager_prefs and validated prefs.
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

// Serialize requests so two invocations do not share the in-memory localStorage.
let queue: Promise<unknown> = Promise.resolve();
const alone = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

async function handle(req: Request): Promise<Response> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const asUser = createClient(
    url,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: auth } } },
  );
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: u, error: authError } = await asUser.auth.getUser();
  const user = u?.user;
  if (authError || !user) return reply(401, { error: "Sign in first." });

  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind ?? "");
  const season = String(body.season ?? "");
  const roundNo = Number(body.round_no);
  const compId = String(body.comp_id ?? "");

  if (
    !["cup", "euro", "cont"].includes(kind) ||
    !season ||
    !Number.isInteger(roundNo) ||
    (kind === "cup"
      ? roundNo < 0 || roundNo > 4
      : kind === "cont" && (compId === "caf-super-cup" || compId === "egypt-super-cup")
        ? roundNo < 0
        : roundNo < 1)
  ) {
    return reply(400, { error: "Bad request." });
  }

  const { data: contract, error: contractError } = await asUser
    .from("manager_contracts")
    .select("selected_club, selected_league, room_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (contractError) return reply(500, { error: "Could not load your manager contract." });

  // The standalone Super Cup is one match between two picked clubs, so the club
  // it is played for comes from that competition's own setup when there is no
  // league career yet.
  let myClub = contract?.selected_club ? String(contract.selected_club) : "";
  const leagueId = String(contract?.selected_league ?? "premier-league");
  if (kind === "cont" && compId === "caf-super-cup") {
    const { data: superSetup } = await admin
      .from("continental_seasons")
      .select("club_id")
      .eq("user_id", user.id)
      .eq("comp_id", compId)
      .order("season", { ascending: false })
      .limit(1)
      .maybeSingle();
    // the club this competition is played for is the one picked on its own screen, not the career club
    if (superSetup?.club_id) myClub = String(superSetup.club_id);
  }
  if (!myClub) return reply(403, { error: "No club." });

  const rows: any[] =
    kind === "cup"
      ? await fetchCup(admin, user.id, season, leagueId)
      : kind === "euro"
        ? await fetchEuro(admin, user.id, compId, season)
        : await fetchCont(admin, user.id, compId, season);

  /* The domestic cup is always a competition of its own; a continental cup is one when it was
     opened on its own rather than run inside a career. */
  let standaloneComp = isStandaloneComp(kind);

  // A continental tie opens only once the domestic league season is over:
  // until the last matchday there is no final table to qualify from. A
  // standalone continental career has no league to finish, so it stays open.
  if (kind === "euro" || kind === "cont") {
    const table = kind === "euro" ? "euro_seasons" : "continental_seasons";
    const { data: setup } = await admin
      .from(table)
      .select("source, season")
      .eq("user_id", user.id)
      .eq("comp_id", compId)
      .order("season", { ascending: false })
      .limit(1)
      .maybeSingle();
    // a competition opened on its own is played with the clubs as they ship
    standaloneComp = isStandaloneComp(kind, setup?.source);
    if (setup?.source !== "standalone") {
      const { count } = await admin
        .from("league_matches")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("league_id", leagueId)
        .eq("season", String(setup?.season ?? season))
        .eq("status", "completed")
        .or(`home_club.eq.${myClub},away_club.eq.${myClub}`);
      if ((count ?? 0) < leagueRounds(leagueId)) {
        return reply(409, { error: "Your league season has to finish before this round opens." });
      }
    }
  }

  const round = rows.filter((m) => m.round_no === roundNo);
  if (!round.length) return reply(404, { error: "No such round." });

  // A dictated result for a one-off replay. Only cup ties can be pinned, only the tie ids
  // in this round are read, and the table has no policy for players: a client cannot write
  // one or see one. No row, no pin.
  let pins: Map<string, CupPin> | undefined;
  if (kind === "cup") {
    const ids = round.filter((m) => m.status === "scheduled").map((m) => String(m.id));
    if (ids.length) {
      const { data: pinRows } = await admin
        .from("cup_result_pins")
        .select("match_id, home_score, away_score, pens_home, pens_away, winner")
        .in("match_id", ids);
      if (pinRows && pinRows.length) {
        pins = new Map(
          pinRows.map((r) => [
            String(r.match_id),
            { home: Number(r.home_score), away: Number(r.away_score), pens_home: r.pens_home === null ? null : Number(r.pens_home), pens_away: r.pens_away === null ? null : Number(r.pens_away), winner: String(r.winner) },
          ]),
        );
      }
    }
  }

  const mine = round.find((m) => m.home_club === myClub || m.away_club === myClub) ?? null;
  // Cup rounds must also advance when the manager's club did not enter that round.
  if (!mine && kind !== "cup") {
    return reply(403, { error: "Your club does not play this round." });
  }

  const answer = (list: any[], playedAt: string | null, already = false, results: Record<string, unknown> = {}) =>
    reply(200, {
      scores: list.map((m) => ({ id: m.id, hs: m.home_score, as: m.away_score })),
      playedAt,
      already,
      results,
    });

  if (!round.some((m) => m.status === "scheduled")) {
    return answer(round, mine?.played_at ?? round[0]?.played_at ?? null, true);
  }

  // A cup round is played as one server-side batch. Do not let it skip an
  // unfinished earlier round. Round 0 is the qualifying round.
  if (kind === "cup" && roundNo > 0) {
    const previous = rows.filter((m) => m.round_no === roundNo - 1);
    if (!previous.length || previous.some((m) => m.status !== "completed")) {
      return reply(409, { error: "Play the earlier cup round first." });
    }
  } else if (kind !== "cup") {
    if (
      rows.some(
        (m) =>
          m.round_no < roundNo &&
          m.status === "scheduled" &&
          (m.home_club === myClub || m.away_club === myClub),
      )
    ) {
      return reply(409, { error: "Play the earlier round first." });
    }
  }

  // All ties in a round share a kickoff, but use a scheduled tie as fallback
  // when the manager is not involved in this cup round.
  const kickoffMatch =
    round.find((m) => m.status === "scheduled") ?? mine ?? round[0];

  if (
    kickoffMatch?.kickoff_at &&
    new Date(kickoffMatch.kickoff_at).getTime() > Date.now()
  ) {
    return reply(425, { error: "The match has not kicked off yet." });
  }

  store.clear();
  const { data: prefs, error: prefsError } = await asUser
    .from("manager_prefs")
    .select("k, v, ts")
    .eq("user_id", user.id);
  if (prefsError) return reply(500, { error: "Could not load your saved tactics." });

  for (const r of prefs ?? []) store.set(r.k, r.v);

  const own = (k: string) =>
    k.startsWith(`gsm-lineup:${user.id}:`) ||
    k.startsWith(`gsm-tactic:${user.id}:`);

  // the newer copy plays, whichever side it is on
  const merged = mergeSavedPrefs((prefs ?? []) as PrefRow[], (body.prefs ?? {}) as Record<string, unknown>, own);
  for (const [k, v] of merged.entries) store.set(k, v);
  {

  // The copy that actually played is the copy every other screen reads, stamped with its own time.
  if (merged.writeBack.length) {
    await asUser
      .from("manager_prefs")
      .upsert(merged.writeBack.map((r) => ({ user_id: user.id, k: r.k, v: r.v, ts: r.ts })), { onConflict: "user_id,k" });
  }
  }

  /* Every manager in this room plays his own eleven and his own tactic in a tie too, not a
     computer's idea of his club. Their saved copies go into the same per-request store under
     their own keys, which is where the engine looks for a manager's lineup, tactic and jobs. */
  let roomMates: { user_id: string; club_id: string }[] = [];
  if (contract.room_id) {
    try {
      const { data: members } = await admin
        .from("room_members")
        .select("user_id, club_id")
        .eq("room_id", contract.room_id);
      roomMates = ((members ?? []) as { user_id: string; club_id: string }[]).filter((m) => m.user_id !== user.id && m.club_id);
      const ids = roomMates.map((m) => m.user_id);
      if (ids.length) {
        const { data: theirPrefs } = await admin.from("manager_prefs").select("user_id, k, v").in("user_id", ids);
        for (const r of (theirPrefs ?? []) as { user_id: string; k: string; v: string }[]) {
          if (r.k.includes(`:${r.user_id}:`)) store.set(r.k, r.v);
        }
      }
    } catch (e) {
      console.error("room plans could not be read:", e);
    }
  }

  // A ban belongs to the manager whose player was sent off, not to whoever triggers the round:
  // read every member's card log before the match is simulated, and refuse to play without it.
  if (!(await loadRoomDiscipline(admin, contract.room_id ?? null))) {
    return reply(500, { error: "Could not read the room's card log, so the round was not played." });
  }
  // injuries lifted by hand (supabase/064_availability_clears.sql): the same register the page reads.
  // A register that cannot be read leaves the injury standing rather than clearing everyone.
  setPlayerClears((await loadPlayerClears(admin, contract.room_id ?? user.id)) ?? []);

  // a competition of its own plays the club as it ships; a room's plays his built team
  const sim = standaloneComp
    ? baseSim(rows, myClub)
    : await loadSim(asUser, {
        userId: user.id,
        clubId: myClub,
        roomId: kind === "cup" ? contract.room_id ?? null : null,
        season,
        matchday: null,
        leagueId,
      });
  /* what each of those managers would actually field, built the same way his own side is built */
  if (roomMates.length && !standaloneComp) {
    const plans: Record<string, ClubPlan> = {};
    const day = { key: contract.room_id ?? user.id, season, matchday: leagueRounds(leagueId) };
    for (const m of roomMates) {
      const squad = sim.squads?.[m.club_id] ?? [];
      if (!squad.length) continue;
      plans[m.club_id] = clubPlan(m.user_id, m.club_id, squad, day);
      // his points come from the plan he has saved now, not from his last visit
      sim.bonus[m.club_id] = strengthBonus(m.user_id, m.club_id, squad, day);
    }
    sim.plans = plans;
  }

  // A tie outside the league borrows the league's injuries and bans, the way the cup always has:
  // a man out for his league is out of these too, and back in when he is available. These
  // competitions open only once the league season is over, so the day the round sits after is the
  // league's last one, and the list is keyed the way the league keys it (the room when there is one).
  const tieAbsence = { key: contract.room_id ?? user.id, matchday: leagueRounds(leagueId) };

  const played =
    kind === "cup"
      ? await playCupRound(admin, rows, roundNo, myClub, contract.room_id ?? user.id, sim, undefined, pins)
      : kind === "euro"
        ? await playEuroRound(admin, rows, roundNo, myClub, user.id, sim, undefined, tieAbsence)
        : await playContRound(admin, rows, roundNo, myClub, user.id, sim, undefined, tieAbsence);

  const entries = [...(played.mine ? [played.mine] : []), ...played.others];
  const playedMatches = entries.map((e) => e.match);

  return answer(
    playedMatches,
    playedMatches[0]?.played_at ?? new Date().toISOString(),
    false,
    played.mine ? { [played.mine.match.id]: played.mine.result } : {},
  );
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return alone(() => handle(req)).catch((e) => {
    console.error("play-round failed:", e);
    return reply(500, { error: "The server could not play this round." });
  });
});
