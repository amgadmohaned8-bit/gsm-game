import fs from "node:fs";
import { playerSeasonStats } from "./lib/football/playerStats";
const matches = JSON.parse(fs.readFileSync("/tmp/matches.json","utf8"));
const src = { matches, leagueKey: "fcf75cc9-a08e-4481-abd6-e66a4c5e0e37" };
const s = playerSeasonStats({ id: "mk-1203", position: "GK" }, src as never);
console.log("keeper", JSON.stringify({played:s.played, starts:s.starts, cs:s.cleanSheets, conceded:s.conceded, rating:s.rating}));
// independent check: walk ZED matches, find the keeper who started each, sum conceded
let zedConceded = 0, zedPlayed = 0, csTotal = 0, concededByKeeper: Record<string, number> = {}, csByKeeper: Record<string, number> = {};
for (const m of matches) {
  if (m.status !== "completed" || m.home_score === null) continue;
  if (m.home_club !== "zed" && m.away_club !== "zed") continue;
  zedPlayed++;
  const side = m.home_club === "zed" ? "home" : "away";
  const ga = side === "home" ? m.away_score : m.home_score;
  zedConceded += ga;
  const ev = Array.isArray(m.events) ? m.events : [];
  const lu = ev.find((e:any)=>e.lineups)?.lineups;
  if (!lu) { console.log("no lineups md", m.matchday); continue; }
  const ids = lu[side].ids as string[];
  const gk = ids[0];
  concededByKeeper[gk] = (concededByKeeper[gk] ?? 0) + ga;
  if (ga === 0) { csByKeeper[gk] = (csByKeeper[gk] ?? 0) + 1; csTotal++; }
}
console.log("zed matches", zedPlayed, "zed GA", zedConceded, "clean sheets", csTotal);
console.log("by keeper conceded", JSON.stringify(concededByKeeper));
console.log("by keeper CS", JSON.stringify(csByKeeper));
