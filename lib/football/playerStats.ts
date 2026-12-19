/**
 * Season numbers for a player, or for a whole squad at once, for the statistics panel and for the
 * compact line next to each player in the squad list.
 *
 * Everything here is read out of what the game already recorded: the eleven that played each match,
 * the goals, assists and cards in the match events, and the same 1-10 match rating the match screen
 * shows. Nothing is invented and nothing is stored, so the numbers are the same on every device and
 * for every manager.
 *
 * What the game does not record: minutes played, shots, passes, tackles, duels. Those are left out
 * rather than shown as a zero.
 */

import { simulateFixture, type MatchEvent } from "@/lib/football/matchSim";
import { matchRatings } from "@/lib/football/ratings";
import type { StatMatch } from "@/lib/football/stats";
import { allClubs } from "@/lib/football/leagueClubs";
import type { Position } from "@/lib/football/squads";

export type PlayerSeasonStats = {
  season: string;
  /** matches he was on the pitch, as a starter or coming on */
  played: number;
  starts: number;
  goals: number;
  assists: number;
  /** his average match rating, one decimal; null until he plays */
  rating: number | null;
  /** his best match rating of the season, with the match it came in */
  best: { rating: number; matchday: number; opponent: string; home: boolean } | null;
  /** goalkeepers only; null for everyone else. Saves are not tracked: the game's save events
   *  carry no side, so a keeper's saves cannot be counted honestly and are not shown. */
  cleanSheets: number | null;
  conceded: number | null;
  yellow: number;
  red: number;
  /** matches whose events were saved when they were played, and ones that had to be replayed */
  fromSaved: number;
  replayed: number;
  /** completed matches of the season the game has no lineup for, so no player's record counts them */
  unrecorded: number;
  /** completed matches that had to be rebuilt from the fixture, with the game's own eleven */
  rebuilt: number;
};

export type StatsSource = {
  /** the season's matches, with the events of the ones already played */
  matches: StatMatch[];
  /** the key the simulation is seeded with: the shared league when there is one, else the manager */
  leagueKey: string;
  /** the club the numbers are for: the missing and rebuilt matches are counted for this club, not for the league */
  clubId?: string;
};

/** who the numbers are for: the panel asks for one player, the squad list for all of them */
export type StatPlayer = { id: string; position: Position };

const clubName = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;

function blank(season: string, position: Position): PlayerSeasonStats {
  return {
    season,
    played: 0,
    starts: 0,
    goals: 0,
    assists: 0,
    rating: null,
    best: null,
    cleanSheets: position === "GK" ? 0 : null,
    conceded: position === "GK" ? 0 : null,
    yellow: 0,
    red: 0,
    fromSaved: 0,
    replayed: 0,
    unrecorded: 0,
    rebuilt: 0,
  };
}

/**
 * A match's events: the ones saved when it was played, or the same replay the scorers tables use
 * when a row is older than the events column. The replay is seeded by the fixture, so it is stable.
 */
function eventsOf(match: StatMatch, leagueKey: string): { events: MatchEvent[]; saved: boolean } {
  if (Array.isArray(match.events) && match.events.length) return { events: match.events, saved: true };
  if (match.home_score === null || match.away_score === null) return { events: [], saved: false };
  const replay = simulateFixture({
    leagueKey,
    season: match.season,
    matchday: match.matchday,
    homeClub: match.home_club,
    awayClub: match.away_club,
    fixed: { home: match.home_score, away: match.away_score },
  });
  return { events: replay.events, saved: false };
}

type Side = "home" | "away";

