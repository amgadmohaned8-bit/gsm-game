/**
 * End-of-season awards.
 *
 * The finish of the club pays prize money (once per season, worked out by the
 * database as well), and the awards of the season are saved with it so the
 * history keeps them: golden boot, playmaker, player of the season, the best
 * attack and the best eleven of the league.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { PRIZE_MONEY } from "./prizes";
import { baseLeague } from "@/lib/football/leagueIds";
import { FIRST_SEASON } from "@/lib/football/season";
import { computeStats, squadsAt, type StatMatch } from "@/lib/football/stats";
import { getTier } from "@/lib/football/finance";
import type { Deal } from "@/lib/football/transfers";
import type { Renewal } from "@/lib/football/contracts";
import type { TrainingRow } from "@/lib/football/development";
import type { Position } from "@/lib/football/squads";
import type { StandingRow } from "@/lib/football/table";

/** "2027-2028" -> "2026-2027"; null before the first season */
export function prevSeason(season: string): string | null {
  const start = parseInt(season.split("-")[0], 10);
  if (!Number.isFinite(start)) return null;
  const prev = `${start - 1}-${start}`;
  return prev < FIRST_SEASON ? null : prev;
}

/** Millions of prize money for a finishing position. The database uses the same table (supabase/033). */
export function prizeFor(position: number, _leagueId?: string): number {
  // the board's prize money, in millions: the same in every league and every
  // season, paid for the top four places and nobody else. The amounts live in
  // lib/football/prizes.ts with the cup and continental prizes.
  return PRIZE_MONEY.league[position] ? PRIZE_MONEY.league[position] / 1_000_000 : 0;
}

export type AwardPlayer = {
  id: string;
  name: string;
  club: string;
  position: Position;
  goals: number;
  assists: number;
  rating: number;
  /** goalkeepers only: the matches his side kept a clean sheet in */
  cleanSheets?: number;
};

/** The manager of the season: the club that finished furthest above the target its board set it. */
export type AwardManager = { club: string; name: string | null; position: number; target: number };

/** The target a club's board sets it, from its size: the same rule the board and the season turn use. */
export function boardTarget(clubId: string): number {
  const tier = getTier(clubId);
  return tier === "elite" ? 1 : tier === "mid" ? 8 : 16;
}

/**
 * The manager of the season, out of the finished table.
 *
 * The rule is the board's own: every club is given a target for its size (win it, top eight, stay
 * up), and the manager who finishes furthest above his is the one of the season. A champion of a
 * big club meeting his target scores zero; a smaller club that finishes fifth scores eleven. Ties
 * go to the higher finish, then to the club's name, so the same table always names the same man.
 *
 * The game keeps no name for the manager of a computer club, so his club speaks for him; a club run
 * by a person in the room carries that manager's name.
 */
export function managerOfSeason(table: StandingRow[], managers: { name?: string | null; clubId: string }[] = []): AwardManager | null {
  if (!table.length) return null;
  const nameOf = new Map(managers.filter((m) => m.clubId).map((m) => [m.clubId, m.name?.trim() || null]));
  const scored = table.map((row, i) => {
    const position = i + 1;
    const target = boardTarget(row.clubId);
    return { club: row.clubId, name: nameOf.get(row.clubId) ?? null, position, target, score: target - position };
  });
  scored.sort((a, b) => b.score - a.score || a.position - b.position || a.club.localeCompare(b.club));
  const best = scored[0];
  return best ? { club: best.club, name: best.name, position: best.position, target: best.target } : null;
}

export type SeasonAwards = {
  champion: string;
  points: number;
  golden: AwardPlayer | null;
  playmaker: AwardPlayer | null;
  best: AwardPlayer | null;
  /** the goalkeeper of the season: clean sheets first, then the goals he kept out */
  keeper: AwardPlayer | null;
  /** the manager whose club finished furthest above its board's target */
  manager: AwardManager | null;
  attack: { club: string; goals: number } | null;
  /** best eleven of the league: 1 goalkeeper, 4 defenders, 3 midfielders, 3 forwards */
  xi: AwardPlayer[];
};

export type AwardRow = {
  league_id: string;
  club_id: string;
  season: string;
  position: number;
  prize: number;
  awards: SeasonAwards;
  created_at: string;
};

