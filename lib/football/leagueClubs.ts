/**
 * Every club of every league in one place.
 *
 * `clubs` (lib/football/clubs) is the Premier League. Other leagues keep their
 * clubs in their own file and are joined here. Use:
 *   allClubs          to look any club up by id (names, logos),
 *   clubsOfLeague(id) for the clubs that play in one league,
 *   leagueOfClub(id)  to know which league a club belongs to.
 * To add a league: put its clubs in a file like egypt.ts and add it to LEAGUE_CLUBS.
 */

import { clubs as premierClubs } from "@/lib/football/clubs";
import { egyptClubs } from "@/lib/football/egypt";
import { bundesligaClubs } from "@/lib/football/bundesliga";
import { laligaClubs } from "@/lib/football/laliga";
import { serieaClubs } from "@/lib/football/seriea";
import { africanClubs } from "@/lib/football/africa";
import { europeanClubs } from "@/lib/football/europeClubs";
import { secondTier } from "@/lib/football/secondTier";
import { baseLeague } from "@/lib/football/leagueIds";

export type LeagueClub = { id: string; name: string; city: string; stadium: string; logo: string };

const LEAGUE_CLUBS: Record<string, LeagueClub[]> = {
  "premier-league": premierClubs as LeagueClub[],
  "egyptian-premier-league": egyptClubs,
  "la-liga": laligaClubs,
  "serie-a": serieaClubs,
  "bundesliga": bundesligaClubs,
};

/* The division below each league (lib/football/secondTier): its clubs are not in the league, so
   they are not in LEAGUE_CLUBS - they are here so a club that has just come up has a name, a city
   and a crest on every screen that looks one up. */
const SECOND_TIER = Object.entries(secondTier).flatMap(([league, list]) =>
  list.map((c) => ({ ...c, league }))
);

// the African cup clubs belong to no league: they are only here so names and logos can be looked up
export const allClubs: LeagueClub[] = [...Object.values(LEAGUE_CLUBS).flat(), ...SECOND_TIER, ...africanClubs, ...europeanClubs];

const owner = new Map<string, string>();
for (const [league, list] of Object.entries(LEAGUE_CLUBS)) for (const c of list) owner.set(c.id, league);
/* A club of the division below belongs to the same league as far as every lookup is concerned: it
   is the league it would come up into, which is where its name, its board and its table live. */
for (const c of SECOND_TIER) owner.set(c.id, c.league);

export const clubsOfLeague = (leagueId: string | null | undefined): LeagueClub[] => LEAGUE_CLUBS[baseLeague(leagueId) || "premier-league"] ?? LEAGUE_CLUBS["premier-league"];
export const leagueOfClub = (clubId: string | null | undefined): string => (clubId && owner.get(clubId)) || "premier-league";
export const hasClubs = (leagueId: string) => !!LEAGUE_CLUBS[baseLeague(leagueId)]?.length;

/**
 * Every club that can play in a league, the division below included: the club's own level is
 * ranked against these (the board's strength rank, a promoted side's targets), never against the
 * twenty alone, or a club that has just come up would rank nowhere.
 */
export const poolOfLeague = (leagueId: string | null | undefined): LeagueClub[] => [
  ...clubsOfLeague(leagueId),
  ...(secondTier[baseLeague(leagueId) || "premier-league"] ?? []),
];
