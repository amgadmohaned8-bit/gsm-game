import fs from "node:fs";
const matches = JSON.parse(fs.readFileSync("/tmp/matches.json","utf8"));
const rows: string[] = [];
let starts=0, cs=0, conceded=0;
for (const m of matches) {
  if (m.status !== "completed" || m.home_score === null) continue;
  if (m.home_club !== "zed" && m.away_club !== "zed") continue;
  const side = m.home_club === "zed" ? "home" : "away";
  const ga = side === "home" ? m.away_score : m.home_score;
  const ev = Array.isArray(m.events) ? m.events : [];
  const lu = ev.find((e:any)=>e.lineups)?.lineups;
  const gk = lu ? lu[side].ids[0] : "?";
  const mine = gk === "mk-1203";
  if (mine) { starts++; conceded += ga; if (ga === 0) cs++; }
  rows.push(`md${String(m.matchday).padStart(2)} ${side} GA${ga} gk=${gk}${mine?" *":""}`);
}
console.log(rows.join("\n"));
console.log(`mk-1203 starts=${starts} cs=${cs} conceded=${conceded}`);
