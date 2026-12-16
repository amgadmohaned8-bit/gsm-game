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
  /** winning the Super Cup */
  supercup: 20_000_000,
} as const;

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
