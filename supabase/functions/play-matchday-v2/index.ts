// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: plays a league matchday on the SERVER and saves the scores.
// v2 is the same engine as "play-matchday" under a new name: the old function stays live while this one
// proves itself. The page asks this one first and asks the old one only when this one is not
// deployed at all; any other answer here - a refusal, a crash, a timeout - is the answer.
// The browser only asks; it can no longer decide a score.
// Before deploying run:  node scripts/build-edge.mjs   (copies the match engine next to this function)
// Secrets used (Supabase gives them to every function itself): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { playMatchday } from "../_shared/src/lib/football/matchday.ts";
import { clubPlan, loadSim, strengthBonus, type ClubPlan } from "../_shared/src/lib/football/strength.ts";
import { loadRoomDiscipline } from "../_shared/src/lib/football/discipline.ts";
import { loadPlayerClears, setPlayerClears } from "../_shared/src/lib/football/availabilityClears.ts";
import { mergeSavedPrefs, type PrefRow } from "../_shared/src/lib/football/prefsMerge.ts";
import { fillUnmanagedResults } from "../_shared/src/lib/football/autoResults.ts";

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
  /* A cheap call the fixtures screen makes as it opens: it answers before it touches the database,
     and its only job is to leave the isolate warm, so the round the manager starts a moment later
     does not pay the cold start of the first tap of the day. */
  const first = await req.clone().json().catch(() => ({}));
  if (first?.ping) return reply(200, { ok: true, at: Date.now() });

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: u } = await asUser.auth.getUser();
  const user = u?.user;
  if (!user) return reply(401, { error: "Sign in first." });

  const body = first as Record<string, unknown>;
  const season = String(body.season ?? "");
  const matchday = Number(body.matchday);
  if (!season || !Number.isInteger(matchday) || matchday < 1) return reply(400, { error: "Bad request." });

  /* Where the seconds go, measured on the server. The reply carries them so the next number tells
     us which phase is slow instead of us inferring it from the total. The screen ignores the field. */
  const t0 = performance.now();
  const timings: Record<string, number> = {};
  const lap = (name: string) => { timings[name] = Math.round(performance.now() - t0); };
  lap("auth");

  const { data: contract } = await asUser
    .from("manager_contracts")
    .select("selected_club, selected_league, room_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!contract?.selected_club) return reply(403, { error: "No club." });
  const myClub = contract.selected_club as string;

  /* The manager's own fixtures of this league and season, read with the service key but only his
     rows - and only the rows this round needs. It used to ask for the whole season with every
     event of every match: 268 KB on the wire, on every tap, for a call that plays ten fixtures. */
  const { data: all } = await admin
    .from("league_matches")
    .select("id, league_id, season, matchday, home_club, away_club, home_score, away_score, status, kickoff_at, played_at")
    .eq("user_id", user.id)
    .eq("league_id", contract.selected_league)
    .eq("season", season)
    .lte("matchday", matchday)
    .order("matchday", { ascending: true });
  const matches = (all ?? []) as any[];
  lap("contract+matches");
  const round = matches.filter((m) => m.matchday === matchday);
  if (!round.length) return reply(404, { error: "No such matchday." });

  const mine = round.find((m) => m.home_club === myClub || m.away_club === myClub);
  // `kind` does not exist in this function: the old condition read an undefined name and only
  // ever returned here because the second half was always true. A league matchday needs his club.
  if (!mine) return reply(403, { error: "Your club does not play this round." });

  // the matches are played in order, and never before the kickoff of the manager's match (database clock)
  const earlier = matches.filter((m) => m.matchday < matchday && m.status !== "completed" && (m.home_club === myClub || m.away_club === myClub));
  if (earlier.length) return reply(409, { error: "Play the earlier matchday first." });
  if (mine.kickoff_at && new Date(mine.kickoff_at).getTime() > Date.now()) return reply(425, { error: "The match has not kicked off yet." });

  const scheduled = round.filter((m) => m.status === "scheduled");
  if (!scheduled.length) {
    // already played (a double tap, a second phone): return what is saved, with the events of this
    // round only - they are what the screen replays
    const { data: playedRows } = await admin
      .from("league_matches")
      .select("home_club, away_club, events")
      .eq("user_id", user.id)
      .eq("league_id", contract.selected_league)
      .eq("season", season)
      .eq("matchday", matchday);
    const eventsOf = new Map((playedRows ?? []).map((r: { home_club: string; away_club: string; events: unknown }) => [`${r.home_club}|${r.away_club}`, r.events ?? null]));
    return reply(200, {
      scores: round.map((m) => ({ home: m.home_club, away: m.away_club, hs: m.home_score, as: m.away_score, events: eventsOf.get(`${m.home_club}|${m.away_club}`) ?? null })),
      playedAt: mine.played_at,
      already: true,
      timings: { ...timings, contractAndMatches: timings["contract+matches"] ?? null, total: Math.round(performance.now() - t0) },
    });
  }

  /* Four reads that do not depend on each other, asked once: his saved eleven, the room's members,
     the room's card log and the injuries lifted by hand. They used to be four waits in a row, and
     each of them is a network hop the manager pays for on the phone. */
  const roomId = contract.room_id ?? null;
  const [prefsRes, membersRes, disciplineOk, clears] = await Promise.all([
    asUser.from("manager_prefs").select("k, v, ts").eq("user_id", user.id),
    roomId
      ? admin.from("room_members").select("user_id, club_id").eq("room_id", roomId)
      : Promise.resolve({ data: [] as { user_id: string; club_id: string }[] }),
    loadRoomDiscipline(admin, roomId),
    loadPlayerClears(admin, roomId ?? user.id),
  ]);
  // A ban belongs to the manager whose player was sent off, not to whoever triggers the round:
  // the round is not played when the room's card log cannot be read.
  if (!disciplineOk) {
    return reply(500, { error: "Could not read the room's card log, so the round was not played." });
  }
  // injuries lifted by hand (supabase/064_availability_clears.sql): the same register the page reads.
  // A register that cannot be read leaves the injury standing rather than clearing everyone.
  setPlayerClears(clears ?? []);

  // the lineup and the tactic of THIS manager: saved ones first, then the ones the page just sent
  const prefs = prefsRes.data as { k: string; v: string; ts: number }[] | null;
  store.clear();
  for (const r of prefs ?? []) store.set(r.k, r.v);
  const own = (k: string) => k.startsWith(`gsm-lineup:${user.id}:`) || k.startsWith(`gsm-tactic:${user.id}:`);
  // The newer copy plays, whichever side it is on: a page that is behind the table can no longer
  // take the pitch with an older eleven and then be stamped as the newest one.
  const merged = mergeSavedPrefs((prefs ?? []) as PrefRow[], (body.prefs ?? {}) as Record<string, unknown>, own);
  for (const [k, v] of merged.entries) store.set(k, v);

  // The copy that actually played is the copy every other screen reads, stamped with its own time.
  if (merged.writeBack.length) {
    await asUser
      .from("manager_prefs")
      .upsert(merged.writeBack.map((r) => ({ user_id: user.id, k: r.k, v: r.v, ts: r.ts })), { onConflict: "user_id,k" });
  }

  /* The other managers in this room play their own eleven and their own tactic, not a computer's
     idea of their club. Their saved copies are seeded into the same per-request store under their
     own keys, which is where the engine looks for a manager's lineup, tactic and jobs. */
  let roomMates: { user_id: string; club_id: string }[] = [];
  if (roomId) {
    try {
      roomMates = ((membersRes.data ?? []) as { user_id: string; club_id: string }[]).filter((m) => m.user_id !== user.id && m.club_id);
      const ids = roomMates.map((m) => m.user_id);
      if (ids.length) {
        const { data: theirPrefs } = await admin.from("manager_prefs").select("user_id, k, v").in("user_id", ids);
        for (const r of (theirPrefs ?? []) as { user_id: string; k: string; v: string }[]) {
          // only the keys that belong to that manager: nothing unnamespaced can leak between them
          if (r.k.includes(`:${r.user_id}:`)) store.set(r.k, r.v);
        }
      }
    } catch (e) {
      // a room we cannot read leaves the other clubs as computer clubs, exactly as before
      console.error("room plans could not be read:", e);
    }
  }


  lap("reads");
  const sim = await loadSim(asUser, { userId: user.id, clubId: myClub, roomId: contract.room_id ?? null, season, matchday, leagueId: contract.selected_league });
  /* what each of those managers would actually field, built the same way his own side is built */
  if (roomMates.length) {
    const plans: Record<string, ClubPlan> = {};
    for (const m of roomMates) {
      const squad = sim.squads?.[m.club_id] ?? [];
      if (!squad.length) continue;
      plans[m.club_id] = clubPlan(m.user_id, m.club_id, squad, {
        key: contract.room_id ?? user.id,
        season,
        matchday,
      });
      /* his own points, worked out from the plan he has saved now: the number stored with his seat
         is as old as his last visit, and a manager who has not opened the game today still plays
         with the tactic he set */
      sim.bonus[m.club_id] = strengthBonus(m.user_id, m.club_id, squad, {
        key: contract.room_id ?? user.id,
        season,
        matchday,
      });
    }
    sim.plans = plans;
    /* and which clubs are another manager's: their fixtures wait for them, they are never decided here */
    sim.humans = roomMates.map((m) => m.club_id);
  }
  // the server's own picture of the match: no browser value reaches the score
  const played = await playMatchday(admin, matches, matchday, myClub, contract.room_id ?? user.id, sim);
  lap("loadSim+play");

  // ---- the rest of the day settles here too ----
  // Until now the phone wrote these after the match: a closed tab, a second device or a failed push
  // could lose a ban or the eleven that actually played. Both are worked out here and saved with the
  // result, in the same request. The card log is the manager's own list, not the room's merged one.
  if (played.mine) {
    try {
      const mine = played.mine;
      const mySide = mine.match.home_club === myClub ? "home" : "away";
      const myCards = mine.result.events.filter((e) => e.type === "foul" && e.team && e.team !== mySide && e.playerId && e.card);
      let log: { id: string; season: string; matchday: number; kind: string }[] = [];
      try {
        const raw = JSON.parse(((prefs ?? []).find((r) => r.k === "gsm-discipline")?.v as string) ?? "[]");
        if (Array.isArray(raw)) log = raw;
      } catch { /* an unreadable log starts again rather than losing the new cards */ }
      for (const e of myCards) {
        if (!e.playerId || !e.card) continue;
        if (log.some((c) => c.id === e.playerId && c.season === season && c.matchday === matchday)) continue;
        log.push({ id: e.playerId, season, matchday, kind: e.card });
      }
      if (myCards.length) {
        await admin
          .from("manager_prefs")
          .upsert({ user_id: user.id, k: "gsm-discipline", v: JSON.stringify(log.slice(-400)), ts: Date.now() }, { onConflict: "user_id,k" });
      }
      const eleven = sim.xi?.ids;
      if (Array.isArray(eleven) && eleven.length) {
        await admin
          .from("match_lineups")
          .upsert({ user_id: user.id, season, matchday, club_id: myClub, starters: eleven }, { onConflict: "user_id,season,matchday" });
      }
      /* the other managers' elevens are recorded too: the round was played with them, so the row
         that says who played belongs to the manager whose players it names */
      for (const m of roomMates) {
        const theirs = sim.plans?.[m.club_id]?.xi?.ids;
        if (Array.isArray(theirs) && theirs.length) {
          await admin
            .from("match_lineups")
            .upsert({ user_id: m.user_id, season, matchday, club_id: m.club_id, starters: theirs }, { onConflict: "user_id,season,matchday" });
        }
      }
    } catch (e) {
      // the match is played and saved either way: a missing card log must not fail the round
      console.error("post-match save failed:", e);
    }
  }

  /* A club whose manager has left keeps its fixtures; nobody is left to play them. The round that
     was just played fills those in through the same engine and the same write, and catches up any
     earlier round that is still missing them. shareScores never overwrites a result, so a fixture
     the room has already decided stays exactly as it was recorded. */
  if (contract?.room_id) {
    try {
      await fillUnmanagedResults(admin, {
        roomId: contract.room_id,
        season,
        leagueId: contract.selected_league || "premier-league",
        uptoMatchday: matchday,
      });
    } catch (e) {
      // the round is played and saved either way: a club with no manager must not fail it
      console.error("unmanaged results failed:", e);
    }
  }

  lap("saves+unmanaged");
  const entries = [...(played.mine ? [played.mine] : []), ...played.others];
  return reply(200, {
    scores: entries.map((e) => ({ home: e.match.home_club, away: e.match.away_club, hs: e.result.home_score, as: e.result.away_score, events: e.result.events })),
    playedAt: entries[0]?.match.played_at ?? new Date().toISOString(),
    timings,
  });
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return alone(() => handle(req)).catch((e) => {
    console.error("play-matchday failed:", e);
    return reply(500, { error: "The server could not play this matchday." });
  });
});
