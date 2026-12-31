/**
 * The highlight theatre: the choreography that turns a saved moment into moving pictures.
 *
 * What these check, in the order they matter:
 *   1. it never invents anything - a chance is not a goal, a save is not a goal, and the
 *      moments it is given come back in the order they were given;
 *   2. the ball goes where the moment says it goes (in the net, into the keeper's hands,
 *      past the post, over the bar);
 *   3. it moves: no teleporting between frames, no NaN, every play long enough to read.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { beatAt, beatDuration, buildBeat, buildBeats, inDefaultReel, reelDuration } from "../lib/football/highlights.ts";

const SEED = "zed|al-ahly|2026-2027|5";

const beat = (kind, extra = {}) =>
  buildBeat({ index: 3, kind, team: "home", seed: SEED, ...extra });

test("the same moment draws the same play on every device", () => {
  const a = buildBeat({ index: 7, kind: "goal", team: "home", seed: SEED });
  const b = buildBeat({ index: 7, kind: "goal", team: "home", seed: SEED });
  assert.deepEqual(a, b);
  const other = buildBeat({ index: 7, kind: "goal", team: "away", seed: SEED });
  assert.notDeepEqual(a.ball, other.ball, "the away side attacks the other goal");
});

test("a chance is never drawn as a goal, and a save never as a goal", () => {
  for (let i = 0; i < 40; i++) {
    const chance = buildBeat({ index: i, kind: "chance", team: i % 2 ? "home" : "away", seed: `${SEED}|${i}` });
    assert.notEqual(chance.outcome, "goal", "a chance the engine called a chance is not a goal");
    assert.ok(["post", "wide", "over"].includes(chance.outcome), `a chance ends off target, got ${chance.outcome}`);
    const save = buildBeat({ index: i, kind: "save", team: "home", seed: `${SEED}|${i}` });
    assert.equal(save.outcome, "save");
  }
});

test("the ball ends where the moment says it ended", () => {
  const goal = beat("goal");
  const end = beatAt(goal, goal.duration);
  assert.equal(Math.round(end.ball.x), 104, "a goal finishes on the goal line");
  assert.ok(end.ball.y > 30.34 && end.ball.y < 37.66, `a goal finishes between the posts, got ${end.ball.y}`);

  const save = beat("save");
  const saveEnd = beatAt(save, save.duration);
  assert.equal(Math.round(saveEnd.ball.x), 99, "a save finishes at the keeper, not in the net");

  const wide = buildBeat({ index: 9, kind: "chance", team: "home", seed: `${SEED}|wide` });
  if (wide.outcome === "wide") {
    const w = beatAt(wide, wide.duration);
    assert.ok(w.ball.x > 105, "wide of the post is off the pitch");
  }

  const awayGoal = buildBeat({ index: 4, kind: "goal", team: "away", seed: SEED });
  const awayEnd = beatAt(awayGoal, awayGoal.duration);
  assert.equal(Math.round(awayEnd.ball.x), 1, "the away side scores at the other end");
});

test("the ball starts on the pitch, and the shot comes after the move", () => {
  const b = beat("goal");
  const start = beatAt(b, 0);
  assert.ok(start.ball.x >= 0 && start.ball.x <= 105);
  assert.ok(start.ball.y >= 0 && start.ball.y <= 68);
  assert.ok(b.shotAt > 0 && b.shotAt < b.duration, "the shot happens inside the play");
  assert.equal(beatAt(b, b.shotAt - 10).phase, "build");
  assert.equal(beatAt(b, b.shotAt + 100).phase, "shot");
  assert.equal(beatAt(b, b.duration).phase, "after");
});

test("nothing teleports: the ball and the men move, frame by frame", () => {
  const b = beat("goal");
  let last = beatAt(b, 0);
  for (let t = 16; t <= b.duration; t += 16) {
    const now = beatAt(b, t);
    for (const [name, a, z] of [["x", last.ball.x, now.ball.x], ["y", last.ball.y, now.ball.y]]) {
      assert.ok(Number.isFinite(z), `the ball's ${name} is a number at ${t}ms`);
      assert.ok(Math.abs(z - a) < 12, `the ball's ${name} jumps ${Math.abs(z - a).toFixed(1)} in one frame at ${t}ms`);
    }
    last = now;
  }
});

test("every play is long enough to read and short enough to sit through", () => {
  for (const kind of ["goal", "chance", "save", "foul", "kickoff", "half", "full"]) {
    const ms = beatDuration(kind);
    assert.ok(ms >= 2000 && ms <= 9000, `${kind} runs ${ms}ms`);
    assert.equal(beat(kind).duration, ms);
  }
});

test("the keeper goes the way the ball goes", () => {
  for (let i = 0; i < 24; i++) {
    const b = buildBeat({ index: i, kind: i % 3 === 0 ? "save" : "goal", team: "home", seed: `${SEED}|k${i}` });
    const f = beatAt(b, b.duration);
    if (!b.keeper || Math.abs(f.ball.y - 34) < 0.4) continue;
    assert.equal(Math.sign(b.keeper.y[b.keeper.y.length - 1]), Math.sign(f.ball.y - 34), "the dive follows the shot");
  }
});

test("the plays come out in the order the match had them, and nothing is dropped", () => {
  const moments = [
    { minute: 12, kind: "chance", team: "home" },
    { minute: 23, kind: "goal", team: "home", player: "Mbokazi", pid: "p1" },
    { minute: 34, kind: "foul", team: "away", card: "yellow", player: "Emam" },
    { minute: 45, kind: "half", team: "home" },
    { minute: 52, kind: "sub", team: "home" },
    { minute: 58, kind: "goal", team: "away", player: "Abou Ali" },
  ];
  const before = JSON.stringify(moments);
  const beats = buildBeats(moments, SEED);
  assert.equal(beats.length, 4, "four plays: chance, goal, card, goal - the whistle and the change are not plays");
  assert.deepEqual(beats.map((b) => b.kind), ["chance", "goal", "foul", "goal"]);
  assert.deepEqual(beats.map((b) => b.team), ["home", "home", "away", "away"]);
  assert.equal(beats[1].actor?.name, "Mbokazi", "the scorer is the man on the ball");
  assert.equal(beats[2].card, "yellow");
  assert.equal(JSON.stringify(moments), before, "the moments are read, never written");
});

test("a disallowed goal is drawn as a goal, because that is what the crowd saw", () => {
  const beats = buildBeats([{ minute: 70, kind: "disallowed", team: "away", player: "X" }], SEED);
  assert.equal(beats[0].kind, "goal");
  assert.equal(beats[0].outcome, "goal");
});

test("the camera is a real move, not a cut", () => {
  const b = beat("goal");
  let last = beatAt(b, 0).camera.z;
  for (let t = 16; t <= b.duration; t += 16) {
    const z = beatAt(b, t).camera.z;
    assert.ok(Number.isFinite(z) && z >= 1 && z <= 2, `zoom stays sane, got ${z}`);
    assert.ok(Math.abs(z - last) < 0.2, "the camera does not snap");
    last = z;
  }
});

test("the default reel plays the goals and the cards, and leaves the rest for the full replay", () => {
  assert.equal(inDefaultReel({ kind: "goal" }), true, "a goal is on the reel");
  assert.equal(inDefaultReel({ kind: "half" }), true, "the half-time whistle is on the reel");
  assert.equal(inDefaultReel({ kind: "foul", card: "yellow" }), true, "a yellow card is on the reel");
  assert.equal(inDefaultReel({ kind: "foul", card: "red" }), true, "a red card is on the reel");
  assert.equal(inDefaultReel({ kind: "foul" }), false, "a foul without a card is not");
  assert.equal(inDefaultReel({ kind: "chance" }), false, "a chance is not a goal");
  assert.equal(inDefaultReel({ kind: "save" }), false, "a save is not");
  assert.equal(inDefaultReel({ kind: "sub" }), false, "a substitution is not");
  assert.equal(inDefaultReel({ kind: "disallowed" }), false, "a disallowed goal is not a goal");
});

test("a play on the reel is the same play in less time, and the whistles are untouched", () => {
  for (const kind of ["goal", "chance", "save", "foul"]) {
    const reel = reelDuration(kind);
    assert.ok(reel < beatDuration(kind), `${kind} is shorter on the reel`);
    assert.ok(reel > beatDuration(kind) * 0.5, `${kind} is not cut in half`);
    // the beat the screen builds from it keeps the shape, only the length changes
    const b = buildBeat({ index: 3, kind, team: "home", seed: SEED, duration: reel });
    assert.equal(b.duration, reel);
    assert.ok(Number.isFinite(b.shotAt) && b.shotAt > 0 && b.shotAt < reel, "the shot still happens inside the play");
  }
  assert.equal(reelDuration("kickoff"), beatDuration("kickoff"), "the kick-off beat is not shortened");
  assert.equal(reelDuration("full"), beatDuration("full"), "nor the full-time beat");
});
