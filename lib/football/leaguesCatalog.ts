/**
 * Every league in the game. Add a league here and it shows up in the league
 * picker, in "Add a league" on the manager page and in the trophy room.
 * `available: false` shows it as "Coming soon".
 */

import { baseLeague } from "@/lib/football/leagueIds";

export type League = {
  id: string;
  name: string;
  country: string;
  logo: string;
  color: string;
  color2: string;
  available: boolean;
  clubs: number;
  rounds: number;
  blurb: string;
  /** shown instead of "clubs / matchdays" (used by cups) */
  facts?: [string, string][];
};

export const LEAGUES: League[] = [
  { id: "premier-league", name: "Premier League", country: "England", logo: "/league-logos/premier-league.png", color: "#7c3aed", color2: "#ec4899", available: true, clubs: 20, rounds: 38, blurb: "The most watched league on earth. Twenty clubs, no easy weekends." },
  { id: "egyptian-premier-league", name: "Egyptian Premier League", country: "Egypt", logo: "/league-logos/egyptian-premier-league.png", color: "#c9a227", color2: "#8a6a12", available: true, clubs: 20, rounds: 38, blurb: "Cairo derbies, packed stadiums and a title race that goes to the last day." },
  { id: "la-liga", name: "La Liga", country: "Spain", logo: "/league-logos/la-liga.png", color: "#f97316", color2: "#facc15", available: true, clubs: 20, rounds: 38, blurb: "Technical football and two giants at the top." },
  { id: "serie-a", name: "Serie A", country: "Italy", logo: "/league-logos/serie-a.png", color: "#2563eb", color2: "#22d3ee", available: true, clubs: 20, rounds: 38, blurb: "Tactical, patient, unforgiving." },
  { id: "bundesliga", name: "Bundesliga", country: "Germany", logo: "/league-logos/bundesliga.png", color: "#dc2626", color2: "#fb7185", available: true, clubs: 18, rounds: 34, blurb: "Full stadiums, fast attacks, big pressing. Eighteen clubs, thirty-four matchdays. There is no German cup in the game yet, so the cup route into Europe is not here: the top four go to the Champions League and fifth to the Europa League." },
];

/** Continental cups. Shown in the picker as "Coming soon" until they are built. */
export const CUPS: League[] = [
  { id: "caf-champions-league", name: "CAF Champions League", country: "Africa", logo: "/league-logos/caf-champions-league.png", color: "#caa24a", color2: "#5b3a00", available: true, clubs: 16, rounds: 9, blurb: "Africa's biggest club prize. The best of each league fight for the star.", facts: [["Top 2", "of Egypt qualify"], ["Groups", "then knockouts"]] },
  { id: "caf-confederation-cup", name: "CAF Confederation Cup", country: "Africa", logo: "/league-logos/caf-confederation-cup.png", color: "#e5cf2a", color2: "#1d6b3a", available: true, clubs: 16, rounds: 9, blurb: "The second continental cup, for the clubs just behind the champions.", facts: [["3rd & 4th", "of Egypt qualify"], ["Groups", "then knockouts"]] },
  // only offered once last season's two African cups have winners and one of them is your club
  { id: "caf-super-cup", name: "CAF Super Cup", country: "Africa", logo: "/trophies/caf-super-cup.png", color: "#c8d2dc", color2: "#3d4852", available: true, clubs: 2, rounds: 1, blurb: "One match, once a season: the CAF Champions League winners against the Confederation Cup winners.", facts: [["2 clubs", "one match"], ["Holders", "only"]] },
];

/** The European cups. You reach them by qualifying from the Premier League, so they are not in the league picker. */
export const EURO_CUPS: League[] = [
  { id: "ucl", name: "UEFA Champions League", country: "Europe", logo: "/club-logos/europe/ucl.png", color: "#1d4ed8", color2: "#0b1b4d", available: true, clubs: 36, rounds: 17, blurb: "Europe's biggest club prize. 36 clubs in one table, then the knockouts.", facts: [["Top 4", "of England qualify"], ["League phase", "then knockouts"]] },
  { id: "uel", name: "UEFA Europa League", country: "Europe", logo: "/club-logos/europe/uel.png", color: "#f97316", color2: "#3b1d00", available: true, clubs: 36, rounds: 17, blurb: "The second European cup. Same format, 36 clubs in one table.", facts: [["5th & 6th", "of England qualify"], ["League phase", "then knockouts"]] },
];

export const isCup = (id: string | null | undefined) => CUPS.some((c) => c.id === id) || EURO_CUPS.some((c) => c.id === id);

export const leagueOf = (rawId: string | null | undefined): League => leagueOfBase(baseLeague(rawId), rawId);
const leagueOfBase = (id: string | null | undefined, rawId: string | null | undefined): League =>
  LEAGUES.find((l) => l.id === id) ??
  CUPS.find((c) => c.id === id) ??
  EURO_CUPS.find((c) => c.id === id) ?? {
    id: rawId ?? "unknown",
    name: (id ?? "League").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    country: "",
    logo: "",
    color: "#7c3aed",
    color2: "#ec4899",
    available: false,
    clubs: 20,
    rounds: 38,
    blurb: "",
  };
