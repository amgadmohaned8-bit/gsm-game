/**
 * The engine's options for one match between two clubs, given every manager's plan in the room.
 *
 * It lives on its own so the cup, European and continental modules can use it without importing
 * strength itself: strength reads the transfer state, which reads them, and a value import both
 * ways leaves one of the modules half-built when the browser first runs it.
 */
import type { SimOptions } from "@/lib/football/matchSim";
import { aiStyle, matchup } from "@/lib/football/tactics";
import type { SimContext } from "@/lib/football/strength";

/**
 * The engine's options for one match between two clubs, given every manager's plan in the room.
 *
 * A club with a manager plays with his eleven, his style, his cards and his jobs, and the style
 * match-up is folded into each manager's points so each side faces the other's real style. A club
 * with no manager is left out of the options entirely and the engine plays it as a computer club.
 */
export function simOptionsFor(
  home: string,
  away: string,
  sim?: SimContext,
  fixed?: { home: number; away: number }
): SimOptions {
  const bonus = sim?.bonus ?? {};
  const planOf = (club: string) => sim?.plans?.[club];
  const human = (club: string) => !!planOf(club) || sim?.myClub === club;
  const styleOf = (club: string) => planOf(club)?.style ?? (sim?.myClub === club ? sim?.style : undefined);
  const cardsOf = (club: string) => planOf(club)?.cards ?? (sim?.myClub === club ? sim?.cards : undefined);
  const xiOf = (club: string) => planOf(club)?.xi ?? (sim?.myClub === club ? sim?.xi : undefined);
  const jobOf = (club: string, key: "penalty" | "freeKick" | "corner") =>
    planOf(club)?.[key] ?? (sim?.myClub === club ? sim?.[key] : undefined);
  const points = (club: string, opp: string) => {
    const base = bonus[club] ?? 0;
    const st = styleOf(club);
    if (!human(club) || !st) return base;
    return base + matchup(st, styleOf(opp) ?? aiStyle(opp));
  };
  const side = (club: string, prefix: "home" | "away") => {
    const out: Record<string, unknown> = {};
    if (human(club)) {
      const st = styleOf(club);
      const cd = cardsOf(club);
      const xi = xiOf(club);
      if (st) out[`${prefix}Style`] = st;
      if (cd) out[`${prefix}Cards`] = cd;
      if (xi) out[`${prefix}Xi`] = xi;
    }
    const pen = jobOf(club, "penalty");
    if (pen) out[`${prefix}Pen`] = pen;
    const fk = jobOf(club, "freeKick");
    if (fk) out[`${prefix}FK`] = fk;
    const co = jobOf(club, "corner");
    if (co) out[`${prefix}CO`] = co;
    return out;
  };
  return {
    ...(sim?.squads ? { squads: sim.squads } : {}),
    homeBonus: points(home, away),
    awayBonus: points(away, home),
    ...(fixed ? { fixed } : {}),
    ...side(home, "home"),
    ...side(away, "away"),
  } as SimOptions;
}

