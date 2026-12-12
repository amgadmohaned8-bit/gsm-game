// @ts-nocheck
/* A continental tie opens only once the domestic league season is over.
   Until every matchday has been played there is no final table, so there is
   nothing to qualify from, and a CAF or European round cannot be reached
   early. A standalone continental career has no league to finish, so it is
   never held back. */

import { leagueOf } from "./leaguesCatalog.ts";

/** the matchdays a league season runs to: 34 for Germany, 38 in the other domestic leagues */
export function leagueRounds(leagueId: string | null | undefined): number {
  return leagueOf(leagueId ?? "")?.rounds ?? 38;
}

/** has the manager's league season been played out? */
export function leagueSeasonOver(played: number, leagueId: string | null | undefined): boolean {
  return played >= leagueRounds(leagueId);
}
