/**
 * The shoot-out, over a few hundred ties: who takes them, in what order, and whether it is fair.
 *   npx --yes esbuild scripts/test-shootout.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/test-shoot.mjs && node /tmp/test-shoot.mjs
 */
import { simulateContMatch, simOptions } from "../lib/football/continental";
import { squadOf } from "../lib/football/squads";

const ME = "zed";
const OPP = "pyramids";
const squads = { [ME]: squadOf(ME), [OPP]: squadOf(OPP) };
const mine = squadOf(ME);
const keeper = mine.find((p) => p.position === "GK")!;
const low = [...mine].filter((p) => p.position !== "GK").sort((a, b) => a.rating - b.rating).slice(0, 10);
const xi = [keeper, ...low];
const chosen = xi.filter((p) => p.position !== "GK")[3].id; // deliberately not the best of them
const sim = {
  bonus: { [ME]: 0 },
  myClub: ME,
  style: "balanced" as const,
  squads,
  xi: { formation: "4-3-3", ids: xi.map((p) => p.id) },
  penalty: chosen,
};

const ok = (name: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);

let shootouts = 0;
let homeWins = 0;
let firstTakerWrong = 0;
let keeperTook = 0;
let strangerTook = 0;
let unnamed = 0;
let totalKicks = 0;
const scores: string[] = [];
const names = new Set(xi.map((p) => p.name));
const chosenName = xi.find((p) => p.id === chosen)!.name;

for (let i = 0; i < 400; i++) {
  const opts = simOptions(ME, OPP, sim);
  const r = simulateContMatch(`u${i}`, "2026-2027", "egypt-super-cup", 1, ME, OPP, { ...opts, fixed: { home: 1, away: 1 } });
  if (r.pens_home === null) continue;
  shootouts += 1;
  if (r.winner === ME) homeWins += 1;
  scores.push(`${r.pens_home}-${r.pens_away}`);
  const all = r.events.filter((e) => /scores his penalty|misses his penalty/.test(e.text ?? ""));
  const homeKicks = all.filter((_, i) => i % 2 === 0); // the kicks alternate home, away
  const kicks = homeKicks;
  totalKicks += all.length;
  if (!kicks.length) unnamed += 1;
  if (!(kicks[0]?.text ?? "").startsWith(chosenName)) firstTakerWrong += 1;
  for (const k of kicks) {
    const who = (k.text ?? "").replace(/ (scores|misses) his penalty\.$/, "");
    if (who === keeper.name) keeperTook += 1;
    if (!names.has(who)) strangerTook += 1;
  }
}

ok("every level tie got a shoot-out", shootouts === 400, `${shootouts}`);
ok("every shoot-out named its takers", unnamed === 0, `${unnamed} without names`);
ok("his chosen taker takes the first kick", firstTakerWrong === 0, `${firstTakerWrong} wrong (chosen ${chosenName})`);
ok("the keeper never takes one", keeperTook === 0, `${keeperTook} kicks by the keeper`);
ok("nobody outside the eleven takes one", strangerTook === 0, `${strangerTook} strangers`);
const share = (homeWins / shootouts) * 100;
// with the worst eleven against their best, the weaker side should lose more: that is the point of ratings
ok("a weak eleven loses more shoot-outs than it wins", share < 45, `${share.toFixed(1)}% with the squad's worst eleven`);
const even = simOptions(ME, ME, { ...sim, myClub: ME });
let evenHome = 0;
for (let i = 0; i < 200; i++) {
  const r = simulateContMatch(`e${i}`, "2026-2027", "egypt-super-cup", 1, ME, ME, { ...even, fixed: { home: 1, away: 1 } });
  if ((r.pens_home ?? 0) > (r.pens_away ?? 0)) evenHome += 1;
}
ok("evenly matched sides split the shoot-outs", evenHome > 70 && evenHome < 130, `${evenHome} of 200`);
ok("kicks per shoot-out is sane", totalKicks / shootouts >= 6 && totalKicks / shootouts <= 12, `${(totalKicks / shootouts).toFixed(1)} kicks`);
const highest = Math.max(...scores.map((s) => Math.max(...s.split("-").map(Number))));
ok("no absurd scoreline", highest <= 12, `highest ${highest}`);
console.log("sample scorelines:", scores.slice(0, 10).join(" "));
