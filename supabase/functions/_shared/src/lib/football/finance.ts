// @ts-nocheck
/**
 * GSM club finances.
 *
 * Nothing here is stored: the balance is calculated from the club's tier and
 * the matches it has completed, so it always agrees with the league table.
 * Change the numbers in `tierProfiles` to balance the game.
 */

import { egyptTiers } from "./egypt.ts";

export type ClubTier = "elite" | "mid" | "small";

/** How rich each club is. Strong club = big money, weak club = little. */
export const clubTiers: Record<string, ClubTier> = {
  "man-city": "elite",
  liverpool: "elite",
  arsenal: "elite",
  chelsea: "elite",
  "man-united": "elite",
  tottenham: "elite",

  newcastle: "mid",
  "aston-villa": "mid",
  brighton: "mid",
  "crystal-palace": "mid",
  everton: "mid",
  fulham: "mid",
  leeds: "mid",
  "nottingham-forest": "mid",
  brentford: "mid",
  bournemouth: "mid",

  coventry: "small",
  "hull-city": "small",
  ipswich: "small",
  sunderland: "small",
};

export type TierProfile = {
  label: string;
  note: string;
  /** balance before the first match of the season */
  openingBalance: number;
  /** income, every round */
  tv: number;
  sponsors: number;
  /** income, home matches only */
  gate: number;
  /** income, win (a draw pays a third) */
  prize: number;
  /** expenses, every round */
  wages: number;
  operations: number;
  /** expenses, win */
  bonuses: number;
};

export const tierProfiles: Record<ClubTier, TierProfile> = {
  elite: {
    label: "Elite budget",
    note: "Global brand and a packed stadium, but the wage bill is huge. Sell before you buy.",
    openingBalance: 45_000_000,
    tv: 3_000_000,
    sponsors: 2_000_000,
    gate: 2_500_000,
    prize: 1_000_000,
    wages: 4_500_000,
    operations: 1_000_000,
    bonuses: 500_000,
  },
  mid: {
    label: "Mid budget",
    note: "A solid club with room to grow, if you spend carefully.",
    openingBalance: 20_000_000,
    tv: 2_000_000,
    sponsors: 1_000_000,
    gate: 1_200_000,
    prize: 500_000,
    wages: 2_400_000,
    operations: 500_000,
    bonuses: 300_000,
  },
  small: {
    label: "Tight budget",
    note: "Little money. Every pound has to count.",
    openingBalance: 8_000_000,
    tv: 1_500_000,
    sponsors: 500_000,
    gate: 600_000,
    prize: 300_000,
    wages: 1_400_000,
    operations: 350_000,
    bonuses: 150_000,
  },
};

/** Every club starts with this much more than its tier says (euros). */
export const openingBonusAll = 103_000_000;

/** Extra money for one club on top of the tier and the bonus for everybody (euros). Change a number here to change that club's budget. */
export const openingExtra: Record<string, number> = {
  arsenal: 100_000_000, // elite 45M + 100M for everybody + 100M = 245M
  "man-united": 205_000_000, // elite 45M + 100M for everybody + 205M = 350M
};

export function getTier(clubId: string | null | undefined): ClubTier {
  return (clubId && (clubTiers[clubId] ?? egyptTiers[clubId])) || "mid";
}

/** What every league match pays the club, whatever its size: win 3M, draw 2M, loss 1M. A win by three goals or more adds 1M, a clean sheet adds 0.5M. */
export function matchPrize(result: "win" | "draw" | "loss", goalsFor: number, goalsAgainst: number): number {
  const base = result === "win" ? 3_000_000 : result === "draw" ? 2_000_000 : 1_000_000;
  const big = result === "win" && goalsFor - goalsAgainst >= 3 ? 1_000_000 : 0;
  const clean = goalsAgainst === 0 ? 500_000 : 0;
  return base + big + clean;
}

export type FinanceMatch = {
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  matchday: number;
  /** when the match was played, so a deal made later does not pay for it */
  played_at?: string | null;
};

export type LedgerEntry = {
  matchday: number;
  opponentId: string;
  home: boolean;
  goalsFor: number;
  goalsAgainst: number;
  result: "win" | "draw" | "loss";
  income: { tv: number; sponsors: number; deals: number; gate: number; prize: number };
  expenses: { wages: number; operations: number; bonuses: number };
  totalIncome: number;
  totalExpenses: number;
  net: number;
  balanceAfter: number;
};

