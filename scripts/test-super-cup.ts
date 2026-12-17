/** The Super Cup's third-place match and its three prizes, checked without a database. */
import { EGYPT_SUPER_ROUNDS, sharedRoundLabel, superCupPairs } from "../lib/football/cafShared";
import { PRIZE_MONEY, seasonPrizeLines } from "../lib/football/prizes";

const ok = (name: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);

ok("three rounds", EGYPT_SUPER_ROUNDS.length === 3, EGYPT_SUPER_ROUNDS.map((r) => r.label).join(" / "));
ok("round 2 is the third-place match", sharedRoundLabel("egypt-super-cup", 2) === "Third place");
ok("round 1 is still the final", sharedRoundLabel("egypt-super-cup", 1) === "Final");

const ids = ["first", "second", "third", "fourth", "fifth"];
const table = ids.map((club_id, i) => ({ club_id, played: 30, points: 60 - i, goal_difference: 20 - i }));
const prizeTable = ids.map((clubId) => ({ clubId }));
const pairs = superCupPairs(table);
ok("1v4 and 2v3", JSON.stringify(pairs) === JSON.stringify([["first", "fourth"], ["second", "third"]]), JSON.stringify(pairs));

const full = seasonPrizeLines({ season: "2026/27", table: prizeTable, superCupWinner: "first", superCupRunnerUp: "second", superCupThird: "third" });
const cup = full.filter((l) => l.competition === "supercup");
ok("three Super Cup lines", cup.length === 3, cup.map((l) => `${l.label} ${l.amount}`).join(" | "));
ok("winner 20M", cup.find((l) => l.label.includes("winner"))?.amount === 20_000_000);
ok("runner-up 10M", cup.find((l) => l.label.includes("runners-up"))?.amount === 10_000_000);
ok("third 5M", cup.find((l) => l.label.includes("third"))?.amount === 5_000_000);

const old = seasonPrizeLines({ season: "2025/26", table: prizeTable, superCupWinner: "first" }).filter((l) => l.competition === "supercup");
ok("an old season still pays only the winner", old.length === 1 && old[0].amount === PRIZE_MONEY.supercup);
