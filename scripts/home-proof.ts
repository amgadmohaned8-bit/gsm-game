import { simulateFixture } from "../lib/football/matchSim";
import { egyptRatings } from "../lib/football/egypt";
import { aiStyle, cardShape, defaultTactic, matchup, tacticBonus, type Tactic } from "../lib/football/tactics";
import { bonusFor } from "../lib/football/strength";
import { squads } from "../lib/football/squads";

const ME = "zed";
const opps = Object.keys(egyptRatings).filter((c) => c !== ME);
const ROUNDS = 24;
const squad = squads[ME] ?? [];
const gk = squad.filter((p) => p.position === "GK").sort((a, b) => b.rating - a.rating)[0];
const out = squad.filter((p) => p.position !== "GK").sort((a, b) => b.rating - a.rating).slice(0, 10);
const eleven = [gk, ...out].filter(Boolean) as any[];
const base = bonusFor(eleven, ME);
// his saved ZED tactic, read from manager_prefs on 17 December
const his: Tactic = { style: "possession", tempo: 55, width: 45, press: 65, line: 70,
  opts: { offside: false, counterpress: true, playout: true, setpieces: false, target: false, overlap: false },
  tackling: "careful", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } };
const t: Tactic = { ...defaultTactic(), ...his };
const tb = tacticBonus(t, eleven, "4-3-3");
const cards = cardShape(t);

function season(atHome: boolean) {
  let gf = 0, ga = 0, pts = 0, w = 0, d = 0, l = 0, n = 0;
  for (let md = 1; md <= ROUNDS; md++) {
    for (const opp of opps) {
      const mine = base + tb + matchup(t.style, aiStyle(opp));
      const r = simulateFixture({
        leagueKey: "home-proof", season: "2026-2027", matchday: md,
        homeClub: atHome ? ME : opp,
        awayClub: atHome ? opp : ME,
        homeBonus: atHome ? mine : 0,
        awayBonus: atHome ? 0 : mine,
        homeStyle: atHome ? t.style : aiStyle(opp),
        awayStyle: atHome ? aiStyle(opp) : t.style,
        ...(atHome ? { homeCards: cards } : { awayCards: cards }),
        squads: squads as any,
      });
      const my = atHome ? r.home_score : r.away_score;
      const th = atHome ? r.away_score : r.home_score;
      gf += my; ga += th; n++;
      if (my > th) { w++; pts += 3; } else if (my === th) { d++; pts += 1; } else l++;
    }
  }
  return { gf, ga, pts, w, d, l, n };
}
const h = season(true), a = season(false);
const per = (x: number, n: number) => (x / n).toFixed(2);
console.log(`home: goals ${per(h.gf, h.n)} for / ${per(h.ga, h.n)} against, ${h.pts} pts from ${h.n} (W${h.w} D${h.d} L${h.l})`);
console.log(`away: goals ${per(a.gf, a.n)} for / ${per(a.ga, a.n)} against, ${a.pts} pts from ${a.n} (W${a.w} D${a.d} L${a.l})`);
console.log(`difference: ${((h.pts - a.pts) / a.n).toFixed(2)} points per game, ${(h.gf / h.n - a.gf / a.n).toFixed(2)} goals scored, ${(a.ga / a.n - h.ga / h.n).toFixed(2)} fewer conceded`);
