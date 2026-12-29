/**
 * The season turn's table: who goes down, who comes up, and the table the money is paid on.
 *
 * Checked without a database, on the same code the edge function runs (lib/football): the plan
 * (divisions), the standings (table) and the fixtures (schedule).
 *
 *   npx --yes esbuild scripts/test-season-turn.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/test-season-turn.mjs && node /tmp/test-season-turn.mjs
 */
import { buildSeasonFixtures } from "../lib/football/schedule";
import { calculateStandings, settlementTable, type Match } from "../lib/football/table";
import { nextSeasonPlan, relegationSpots, secondTierOrder } from "../lib/football/divisions";
import { clubsOfLeague } from "../lib/football/leagueClubs";
import { secondTier } from "../lib/football/secondTier";

const ok = (name: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);

const LEAGUE = "egyptian-premier-league";
const SEASON = "2026-2027";
const ME = "user-test";
const CLUB = "zed";

const clubs = clubsOfLeague(LEAGUE).map((c) => c.id);
const rank = new Map(clubs.map((id, i) => [id, i]));

/** a finished season: the worse-ranked club loses every match, so the table follows the list */
const fixtures = buildSeasonFixtures(ME, LEAGUE, SEASON, new Date("2026-11-01T17:00:00Z"));
const scored = (m: { matchday: number; home_club: string; away_club: string }): Match => {
  const homeWins = (rank.get(m.home_club) ?? 0) < (rank.get(m.away_club) ?? 0);
  return {
    id: `${m.matchday}-${m.home_club}-${m.away_club}`,
    matchday: m.matchday,
    home_club: m.home_club,
    away_club: m.away_club,
    home_score: homeWins ? 2 : 0,
    away_score: homeWins ? 0 : 2,
    status: "completed",
  } as Match;
};
/** the room's official results: what every member's screen shows */
const roomResults = fixtures.map(scored);
/** his own copy of the same season: every match he lost, he won 5-0 - a copy that disagrees */
const hisCopy = roomResults.map((m) =>
  m.home_club === CLUB || m.away_club === CLUB
    ? { ...m, home_score: m.home_club === CLUB ? 5 : 0, away_score: m.away_club === CLUB ? 5 : 0 }
    : m
);

const positionOf = (table: { clubId: string }[], club = CLUB) => table.findIndex((r) => r.clubId === club) + 1;

// ---------------------------------------------------------------- the plan
const spots = relegationSpots(LEAGUE);
ok("three go down in a twenty-club league", spots === 3, String(spots));

const resultsTable = calculateStandings(roomResults, LEAGUE);
const plan = nextSeasonPlan(LEAGUE, resultsTable, SEASON);
ok("three went down", plan.relegated.length === 3, plan.relegated.join(", "));
ok("three came up", plan.promoted.length === 3, plan.promoted.join(", "));
ok("they are the bottom three", JSON.stringify(plan.relegated) === JSON.stringify(clubs.slice(-3)));
ok("the next season keeps twenty clubs", plan.clubs.length === 20, String(plan.clubs.length));
ok("the relegated clubs are gone", plan.relegated.every((id) => !plan.clubs.includes(id)));
ok("the promoted clubs are in", plan.promoted.every((id) => plan.clubs.includes(id)));
ok(
  "the promoted clubs come from the division below",
  plan.promoted.every((id) => secondTier[LEAGUE].some((c) => c.id === id) && !clubs.includes(id))
);
ok("the same season gives the same order twice", JSON.stringify(secondTierOrder(LEAGUE, SEASON)) === JSON.stringify(secondTierOrder(LEAGUE, SEASON)));

// the fixtures the next season is played on
const next = buildSeasonFixtures(ME, LEAGUE, "2027-2028", new Date("2027-11-01T17:00:00Z"), plan.clubs);
const perDay = new Map<number, number>();
for (const m of next) perDay.set(m.matchday, (perDay.get(m.matchday) ?? 0) + 1);
ok("380 fixtures", next.length === 380, String(next.length));
ok("38 matchdays of ten", perDay.size === 38 && [...perDay.values()].every((n) => n === 10));
ok(
  "every pairing twice, home and away",
  next.every((m) => next.some((x) => x.home_club === m.away_club && x.away_club === m.home_club))
);
const playing = new Set(next.flatMap((m) => [m.home_club, m.away_club]));
ok("exactly the planned clubs play", playing.size === 20 && [...playing].every((id) => plan.clubs.includes(id)));

// ---------------------------------------------------------------- the table the money is paid on
const settled = settlementTable(roomResults, LEAGUE, { club: CLUB });
ok("the settlement table is the room's", positionOf(settled) === positionOf(resultsTable), `position ${positionOf(settled)}`);
ok(
  "his own copy would pay him a position the room never gave him",
  positionOf(calculateStandings(hisCopy, LEAGUE)) === 1 && positionOf(settled) !== 1,
  `own copy ${positionOf(calculateStandings(hisCopy, LEAGUE))}, room ${positionOf(settled)}`
);

const fined = settlementTable(roomResults, LEAGUE, { club: CLUB, roomPoints: { "al-ahly": 100 } });
ok("the president's points count for every club", positionOf(fined) === positionOf(settled) - 1, `position ${positionOf(fined)}`);
const bankHit = settlementTable(roomResults, LEAGUE, { club: CLUB, bankPoints: 10 });
ok("the bank's points count for his own club", positionOf(bankHit) === positionOf(settled) + 1, `position ${positionOf(bankHit)}`);

// the drop zone is results only: a deduction never relegates
const bottom = clubs[clubs.length - 4];
const finedBottom = settlementTable(roomResults, LEAGUE, { club: CLUB, roomPoints: { [bottom]: 100 } });
ok("a fine can put a club in the drop zone of the money table", finedBottom.findIndex((r) => r.clubId === bottom) + 1 > 17);
ok(
  "but the plan still relegates on results alone",
  JSON.stringify(nextSeasonPlan(LEAGUE, resultsTable, SEASON).relegated) === JSON.stringify(plan.relegated) &&
    JSON.stringify(nextSeasonPlan(LEAGUE, finedBottom, SEASON).relegated) !== JSON.stringify(plan.relegated)
);

// a short table (a half-read season, one club's matches) moves nobody
ok("a partial table moves nobody", nextSeasonPlan(LEAGUE, resultsTable.slice(0, 5), SEASON).relegated.length === 0);
