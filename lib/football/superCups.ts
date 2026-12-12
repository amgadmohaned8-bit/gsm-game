/**
 * The two super cups.
 *
 * CAF Super Cup: one match, once a season, between the club that won the CAF Champions League last
 * season and the club that won the CAF Confederation Cup last season. If one club somehow holds both,
 * the other finalist of the Confederation Cup takes the second place, so the match always has two
 * different clubs in it. The Champions League winner is the home side.
 *
 * Egyptian Super Cup: our own rule, not the real competition's. When the league reaches its halfway
 * matchday (round 19 of 38), the top four of the table play a four-team bracket: first against fourth,
 * second against third, then the final. It is not how the real Egyptian Super Cup picks its four, so the
 * screens call it the Egyptian Super Cup and show the table places the four came from.
 *
 * Both are stored in cup_matches with their own league_id, so they need no new table: round 0 is the
 * semi-finals and round 1 the final for the Egyptian one, and a single row at round 0 for the African one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CupMatch } from "@/lib/football/cup";
import { simulateContMatch, simOptions } from "@/lib/football/continental";
import type { SimContext } from "@/lib/football/strength";

export const EGY_SUPER_CUP = "egyptian-super-cup";
export const CAF_SUPER_CUP = "caf-super-cup";
/** the league plays 38 rounds, so matchday 19 is the halfway point */
export const EGY_HALFWAY = 19;
/** the African competition is one match: round 0, slot 0 */
const CAF_ROUND = 0;

const now = () => new Date().toISOString();

/** every row of one super cup for a season, in bracket order */
export async function fetchSuper(
  client: SupabaseClient,
  userId: string,
  cupId: string,
  season: string
): Promise<CupMatch[]> {
  const { data } = await client
    .from("cup_matches")
    .select("*")
    .eq("user_id", userId)
    .eq("league_id", cupId)
    .eq("season", season)
    .order("round_no", { ascending: true })
    .order("slot", { ascending: true });
  return (data ?? []) as CupMatch[];
}

async function record(client: SupabaseClient, row: Record<string, unknown>) {
  const { error } = await client.from("cup_matches").insert(row);
  if (error) throw error;
}

async function saveResult(
  client: SupabaseClient,
  id: string,
  result: { home_score: number; away_score: number; pens_home: number | null; pens_away: number | null; winner: string | null }
) {
  const { error } = await client
    .from("cup_matches")
    .update({
      home_score: result.home_score,
      away_score: result.away_score,
      pens_home: result.pens_home,
      pens_away: result.pens_away,
      winner: result.winner,
      status: "completed",
      played_at: now(),
    })
    .eq("id", id);
  if (error) throw error;
}

/* ---------- the Egyptian Super Cup ---------- */

/** the four clubs: the top four of the table at the halfway matchday, in order */
export type EgyptEntrant = { clubId: string; place: number; points: number };

/**
 * The semi-finals: first against fourth and second against third, the higher place at home.
 * Nothing is created until the league has actually reached the halfway matchday.
 */
export async function drawEgyptianSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  four: EgyptEntrant[]
): Promise<CupMatch[]> {
  const existing = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  if (existing.length) return existing;
  if (four.length < 4) return [];

  const [first, second, third, fourth] = four;
  const ties: [EgyptEntrant, EgyptEntrant][] = [
    [first, fourth],
    [second, third],
  ];
  const kickoff = now();
  for (const [i, [home, away]] of ties.entries()) {
    await record(client, {
      user_id: userId,
      league_id: EGY_SUPER_CUP,
      season,
      round_no: 0,
      slot: i,
      home_club: home.clubId,
      away_club: away.clubId,
      kickoff_at: kickoff,
    });
  }
  return fetchSuper(client, userId, EGY_SUPER_CUP, season);
}

/**
 * Play whatever is due: the two semi-finals, then the final between their winners.
 * The final is created as soon as both semi-finals are done.
 */
