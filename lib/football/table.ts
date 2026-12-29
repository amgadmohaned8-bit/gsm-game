/**
 * The league table. Same job as calculateStandings in lib/football/standings,
 * but it knows about every league: the table is built from the clubs of the
 * league the matches belong to (read from the first match), so an Egyptian
 * season never shows Premier League clubs.
 */

import { allClubs, clubsOfLeague, leagueOfClub } from "@/lib/football/leagueClubs";
import { relegationSpots } from "@/lib/football/divisions";

export type Match = {
  id: string;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  [key: string]: unknown;
};

export type StandingRow = {
  clubId: string;
  name: string;
  logo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
};

/** A fixed order that does not depend on the device's language: by character code. */
export function byCode(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

type Rankable = { points: number; gd: number; gf: number; clubId: string };

/**
 * The order every table in the game uses: points, then goal difference, then goals scored, then
 * whatever the competition adds itself (`extra`), then the club's id by character code.
 *
 * It is exported because the group tables of the cups rank clubs too, and they used to end in
 * `localeCompare`: that follows the phone's language, so the browser and the edge function could
 * put two clubs level on everything in a different order - and the top two of a group are the
 * ones that go through, so they could draw two different brackets.
 */
export function tableOrder<T extends Rankable>(x: T, y: T, extra?: (a: T, b: T) => number): number {
  return y.points - x.points || y.gd - x.gd || y.gf - x.gf || (extra ? extra(x, y) : 0) || byCode(x.clubId, y.clubId);
}

/**
 * The points a club has taken off, from the two places that take them: the room's president for
 * any club, and the bank for the manager's own.
 *
 * Every screen that ranks a league calls this, because they used to assemble it themselves and
 * three of them got a different answer: the management screen and the awards screen dropped the
 * president's deductions for the other clubs, and the awards' position is the one that pays the
 * prize money.
 */
export function deductionsFor(roomPoints: Record<string, number> | null | undefined, club: string | null | undefined, own: number): Record<string, number> {
  const out: Record<string, number> = { ...(roomPoints ?? {}) };
  if (club) out[club] = (out[club] ?? 0) + (own || 0);
  return out;
}

/**
 * The clubs whose season this is.
 *
 * The league's own list is fixed, but a season's is not: the clubs that went down are gone and the
 * ones that came up are not in the fixed list at all. The fixtures of the season say who plays in
 * it, so when the matches name a whole league's worth of clubs, those are the clubs. A short list
 * (one club's matches, a cup tie, a half-read season) names too few to be a season, and the
 * league's own list is used, with whatever clubs the matches named added to it.
 */
function clubsInSeason(matches: Match[], base: string[], league: string): { id: string; name: string; logo: string }[] {
  const seen: string[] = [];
  for (const m of matches) for (const club of [m.home_club, m.away_club]) if (club && !seen.includes(club)) seen.push(club);
  const full = seen.length >= Math.max(4, base.length - relegationSpots(league));
  const ids = full ? seen : [...new Set([...base, ...seen])];
  const known = new Map(allClubs.map((c) => [c.id, c]));
  return ids.map((id) => known.get(id) ?? { id, name: id, logo: "" });
}

/** `deductions`: league points taken away from a club, by club id - see deductionsFor. */
export function calculateStandings(matches: Match[], leagueId?: string, deductions?: Record<string, number>): StandingRow[] {
  // the league comes from the career itself: a match already played, or the club
  // whose points were deducted (the dashboard always passes its own club there).
  const anchor = matches.length ? matches[0].home_club : Object.keys(deductions ?? {})[0];
  const league = leagueId ?? (anchor ? leagueOfClub(anchor) : "premier-league");
  const base = clubsOfLeague(league);
  const table = new Map<string, StandingRow>();
  for (const c of clubsInSeason(matches, base.map((club) => club.id), league)) {
    table.set(c.id, { clubId: c.id, name: c.name, logo: c.logo, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 });
  }

  for (const m of matches) {
    if (m.status !== "completed" || m.home_score === null || m.away_score === null) continue;
    const h = table.get(m.home_club);
    const a = table.get(m.away_club);
    if (!h || !a) continue;
    h.played++; a.played++;
    h.gf += m.home_score; h.ga += m.away_score;
    a.gf += m.away_score; a.ga += m.home_score;
    if (m.home_score > m.away_score) { h.won++; a.lost++; h.points += 3; }
    else if (m.home_score < m.away_score) { a.won++; h.lost++; a.points += 3; }
    else { h.drawn++; a.drawn++; h.points++; a.points++; }
  }

  return [...table.values()]
    .map((r) => ({ ...r, gd: r.gf - r.ga, points: r.points - (deductions?.[r.clubId] ?? 0) }))
    /* The last tie-break is the club's id, compared by character code: localeCompare follows the
       device's language, so two clubs level on points, goal difference and goals scored could
       swap places on an Arabic phone and an English one - and the position decides prize money.
       room-leaders (supabase/functions/room-leaders) already sorts this way. */
    .sort((x, y) => tableOrder(x, y));
}

/**
 * The table a season is settled on: the position that pays the prize money, the award row and the
 * board's objective.
 *
 * The results are the room's official ones - the rows every screen ranks, and the rows the season
 * turn already ranks the league from - and the points taken off are the president's for every club
 * plus the manager's own from the bank. The awards screen and the server's season turn both call
 * this, so the money cannot be paid on one table and shown on another.
 */
export function settlementTable(
  matches: Match[],
  leagueId: string | null | undefined,
  opts: {
    club: string | null | undefined;
    /** the points the bank took off the manager's own club */
    bankPoints?: number;
    /** the points the room's president took off each club, by club id */
    roomPoints?: Record<string, number> | null;
  }
): StandingRow[] {
  return calculateStandings(matches, leagueId ?? undefined, deductionsFor(opts.roomPoints, opts.club, opts.bankPoints ?? 0));
}
