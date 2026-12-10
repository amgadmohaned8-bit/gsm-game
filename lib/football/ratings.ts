import { squads, type Player } from "@/lib/football/squads";
import type { MatchEvent } from "@/lib/football/matchSim";
import { rng } from "@/lib/football/goals";

export type RatedPlayer = { id: string; name: string; position: Player["position"]; rating: number; goals: number; assists: number; saves: number; card?: "yellow" | "red" };
export type MatchRatings = { formation: { home: string; away: string }; home: RatedPlayer[]; away: RatedPlayer[]; best?: RatedPlayer & { side: "home" | "away" } };

let byId: Map<string, Player> | null = null;
const find = (id: string) => {
  if (!byId) byId = new Map(Object.values(squads).flat().map((p) => [p.id, p]));
  return byId.get(id);
};

/** The two elevens and a 1-10 rating for each player, from what happened in the match. The same match always gives the same numbers. */
export function matchRatings(events: MatchEvent[], homeScore: number, awayScore: number, seed: string): MatchRatings | null {
  const lu = events.find((e) => e.lineups)?.lineups;
  if (!lu) return null;
  // the eleven that played carries its own names and numbers: a player signed from the market is not in the
  // static squads table, and he still played, so he has to be rated like everybody else
  const played = new Map<string, { id: string; name: string; position: Player["position"]; rating: number }>();
  for (const side of [lu.home, lu.away]) for (const p of side.players ?? []) played.set(p.id, p);
  const r = rng(`ratings|${seed}|${homeScore}-${awayScore}`);
  const rate = (side: "home" | "away"): RatedPlayer[] => {
    const mine = side === "home" ? homeScore : awayScore;
    const theirs = side === "home" ? awayScore : homeScore;
    const out: RatedPlayer[] = [];
    for (const id of lu[side].ids) {
      const p = played.get(id) ?? find(id);
      if (!p) continue;
      const goals = events.filter((e) => e.type === "goal" && e.team === side && e.playerId === id).length;
      const assists = events.filter((e) => e.type === "goal" && e.team === side && e.assistId === id).length;
      // a foul event lists the side that was fouled; the player is the one who committed it
      const card = events.find((e) => e.type === "foul" && e.card && e.playerId === id)?.card;
      // the keeper is credited with the saves the other side was denied
      const saves = p.position === "GK" ? events.filter((e) => (e.type === "save" || (e.type === "pen_miss" && e.saved)) && e.team && e.team !== side).length : 0;
      let v = 6 + (Math.min(Math.max(p.rating, 55), 92) - 72) / 45 + (r() - 0.5) * 0.7;
      v += mine > theirs ? 0.3 : mine < theirs ? -0.3 : 0;
      v += goals * 0.9 + assists * 0.6 + saves * 0.3;
      if (p.position === "GK" || p.position === "DF") v += theirs === 0 ? 0.5 : -0.2 * Math.min(theirs, 3);
      if (card === "yellow") v -= 0.3;
      if (card === "red") v -= 1.5;
      out.push({ id, name: p.name, position: p.position, rating: Math.round(Math.min(10, Math.max(3.5, v)) * 10) / 10, goals, assists, saves, card });
    }
    const order = { GK: 0, DF: 1, MF: 2, FW: 3 } as const;
    return out.sort((a, b) => order[a.position] - order[b.position]);
  };
  const home = rate("home");
  const away = rate("away");
  const all = [...home.map((p) => ({ ...p, side: "home" as const })), ...away.map((p) => ({ ...p, side: "away" as const }))];
  const best = all.sort((a, b) => b.rating - a.rating)[0];
  return { formation: { home: lu.home.formation, away: lu.away.formation }, home, away, best };
}
