/**
 * Promotion and relegation.
 *
 * The league is a list of clubs that used to be fixed forever: the same twenty played every
 * season, so the board's "stay up" could never happen to anybody. This is the rule that moves
 * them: the bottom clubs of a finished season go down and the best of the division below come
 * up, so the league keeps its size and its places change hands.
 *
 * HOW IT DECIDES
 *  - The clubs that go down are the last `relegationSpots` of the finished season's table, worst
 *    first. Nothing else is read: not the club's name, not its rating, not who manages it.
 *  - The clubs that come up are the best of the second division for that same season
 *    (lib/football/secondTier.ts). That division is not played in the game, so its season is a
 *    form figure per club: the club's own level (rating) plus a form between -3 and +3 that the
 *    season and the club decide. The same season gives the same three clubs on every device, in
 *    every room, on the server and in the browser - which is what keeps a shared league whole:
 *    every member works out the same new list, so the room's fixtures still fit everybody.
 *  - A league with no second division (every league but Egypt so far) moves nobody: the plan is
 *    the same list of clubs it started with.
 *  - Nobody is relegated that cannot be replaced: if the division below has fewer clubs left
 *    than the drop zone, only that many go down.
 *
 * WHAT IT DOES NOT DO
 *  - It does not touch results, trophies or money. It only says which clubs play the next season.
 *  - It stores nothing. The next season's fixtures carry the club list, and every screen reads the
 *    clubs of a season from that season's own matches (see lib/football/table.ts).
 */

import { clubsOfLeague } from "@/lib/football/leagueClubs";
import { secondTierOf } from "@/lib/football/secondTier";

/** How many clubs go down, and the same number come up. Three in a twenty-club league, two in an eighteen. */
export function relegationSpots(leagueId: string | null | undefined): number {
  const size = clubsOfLeague(leagueId).length;
  if (size >= 20) return 3;
  if (size >= 18) return 2;
  return 0;
}

/** A fixed number from a text, the same everywhere: no Math.random, no locale. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * A second-division club's form in one season, from -3 to +3 in whole points.
 * The season is the seed, so the same season gives the same answer to everybody.
 */
export function secondTierForm(season: string, clubId: string): number {
  return Math.round((hash(`${season}|${clubId}`) * 2 - 1) * 3);
}

/** The second division's order for a season, best first: level plus that season's form. */
export function secondTierOrder(leagueId: string | null | undefined, season: string) {
  return secondTierOf(leagueId)
    .map((club) => ({ club, form: secondTierForm(season, club.id), score: club.rating + secondTierForm(season, club.id) }))
    /* level first, then the season's form, then the id: the same order on every device */
    .sort((a, b) => b.score - a.score || (a.club.id < b.club.id ? -1 : a.club.id > b.club.id ? 1 : 0));
}

/** The clubs that come up for a season: the best of the division below that are not already up. */
export function promotedFrom(
  leagueId: string | null | undefined,
  season: string,
  count: number,
  playing: string[] = []
): string[] {
  if (count <= 0) return [];
  const up = new Set(playing);
  return secondTierOrder(leagueId, season)
    .map((row) => row.club.id)
    .filter((id) => !up.has(id))
    .slice(0, count);
}

export type SeasonPlan = {
  /** the clubs that play the next season, in the order they will be drawn into fixtures */
  clubs: string[];
  /** the clubs that went down, worst first */
  relegated: string[];
  /** the clubs that came up, best first */
  promoted: string[];
};

/**
 * The next season's clubs, from the finished season's table (best first) and the season that
 * just ended. `finalTable` is the table as the game ranks it (see calculateStandings); a plain
 * list of club ids in finishing order is the same thing.
 */
export function nextSeasonPlan(
  leagueId: string | null | undefined,
  finalTable: (string | { clubId: string })[],
  season: string
): SeasonPlan {
  const played = finalTable.map((row) => (typeof row === "string" ? row : row.clubId)).filter(Boolean);
  const spots = relegationSpots(leagueId);
  /* a table too short to be a season (a partial read, a cup, one club's matches) moves nobody */
  if (spots === 0 || played.length < spots + 4) return { clubs: played, relegated: [], promoted: [] };

  const pool = secondTierOf(leagueId).filter((club) => !played.includes(club.id));
  const going = Math.min(spots, pool.length);
  if (going === 0) return { clubs: played, relegated: [], promoted: [] };

  const relegated = played.slice(played.length - going);
  const survivors = played.slice(0, played.length - going);
  const promoted = promotedFrom(leagueId, season, going, played);
  return { clubs: [...survivors, ...promoted], relegated, promoted };
}
