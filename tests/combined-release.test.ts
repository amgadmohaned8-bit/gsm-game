import assert from "node:assert/strict";
import { dueDayFor, gameDay, roundsUntil, dayLabel } from "../lib/football/bank";
import { buildSeasonFixtures } from "../lib/football/schedule";
import { simulateFixture } from "../lib/football/matchSim";
import { simulateFixture as serverFixture } from "../supabase/functions/_shared/src/lib/football/matchSim";
import { squadOf, bestEleven } from "../lib/football/squads";
import { currentLineup } from "../lib/football/strength";

const gm = gameDay("2026-2027", 31);
assert.equal(gm, 30);
assert.equal(dueDayFor(gm, "bundesliga~2"), 58);
assert.equal(roundsUntil(58, gm, "bundesliga~2"), 24);
assert.equal(roundsUntil(58, 34, "bundesliga"), 20);
assert.equal(roundsUntil(58, 38, "bundesliga"), 20);
assert.equal(dayLabel(38, "bundesliga"), "After round 34, 2026/27");
assert.equal(dueDayFor(1, "egyptian-premier-league"), 25);
assert.equal(dueDayFor(15, "egyptian-premier-league"), 39);
for (const [league,n] of [["bundesliga",18],["egyptian-premier-league",20],["premier-league",20],["serie-a",20],["la-liga",20]] as const) {
  const rows = buildSeasonFixtures("test", league, "2026-2027", new Date("2026-08-01T18:00:00Z"));
  assert.equal(rows.length, n * (n-1));
  assert.equal(new Set(rows.map((r) => r.matchday)).size, (n-1)*2);
  assert.equal(new Set(rows.map((r) => `${r.home_club}|${r.away_club}`)).size, rows.length);
}
const squad = squadOf("arsenal");
const starters = bestEleven(squad, "4-3-3").map((p) => p.id);
const bench = (["GK","DF","MF","FW"] as const).flatMap((p) => squad.filter((x) => x.position === p && !starters.includes(x.id)).sort((a,b) => a.rating-b.rating).slice(0,p === "GK" ? 1 : 2).map(x => x.id));
assert.equal(bench.length, 7);
const saved = JSON.stringify({ formation:"4-3-3", starters, slots:true, bench });
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => k === "gsm-lineup:test:arsenal" ? saved : null } });
assert.deepEqual(currentLineup("test", "arsenal", squad).bench.map((p) => p.id), bench);
for (const engine of [simulateFixture, serverFixture]) {
  let used = 0;
  for (let round = 1; round <= 200; round++) {
    const opts = { season: "2026-2027", matchday: round, homeClub: "arsenal", awayClub:"chelsea", homeXi: { formation:"4-3-3", ids: starters, bench }, homeStyle: "press" as const, homeBonus: 2 };
    const friendly = engine({ ...opts, leagueKey: "friendly|test" });
    assert(!friendly.events.some((x) => x.card || x.type === "sub"));
    assert.deepEqual(friendly.events.at(-1)?.lineups?.home.ids, starters);
    for (const event of friendly.events.filter((x) => (x.type === "goal" || x.type === "disallowed") && x.team === "home")) {
      assert(!event.playerId || starters.includes(event.playerId));
      assert(!event.assistId || starters.includes(event.assistId));
    }
    assert.deepEqual(friendly.events.at(-1)?.lineups?.home.bench, bench);
    const league = engine({ ...opts, leagueKey: "league|test" });
    const actual = league.events.at(-1)?.lineups?.home.bench ?? [];
    for (const sub of league.events.filter((x) => x.type === "sub" && x.team === "home")) {
      assert(sub.playerId && actual.includes(sub.playerId));
      if (sub.playerId && bench.includes(sub.playerId)) used++;
    }
  }
  assert(used > 0);
  const empty = engine({ leagueKey: "league|test", season: "2026-2027", matchday: 1, homeClub: "arsenal", awayClub: "chelsea", homeXi: { formation: "4-3-3", ids: starters, bench: [] } });
  assert.deepEqual(empty.events.at(-1)?.lineups?.home.bench, []);
  const short = engine({ leagueKey: "league|test", season: "2026-2027", matchday: 1, homeClub: "arsenal", awayClub: "chelsea", homeXi: { formation: "4-3-3", ids: starters, bench: bench.slice(0, 6) } });
  assert.deepEqual(short.events.at(-1)?.lineups?.home.bench, bench.slice(0, 6));
  console.log(`${used} automatic home substitutions used a selected reserve`);
}
console.log("Combined regression: bank rollover, five fixture schedules, saved bench selection, and 400 injury/card-free friendlies.");