/** One pass over the season for everyone asked about. A player the matches never mention keeps his zeros. */
export function seasonStats(players: StatPlayer[], source: StatsSource): Map<string, PlayerSeasonStats> {
  const season = source.matches[0]?.season ?? "";
  const out = new Map<string, PlayerSeasonStats>();
  for (const p of players) if (!out.has(p.id)) out.set(p.id, blank(season, p.position));
  if (!players.length || !source.matches.length) return out;

  const positionOf = new Map(players.map((p) => [p.id, p.position]));
  // the average is kept as a sum and a count, so a match with no rating cannot skew it
  const ratingSum = new Map<string, number>();
  const ratingCount = new Map<string, number>();
  const ordered = [...source.matches].sort((a, b) => a.season.localeCompare(b.season) || a.matchday - b.matchday);

  // two kinds of match cannot speak for a player: one the game has no lineup for at all, and one it had
  // to rebuild from the fixture, where the eleven is the game's own and not the one the manager picked.
  // Both are counted for the club the numbers are for, so the card talks about his matches, not the league's.
  let unrecorded = 0;
  let rebuilt = 0;

  for (const match of ordered) {
    if (match.status !== "completed" || match.home_score === null || match.away_score === null) continue;
    // his own season still counts the matches he played for another club before the move
    const ours = !source.clubId || match.home_club === source.clubId || match.away_club === source.clubId;
    const { events, saved } = eventsOf(match, source.leagueKey);
    const lineups = events.length ? events.find((e) => e.lineups)?.lineups : undefined;
    if (!lineups) { if (ours) unrecorded += 1; continue; }
    if (!saved && ours) rebuilt += 1;

    const rated = matchRatings(events, match.home_score, match.away_score, `${match.home_club}|${match.away_club}`);

    for (const side of ["home", "away"] as Side[]) {
      const starters = lineups[side].ids;
      // everyone who was on the pitch for this side: the eleven, plus whoever came on
      const onPitch = new Map<string, boolean>(); // id -> started
      for (const id of starters) if (out.has(id)) onPitch.set(id, true);
      for (const e of events) {
        if (e.type !== "sub" || e.team !== side || !e.playerId) continue;
        if (out.has(e.playerId) && !onPitch.has(e.playerId)) onPitch.set(e.playerId, false);
      }
      if (!onPitch.size) continue;

      const conceded = side === "home" ? match.away_score : match.home_score;
      const lines = rated ? (side === "home" ? rated.home : rated.away) : [];
      const byId = new Map(lines.map((l) => [l.id, l]));

      for (const [id, started] of onPitch) {
        const s = out.get(id)!;
        s.played += 1;
        if (started) s.starts += 1;
        if (saved) s.fromSaved += 1;
        else s.replayed += 1;

        for (const e of events) {
          if (e.playerId === id && e.type === "goal" && e.team === side) s.goals += 1;
          if (e.assistId === id && e.type === "goal" && e.team === side) s.assists += 1;
          if (e.playerId === id && e.type === "foul" && e.card === "yellow") s.yellow += 1;
          if (e.playerId === id && e.type === "foul" && e.card === "red") s.red += 1;
        }

        const keeper = positionOf.get(id) === "GK";
        if (keeper) {
          // a clean sheet is a match he started and his side did not concede in
          if (started && conceded === 0) s.cleanSheets = (s.cleanSheets ?? 0) + 1;
          if (started) s.conceded = (s.conceded ?? 0) + conceded;
        }

        const line = byId.get(id);
        // line.saves is left alone on purpose: see the note on the type
        if (!line) continue;
        ratingSum.set(id, (ratingSum.get(id) ?? 0) + line.rating);
        ratingCount.set(id, (ratingCount.get(id) ?? 0) + 1);
        if (!s.best || line.rating > s.best.rating) {
          s.best = {
            rating: line.rating,
            matchday: match.matchday,
            opponent: clubName(side === "home" ? match.away_club : match.home_club),
            home: side === "home",
          };
        }
      }
    }
  }

  for (const [id, s] of out) {
    s.unrecorded = unrecorded;
    s.rebuilt = rebuilt;
    const n = ratingCount.get(id) ?? 0;
    s.rating = n ? Math.round((ratingSum.get(id)! / n) * 10) / 10 : null;
  }
  return out;
}

/** One player's season, worked out from the matches of that season. */
export function playerSeasonStats(player: StatPlayer, source: StatsSource): PlayerSeasonStats {
  return seasonStats([player], source).get(player.id) ?? blank(source.matches[0]?.season ?? "", player.position);
}