export type FinanceSummary = {
  tier: ClubTier;
  profile: TierProfile;
  opening: number;
  /** sales minus signings, already inside opening */
  transfersNet: number;
  /** what the FIFA president took from or gave to the club, already inside opening */
  federationNet: number;
  /** season prize money earned before this season, already inside opening */
  prizesCarried: number;
  balance: number;
  totalIncome: number;
  totalExpenses: number;
  net: number;
  incomeByType: { tv: number; sponsors: number; deals: number; gate: number; prize: number };
  expensesByType: { wages: number; operations: number; bonuses: number };
  ledger: LedgerEntry[];
  /** what a typical home / away round is worth, for the "next round" hint */
  perRound: { home: number; away: number };
};

export function buildFinance(
  clubId: string,
  matches: FinanceMatch[],
  /** money in or out of the club through transfers (sales minus signings) */
  transfersNet = 0,
  /** money in or out of the club through the FIFA president's acts, in euros */
  federationNet = 0,
  /** prize money the club banked at the end of earlier seasons, in euros */
  prizesCarried = 0,
  /** what the club's own sponsor deals pay for a win, in euros. Nothing for a draw or a loss. */
  sponsorDealsPerWin = 0,
  /** the moment those deals started paying: wins played before it earn nothing */
  sponsorDealsSince = ""
): FinanceSummary {
  const tier = getTier(clubId);
  const p = tierProfiles[tier];

  const played = matches
    .filter(
      (m) =>
        m.status === "completed" &&
        m.home_score !== null &&
        m.away_score !== null &&
        (m.home_club === clubId || m.away_club === clubId)
    )
    .sort((a, b) => a.matchday - b.matchday);

  // Egyptian league: no gift, small 11M / mid 8M / big 6M (3,000,000 more than before, at the
  // manager's instruction, so every club in his game is richer by the same amount). Other
  // leagues are unchanged.
  const egyptOpening = { small: 11_000_000, mid: 8_000_000, elite: 6_000_000 } as const;
  const opening = clubId && clubId in egyptTiers
    ? egyptOpening[egyptTiers[clubId]]
    : p.openingBalance + openingBonusAll + (openingExtra[clubId] ?? 0);
  let balance = opening + prizesCarried + transfersNet + federationNet;
  const incomeByType = { tv: 0, sponsors: 0, deals: 0, gate: 0, prize: 0 };
  const expensesByType = { wages: 0, operations: 0, bonuses: 0 };
  const dealsStart = Date.parse(sponsorDealsSince);
  const dealsFrom = Number.isFinite(dealsStart) ? dealsStart : 0;

  const ledger: LedgerEntry[] = played.map((m) => {
    const home = m.home_club === clubId;
    const goalsFor = (home ? m.home_score : m.away_score) as number;
    const goalsAgainst = (home ? m.away_score : m.home_score) as number;
    const result =
      goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw";

    const income = {
      tv: p.tv,
      // the club's own flat sponsor money, kept until the per-win deals have built up
      sponsors: p.sponsors,
      // the deals pay for the wins from the moment they were made, never for the ones before
      deals:
        result === "win" && sponsorDealsPerWin > 0 && !!m.played_at && Date.parse(m.played_at as string) >= dealsFrom
          ? sponsorDealsPerWin
          : 0,
      gate: home ? p.gate : 0,
      prize: matchPrize(result, goalsFor, goalsAgainst),
    };
    const expenses = {
      wages: p.wages,
      operations: p.operations,
      bonuses: result === "win" ? p.bonuses : 0,
    };

    const totalIncome = income.tv + income.sponsors + income.deals + income.gate + income.prize;
    const totalExpenses = expenses.wages + expenses.operations + expenses.bonuses;
    const net = totalIncome - totalExpenses;
    balance += net;

    incomeByType.tv += income.tv;
    incomeByType.sponsors += income.sponsors;
    incomeByType.deals += income.deals;
    incomeByType.gate += income.gate;
    incomeByType.prize += income.prize;
    expensesByType.wages += expenses.wages;
    expensesByType.operations += expenses.operations;
    expensesByType.bonuses += expenses.bonuses;

    return {
      matchday: m.matchday,
      opponentId: home ? m.away_club : m.home_club,
      home,
      goalsFor,
      goalsAgainst,
      result,
      income,
      expenses,
      totalIncome,
      totalExpenses,
      net,
      balanceAfter: balance,
    };
  });

  const totalIncome = Object.values(incomeByType).reduce((a, b) => a + b, 0);
  const totalExpenses = Object.values(expensesByType).reduce((a, b) => a + b, 0);

  const base = p.tv + p.sponsors - p.wages - p.operations;

  return {
    tier,
    profile: p,
    opening: opening + prizesCarried + transfersNet + federationNet,
    transfersNet,
    federationNet,
    prizesCarried,
    balance,
    totalIncome,
    totalExpenses,
    net: totalIncome - totalExpenses,
    incomeByType,
    expensesByType,
    ledger,
    perRound: { home: base + p.gate, away: base },
  };
}

