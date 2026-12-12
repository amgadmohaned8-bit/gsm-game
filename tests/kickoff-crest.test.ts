import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { bundesligaClubs } from "../lib/football/bundesliga";
import { bundesligaClubs as edgeClubs } from "../supabase/functions/_shared/src/lib/football/bundesliga";
import { buildSeasonFixtures, firstKickoff, matchdayKickoff } from "../lib/football/schedule";
import { firstKickoff as edgeFirstKickoff } from "../supabase/functions/_shared/src/lib/football/schedule";

assert.equal(bundesligaClubs.length, 18);
for (const club of bundesligaClubs) {
  assert(existsSync(`public${club.logo}`), `Missing crest for ${club.id}: ${club.logo}`);
  assert.equal(edgeClubs.find((c) => c.id === club.id)?.logo, club.logo);
}
assert.equal(bundesligaClubs.find((c) => c.id === "hoffenheim")?.logo, "/club-logos/europe/tsg-hoffenheim.png");
const before = new Date("2026-12-12T16:45:00Z");
const cutoff = new Date("2026-12-12T16:55:00Z");
const duringSummer = new Date("2026-08-01T15:45:00Z");
for (const first of [firstKickoff, edgeFirstKickoff]) {
  assert.equal(first(before).toISOString(), "2026-12-12T17:00:00.000Z");
  assert.equal(first(cutoff).toISOString(), "2026-12-13T17:00:00.000Z");
  assert.equal(first(duringSummer).toISOString(), "2026-08-01T16:00:00.000Z");
}
const cairo = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
for (const [league, count] of [["premier-league", 380], ["bundesliga", 306]] as const) {
  const rows = buildSeasonFixtures("test", league, "2026-2027", firstKickoff(new Date("2026-10-20T15:00:00Z")));
  assert.equal(rows.length, count);
  assert(rows.every((r) => cairo(new Date(r.kickoff_at)) === "19:00"));
}
assert.equal(cairo(matchdayKickoff(new Date("2026-12-12T18:00:00Z"), 2)), "20:00", "Do not rewrite an existing first kickoff hour");
console.log("18 crests and Cairo kickoff across winter, summer, and DST passed");
