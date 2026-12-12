/**
 * The two super cups.
 *
 * CAF Super Cup: one match, once a season, between the club that won the CAF Champions League last
 * season and the club that won the CAF Confederation Cup last season. If one club somehow holds both,
 * the other finalist of the Confederation Cup takes the second place. The Champions League winner is
 * the home side.
 *
 * Egyptian Super Cup: our own rule, not the real competition's. When the league reaches its halfway
 * matchday (round 19 of 38), the top four of the table play a four-team bracket: first against fourth,
 * second against third, then the final. The screens call it the Egyptian Super Cup and show the table
 * places the four came from.
 *
 * Storage: the matches live in continental_matches under their own comp_id, with a standalone
 * continental_seasons row so the server opens them without waiting for a league season to finish.
 * Round 6 holds the semi-finals and round 7 the final, which are the competition's knockout rounds, so
 * a level tie goes to penalties. The results are written by the server, like every other competition:
 * the database refuses a first result from the browser.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { nextSeason } from "@/lib/football/season";
import { CAF_CUPS, EGYPT_LEAGUE } from "@/lib/football/africa";
import { calculateStandings, type Match } from "@/lib/football/table";
import { allClubs } from "@/lib/football/leagueClubs";

const clubName = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;
const clubLogo = (id: string) => allClubs.find((c) => c.id === id)?.logo ?? "";

export const EGY_SUPER_CUP = "egyptian-super-cup";
export const CAF_SUPER_CUP = "caf-super-cup";
/** the league plays 38 rounds, so matchday 19 is the halfway point */
export const EGY_HALFWAY = 19;
/** knockout rounds of the continental calendar: 6 quarter-final, 7 semi-final, 8 final */
export const SEMI_ROUND = 6;
export const FINAL_ROUND = 7;

export type SuperMatch = {
  id: string;
  user_id: string;
  comp_id: string;
  season: string;
  round_no: number;
  group_no: number | null;
  played_at: string | null;
  slot: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  pens_home: number | null;
  pens_away: number | null;
  winner: string | null;
  status: "scheduled" | "completed";
};

/** every row of one super cup for a season, in bracket order */
export async function fetchSuper(
  client: SupabaseClient,
  userId: string,
  cupId: string,
  season: string
): Promise<SuperMatch[]> {
  const { data } = await client
    .from("continental_matches")
    .select("id, user_id, comp_id, season, round_no, group_no, played_at, slot, home_club, away_club, home_score, away_score, pens_home, pens_away, winner, status")
    .eq("user_id", userId)
    .eq("comp_id", cupId)
    .eq("season", season)
    .order("round_no", { ascending: true })
    .order("slot", { ascending: true });
  return (data ?? []) as SuperMatch[];
}

/** the competition opens without a league season behind it */
async function ensureStandalone(client: SupabaseClient, userId: string, cupId: string, season: string, myClub: string) {
  const { data } = await client
    .from("continental_seasons")
    .select("comp_id")
    .eq("user_id", userId)
    .eq("comp_id", cupId)
    .eq("season", season)
    .maybeSingle();
  if (data) return;
  await client.from("continental_seasons").insert({
    user_id: userId,
    comp_id: cupId,
    season,
    club_id: myClub,
    egypt: [],
    source: "standalone",
  });
}

async function addTie(
  client: SupabaseClient,
  userId: string,
  cupId: string,
  season: string,
  roundNo: number,
  slot: number,
  home: string,
  away: string
) {
  const { error } = await client.from("continental_matches").insert({
    user_id: userId,
    comp_id: cupId,
    season,
    round_no: roundNo,
    slot,
    home_club: home,
    away_club: away,
  });
  if (error) throw error;
}

/** asks the server to play one round of this competition, then re-reads it */
async function playRound(client: SupabaseClient, userId: string, cupId: string, season: string, roundNo: number) {
  await playRoundOnServer(client, "cont", season, roundNo, cupId, ownPrefs(userId));
}

/* ---------- the Egyptian Super Cup ---------- */

export type EgyptEntrant = { clubId: string; place: number; points: number };

/** the semi-finals: first against fourth, second against third, the higher place at home */
export async function drawEgyptianSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  four: EgyptEntrant[],
  myClub: string
): Promise<SuperMatch[]> {
  const existing = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  if (existing.length) return existing;
  if (four.length < 4) return [];

  await ensureStandalone(client, userId, EGY_SUPER_CUP, season, myClub);
  const [first, second, third, fourth] = four;
  await addTie(client, userId, EGY_SUPER_CUP, season, SEMI_ROUND, 0, first.clubId, fourth.clubId);
  await addTie(client, userId, EGY_SUPER_CUP, season, SEMI_ROUND, 1, second.clubId, third.clubId);
  return fetchSuper(client, userId, EGY_SUPER_CUP, season);
}

/** play the semi-finals, open the final between their winners, play it, and record the cup */
export async function playEgyptianSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string
): Promise<SuperMatch[]> {
  let rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  if (!rows.length) return rows;

  const semis = rows.filter((r) => r.round_no === SEMI_ROUND);
  if (semis.some((r) => r.status === "scheduled") && semis.some((r) => r.home_club === myClub || r.away_club === myClub)) {
    await playRound(client, userId, EGY_SUPER_CUP, season, SEMI_ROUND);
    rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  }

  const playedSemis = rows.filter((r) => r.round_no === SEMI_ROUND);
  const final = rows.find((r) => r.round_no === FINAL_ROUND);
  if (!final && playedSemis.length === 2 && playedSemis.every((s) => s.status === "completed")) {
    await addTie(client, userId, EGY_SUPER_CUP, season, FINAL_ROUND, 0, playedSemis[0].winner as string, playedSemis[1].winner as string);
    rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  }

  const decider = rows.find((r) => r.round_no === FINAL_ROUND && r.status === "scheduled");
  if (decider && (decider.home_club === myClub || decider.away_club === myClub)) {
    await playRound(client, userId, EGY_SUPER_CUP, season, FINAL_ROUND);
    rows = await fetchSuper(client, userId, EGY_SUPER_CUP, season);
  }

  if (rows.some((r) => r.round_no === FINAL_ROUND && r.status === "completed" && r.winner === myClub)) {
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
 * Who plays: the holders of last season's two African cups, read from the trophies the game records.
 * When the same club holds both, the other finalist of the Confederation Cup takes the place.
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
    confederation = final.winner === final.home_club ? final.away_club : final.home_club;
  }

  return { champions, confederation, season: lastSeason };
}

