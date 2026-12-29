// @ts-nocheck
/**
 * Season prize money.
 *
 * The board pays the clubs that finished at the top of the league, and the
 * winners of the cup, the CAF Champions League and the Super Cup, once the last
 * matchday of a season is played. The amounts never change: the same money in
 * every league, in every season, with no inflation and no adjustment.
 *
 * The prize is a function of the season's own results, never a running total, so
 * reading it twice pays it once: a reload, a re-render or a second visit to the
 * season-end screen cannot credit a club twice for the same season.
 */

export type PrizeCompetition = "league" | "cup" | "caf" | "supercup";

/** The money, in euros. Identical in every league and every season. */
export const PRIZE_MONEY = {
  /** by finishing position in the league */
  league: { 1: 35_000_000, 2: 20_000_000, 3: 10_000_000, 4: 5_000_000 } as Record<number, number>,
  /** winning the CAF Champions League */
  caf: 50_000_000,
  /** winning the national knockout cup (Egypt Cup in Egypt) */
  cup: 20_000_000,
  /** losing the national knockout cup final */
  cupRunnerUp: 10_000_000,
  /** winning the Super Cup */
  supercup: 20_000_000,
  /** losing the Super Cup final */
  supercupRunnerUp: 10_000_000,
  /** winning the Super Cup third-place match */
  supercupThird: 5_000_000,
} as const;

/**
 * The first final that pays its own money.
 *
 * From this moment the cup pays when its final is played: the winner and the club it beat, into
 * the balance of the season it was won in, and the season-end payout then leaves the cup alone.
 * A final played before it keeps the old payout (the season end pays that winner, nothing to the
 * runner-up), so the rule never reaches back into a season that was already settled.
 */
export const CUP_PRIZE_FROM = "2026-12-29T00:00:00Z";

/** The positions the league pays. */
export const PAID_POSITIONS = [1, 2, 3, 4] as const;

/** One club's prize for one competition in one season. */
export type PrizeLine = {
  competition: PrizeCompetition;
  /** the competition as the manager sees it: "League", "Egypt Cup", "CAF Champions League", "Super Cup" */
  label: string;
  /** the finishing position, for the league places only */
  position?: number;
  clubId: string;
  amount: number;
};

/** A whole season's payouts, for every club that earned one. */
export type SeasonPrizes = {
  season: string;
  lines: PrizeLine[];
  /** the total paid out across every club */
  total: number;
};

/** What the league place is worth, or 0 outside the paid positions. */
export function leaguePrizeFor(position: number): number {
  return PRIZE_MONEY.league[position] ?? 0;
}

/** "League winner", "League runners-up", "Third place", "Fourth place". */
export function leaguePlaceLabel(position: number): string {
  if (position === 1) return "League winner";
  if (position === 2) return "League runners-up";
  if (position === 3) return "Third place";
  if (position === 4) return "Fourth place";
  return `League position ${position}`;
}

export type SeasonResult = {
  season: string;
  /** the final league table, best first */
  table: { clubId: string }[];
  /** the knockout cup winner, if the cup was played to the end */
  cupWinner?: string | null;
  /** the CAF Champions League winner, if it was played to the end */
  cafWinner?: string | null;
  /** the Super Cup winner, if it was played */
  superCupWinner?: string | null;
  /** the club beaten in the Super Cup final */
  superCupRunnerUp?: string | null;
  /** the club that won the Super Cup third-place match */
  superCupThird?: string | null;
  /** the cup's own name for this league: "Egypt Cup", "DFB-Pokal"... */
  cupLabel?: string;
  /** the Super Cup's own name for this league */
  superCupLabel?: string;
  /** the CAF competition's own name */
  cafLabel?: string;
};

/**
 * Every prize the season pays, to every club that earned one. A club can appear
 * more than once: the league pays a place and a cup pays a win, both to the
 * treasury, so the caller sums by club.
 */
export function seasonPrizeLines(result: SeasonResult): PrizeLine[] {
  const lines: PrizeLine[] = [];

  PAID_POSITIONS.forEach((position) => {
    const club = result.table[position - 1];
    if (!club) return;
    lines.push({
      competition: "league",
      label: leaguePlaceLabel(position),
      position,
      clubId: club.clubId,
      amount: leaguePrizeFor(position),
    });
  });

  if (result.cupWinner) {
    lines.push({ competition: "cup", label: result.cupLabel ?? "Cup winner", clubId: result.cupWinner, amount: PRIZE_MONEY.cup });
  }
  if (result.cafWinner) {
    lines.push({ competition: "caf", label: result.cafLabel ?? "CAF Champions League winner", clubId: result.cafWinner, amount: PRIZE_MONEY.caf });
  }
  if (result.superCupWinner) {
    lines.push({ competition: "supercup", label: result.superCupLabel ?? "Super Cup winner", clubId: result.superCupWinner, amount: PRIZE_MONEY.supercup });
  }
  if (result.superCupRunnerUp) {
    lines.push({ competition: "supercup", label: "Super Cup runners-up", clubId: result.superCupRunnerUp, amount: PRIZE_MONEY.supercupRunnerUp });
  }
  if (result.superCupThird) {
    lines.push({ competition: "supercup", label: "Super Cup third place", clubId: result.superCupThird, amount: PRIZE_MONEY.supercupThird });
  }

  return lines;
}

