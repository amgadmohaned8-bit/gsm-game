/**
 * Season statistics: top scorers, assists and the teams that score most, plus the three lists
 * the game already had the data for and never showed: clean sheets, cards and appearances.
 * Derived at read time from the saved scores, because the scorers of a match
 * are a pure function of the fixture and the squads of that day.
 */

import { simulateFixture, type MatchEvent } from "@/lib/football/matchSim";
import { applyDeals, type Deal } from "@/lib/football/transfers";
import type { Renewal } from "@/lib/football/contracts";
import type { TrainingRow } from "@/lib/football/development";
import type { Squads } from "@/lib/football/goals";
import type { Position } from "@/lib/football/squads";

export type StatMatch = {
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  matchday: number;
  season: string;
  /** saved when the match was played; older matches have none and are worked out again */
  events?: MatchEvent[] | null;
};

export type PlayerStat = {
  id: string;
  name: string;
  club: string;
  position: Position;
  goals: number;
  assists: number;
  total: number;
  /** matches he was on the pitch for, as a starter or coming on */
  apps: number;
  starts: number;
  yellow: number;
  red: number;
  /** goalkeepers only: the matches he started and his side did not concede in, and what he let in */
  cleanSheets: number | null;
  conceded: number | null;
};
export type TeamStat = { club: string; goals: number; played: number; per: number };

/** The squads as they were when a matchday was played: deals up to that day. */
export function squadsAt(deals: Deal[], season: string, matchday: number, training: TrainingRow[] = [], own?: { club: string; renewals: Renewal[] }): Squads {
  return applyDeals(deals.filter((d) => d.season !== season || d.matchday <= matchday), { season, training, matchday, own });
}

/**
 * The seed a match is replayed with when it was played before the game saved its events.
 *
 * It is the fixture and nothing else - not the room, not the manager - so the same match gives the
 * same scorers to everybody. It used to be the league key (the room id, or the user id when he is
 * alone), which meant one match had a different set of scorers on every screen: a player on nine
 * goals read as six on one page and one on another, and neither was what the match recorded.
 */
export function fixtureKey(m: { season: string; matchday: number; home_club: string; away_club: string }): string {
  return `match|${m.season}|${m.matchday}|${m.home_club}|${m.away_club}`;
}

