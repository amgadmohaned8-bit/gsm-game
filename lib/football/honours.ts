/**
 * What the honours pay.
 *
 * A league title is worth reshaping a squad; a cup is worth something; the African cups are worth more
 * than anything domestic; the two super cups are a bonus, not a jackpot. The league prize is worked out
 * by the database too (supabase/048), so the two tables must hold the same numbers.
 *
 * These amounts are read from the season's own records (the awards row, the cup and continental
 * matches, the trophy rows) so nothing has to be saved twice and nothing can be claimed by the browser.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type HonourLine = { label: string; amount: number };

const M = 1_000_000;

export const CUP_PRIZE = { winner: 15 * M, runnerUp: 7.5 * M, round: 2.5 * M };
export const CAF_PRIZE = {
  "caf-champions-league": { winner: 40 * M, runnerUp: 20 * M, semi: 10 * M, groupWin: 2 * M, round: 5 * M },
  "caf-confederation-cup": { winner: 20 * M, runnerUp: 10 * M, semi: 5 * M, groupWin: 1 * M, round: 2.5 * M },
} as const;
export const SUPER_CUP_PRIZE: Record<string, number> = { caf_super_cup: 6 * M, egypt_super_cup: 3 * M };

/** the Egyptian league pays the same honours at four tenths */
export const honourScale = (leagueId: string | null | undefined) =>
  leagueId === "egyptian-premier-league" ? 0.4 : 1;

type Row = { home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string; round_no: number; winner: string | null };

const won = (m: Row, club: string) => m.status === "completed" && m.winner === club;

/** Every prize the club earned in one season, line by line, and the total. */
export async function honourIncome(
  client: SupabaseClient,
  userId: string,
  clubId: string,
  season: string,
  leagueId: string
): Promise<{ total: number; lines: HonourLine[] }> {
  const lines: HonourLine[] = [];
  const scale = honourScale(leagueId);

  // the league finish, already worked out and stored by the awards row
  const { data: award } = await client
    .from("season_awards")
    .select("position, prize")
    .eq("user_id", userId)
    .eq("league_id", leagueId)
    .eq("club_id", clubId)
    .eq("season", season)
    .maybeSingle();
  const leaguePrize = Number((award as { prize?: number } | null)?.prize ?? 0) * M;
  if (leaguePrize > 0) {
    const position = (award as { position?: number } | null)?.position;
    lines.push({ label: position ? `League, ${position}${["th", "st", "nd", "rd"][position % 10 > 3 || [11, 12, 13].includes(position) ? 0 : position % 10]}` : "League finish", amount: leaguePrize });
  }

  // the domestic cup: the winner and the runner-up, plus every round won on the way
  const { data: cup } = await client
    .from("cup_matches")
    .select("home_club, away_club, home_score, away_score, status, round_no, winner")
    .eq("user_id", userId)
    .eq("season", season);
  const cupRows = ((cup ?? []) as Row[]).filter((m) => m.home_club === clubId || m.away_club === clubId);
  if (cupRows.length) {
    const wonRounds = cupRows.filter((m) => won(m, clubId)).length;
    const final = cupRows.find((m) => m.round_no === 4);
    let cupTotal = wonRounds * CUP_PRIZE.round * scale;
    if (final && won(final, clubId)) cupTotal += CUP_PRIZE.winner * scale;
    else if (final && final.status === "completed") cupTotal += CUP_PRIZE.runnerUp * scale;
    if (cupTotal > 0) lines.push({ label: final && won(final, clubId) ? "Cup winners" : "Cup run", amount: Math.round(cupTotal) });
  }

  // the African cups: the final, the semi, every group win and every knockout round won
  for (const compId of ["caf-champions-league", "caf-confederation-cup"] as const) {
    const { data: cont } = await client
      .from("continental_matches")
      .select("home_club, away_club, home_score, away_score, status, round_no, winner")
      .eq("user_id", userId)
      .eq("comp_id", compId)
      .eq("season", season);
    const rows = ((cont ?? []) as Row[]).filter((m) => m.home_club === clubId || m.away_club === clubId);
    if (!rows.length) continue;
    const p = CAF_PRIZE[compId];
    let total = 0;
    total += rows.filter((m) => m.round_no <= 5 && won(m, clubId)).length * p.groupWin;
    total += rows.filter((m) => m.round_no >= 6 && m.round_no <= 7 && won(m, clubId)).length * p.round;
    const final = rows.find((m) => m.round_no === 8);
    if (final && won(final, clubId)) total += p.winner;
    else if (final && final.status === "completed") total += p.runnerUp;
    else if (rows.some((m) => m.round_no === 7 && m.status === "completed")) total += p.semi;
    if (total > 0) lines.push({ label: compId === "caf-champions-league" ? "CAF Champions League" : "CAF Confederation Cup", amount: Math.round(total) });
  }

  // the two super cups: a bonus
  const { data: supers } = await client
    .from("trophies")
    .select("kind, season")
    .eq("user_id", userId)
    .eq("club_id", clubId)
    .eq("season", season)
    .in("kind", ["caf_super_cup", "egypt_super_cup"]);
  for (const row of (supers ?? []) as { kind: string }[]) {
    const amount = SUPER_CUP_PRIZE[row.kind] ?? 0;
    if (amount > 0) lines.push({ label: row.kind === "caf_super_cup" ? "CAF Super Cup" : "Egyptian Super Cup", amount });
  }

  return { total: lines.reduce((a, l) => a + l.amount, 0), lines };
}
