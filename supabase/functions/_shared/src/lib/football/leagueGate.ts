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

/* The continental calendar. A continental round is played on the day after a chosen league
   matchday, and the whole league rests that day: no league fixture is scheduled on it.
   The nine rounds are spaced so they never share a day with a cup round (6, 12, 18, 24, 30),
   the group stage runs through the first half of the season, and the final is played with
   four league rounds still to come.

   Kept here rather than in schedule.ts because this file is bundled into the Edge Functions
   and must stay free of the club catalogues. */
export const CONT_AFTER_MATCHDAYS = [5, 9, 13, 17, 21, 25, 28, 31, 34] as const;

/** continental rounds kick off at 17:00 Cairo, two hours before the league's 19:00 */
export const CONT_KICKOFF_HOUR = 17;

/** the continental kick-off as it reads on screen, 17 -> "5:00 PM" */
export const CONT_KICKOFF_CLOCK = `${((CONT_KICKOFF_HOUR + 11) % 12) + 1}:00 ${CONT_KICKOFF_HOUR < 12 ? "AM" : "PM"}`;

/** the league matchday a continental round follows (round 0 is the first group matchday) */
export function continentalUnlock(roundNo: number): number {
  return CONT_AFTER_MATCHDAYS[roundNo] ?? CONT_AFTER_MATCHDAYS[CONT_AFTER_MATCHDAYS.length - 1];
}

/** has the manager played enough league rounds for this continental round to open? */
export function continentalOpen(played: number, roundNo: number): boolean {
  return played >= continentalUnlock(roundNo);
}