/** The step the finances screen prints in: one tenth of a million. */
export const MONEY_STEP = 100_000;
const onGrid = (value: number) => Math.round(value / MONEY_STEP) * MONEY_STEP;

export type FinanceDisplay = {
  opening: number;
  incomeByType: FinanceSummary["incomeByType"];
  expensesByType: FinanceSummary["expensesByType"];
  totalIncome: number;
  totalExpenses: number;
  net: number;
  balance: number;
  ledger: LedgerEntry[];
};

/**
 * The books exactly as the screen prints them.
 *
 * Every figure is put on the step the screen shows (a tenth of a million) before it is added up,
 * and every total is the sum of those figures: the five income lines add up to Income, the three
 * spending lines to Spending, Income less Spending is the Net, and Opening plus Net is the Balance
 * - and the last row of the ledger lands on that same balance. Rounding the lines and the totals
 * separately is what made the screen read "Opening €2.6M + Net €137.8M" beside a balance of
 * €140.5M: each number was right on its own and the column did not add up.
 */
export function displayFinance(f: FinanceSummary): FinanceDisplay {
  const incomeByType = { tv: 0, sponsors: 0, deals: 0, gate: 0, prize: 0 };
  const expensesByType = { wages: 0, operations: 0, bonuses: 0 };
  let running = onGrid(f.opening);
  const ledger = f.ledger.map((entry) => {
    const income = {
      tv: onGrid(entry.income.tv),
      sponsors: onGrid(entry.income.sponsors),
      deals: onGrid(entry.income.deals),
      gate: onGrid(entry.income.gate),
      prize: onGrid(entry.income.prize),
    };
    const expenses = {
      wages: onGrid(entry.expenses.wages),
      operations: onGrid(entry.expenses.operations),
      bonuses: onGrid(entry.expenses.bonuses),
    };
    const totalIncome = income.tv + income.sponsors + income.deals + income.gate + income.prize;
    const totalExpenses = expenses.wages + expenses.operations + expenses.bonuses;
    for (const k of Object.keys(incomeByType) as (keyof typeof incomeByType)[]) incomeByType[k] += income[k];
    for (const k of Object.keys(expensesByType) as (keyof typeof expensesByType)[]) expensesByType[k] += expenses[k];
    const net = totalIncome - totalExpenses;
    running += net;
    return { ...entry, income, expenses, totalIncome, totalExpenses, net, balanceAfter: running };
  });
  const totalIncome = Object.values(incomeByType).reduce((a, b) => a + b, 0);
  const totalExpenses = Object.values(expensesByType).reduce((a, b) => a + b, 0);
  return {
    opening: onGrid(f.opening),
    incomeByType,
    expensesByType,
    totalIncome,
    totalExpenses,
    net: totalIncome - totalExpenses,
    balance: running,
    ledger,
  };
}

/** 250000000 -> "€250.0M", 850000 -> "€850K", -1200000 -> "-€1.2M".
 *  `decimals` is for a column whose numbers have to add up on screen: at one decimal, three
 *  figures rounded apart can miss each other by 0.1M, and the row then looks like a mistake. */
export function formatMoney(value: number, showSign = false, decimals = 1): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : showSign && value > 0 ? "+" : "";
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(decimals)}M`;
  if (abs >= 1_000) return `${sign}€${Math.round(abs / 1_000)}K`;
  return `${sign}€${abs}`;
}
