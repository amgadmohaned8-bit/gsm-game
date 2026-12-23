// @ts-nocheck
/**
 * The cup's three numbers: top scorer, most assists, and the team that scored the most.
 *
 * Counted from the events a tie saved when it was played, and from nothing else - the same rule as
 * the league's leaderboards. A tie that saved no events counts for nobody; there is no rebuild and
 * no seed here, so the three rows cannot move on their own.
 *
 * The third row is behind `bestAttack` so the other end of the table (fewest conceded) is a one
 * line swap if that is what he meant.
 */
import type { MatchEvent } from "./matchSim.ts";

export type CupTie = {
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  events?: MatchEvent[] | null;
};

export type CupLeader = { id: string; name: string; club: string; value: number; extra: string };
export type CupTeam = { club: string; goals: number; against: number; played: number };

export type CupStats = {
  /** ties that recorded their events, which are the only ones counted */
  counted: number;
  scorer: CupLeader | null;
  assists: CupLeader | null;
  /** the team that scored the most in the cup */
  bestAttack: CupTeam | null;
};

const byName = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export function computeCupStats(ties: CupTie[]): CupStats {
  const players = new Map<string, { id: string; name: string; club: string; goals: number; assists: number }>();
  const teams = new Map<string, CupTeam>();
  let counted = 0;

  for (const tie of ties) {
    const events = Array.isArray(tie.events) ? tie.events : [];
    if (!events.length) continue;
    counted += 1;
    for (const [club, goals, against] of [
      [tie.home_club, Number(tie.home_score ?? 0), Number(tie.away_score ?? 0)],
      [tie.away_club, Number(tie.away_score ?? 0), Number(tie.home_score ?? 0)],
    ] as const) {
      const t = teams.get(club) ?? { club, goals: 0, against: 0, played: 0 };
      t.goals += goals;
      t.against += against;
      t.played += 1;
      teams.set(club, t);
    }
    for (const e of events) {
      if (e.type !== "goal" || !e.playerId) continue;
      const club = e.team === "home" ? tie.home_club : tie.away_club;
      const credit = (id: string, name: string, key: "goals" | "assists") => {
        const p = players.get(id) ?? { id, name: name || id, club, goals: 0, assists: 0 };
        p[key] += 1;
        p.club = club;
        if (name) p.name = name;
        players.set(id, p);
      };
      credit(e.playerId, e.player ?? "", "goals");
      if (e.assistId) credit(e.assistId, e.assist ?? "", "assists");
    }
  }

  const all = [...players.values()];
  const scorers = all.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists || byName(a, b));
  const assisters = all.filter((p) => p.assists > 0).sort((a, b) => b.assists - a.assists || b.goals - a.goals || byName(a, b));
  const attack = [...teams.values()].sort((a, b) => b.goals - a.goals || a.against - b.against || (a.club < b.club ? -1 : a.club > b.club ? 1 : 0));

  return {
    counted,
    scorer: scorers[0] ? { id: scorers[0].id, name: scorers[0].name, club: scorers[0].club, value: scorers[0].goals, extra: `${scorers[0].assists} assist${scorers[0].assists === 1 ? "" : "s"}` } : null,
    assists: assisters[0] ? { id: assisters[0].id, name: assisters[0].name, club: assisters[0].club, value: assisters[0].assists, extra: `${assisters[0].goals} goal${assisters[0].goals === 1 ? "" : "s"}` } : null,
    bestAttack: attack[0] ?? null,
  };
}
