// The men on the pitch: a sent-off player leaves and takes no further part, cards and goals come
// from the men who were playing at that minute (not the starting eleven), a second yellow in the
// same match is a red, nobody assists his own goal, a goalkeeper never scores, and a penalty taker
// has to be in the eleven. Imports the shared copy of the engine, the one the Edge Functions run,
// so a rule that is wrong on the server fails here too. Node 22 strips the types on import.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulateFixture } from "../supabase/functions/_shared/src/lib/football/matchSim.ts";
import { bestEleven, squads } from "../supabase/functions/_shared/src/lib/football/squads.ts";
import { SCORE_W } from "../supabase/functions/_shared/src/lib/football/goals.ts";

const clubs = Object.keys(squads).slice(0, 14);
const fixtures = [];
for (const h of clubs) for (const a of clubs) if (h !== a) for (const md of [3, 7, 11]) fixtures.push([h, a, md]);

const played = fixtures.map(([h, a, md]) => ({
  h,
  a,
  md,
  r: simulateFixture({ leagueKey: "L1", season: "2026-2027", matchday: md, homeClub: h, awayClub: a }),
}));

/** Who was on the pitch for a side at a minute: the eleven, plus whoever had come on, minus whoever
    had gone off or been sent off by then. */
function onPitch(side, lineup, events, id, minute) {
  let up = lineup.ids.includes(id);
  for (const s of events) {
    if (s.type !== "sub" || s.team !== side || s.minute > minute) continue;
    if (s.outId === id) up = false;
    if (s.playerId === id) up = true;
  }
  for (const c of events) {
    if (c.card !== "red" || !c.team || c.minute > minute) continue;
    const carded = c.team === "home" ? "away" : "home";
    if (carded === side && c.playerId === id) up = false;
  }
  return up;
}

test("no goal or assist is credited to a man who was not on the pitch at that minute", () => {
  const bad = [];
  for (const { h, a, md, r } of played) {
    const lu = r.events.find((e) => e.lineups).lineups;
    for (const g of r.events.filter((e) => e.type === "goal")) {
      const lineup = g.team === "home" ? lu.home : lu.away;
      if (g.playerId && !onPitch(g.team, lineup, r.events, g.playerId, g.minute)) bad.push(`${h} v ${a} md${md}: goal by ${g.player} at ${g.minute}'`);
      if (g.assistId && !onPitch(g.team, lineup, r.events, g.assistId, g.minute)) bad.push(`${h} v ${a} md${md}: assist by ${g.assist} at ${g.minute}'`);
    }
  }
  assert.deepEqual(bad, []);
});

test("a sent-off player takes no further part, and nobody comes on for him", () => {
  const bad = [];
  let reds = 0;
  for (const { h, a, md, r } of played) {
    const lu = r.events.find((e) => e.lineups).lineups;
    for (const c of r.events.filter((e) => e.card === "red")) {
      reds += 1;
      const side = c.team === "home" ? "away" : "home";
      const after = r.events.filter((e) => e.minute > c.minute && e.team === side && e.playerId === c.playerId && e.type !== "foul");
      if (after.length) bad.push(`${h} v ${a} md${md}: ${c.player} sent off at ${c.minute}' then ${after.map((e) => e.type).join(", ")}`);
      const replacement = r.events.filter((e) => e.type === "sub" && e.team === side && e.minute === c.minute);
      if (replacement.length) bad.push(`${h} v ${a} md${md}: a substitute came on at ${c.minute}' for a red card`);
    }
  }
  assert.ok(reds > 0, "the sample has to contain red cards, or this proves nothing");
  assert.deepEqual(bad, []);
});