export async function loadAwardRows(client: SupabaseClient, userId: string, leagueId: string, clubId: string): Promise<AwardRow[]> {
  try {
    const { data } = await client.from("season_awards").select("league_id, club_id, season, position, prize, awards, created_at").eq("user_id", userId).eq("league_id", leagueId).eq("club_id", clubId);
    return ((data ?? []) as AwardRow[]).map((r) => ({ ...r, prize: Number(r.prize) })).sort((a, b) => (a.season < b.season ? 1 : -1));
  } catch {
    return [];
  }
}

/** Works the awards out of the matches of a finished season. */
export function buildAwards(args: {
  matches: StatMatch[];
  table: StandingRow[];
  deals: Deal[];
  training: TrainingRow[];
  renewals: Renewal[];
  myClub: string;
  season: string;
  /** the managers of the room with the club each one runs, for the manager award's name */
  managers?: { name?: string | null; clubId: string }[];
}): SeasonAwards {
  const { matches, table, deals, training, renewals, myClub, season, managers } = args;
  const stats = computeStats({ matches, deals, training, own: { club: myClub, renewals } });
  const squads = squadsAt(deals, season, 999, training, { club: myClub, renewals });

  const credit = new Map<string, { goals: number; assists: number }>();
  for (const p of stats.best) credit.set(p.id, { goals: p.goals, assists: p.assists });
  const asAward = (p: { id: string; name: string; club: string; position: Position; goals: number; assists: number }): AwardPlayer => {
    const rating = Object.values(squads).flat().find((x) => x.id === p.id)?.rating ?? 0;
    return { id: p.id, name: p.name, club: p.club, position: p.position, goals: p.goals, assists: p.assists, rating };
  };

  // the best eleven: rating first, with a bonus for goals and assists
  const pool: (AwardPlayer & { score: number })[] = [];
  for (const [club, list] of Object.entries(squads)) {
    for (const p of list) {
      const c = credit.get(p.id) ?? { goals: 0, assists: 0 };
      pool.push({ id: p.id, name: p.name, club, position: p.position, goals: c.goals, assists: c.assists, rating: p.rating, score: p.rating + c.goals * 0.8 + c.assists * 0.5 });
    }
  }
  const need: Record<Position, number> = { GK: 1, DF: 4, MF: 3, FW: 3 };
  const xi: AwardPlayer[] = [];
  for (const line of ["GK", "DF", "MF", "FW"] as const) {
    pool
      .filter((p) => p.position === line)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, need[line])
      .forEach((p) => xi.push({ id: p.id, name: p.name, club: p.club, position: p.position, goals: p.goals, assists: p.assists, rating: p.rating }));
  }

  const top = stats.teams[0];

  /* The goalkeeper of the season: the game's own keeper ranking, clean sheets first and then the
     goals he let in (stats.keepers). A season where nobody kept a clean sheet still names the keeper
     who played most, so the award is never left without a winner. */
  const keeperStat = stats.keepers[0] ?? stats.appearances.find((s) => s.position === "GK") ?? null;

  return {
    champion: table[0]?.clubId ?? "",
    points: table.find((r) => r.clubId === myClub)?.points ?? 0,
    golden: stats.scorers[0] ? asAward(stats.scorers[0]) : null,
    playmaker: stats.assisters[0] ? asAward(stats.assisters[0]) : null,
    best: stats.best[0] && stats.best[0].total > 0 ? asAward(stats.best[0]) : null,
    keeper: keeperStat ? { ...asAward(keeperStat), cleanSheets: keeperStat.cleanSheets ?? 0 } : null,
    manager: managerOfSeason(table, managers),
    attack: top ? { club: top.club, goals: top.goals } : null,
    xi,
  };
}

/** Saves the finish of a season once. The prize is added to the club money (transfers.ts reads it). */
export async function saveAwards(client: SupabaseClient, args: { userId: string; leagueId: string; clubId: string; season: string; position: number; awards: SeasonAwards }): Promise<"saved" | "exists"> {
  const { error } = await client.from("season_awards").insert({
    user_id: args.userId,
    league_id: args.leagueId,
    club_id: args.clubId,
    season: args.season,
    position: args.position,
    prize: prizeFor(args.position, args.leagueId),
    awards: args.awards,
  });
  if (!error) return "saved";
  if (error.code === "23505") return "exists";
  throw new Error(error.code === "42P01" ? "Season awards are not set up yet: run supabase/033_season_awards.sql first." : error.message);
}