/** The whole season, ready for the season-end screen. */
export function seasonPrizes(result: SeasonResult): SeasonPrizes {
  const lines = seasonPrizeLines(result);
  return { season: result.season, lines, total: lines.reduce((sum, line) => sum + line.amount, 0) };
}

/** What one club was paid in a season, and for what. */
export function prizesForClub(prizes: SeasonPrizes, clubId: string): { lines: PrizeLine[]; total: number } {
  const lines = prizes.lines.filter((line) => line.clubId === clubId);
  return { lines, total: lines.reduce((sum, line) => sum + line.amount, 0) };
}

/** Every prize across several seasons: what the treasury carries into this one. */
export function carriedPrizeMoney(seasons: SeasonPrizes[], clubId: string): number {
  return seasons.reduce((sum, season) => sum + prizesForClub(season, clubId).total, 0);
}

/* ---------- the payout ---------- */

import type { SupabaseClient } from "@supabase/supabase-js";

/** The Egyptian Super Cup: the top four, two semi-finals, the final and the third-place match. */
const EGYPT_SUPER_CUP = "egypt-super-cup";

/**
 * The three clubs the Super Cup pays: the winner of the final, the club it beat,
 * and the winner of the third-place match. A room keeps its competitions in
 * caf_ties under the room; a career played alone keeps them in continental_matches
 * under the manager. Nothing is invented: a match that has not been played pays nobody.
 */
export async function superCupPlaces(
  client: SupabaseClient,
  userId: string,
  season: string,
  roomId?: string | null
): Promise<{ winner: string | null; runnerUp: string | null; third: string | null }> {
  if (roomId) {
    try {
      const { data } = await client
        .from("caf_ties")
        .select("round_no, home_club, away_club, winner")
        .eq("room_id", roomId)
        .eq("comp_id", EGYPT_SUPER_CUP)
        .eq("season", season);
      const ties = (data ?? []) as { round_no: number; home_club: string; away_club: string; winner: string | null }[];
      const final = ties.find((t) => t.round_no === 1 && !!t.winner);
      const third = ties.find((t) => t.round_no === 2 && !!t.winner);
      return {
        winner: final?.winner ?? null,
        runnerUp: final ? (final.winner === final.home_club ? final.away_club : final.home_club) : null,
        third: third?.winner ?? null,
      };
    } catch {
      return { winner: null, runnerUp: null, third: null };
    }
  }

  const [winner, runnerUp, third] = await Promise.all([
    knockoutWinner(client, "continental_matches", userId, season, [EGYPT_SUPER_CUP], 1),
    knockoutLoser(client, "continental_matches", userId, season, [EGYPT_SUPER_CUP], 1),
    knockoutWinner(client, "continental_matches", userId, season, [EGYPT_SUPER_CUP], 2),
  ]);
  return { winner, runnerUp, third };
}

/**
 * The winner of a knockout competition in a season, taken from its last
 * completed tie. Nothing is invented: a competition that has not been played to
 * its final has no winner and pays nobody.
 */
export async function knockoutWinner(
  client: SupabaseClient,
  table: "cup_matches" | "continental_matches",
  userId: string,
  season: string,
  compIds?: string[],
  roundNo?: number,
): Promise<string | null> {
  let query = client
    .from(table)
    .select("winner, round_no, comp_id")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("status", "completed")
    .not("winner", "is", null)
    .order("round_no", { ascending: false })
    .limit(1);
  if (compIds && compIds.length) query = query.in("comp_id", compIds);
  if (roundNo !== undefined) query = query.eq("round_no", roundNo);
  const { data } = await query;
  return (data?.[0]?.winner as string | undefined) ?? null;
}

/** The club beaten in one tie: the winner's opponent, for the round that has a winner. */
export async function knockoutLoser(
  client: SupabaseClient,
  table: "cup_matches" | "continental_matches",
  userId: string,
  season: string,
  compIds: string[],
  roundNo: number,
): Promise<string | null> {
  let query = client
    .from(table)
    .select("home_club, away_club, winner, round_no, comp_id")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("status", "completed")
    .eq("round_no", roundNo)
    .not("winner", "is", null)
    .limit(1);
  if (compIds.length) query = query.in("comp_id", compIds);
  const { data } = await query;
  const row = data?.[0] as { home_club?: string; away_club?: string; winner?: string } | undefined;
  if (!row?.winner) return null;
  return row.winner === row.home_club ? (row.away_club ?? null) : (row.home_club ?? null);
}

