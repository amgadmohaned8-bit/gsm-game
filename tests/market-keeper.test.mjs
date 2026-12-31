// A man signed from the market is in no club's squad. The lists the room-leaders Edge Function
// serves (Golden Glove, scorers, appearances) take a player's position from this map, and with the
// clubs alone a bought player had no position at all: a bought goalkeeper was never a goalkeeper,
// so Essam El-Hadary's ten clean sheets for ZED were nowhere on the Golden Glove, and the scorers
// list showed an empty position beside a bought striker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { positionsAndNames } from "../supabase/functions/_shared/src/lib/football/stats.ts";
import { marketPlayers } from "../supabase/functions/_shared/src/lib/football/market.ts";
import { squads } from "../supabase/functions/_shared/src/lib/football/squads.ts";
import { clubsOfLeague } from "../supabase/functions/_shared/src/lib/football/leagueClubs.ts";

const league = clubsOfLeague("egyptian-premier-league").map((c) => c.id);
const marketKeeper = marketPlayers.find((p) => p.position === "GK" && p.id.startsWith("mk-"));
const marketForward = marketPlayers.find((p) => p.position === "FW" && p.id.startsWith("mk-"));

test("a goalkeeper from the market has a position, and it is GK", () => {
  assert.ok(marketKeeper, "the market has a keeper to test with");
  const { position, name } = positionsAndNames(league);
  assert.equal(position.get(marketKeeper.id), "GK");
  assert.equal(name.get(marketKeeper.id), marketKeeper.name);
});

test("a forward from the market has a position, and it is FW", () => {
  assert.ok(marketForward);
  const { position } = positionsAndNames(league);
  assert.equal(position.get(marketForward.id), "FW");
});

test("every club's own players are still there, keeper included", () => {
  const { position } = positionsAndNames(league);
  const keeper = squads["al-ahly"].find((p) => p.position === "GK");
  assert.equal(position.get(keeper.id), "GK");
  for (const club of league) {
    const p = squads[club]?.[0];
    if (p) assert.ok(position.has(p.id), `${p.id} missing from the map`);
  }
});

test("no man on a league list is left without a position", () => {
  const { position } = positionsAndNames(league);
  const missing = marketPlayers.filter((p) => !position.get(p.id));
  assert.deepEqual(missing.map((p) => p.id), []);
});
