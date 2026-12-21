/**
 * The engine plays the match as attacks now, so this proves the two things that mattered:
 * a stronger side still wins more without running away with it, and the better-suited plan still
 * wins more without deciding the match on its own. It also shows that the goals a league averages
 * did not move.
 *
 * Run:
 *   npx --yes esbuild scripts/proof-attack-engine.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/proof-attacks.mjs && node /tmp/proof-attacks.mjs
 */
import { simulateFixture, type MatchEvent } from "../lib/football/matchSim";
import { matchup, tacticBonus, tacticFor, type StyleId } from "../lib/football/tactics";
import { bestEleven, squadOf } from "../lib/football/squads";

const HOME = "zed";
const AWAY = "pyramids";
const FORMATION = "4-3-3";
const N = 1200;

const shotsOf = (events: MatchEvent[], side: "home" | "away") =>
  events.filter((e) => e.team === side && (e.type === "goal" || e.type === "save" || e.type === "chance")).length;
const possessionOf = (events: MatchEvent[]) => {
  const h = events.filter((e) => e.team === "home" && (e.type === "possession" || e.type === "pass")).length;
  const a = events.filter((e) => e.team === "away" && (e.type === "possession" || e.type === "pass")).length;
  return h + a ? Math.round((h / (h + a)) * 100) : 50;
};

function run(label: string, opts: { homeStyle: StyleId; awayStyle: StyleId; homeBonus: number; awayBonus: number }) {
  let w = 0, d = 0, l = 0, gf = 0, ga = 0, hs = 0, as = 0, poss = 0, corners = 0, onTarget = 0;
  for (let matchday = 1; matchday <= N; matchday++) {
    const r = simulateFixture({ leagueKey: "proof-attacks", season: "2026-2027", matchday, homeClub: HOME, awayClub: AWAY, ...opts });
    if (r.home_score > r.away_score) w++;
    else if (r.home_score === r.away_score) d++;
    else l++;
    gf += r.home_score;
    ga += r.away_score;
    hs += shotsOf(r.events, "home");
    as += shotsOf(r.events, "away");
    onTarget += r.events.filter((e) => e.team && (e.type === "goal" || e.type === "save")).length;
    poss += possessionOf(r.events);
    corners += r.events.filter((e) => e.type === "corner" && e.team).length;
  }
  const pct = (x: number) => `${((x / N) * 100).toFixed(1)}%`;
  console.log(
    `${label.padEnd(32)} W ${pct(w)} D ${pct(d)} L ${pct(l)} | goals ${(gf / N).toFixed(2)}-${(ga / N).toFixed(2)} | ` +
      `shots ${(hs / N).toFixed(1)}-${(as / N).toFixed(1)} | on target ${(onTarget / N).toFixed(1)} | poss ${(poss / N).toFixed(0)}% | corners ${(corners / N).toFixed(1)}`
  );
}

const eleven = bestEleven(squadOf(HOME), FORMATION);
const bonus = (style: StyleId, opp: StyleId, extra = 0) => tacticBonus(tacticFor(style), eleven, FORMATION) + matchup(style, opp) + extra;

console.log(`\n== strength: the same two clubs, one side rating points better (${N} matches each)`);
run("level", { homeStyle: "balanced", awayStyle: "balanced", homeBonus: bonus("balanced", "balanced"), awayBonus: bonus("balanced", "balanced") });
run("home +5", { homeStyle: "balanced", awayStyle: "balanced", homeBonus: bonus("balanced", "balanced", 5), awayBonus: bonus("balanced", "balanced") });
run("home +10", { homeStyle: "balanced", awayStyle: "balanced", homeBonus: bonus("balanced", "balanced", 10), awayBonus: bonus("balanced", "balanced") });
run("away +10", { homeStyle: "balanced", awayStyle: "balanced", homeBonus: bonus("balanced", "balanced"), awayBonus: bonus("balanced", "balanced", 10) });

console.log(`\n== tactics: the same clubs and the same eleven, only the plan changes`);
for (const [good, bad] of [["longball", "wings"], ["wings", "bus"], ["press", "possession"], ["possession", "longball"], ["counter", "possession"]] as [StyleId, StyleId][]) {
  run(`home ${good} v away ${bad}`, { homeStyle: good, awayStyle: bad, homeBonus: bonus(good, bad), awayBonus: bonus(bad, good) });
  run(`home ${bad} v away ${good}`, { homeStyle: bad, awayStyle: good, homeBonus: bonus(bad, good), awayBonus: bonus(good, bad) });
}

console.log(`\n== the same plan on both sides`);
run("balanced v balanced", { homeStyle: "balanced", awayStyle: "balanced", homeBonus: bonus("balanced", "balanced"), awayBonus: bonus("balanced", "balanced") });
run("press v press", { homeStyle: "press", awayStyle: "press", homeBonus: bonus("press", "press"), awayBonus: bonus("press", "press") });