export async function playEgyptianSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string,
  sim?: SimContext
): Promise<CupMatch[]> {
  let rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  if (!rows.length) return rows;

  for (const tie of rows.filter((r) => r.round_no === 0 && r.status === "scheduled")) {
    const result = simulateContMatch(userId, season, EGY_SUPER_CUP, tie.round_no, tie.home_club, tie.away_club, simOptions(tie.home_club, tie.away_club, sim));
    await saveResult(client, tie.id, result);
  }
  rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);

  const semis = rows.filter((r) => r.round_no === 0);
  const final = rows.find((r) => r.round_no === 1);
  if (!final && semis.length === 2 && semis.every((s) => s.status === "completed")) {
    const [a, b] = semis.map((s) => s.winner as string);
    await record(client, {
      user_id: userId,
      league_id: EGY_SUPER_CUP,
      season,
      round_no: 1,
      slot: 0,
      home_club: a,
      away_club: b,
      kickoff_at: now(),
    });
    rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  }

  const decider = rows.find((r) => r.round_no === 1 && r.status === "scheduled");
  if (decider) {
    const result = simulateContMatch(userId, season, EGY_SUPER_CUP, decider.round_no, decider.home_club, decider.away_club, simOptions(decider.home_club, decider.away_club, sim));
    await saveResult(client, decider.id, result);
    rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  }

  const won = rows.find((r) => r.round_no === 1 && r.status === "completed" && r.winner === myClub);
  if (won) {
    try {
      await client.from("trophies").upsert(
        [{ user_id: userId, kind: "egypt_super_cup", season, club_id: myClub, league_id: "egyptian-premier-league" }],
        { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true }
      );
    } catch {
      /* the bracket still shows the win */
    }
  }
  return rows;
}

/* ---------- the CAF Super Cup ---------- */

export type CafSuperPair = { champions: string; confederation: string; season: string };

/**
 * Who plays: the holders of last season's two African cups, read from the trophies the game already
 * records. When the same club holds both, the other finalist of the Confederation Cup takes the place.
 */
export async function cafSuperPair(
  client: SupabaseClient,
  userId: string,
  season: string
): Promise<CafSuperPair | null> {
  const { data } = await client
    .from("trophies")
    .select("kind, season, club_id, league_id")
    .eq("user_id", userId)
    .eq("kind", "continental_cup")
    .order("season", { ascending: false });

  const rows = (data ?? []) as { season: string; club_id: string | null; league_id: string | null }[];
  const past = rows.filter((r) => r.season < season && r.club_id);
  if (!past.length) return null;
  const lastSeason = past[0].season;
  const inSeason = past.filter((r) => r.season === lastSeason);

  const champions = inSeason.find((r) => r.league_id === "caf-champions-league")?.club_id ?? null;
  let confederation = inSeason.find((r) => r.league_id === "caf-confederation-cup")?.club_id ?? null;
  if (!champions || !confederation) return null;

  if (champions === confederation) {
    // one club cannot play itself: the beaten finalist of the Confederation Cup takes the place
    const { data: ties } = await client
      .from("continental_matches")
      .select("home_club, away_club, winner, round_no, status")
      .eq("user_id", userId)
      .eq("comp_id", "caf-confederation-cup")
      .eq("season", lastSeason)
      .eq("round_no", 8)
      .eq("status", "completed");
    const final = ((ties ?? []) as { home_club: string; away_club: string; winner: string | null }[])[0];
    if (!final) return null;
    const other = final.winner === final.home_club ? final.away_club : final.home_club;
    confederation = other;
  }

  return { champions, confederation, season: lastSeason };
}

/** Play the one match, and put the cup in the cabinet when the manager's club wins it. */
export async function playCafSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string,
  sim?: SimContext
): Promise<CupMatch[]> {
  let rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  if (!rows.length) {
    const pair = await cafSuperPair(client, userId, season);
    if (!pair) return [];
    await record(client, {
      user_id: userId,
      league_id: CAF_SUPER_CUP,
      season,
      round_no: CAF_ROUND,
      slot: 0,
      home_club: pair.champions,
      away_club: pair.confederation,
      kickoff_at: now(),
    });
    rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  }

  const match = rows.find((r) => r.status === "scheduled");
  if (match) {
    const result = simulateContMatch(userId, season, CAF_SUPER_CUP, CAF_ROUND, match.home_club, match.away_club, simOptions(match.home_club, match.away_club, sim));
    await saveResult(client, match.id, result);
    rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  }

  const done = rows.find((r) => r.status === "completed" && r.winner === myClub);
  if (done) {
    try {
      await client.from("trophies").upsert(
        [{ user_id: userId, kind: "caf_super_cup", season, club_id: myClub, league_id: "caf-champions-league" }],
        { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true }
      );
    } catch {
      /* the match still shows */
    }
  }
  return rows;
}

/** Where the manager stands in one of the two: the tie he plays next, or how the last one went. */
export function superStatus(rows: CupMatch[], myClub: string) {
  const mine = rows.filter((r) => r.home_club === myClub || r.away_club === myClub);
  const next = mine.find((r) => r.status === "scheduled") ?? null;
  const last = [...mine].reverse().find((r) => r.status === "completed") ?? null;
  const champion = rows.some((r) => r.status === "completed" && r.winner === myClub) && !next;
  return { next, last, champion, played: rows.filter((r) => r.status === "completed").length, total: rows.length };
}
