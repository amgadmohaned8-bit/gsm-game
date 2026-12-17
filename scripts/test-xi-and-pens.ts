/**
 * Does the eleven the manager saved take the pitch, in a league match and in a knockout tie,
 * and who takes the penalties? Run:
 *   npx --yes esbuild scripts/test-xi-and-pens.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/test-xi.mjs && node /tmp/test-xi.mjs
 */
import { simulateFixture } from "../lib/football/matchSim";
import { simulateContMatch, simOptions } from "../lib/football/continental";
import { squadOf } from "../lib/football/squads";

const ME = "zed";
const OPP = "pyramids";
const squad = squadOf(ME);
// a deliberately distinctive eleven: the five lowest-rated outfielders and the reserve keeper
const sorted = [...squad].sort((a, b) => a.rating - b.rating);
const keeper = sorted.find((p) => p.position === "GK")!;
const odd = sorted.filter((p) => p.position !== "GK").slice(0, 10);
const xi = [keeper, ...odd].map((p) => p.id);
console.log("saved XI  :", xi.join(", "));
console.log("names     :", [keeper, ...odd].map((p) => `${p.name} (${p.position} ${p.rating})`).join(", "));

const base = { leagueKey: "xi-test", season: "2026-2027", matchday: 20, homeClub: ME, awayClub: OPP };
const league = simulateFixture({ ...base, homeXi: { formation: "4-3-3", ids: xi } });
console.log("league XI :", (league.homeXi?.ids ?? []).join(", "));
console.log("same      :", JSON.stringify(league.homeXi?.ids) === JSON.stringify(xi));
const scorers = league.events.filter((e) => e.type === "goal").map((e) => `${e.player} ${e.minute}'`);
console.log("scorers   :", scorers.join(", ") || "none");

// the knockout path, forced level so it goes to a shoot-out
const sim = { bonus: { [ME]: 0 }, myClub: ME, style: "balanced" as const, xi: { formation: "4-3-3", ids: xi }, penalty: xi[1] };
const opts = simOptions(ME, OPP, sim);
console.log("simOptions homeXi:", JSON.stringify((opts as { homeXi?: { ids: string[] } }).homeXi?.ids) === JSON.stringify(xi));
console.log("simOptions pen   :", (opts as { homePen?: string }).homePen === xi[1]);
let shootouts = 0;
const takers = new Set<string>();
for (let i = 0; i < 40; i++) {
  const r = simulateContMatch("u", "2026-2027", "egypt-super-cup", 1, ME, OPP, { ...opts, fixed: { home: 1, away: 1 } });
  if (r.pens_home !== null) {
    shootouts++;
    for (const e of r.events) if (/penalt/i.test(e.text ?? "")) takers.add(e.text ?? "");
  }
}
console.log("shoot-outs:", shootouts, "of 40");
console.log("shoot-out lines:", [...takers].slice(0, 3).join(" | "));
console.log("any shooter named:", [...takers].some((t) => /[A-Z][a-z]+/.test(t.replace(/Level after 90 minutes|win|on penalties|\(|\)/g, ""))));
