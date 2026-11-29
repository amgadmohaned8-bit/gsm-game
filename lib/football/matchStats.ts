/**
 * The statistics of one match, worked out from its events and score.
 * Nothing is stored: the same match always gives the same numbers, on every device.
 */
import { rng } from "@/lib/football/goals";
import type { MatchEvent } from "@/lib/football/matchSim";

export type StatLine = { key: string; label: string; home: number; away: number; percent?: boolean };

export function buildStats(events: MatchEvent[], homeScore: number, awayScore: number, seed: string): StatLine[] {
  const r = rng(`stats|${seed}|${homeScore}-${awayScore}`);
  const of = (side: "home" | "away") => {
    const goals = side === "home" ? homeScore : awayScore;
    const mine = events.filter((e) => e.team === side);
    const saves = mine.filter((e) => e.type === "save").length;
    const chances = mine.filter((e) => e.type === "chance").length;
    const onTarget = goals + saves + 1 + Math.floor(r() * 3);
    const shots = onTarget + chances + 2 + Math.floor(r() * 4);
    // a foul event lists the side that was fouled: the other side committed it
    const committed = events.filter((e) => e.type === "foul" && e.team && e.team !== side);
    const yellow = committed.filter((e) => e.card === "yellow").length;
    const red = committed.filter((e) => e.card === "red").length;
    const fouls = committed.filter((e) => !e.card).length + yellow + red + Math.floor(r() * 5) + 3;
    return { shots, onTarget, yellow, red, fouls, corners: Math.round(shots * 0.4 + r() * 3), offsides: Math.floor(r() * 4) };
  };
  const h = of("home");
  const a = of("away");
  const poss = Math.max(35, Math.min(65, Math.round(50 + (h.shots - a.shots) * 2.2 + (r() - 0.5) * 8)));
  return [
    { key: "poss", label: "Possession", home: poss, away: 100 - poss, percent: true },
    { key: "shots", label: "Shots", home: h.shots, away: a.shots },
    { key: "target", label: "Shots on target", home: h.onTarget, away: a.onTarget },
    { key: "corners", label: "Corners", home: h.corners, away: a.corners },
    { key: "fouls", label: "Fouls", home: h.fouls, away: a.fouls },
    { key: "yellow", label: "Yellow cards", home: h.yellow, away: a.yellow },
    { key: "red", label: "Red cards", home: h.red, away: a.red },
    { key: "offsides", label: "Offsides", home: h.offsides, away: a.offsides },
  ];
}