/**
 * Writes the season's prizes once. The unique key is the season, the club and the
 * competition, so a retry, a reload or a second visit writes nothing new.
 */
export async function paySeasonPrizes(
  client: SupabaseClient,
  userId: string,
  leagueId: string,
  prizes: SeasonPrizes,
): Promise<void> {
  if (!prizes.lines.length) return;
  const rows = prizes.lines.map((line) => ({
    user_id: userId,
    season: prizes.season,
    league_id: leagueId,
    club_id: line.clubId,
    competition: line.competition,
    position: line.position ?? null,
    amount: line.amount,
  }));
  try {
    await client
      .from("season_prizes")
      .upsert(rows, { onConflict: "user_id,season,league_id,club_id,competition", ignoreDuplicates: true });
  } catch {
    /* the breakdown still shows what the season earned */
  }
}

/** Every prize already paid in a season, for the season-end screen. */
export async function loadSeasonPrizes(
  client: SupabaseClient,
  userId: string,
  season: string,
  leagueId: string,
): Promise<SeasonPrizes> {
  const { data } = await client
    .from("season_prizes")
    .select("club_id, competition, position, amount")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("league_id", leagueId);
  const lines: PrizeLine[] = (data ?? []).map((r) => ({
    competition: r.competition as PrizeCompetition,
    label:
      r.competition === "league"
        ? leaguePlaceLabel(r.position ?? 0)
        : r.competition === "cup"
          ? Number(r.amount) === PRIZE_MONEY.cupRunnerUp
            ? "Cup runners-up"
            : "Cup winner"
          : r.competition === "caf"
            ? "CAF Champions League winner"
            : Number(r.amount) === PRIZE_MONEY.supercupThird
              ? "Super Cup third place"
              : Number(r.amount) === PRIZE_MONEY.supercupRunnerUp
                ? "Super Cup runners-up"
                : "Super Cup winner",
    position: r.position ?? undefined,
    clubId: r.club_id as string,
    amount: Number(r.amount),
  }));
  return { season, lines, total: lines.reduce((sum, l) => sum + l.amount, 0) };
}

/**
 * What the club's treasury holds in a season: every prize it has banked up to and
 * including this one. The cup is paid when its final is played, so its money is in
 * the balance of the same season; the league places and the rest are written at the
 * season's end and join it there.
 */
export async function loadCarriedPrizeMoney(
  client: SupabaseClient,
  userId: string,
  clubId: string,
  season: string,
): Promise<number> {
  const { data } = await client
    .from("season_prizes")
    .select("season, amount")
    .eq("user_id", userId)
    .eq("club_id", clubId)
    .lte("season", season);
  return (data ?? []).reduce((sum, r) => sum + Number(r.amount), 0);
}

/**
 * Whether this manager's cup money for a season is already written, so the season-end payout
 * leaves the cup alone instead of writing the winner's line a second time.
 */
export async function cupPrizePaid(
  client: SupabaseClient,
  userId: string,
  season: string,
  leagueId: string,
): Promise<boolean> {
  const { data } = await client
    .from("season_prizes")
    .select("id")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("league_id", leagueId)
    .eq("competition", "cup")
    .limit(1);
  return !!(data && data.length);
}

/**
 * The cup's money, paid when the final is played rather than at the season's end: the
 * winner and the club it beat, both into the acting manager's ledger the way the
 * season-end breakdown writes them. The unique key (manager, season, league, club,
 * competition) makes a reload, a second visit or the season-end payout itself write
 * nothing new, so the same prize can never be paid twice.
 */
export async function payCupPrizes(
  client: SupabaseClient,
  opts: { userId: string; leagueId: string; season: string; winner: string | null; runnerUp: string | null },
): Promise<void> {
  const lines: PrizeLine[] = [];
  if (opts.winner) {
    lines.push({ competition: "cup", label: "Cup winner", clubId: opts.winner, amount: PRIZE_MONEY.cup });
  }
  if (opts.runnerUp) {
    lines.push({ competition: "cup", label: "Cup runners-up", clubId: opts.runnerUp, amount: PRIZE_MONEY.cupRunnerUp });
  }
  if (!lines.length) return;
  const rows = lines.map((line) => ({
    user_id: opts.userId,
    season: opts.season,
    league_id: opts.leagueId,
    club_id: line.clubId,
    competition: line.competition,
    position: null,
    amount: line.amount,
  }));
  try {
    await client
      .from("season_prizes")
      .upsert(rows, { onConflict: "user_id,season,league_id,club_id,competition", ignoreDuplicates: true });
  } catch {
    /* the cup still shows its winner; the season end pays it if this write was lost */
  }
}
