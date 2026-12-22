/**
 * The African competitions a room shares.
 *
 * One competition per room, season and competition: one entrant list, one draw and
 * one result per tie. Every manager in the room reads the same rows, and only the
 * server writes them (see supabase/functions/play-caf), so two friends can meet in
 * the bracket and neither can replay a tie.
 *
 * The places come from the room's final Egyptian table: 1st and 2nd into the CAF
 * Champions League, 3rd and 4th into the Confederation Cup. The Egyptian Super Cup
 * takes the top four of the final table, and the CAF Super Cup pairs the two
 * winners of the previous season's competitions.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { CONT_ROUNDS, cafCup, drawGroups, groupPairs, knockoutPairs, type ContMatch } from "@/lib/football/continental";
import { cafRoundKickoffs, type CafCalendarOptions, type LeagueDay } from "@/lib/football/cafSchedule";

/** Where a season's African places come from. Change this one value to switch. */
export const PLACES_FROM: "last-season" | "halfway" | "final" = "last-season";

/** The season whose table decides this season's places. */
export function placesSeason(season: string): string {
  if (PLACES_FROM !== "last-season") return season;
  const [start, end] = season.split("-").map((n) => Number(n));
  if (!Number.isFinite(start) || !Number.isFinite(end)) return season;
  return `${start - 1}-${end - 1}`;
}

/** The matchday the places are read after: the halfway point, or the last round. */
export function placesMatchday(totalRounds: number): number {
  return PLACES_FROM === "halfway" ? Math.ceil(totalRounds / 2) : totalRounds;
}

export type SharedComp = {
  compId: string;
  name: string;
  /** the finishing places in the Egyptian league that enter this competition */
  places: number[];
  /** the competition starts after this many league matchdays of the new season */
  opensAfter: number;
  /** what the screen says about how a club gets in */
  blurb: string;
};

export const SHARED_COMPS: SharedComp[] = [
  { compId: "caf-champions-league", name: "CAF Champions League", places: [1, 2], opensAfter: 0, blurb: "The champions and runners-up of the room's last finished season come here." },
  { compId: "caf-confederation-cup", name: "CAF Confederation Cup", places: [3, 4], opensAfter: 0, blurb: "Third and fourth of the room's last finished season come here." },
  // the two Super Cups: one match each, seeded from what already happened
  { compId: "egypt-super-cup", name: "Egyptian Super Cup", places: [], opensAfter: 0, blurb: "The top four of the final table play 1v4 and 2v3, then the final and the third-place match." },
  { compId: "caf-super-cup", name: "CAF Super Cup", places: [], opensAfter: 0, blurb: "The winners of the two African cups meet in one match." },
];

/** The Super Cups are one-match cups, so they are drawn from their own seeds. */
export const isSuperCup = (compId: string) => compId === "egypt-super-cup" || compId === "caf-super-cup";

/** the top four of the final table play the Egyptian Super Cup: 1v4 and 2v3, then the final */
export const EGYPT_SUPER_PLACES = [1, 2, 3, 4];
export const EGYPT_SUPER_ROUNDS = [
  { no: 0, label: "Semi-finals", ties: 2 },
  { no: 1, label: "Final", ties: 1 },
  // the two beaten semi-finalists play for third place, after the final
  { no: 2, label: "Third place", ties: 1 },
] as const;

export type TableRow = { club_id: string; played: number; points: number; goal_difference: number };

/** The clubs that finish in the given places of a final table, best place first. */
export function qualified(table: TableRow[], places: number[]): string[] {
  return places.map((p) => table[p - 1]?.club_id).filter((id): id is string => !!id);
}

/** The four clubs of the Super Cup, paired 1v4 and 2v3. */
export function superCupPairs(table: TableRow[]): [string, string][] | null {
  const [first, second, third, fourth] = qualified(table, EGYPT_SUPER_PLACES);
  if (!first || !second || !third || !fourth) return null;
  return [
    [first, fourth],
    [second, third],
  ];
}

/**
 * The draw for one competition. The seed is the room, not the manager, so every
 * member of the room gets the same groups from the same row of the table.
 */
export function drawForRoom(roomId: string, season: string, compId: string, humanClubs: string[]): string[][] {
  return drawGroups(roomId, season, compId, humanClubs);
}

/** Every tie of a group matchday, as the rows the server inserts. */
export function groupTieRows(groups: string[][], roundNo: number) {
  return groups.flatMap((group, gi) =>
    groupPairs(group, roundNo).map(([home, away], slotInGroup) => ({
      round_no: roundNo,
      slot: gi * 2 + slotInGroup,
      home_club: home,
      away_club: away,
    }))
  );
}

/** The knockout round after the group stage, or null while the groups are unfinished. */
export function knockoutTieRows(roundNo: number, rows: ContMatch[], groups: string[][]) {
  const pairs = knockoutPairs(roundNo, rows, groups);
  if (!pairs) return null;
  return pairs.map(([home, away], slot) => ({ round_no: roundNo, slot, home_club: home, away_club: away }));
}

export type SharedTie = {
  id: string;
  room_id: string;
  comp_id: string;
  season: string;
  round_no: number;
  slot: number;
  home_club: string;
  away_club: string;
  kickoff_at: string | null;
  status: "scheduled" | "completed";
  home_score: number | null;
  away_score: number | null;
  pens_home: number | null;
  pens_away: number | null;
  winner: string | null;
  played_at: string | null;
};