/** every club of both African cups, for the picker: any two of them can play the super cup */
export type SuperCupClub = { id: string; name: string; logo: string; cup: string };

export async function cafSuperField(client: SupabaseClient, userId: string, myClub: string): Promise<SuperCupClub[]> {
  const field = new Map<string, SuperCupClub>();
  for (const cup of CAF_CUPS) {
    for (const club of cup.clubs) field.set(club.id, { id: club.id, name: club.name, logo: club.logo, cup: cup.id });
  }

  // the Egyptian places come from the last finished league season, when there is one
  try {
    const { data } = await client
      .from("league_matches")
      .select("home_club, away_club, home_score, away_score, status, season, matchday, id")
      .eq("user_id", userId)
      .eq("league_id", EGYPT_LEAGUE);
    const bySeason = new Map<string, Match[]>();
    for (const m of (data ?? []) as (Match & { season: string })[]) {
      const list = bySeason.get(m.season) ?? [];
      list.push(m);
      bySeason.set(m.season, list);
    }
    const finished = [...bySeason.entries()].filter(([, ms]) => ms.length && ms.every((m) => m.status === "completed")).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    if (finished.length) {
      const table = calculateStandings(finished[0][1], EGYPT_LEAGUE);
      for (const cup of CAF_CUPS) {
        for (const place of cup.egypt) {
          const club = table[place - 1];
          if (club) field.set(club.clubId, { id: club.clubId, name: clubName(club.clubId), logo: clubLogo(club.clubId), cup: cup.id });
        }
      }
    }
  } catch {
    /* the picker still lists the African clubs */
  }

  if (myClub) field.set(myClub, { id: myClub, name: clubName(myClub), logo: clubLogo(myClub), cup: CAF_SUPER_CUP });
  return [...field.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** the two clubs the manager chose himself, replacing a scheduled pair he did not choose */
export async function saveCafSuperPick(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string,
  home: string,
  away: string
): Promise<SuperMatch[]> {
  const rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  const played = rows.find((r) => r.status === "completed");
  if (played) return rows; // a result that exists is not overwritten by a pick
  if (rows.length) {
    const { error } = await client
      .from("continental_matches")
      .delete()
      .eq("user_id", userId)
      .eq("comp_id", CAF_SUPER_CUP)
      .eq("season", season)
      .eq("status", "scheduled");
    if (error) throw error;
  }
  await ensureStandalone(client, userId, CAF_SUPER_CUP, season, myClub);
  await addTie(client, userId, CAF_SUPER_CUP, season, SEMI_ROUND, 0, home, away);
  return fetchSuper(client, userId, CAF_SUPER_CUP, season);
}

/** the one match, opened from last season's two winners; the server plays it */
export async function openCafSuper(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string
): Promise<SuperMatch[]> {
  const rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  if (rows.length) return rows;
  const pair = await cafSuperPair(client, userId, season);
  if (!pair) return [];
  await ensureStandalone(client, userId, CAF_SUPER_CUP, season, myClub);
  await addTie(client, userId, CAF_SUPER_CUP, season, SEMI_ROUND, 0, pair.champions, pair.confederation);
  return fetchSuper(client, userId, CAF_SUPER_CUP, season);
}

/** the cup goes into the cabinet when the manager's club wins it */
export async function recordCafSuperWin(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string
): Promise<void> {
  try {
    await client.from("trophies").upsert(
      [{ user_id: userId, kind: "caf_super_cup", season, club_id: myClub, league_id: "caf-champions-league" }],
      { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true }
    );
  } catch {
    /* the match still shows */
  }
}

export type CafSuperDue = {
  season: string;
  pair: CafSuperPair;
  match: SuperMatch | null;
  played: boolean;
  winner: string | null;
};

/**
 * The super cup this manager has to play, if any: the season after the last one whose two African
 * cups have winners on record, with the match already opened or still to be played.
 */
export async function cafSuperDue(client: SupabaseClient, userId: string): Promise<CafSuperDue | null> {
  // "9999-9999" sorts after every real season, so this asks for the newest one on record
  const pair = await cafSuperPair(client, userId, "9999-9999");
  if (!pair) return null;
  const season = nextSeason(pair.season);
  const rows = await fetchSuper(client, userId, CAF_SUPER_CUP, season);
  const match = rows[0] ?? null;
  return { season, pair, match, played: match?.status === "completed", winner: match?.winner ?? null };
}

/** where the manager stands in one of the two */
export function superStatus(rows: SuperMatch[], myClub: string) {
  const mine = rows.filter((r) => r.home_club === myClub || r.away_club === myClub);
  const next = mine.find((r) => r.status === "scheduled") ?? null;
  const last = [...mine].reverse().find((r) => r.status === "completed") ?? null;
  const champion = rows.some((r) => r.status === "completed" && r.winner === myClub) && !next;
  return { next, last, champion, played: rows.filter((r) => r.status === "completed").length, total: rows.length };
}
