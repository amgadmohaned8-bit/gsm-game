/**
 * The name of a competition as the manager sees it.
 *
 * The knockout cup is not called the same thing in every country, so every
 * screen that names it (the cup hub, the dashboard card, the tactics screen,
 * the fixtures list, the broadcast and the trophy) reads the name from here.
 * A league without its own entry keeps the plain "League Cup".
 */

import { baseLeague } from "./leagueIds";
import { KINDS, LEAGUE_OVERRIDES } from "./trophyCatalog";

/** "Egypt Cup", "DFB-Pokal", "Copa del Rey"... for the league's own knockout cup. */
export function cupTitle(leagueId?: string | null): string {
  const id = baseLeague(leagueId ?? "") ?? "";
  return LEAGUE_OVERRIDES[id]?.league_cup?.title ?? KINDS.league_cup.title;
}