export type SharedEntrant = {
  club_id: string;
  manager_id: string | null;
  seed: number;
  source: string;
};

/** Everything the competition screens need for one room, season and competition. */
export async function fetchShared(client: SupabaseClient, roomId: string, compId: string, season: string) {
  const [comp, entrants, ties] = await Promise.all([
    client.from("caf_competitions").select("comp_id, season, status, seeded_at, finished_at, winner_club").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).maybeSingle(),
    client.from("caf_entrants").select("club_id, manager_id, seed, source").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("seed", { ascending: true }),
    client.from("caf_ties").select("*").eq("room_id", roomId).eq("comp_id", compId).eq("season", season).order("round_no", { ascending: true }).order("slot", { ascending: true }),
  ]);
  return {
    competition: comp.data ?? null,
    entrants: (entrants.data ?? []) as SharedEntrant[],
    ties: (ties.data ?? []) as SharedTie[],
  };
}

export const sharedRoundLabel = (compId: string, roundNo: number) =>
  compId === "egypt-super-cup" ? EGYPT_SUPER_ROUNDS[roundNo]?.label ?? "Match" : CONT_ROUNDS[roundNo]?.label ?? "Match";

export const sharedRounds = (compId: string) => (compId === "egypt-super-cup" ? EGYPT_SUPER_ROUNDS : CONT_ROUNDS);

export const sharedCompName = (compId: string) =>
  compId === "egypt-super-cup" ? "Egyptian Super Cup" : compId === "caf-super-cup" ? "CAF Super Cup" : cafCup(compId)?.name ?? "African competition";

/* ---------- when the rounds are played ---------- */

/**
 * How many rounds a competition places on the room's calendar, and whether they sit inside the
 * league season or after it. The two African cups run alongside the league; the two Super Cups
 * are one-night affairs and come after the last matchday, because what they are drawn from (the
 * final table, the two cup winners) does not exist until then.
 */
export function cafCalendarOptions(compId: string): CafCalendarOptions {
  if (compId === "egypt-super-cup") return { rounds: EGYPT_SUPER_ROUNDS.length, afterSeason: true };
  if (compId === "caf-super-cup") return { rounds: 1, afterSeason: true };
  return { rounds: CONT_ROUNDS.length };
}

/** The room's own league days, dated, which is what every round is placed on. */
export async function roomLeagueDays(client: SupabaseClient, roomId: string, season: string): Promise<LeagueDay[]> {
  const { data } = await client
    .from("room_fixtures")
    .select("matchday, kickoff_at")
    .eq("room_id", roomId)
    .eq("season", season);
  return ((data ?? []) as LeagueDay[]).map((row) => ({ matchday: Number(row.matchday), kickoff_at: row.kickoff_at ?? null }));
}

/**
 * The date of every round of one competition, index = round number, so a screen can show the
 * schedule of a round whose ties the server has not created yet. Nulls when the room has no
 * dated calendar; the gate treats those as playable.
 */
export function roundKickoffs(days: LeagueDay[], compId: string): (string | null)[] {
  return cafRoundKickoffs(days, cafCalendarOptions(compId));
}

/** A tie's own kickoff, or its round's when the row was written before the calendar existed. */
export function tieKickoff(tie: SharedTie, rounds: (string | null)[]): string | null {
  return tie.kickoff_at ?? rounds[tie.round_no] ?? null;
}

/**
 * Plays one round of a room's competition on the server.
 *
 * The server decides the scores, the round's date and whether the round may be played at all;
 * this only carries the request and turns its refusal into the sentence the screen shows.
 */
export async function playSharedRound(
  client: SupabaseClient,
  args: { roomId: string; compId: string; season: string; roundNo: number }
): Promise<{ scores: { id: string; hs: number; as: number }[]; results: Record<string, { home_score: number; away_score: number; pens_home: number | null; pens_away: number | null; winner: string; events?: unknown[] }> }> {
  const { data, error } = await client.functions.invoke("play-caf", {
    body: { room_id: args.roomId, comp_id: args.compId, season: args.season, action: "play", round_no: args.roundNo },
  });
  if (error) {
    let message = "The round could not be played.";
    try {
      message = (await (error as { context: Response }).context.json()).error ?? message;
    } catch {
      /* keep the default */
    }
    throw new Error(message);
  }
  return (data ?? { scores: [], results: {} }) as never;
}

/** Opens (or re-reads) a room's competition: the server seeds the draw and dates the rounds once. */
export async function ensureShared(
  client: SupabaseClient,
  args: { roomId: string; compId: string; season: string }
): Promise<{ seeded?: number; ties?: SharedTie[] }> {
  const { data, error } = await client.functions.invoke("play-caf", {
    body: { room_id: args.roomId, comp_id: args.compId, season: args.season, action: "ensure" },
  });
  if (error) {
    let message = "The competition could not be opened.";
    try {
      message = (await (error as { context: Response }).context.json()).error ?? message;
    } catch {
      /* keep the default */
    }
    throw new Error(message);
  }
  return (data ?? {}) as never;
}
