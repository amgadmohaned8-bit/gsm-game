/**
 * The three cards on the tactics screen, proved against the same engine the match runs.
 *
 * Run:
 *   npx --yes esbuild scripts/test-tactic-cards.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/test-cards.mjs && node /tmp/test-cards.mjs
 */
import { simulateFixture } from "../lib/football/matchSim";
import { egyptRatings } from "../lib/football/egypt";
import { aiStyle, cardShape, defaultTactic, type Tactic } from "../lib/football/tactics";

const ME = "zed";
const league = Object.keys(egyptRatings);
const opps = league.filter((c) => c !== ME);
const ROUNDS = 24;

type Tally = { gf: number; ga: number; w: number; d: number; l: number; n: number; cards: number };

function tally(t: Partial<Tactic> | null): Tally {
  const cards = t ? cardShape({ ...defaultTactic(), ...t }) : undefined;
  const out: Tally = { gf: 0, ga: 0, w: 0, d: 0, l: 0, n: 0, cards: 0 };
  for (let md = 1; md <= ROUNDS; md++) {
    for (const o of opps) {
      const r = simulateFixture({
        leagueKey: "cards-test",
        season: "2026-2027",
        matchday: md,
        homeClub: ME,
        awayClub: o,
        homeStyle: "balanced",
        awayStyle: aiStyle(o),
        ...(cards ? { homeCards: cards } : {}),
      });
      out.gf += r.home_score;
      out.ga += r.away_score;
      out.n += 1;
      if (r.home_score > r.away_score) out.w += 1;
      else if (r.home_score === r.away_score) out.d += 1;
      else out.l += 1;
      out.cards += r.events.filter((e) => e.card === "yellow" || e.card === "red").length;
    }
  }
  return out;
}

const pct = (a: number, n: number) => ((a / n) * 100).toFixed(1);
const per = (a: number, n: number) => (a / n).toFixed(3);

function row(name: string, t: Partial<Tactic> | null) {
  const s = tally(t);
  return `${name.padEnd(26)} goals ${per(s.gf, s.n)} for / ${per(s.ga, s.n)} against  W${pct(s.w, s.n)}% D${pct(s.d, s.n)}% L${pct(s.l, s.n)}%  bookings ${per(s.cards, s.n)}`;
}

// 1. the safety property: a neutral card shape must reproduce the engine exactly
const noCards = tally(null);
const neutral = tally({ tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } });
const same =
  noCards.gf === neutral.gf &&
  noCards.ga === neutral.ga &&
  noCards.w === neutral.w &&
  noCards.d === neutral.d &&
  noCards.cards === neutral.cards;
console.log(`neutral cards identical to no cards at all: ${same ? "YES" : "NO"}  (${noCards.n} matches)`);
if (!same) {
  console.log(`  no cards : ${noCards.gf}/${noCards.ga} W${noCards.w} D${noCards.d} bookings ${noCards.cards}`);
  console.log(`  neutral  : ${neutral.gf}/${neutral.ga} W${neutral.w} D${neutral.d} bookings ${neutral.cards}`);
}

// 2. every value on its own, against the neutral baseline
console.log("");
console.log(row("neutral (all hold)", { tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } }));
console.log(row("tackling careful", { tackling: "careful", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } }));
console.log(row("tackling aggressive", { tackling: "aggressive", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } }));
console.log(row("marking man", { tackling: "normal", marking: "man", lines: { fw: "hold", mf: "hold", df: "hold" } }));
console.log(row("forwards attack", { tackling: "normal", marking: "zonal", lines: { fw: "up", mf: "hold", df: "hold" } }));
console.log(row("forwards drop", { tackling: "normal", marking: "zonal", lines: { fw: "back", mf: "hold", df: "hold" } }));
console.log(row("midfield attack", { tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "up", df: "hold" } }));
console.log(row("midfield defend", { tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "back", df: "hold" } }));
console.log(row("defence push up", { tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "up" } }));
console.log(row("defence drop deep", { tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "back" } }));
console.log("");
console.log(row("saved default (back/up/hold)", defaultTactic()));
