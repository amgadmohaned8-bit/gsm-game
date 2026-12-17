// @ts-nocheck
/**
 * A penalty shoot-out, taken by the players on the pitch.
 *
 * The shooters come from the eleven that played: the manager's chosen penalty taker first, then the
 * rest of the eleven, best first, keeper left out. Every kick is decided by the man taking it, so the
 * match report can name him. Best of five, then sudden death.
 */

export type Shooter = { id: string; name: string; rating: number };

export type ShootoutKick = { side: "home" | "away"; taker: string; scored: boolean; text: string };

export type ShootoutResult = {
  pensHome: number;
  pensAway: number;
  homeWins: boolean;
  kicks: ShootoutKick[];
  /** the line the report shows once it is over */
  finalText: string;
};

/** how likely this player is to score: a good taker converts most, a poor one is a coin flip */
export function conversionFor(rating: number): number {
  const p = 0.6 + (rating - 70) * 0.012;
  return Math.max(0.5, Math.min(0.92, p));
}

/** the order a side takes them in: the chosen taker, then the rest of the eleven, best first */
export function shootingOrder(eleven: Shooter[], chosen?: string | null): Shooter[] {
  const outfield = eleven.filter((p) => p && p.id);
  const first = chosen ? outfield.find((p) => p.id === chosen) : undefined;
  const rest = outfield.filter((p) => p.id !== first?.id).sort((a, b) => b.rating - a.rating);
  return first ? [first, ...rest] : rest;
}

export function runShootout(opts: {
  home: Shooter[];
  away: Shooter[];
  homeName: string;
  awayName: string;
  random: () => number;
}): ShootoutResult {
  const { home, away, random } = opts;
  const kicks: ShootoutKick[] = [];
  const pens = { home: 0, away: 0 };
  const taken = { home: 0, away: 0 };

  const take = (side: "home" | "away"): boolean => {
    const list = side === "home" ? home : away;
    const index = taken[side];
    const taker = list[index % list.length];
    taken[side] = index + 1;
    const scored = random() < conversionFor(taker.rating);
    if (scored) pens[side] += 1;
    kicks.push({
      side,
      taker: taker.name,
      scored,
      text: scored ? `${taker.name} scores his penalty.` : `${taker.name} misses his penalty.`,
    });
    return scored;
  };

  // best of five, stopping the moment one side cannot be caught
  for (let round = 0; round < 5; round++) {
    take("home");
    const homeLeft = 5 - taken.home;
    if (pens.home > pens.away + (5 - taken.away)) break;
    if (pens.away > pens.home + homeLeft) break;
    take("away");
    const awayLeft = 5 - taken.away;
    if (pens.home > pens.away + awayLeft) break;
    if (pens.away > pens.home + (5 - taken.home)) break;
  }

  // sudden death: both take one, and the first side to lead after a pair wins
  let guard = 0;
  while (pens.home === pens.away && guard < 20) {
    take("home");
    take("away");
    guard += 1;
  }

  const homeWins = pens.home > pens.away;
  const winnerName = homeWins ? opts.homeName : opts.awayName;
  const high = homeWins ? pens.home : pens.away;
  const low = homeWins ? pens.away : pens.home;
  return {
    pensHome: pens.home,
    pensAway: pens.away,
    homeWins,
    kicks,
    finalText: `Level after 90 minutes. ${winnerName} win ${high}-${low} on penalties.`,
  };
}
