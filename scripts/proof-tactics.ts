/** Does the tactic the manager picks change what the match engine does?
 *  Every variant runs the same fixtures, same eleven, same opponents, same seed. */
import { readFileSync } from "node:fs";
import { simulateFixture } from "../lib/football/matchSim";
import { egyptRatings } from "../lib/football/egypt";
import { aiStyle, cardShape, defaultTactic, matchup, styleOf, tacticBonus, type StyleId, type Tactic } from "../lib/football/tactics";
import { bonusFor } from "../lib/football/strength";
import { squads } from "../lib/football/squads";

const ME = "zed";
const opps = Object.keys(egyptRatings).filter((c) => c !== ME);
const ROUNDS = 24;

// the best eleven, fixed for every variant, so the only thing that changes is the tactic
const squad = squads[ME] ?? [];
const gk = squad.filter((p) => p.position === "GK").sort((a, b) => b.rating - a.rating)[0];
const out = squad.filter((p) => p.position !== "GK").sort((a, b) => b.rating - a.rating).slice(0, 10);
const eleven = [gk, ...out].filter(Boolean);

type Tally = { gf: number; ga: number; w: number; d: number; l: number; pts: number; n: number; book: number; shots: number };
const base = bonusFor(eleven as any, ME);

function run(t: Tactic): Tally & { tb: number; cards: string } {
  const tb = tacticBonus(t, eleven as any, "4-3-3");
  const cards = cardShape(t);
  const o: Tally = { gf: 0, ga: 0, w: 0, d: 0, l: 0, pts: 0, n: 0, book: 0, shots: 0 };
  for (let md = 1; md <= ROUNDS; md++) {
    for (const opp of opps) {
      const r = simulateFixture({
        leagueKey: "proof-tactics",
        season: "2026-2027",
        matchday: md,
        homeClub: ME,
        awayClub: opp,
        homeBonus: base + tb + matchup(t.style, aiStyle(opp)),
        awayBonus: 0,
        homeStyle: t.style,
        awayStyle: aiStyle(opp),
        homeCards: cards,
        squads: squads as any,
      });
      o.gf += r.home_score; o.ga += r.away_score; o.n += 1;
      if (r.home_score > r.away_score) { o.w += 1; o.pts += 3; }
      else if (r.home_score === r.away_score) { o.d += 1; o.pts += 1; }
      else o.l += 1;
      o.book += r.events.filter((e) => e.card === "yellow" || e.card === "red").length;
      o.shots += r.events.filter((e) => e.type === "goal" || e.type === "save" || e.type === "chance").length;
    }
  }
  return { ...o, tb, cards: `${cards.scores.toFixed(3)}/${cards.concedes.toFixed(3)} fouls ${cards.fouls.toFixed(2)}` };
}

const line = (name: string, t: Tactic) => {
  const s = run(t);
  return `${name.padEnd(30)} bonus ${String(s.tb).padStart(6)}  goals ${(s.gf / s.n).toFixed(2)} for / ${(s.ga / s.n).toFixed(2)} against  pts ${s.pts}  W${s.w} D${s.d} L${s.l}  shots ${(s.shots / s.n).toFixed(1)}  bookings ${(s.book / s.n).toFixed(2)}  cards ${s.cards}`;
};

const v = (o: Partial<Tactic>): Tactic => ({ ...defaultTactic(), ...o });
const withStyle = (id: StyleId): Tactic => ({ ...defaultTactic(), style: id, ...styleOf(id).ideal, opts: {} });
console.log(`eleven fixed: ${eleven.map((p) => p!.name).join(", ")}`);
console.log(`fixtures per variant: ${ROUNDS * opps.length}\n`);
console.log("--- style of play (each with the sliders its style wants)");
for (const id of ["balanced", "possession", "longball", "counter", "wings", "press", "bus"] as StyleId[]) {
  console.log(line(`${id}`, withStyle(id)));
}
console.log("\n--- the four sliders, same style");
console.log(line("balanced, all 50", v({ style: "balanced", tempo: 50, width: 50, press: 50, line: 50 })));
console.log(line("balanced, all 100", v({ style: "balanced", tempo: 100, width: 100, press: 100, line: 100 })));
console.log(line("balanced, all 0", v({ style: "balanced", tempo: 0, width: 0, press: 0, line: 0 })));
console.log(line("press style, sliders 100", { ...withStyle("press"), tempo: 100, width: 100, press: 100, line: 100 }));
console.log(line("press style, sliders 0", { ...withStyle("press"), tempo: 0, width: 0, press: 0, line: 0 }));
const his = JSON.parse(readFileSync("/tmp/his-tactic.json", "utf8")) as Tactic;
console.log("\n--- his own saved tactic, against the two things it could fall back to");
console.log(line("HIS SAVED (possession, his sliders)", v(his)));
console.log(line("possession, ideal sliders, no opts", withStyle("possession")));
console.log(line("nothing saved (balanced default)", v({ style: "balanced" })));
console.log("\n--- the three cards (engine path; the live page has no controls for these)");
console.log(line("neutral cards", v({ tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } })));
console.log(line("aggressive + man + all up", v({ tackling: "aggressive", marking: "man", lines: { fw: "up", mf: "up", df: "up" } })));
console.log(line("careful + zonal + all back", v({ tackling: "careful", marking: "zonal", lines: { fw: "back", mf: "back", df: "back" } })));