test("a second yellow in the same match is a red", () => {
  const bad = [];
  for (const { h, a, md, r } of played) {
    const seen = new Map();
    for (const c of [...r.events].filter((e) => e.card).sort((x, y) => x.minute - y.minute)) {
      const side = c.team === "home" ? "away" : "home";
      const k = `${side}|${c.playerId}`;
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      if (n === 2 && c.card !== "red") bad.push(`${h} v ${a} md${md}: ${c.player} booked twice and stayed on`);
    }
  }
  assert.deepEqual(bad, []);
});

test("nobody assists his own goal", () => {
  const bad = [];
  for (const { h, a, md, r } of played) {
    for (const g of r.events.filter((e) => e.type === "goal")) if (g.assist && g.assist === g.player) bad.push(`${h} v ${a} md${md}: ${g.player} assisted his own goal at ${g.minute}'`);
  }
  assert.deepEqual(bad, []);
});

test("a goalkeeper has no scoring weight, and never scores", () => {
  assert.equal(SCORE_W.GK, 0, "the keeper is not a scorer");
  const keepers = new Set();
  for (const list of Object.values(squads)) for (const p of list) if (p.position === "GK") keepers.add(p.id);
  const bad = [];
  for (const { h, a, md, r } of played) {
    for (const g of r.events.filter((e) => e.type === "goal")) if (g.playerId && keepers.has(g.playerId)) bad.push(`${h} v ${a} md${md}: ${g.player} scored at ${g.minute}'`);
  }
  assert.deepEqual(bad, []);
});

test("a penalty is taken by a man who is on the pitch", () => {
  const bad = [];
  for (const { h, a, md, r } of played) {
    const lu = r.events.find((e) => e.lineups).lineups;
    for (const g of r.events.filter((e) => e.type === "goal" && e.pen)) {
      const lineup = g.team === "home" ? lu.home : lu.away;
      if (!onPitch(g.team, lineup, r.events, g.playerId, g.minute)) bad.push(`${h} v ${a} md${md}: penalty by ${g.player}, not on the pitch`);
    }
  }
  assert.deepEqual(bad, []);
  // a man who is not in the eleven cannot take it: the engine names him only when he is on the pitch
  const squad = squads["arsenal"];
  const spare = squad[squad.length - 1];
  const credited = [];
  let checked = 0;
  for (let md = 1; md <= 60; md++) {
    const r = simulateFixture({
      leagueKey: "L1",
      season: "2026-2027",
      matchday: md,
      homeClub: "arsenal",
      awayClub: "chelsea",
      homePen: spare.id,
    });
    const lineup = r.events.find((e) => e.lineups).lineups.home;
    if (lineup.ids.includes(spare.id) || (lineup.bench ?? []).includes(spare.id)) continue;
    checked += 1;
    if (r.events.some((e) => e.type === "goal" && e.playerId === spare.id)) credited.push(md);
  }
  assert.ok(checked > 20, "the sample has to name a man who cannot play, or this proves nothing");
  assert.deepEqual(credited, [], `a man who never played took a penalty on matchdays ${credited.join(", ")}`);
});

test("the fixes move no score: every fixture keeps the result it had before", () => {
  const golden = {
    "arsenal v chelsea md5": "1-1",
    "arsenal v man-city md7": "1-0",
    "liverpool v everton md9": "1-0",
    "al-ahly v zamalek md3": "3-3",
    "al-ahly v pyramids md12": "1-0",
    "real-madrid v barcelona md4": "3-1",
    "bayern-munich v dortmund md6": "2-0",
    "inter v milan md8": "2-0",
    "brentford v telecom-egypt md7": "4-1",
    "ipswich v wadi-degla md2": "4-0",
  };
  for (const [label, want] of Object.entries(golden)) {
    const [home, , , awayMd] = label.split(" ");
    const md = Number(awayMd.replace("md", ""));
    const away = label.split(" v ")[1].split(" md")[0];
    const r = simulateFixture({ leagueKey: "L1", season: "2026-2027", matchday: md, homeClub: home, awayClub: away });
    assert.equal(`${r.home_score}-${r.away_score}`, want, `${label} moved`);
  }
});