/** A fixed order that does not depend on the device's language, the same one room-leaders uses. */
function byName(a: { name: string; id: string }, b: { name: string; id: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * A season's statistics, from that season's matches and nothing else.
 *
 * A match that saved its events is counted from them. A match played before the game saved events
 * is replayed from its fixture, so it counts too - and it counts the same for every manager, which
 * is what makes the number the same on every screen.
 */
export function computeStats(opts: { matches: StatMatch[]; deals?: Deal[]; training?: TrainingRow[]; own?: { club: string; renewals: Renewal[] } }) {
  const players = new Map<string, PlayerStat>();
  const teams = new Map<string, TeamStat>();
  /* the squads of a matchday, so a player's club and position come from the day he played.
     The key carries the season: matchday 1 of a second season used to reuse the first season's
     squads, which credited his goals to the club he had left. */
  const cache = new Map<string, Squads>();

  // oldest first, so a player who moved ends up under the club he scored for last
  const ordered = [...opts.matches].sort((a, b) => a.season.localeCompare(b.season) || a.matchday - b.matchday);
  for (const m of ordered) {
    if (m.status !== "completed" || m.home_score === null || m.away_score === null) continue;
    const key = `${m.season}|${m.matchday}`;
    let squads = cache.get(key);
    if (!squads) {
      squads = squadsAt(opts.deals ?? [], m.season, m.matchday, opts.training ?? [], opts.own);
      cache.set(key, squads);
    }
    for (const [club, gf] of [[m.home_club, m.home_score], [m.away_club, m.away_score]] as const) {
      const t = teams.get(club) ?? { club, goals: 0, played: 0, per: 0 };
      t.goals += gf;
      t.played += 1;
      teams.set(club, t);
    }
    const events = Array.isArray(m.events) && m.events.length
      ? m.events
      : simulateFixture({
          leagueKey: fixtureKey(m),
          season: m.season,
          matchday: m.matchday,
          homeClub: m.home_club,
          awayClub: m.away_club,
          fixed: { home: m.home_score, away: m.away_score },
          // no events saved: replay from the base squads, so every manager gets the same scorers
        }).events;

    const row = (id: string, name: string, club: string): PlayerStat => {
      const found = (squads![club] ?? []).find((p) => p.id === id);
      const had = players.get(id);
      if (had) return had;
      const fresh: PlayerStat = {
        id,
        name: name || found?.name || "",
        club,
        position: found?.position ?? "MF",
        goals: 0,
        assists: 0,
        total: 0,
        apps: 0,
        starts: 0,
        yellow: 0,
        red: 0,
        cleanSheets: found?.position === "GK" ? 0 : null,
        conceded: found?.position === "GK" ? 0 : null,
      };
      players.set(id, fresh);
      return fresh;
    };

    for (const e of events) {
      if (e.type !== "goal" || !e.playerId) continue;
      const club = e.team === "home" ? m.home_club : m.away_club;
      const credit = (id: string, name: string, which: "goals" | "assists") => {
        const s = row(id, name, club);
        s[which] += 1;
        s.total = s.goals + s.assists;
        s.club = club;
      };
      credit(e.playerId, e.player ?? "", "goals");
      if (e.assistId) credit(e.assistId, e.assist ?? "", "assists");
    }

    /* who was on the pitch: the eleven that played plus whoever came on, from the final whistle's
       lineups - the same source the squad screen's per-player numbers use */
    const lineups = events.find((e) => e.lineups)?.lineups;
    for (const side of ["home", "away"] as const) {
      const club = side === "home" ? m.home_club : m.away_club;
      const conceded = side === "home" ? m.away_score : m.home_score;
      const onPitch = new Map<string, boolean>();
      const starters = lineups?.[side]?.ids ?? [];
      for (const id of starters) onPitch.set(id, true);
      for (const e of events) {
        if (e.type !== "sub" || e.team !== side || !e.playerId) continue;
        if (!onPitch.has(e.playerId)) onPitch.set(e.playerId, false);
      }
      for (const [id, started] of onPitch) {
        const s = row(id, "", club);
        s.club = club;
        s.apps += 1;
        if (started) s.starts += 1;
        if (s.position === "GK" && started) {
          s.cleanSheets = (s.cleanSheets ?? 0) + (conceded === 0 ? 1 : 0);
          s.conceded = (s.conceded ?? 0) + conceded;
        }
      }
    }

    /* a foul event names the side that was fouled, so the man booked belongs to the other one */
    for (const e of events) {
      if (e.type !== "foul" || !e.card || !e.playerId) continue;
      const club = e.team === "home" ? m.away_club : m.home_club;
      const s = row(e.playerId, e.player ?? "", club);
      if (e.card === "yellow") s.yellow += 1;
      else s.red += 1;
    }
  }

  for (const t of teams.values()) t.per = t.played ? t.goals / t.played : 0;
  const all = [...players.values()];
  return {
    scorers: all.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists || byName(a, b)),
    assisters: all.filter((p) => p.assists > 0).sort((a, b) => b.assists - a.assists || b.goals - a.goals || byName(a, b)),
    /* the goalkeeper with the most clean sheets; a tie goes to the one who let in fewer */
    keepers: all
      .filter((p) => (p.cleanSheets ?? 0) > 0)
      .sort((a, b) => (b.cleanSheets ?? 0) - (a.cleanSheets ?? 0) || (a.conceded ?? 0) - (b.conceded ?? 0) || byName(a, b)),
    /* a red card outranks any number of yellows, then the yellows decide */
    carded: all.filter((p) => p.yellow + p.red > 0).sort((a, b) => b.red - a.red || b.yellow - a.yellow || byName(a, b)),
    appearances: all.filter((p) => p.apps > 0).sort((a, b) => b.apps - a.apps || b.starts - a.starts || byName(a, b)),
    best: all.sort((a, b) => b.total - a.total || b.goals - a.goals || byName(a, b)),
    teams: [...teams.values()].sort((a, b) => b.goals - a.goals || (a.club < b.club ? -1 : a.club > b.club ? 1 : 0)),
  };
}
