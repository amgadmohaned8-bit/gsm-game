import fs from "node:fs";
import { playerSeasonStats } from "./lib/football/playerStats";
const matches = JSON.parse(fs.readFileSync("/tmp/matches.json","utf8"));
const src = { matches, leagueKey: "fcf75cc9-a08e-4481-abd6-e66a4c5e0e37" };
for (const id of ["mk-1358","mk-1349","mk-1203"]) {
  const s = playerSeasonStats({ id, position: "MF" }, src as never);
  console.log(id, JSON.stringify({played:s.played, starts:s.starts, goals:s.goals, assists:s.assists, rating:s.rating, saved:s.fromSaved, replayed:s.replayed}));
}
// how many matches carry lineups
let withL=0, withEvents=0;
for (const m of matches) { if (m.events) { withEvents++; if (m.events.some((e:any)=>e.lineups)) withL++; } }
console.log("matches", matches.length, "withEvents", withEvents, "withLineups", withL);
