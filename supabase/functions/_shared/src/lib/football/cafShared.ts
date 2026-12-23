// @ts-nocheck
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
import { CONT_ROUNDS, cafCup, drawGroups, groupPairs, knockoutPairs, type ContMatch } from "./continental.ts";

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
  /** what happened in the tie, written by play-caf when it is played: the only source of cup statistics */
  events?: unknown[] | null;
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
