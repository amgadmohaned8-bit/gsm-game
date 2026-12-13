// @ts-nocheck
/* A continental tie opens only once the domestic league season is over.
   Until every matchday has been played there is no final table, so there is
   nothing to qualify from, and a CAF or European round cannot be reached
   early. A standalone continental career has no league to finish, so it is
   never held back. */

/** the matchdays a league season runs to: 34 for Germany, 38 in the other domestic leagues */
export function leagueRounds(leagueId: string | null | undefined): number {
  // kept here rather than read from the league catalog so the Edge Functions can
  // bundle this file without dragging the whole picker in with it
  return leagueId === "bundesliga" ? 34 : 38;
}

/** has the manager's league season been played out? */
export function leagueSeasonOver(played: number, leagueId: string | null | undefined): boolean {
  return played >= leagueRounds(leagueId);
}
