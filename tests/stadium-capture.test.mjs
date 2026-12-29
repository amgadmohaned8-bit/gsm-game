import test from "node:test";
import assert from "node:assert/strict";
import { planStands } from "../lib/stadiumCapturePlan.ts";

/* A stand the round still needs, as the server's manifest describes it. */
const needed = (id, section = "goal_end") => ({ id, need: { section, tifo: null } });
/* A stand that already has its picture for this round. */
const stored = (id) => ({ id, need: null });

test("a run is only the stands the round is missing", () => {
  const clubs = [stored("pyramids"), needed("zamalek"), stored("zed"), needed("al-ahly")];
  assert.deepEqual(planStands(clubs, 6).map((club) => club.id), ["zamalek", "al-ahly"]);
});

test("a stand already stored is never rendered again", () => {
  const clubs = [stored("pyramids"), stored("zamalek"), stored("zed")];
  assert.deepEqual(planStands(clubs, 6), []);
});

test("the room's order is kept", () => {
  const clubs = [needed("zed"), needed("pyramids"), needed("al-ahly")];
  assert.deepEqual(planStands(clubs, 3).map((club) => club.id), ["zed", "pyramids", "al-ahly"]);
});

test("max caps the run, and a run of nothing is a run of one", () => {
  const clubs = [needed("a"), needed("b"), needed("c"), needed("d")];
  assert.equal(planStands(clubs, 2).length, 2);
  assert.equal(planStands(clubs, 6).length, 4);
  assert.equal(planStands(clubs, 0).length, 1);
  assert.equal(planStands(clubs, -3).length, 1);
});

test("the plan is a plain read of the manifest: it never mutates it", () => {
  const clubs = [needed("a"), stored("b")];
  const before = JSON.stringify(clubs);
  planStands(clubs, 6);
  assert.equal(JSON.stringify(clubs), before);
});
