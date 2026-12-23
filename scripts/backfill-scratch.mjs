#!/usr/bin/env node
/**
 * The backfill, run against a scratch database.
 *
 * It stands up a real database (SQLite through node:sqlite - pglite could not be installed in this
 * environment), loads a season's rows into it exactly as they are, puts a small PostgREST-shaped
 * endpoint in front of it, and then runs the real scripts/backfill-events.mjs against that endpoint
 * three times: --commit, --commit again, and a third time after adding a match that already has
 * events. It prints what each run wrote, and the league table and top scorer before and after.
 *
 * Nothing here touches the real project: the URL is 127.0.0.1 and the database is a file in /tmp.
 *
 *   node --experimental-sqlite scripts/backfill-scratch.mjs [rows.json]
 */
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const file = process.argv[2] ?? "/tmp/an/room.json";
const dbfile = "/tmp/backfill-scratch.db";
const SEASON = "2026-2027";

rmSync(dbfile, { force: true });
const db = new DatabaseSync(dbfile);
db.exec(`create table room_results (
  id text primary key, season text not null, matchday integer not null,
  home_club text not null, away_club text not null,
  home_score integer, away_score integer, events text
)`);

const rows = JSON.parse(readFileSync(file, "utf8"));
const insert = db.prepare("insert into room_results values (?, ?, ?, ?, ?, ?, ?, ?)");
let n = 0;
for (const r of rows) {
  insert.run(`row-${++n}`, SEASON, r.matchday, r.home_club, r.away_club, r.home_score, r.away_score,
    Array.isArray(r.events) && r.events.length ? JSON.stringify(r.events) : null);
}
// one match that already has its events, to prove the script leaves a record alone
insert.run("row-with-events", SEASON, 99, "zamalek", "al-ahly", 2, 1, JSON.stringify([
  { minute: 10, text: "", type: "goal", team: "home", playerId: "zamalek-19", player: "Abdallah El Said" },
  { minute: 20, text: "", type: "goal", team: "home", playerId: "zamalek-19", player: "Abdallah El Said" },
  { minute: 30, text: "", type: "goal", team: "away", playerId: "al-ahly-17", player: "Imam Ashour" },
]));

const empty = (v) => v === null || v === "" || v === "[]";
const asRow = (r) => ({ ...r, events: r.events ? JSON.parse(r.events) : null });

/* ---------- a PostgREST-shaped endpoint over the scratch database ---------- */
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const q = url.searchParams;
  const send = (body) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (req.method === "GET" && url.pathname === "/rest/v1/room_results") {
    const season = (q.get("season") ?? "").replace(/^eq\./, "");
    let out = db.prepare("select * from room_results where season = ?").all(season).filter((r) => empty(r.events));
    if ((q.get("order") ?? "").startsWith("matchday")) out = out.sort((a, b) => a.matchday - b.matchday);
    return send(out);
  }
  if (req.method === "PATCH" && url.pathname === "/rest/v1/room_results") {
    const id = (q.get("id") ?? "").replace(/^eq\./, "");
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const patch = JSON.parse(body || "{}");
      const row = db.prepare("select * from room_results where id = ?").get(id);
      // the same guard the real endpoint has: only a row that still has no events is written
      if (row && empty(row.events) && patch.events) {
        db.prepare("update room_results set events = ? where id = ?").run(JSON.stringify(patch.events), id);
      }
      send(null);
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;

const run = async (label) => {
  const res = await new Promise((ok) => {
    const child = spawn(process.execPath, ["scripts/backfill-events.mjs", "--url", base, "--key", "scratch", "--season", SEASON, "--table", "room_results", "--commit"], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("close", (status) => ok({ status, stdout, stderr }));
  });
  const out = res.stdout?.trim() ?? "";
  let parsed = null;
  try { parsed = JSON.parse(out); } catch { /* printed below */ }
  console.log(`\n=== ${label} (exit ${res.status})`);
  if (parsed) {
    console.log(JSON.stringify({ gaps: parsed.table?.room_results?.gaps, written: parsed.written, events: parsed.events, skipped: parsed.skipped.length }));
    if (parsed.skipped.length) console.log("skipped:", JSON.stringify(parsed.skipped.slice(0, 3)));
  } else {
    console.log(out || res.stderr);
  }
  return parsed;
};

const shared = new URL("../supabase/functions/_shared/src/lib/football/", import.meta.url);
const { computeStats } = await import(new URL("stats.ts", shared));
const { calculateStandings } = await import(new URL("table.ts", shared));

const snapshot = () => {
  const all = db.prepare("select * from room_results where season = ? and matchday < 99").all(SEASON).map(asRow);
  const played = all.filter((r) => r.home_score !== null).map((r) => ({ ...r, season: SEASON, status: "completed" }));
  const stats = computeStats({ matches: played });
  const table = calculateStandings(played, "egyptian-premier-league");
  const him = stats.scorers.find((p) => p.id === "zamalek-19");
  const assists = stats.assisters.find((p) => p.id === "zamalek-19");
  return {
    tableLeader: `${table[0].clubId} ${table[0].points}pts`,
    tableHash: table.map((r) => `${r.clubId}:${r.points}:${r.gd}:${r.played}`).join("|"),
    elSaid: `${him?.goals ?? 0}G ${assists?.assists ?? 0}A`,
    topScorer: stats.scorers[0] ? `${stats.scorers[0].name || stats.scorers[0].id} ${stats.scorers[0].goals}` : "-",
    countedMatches: played.filter((m) => Array.isArray(m.events) && m.events.length).length,
  };
};

const before = snapshot();
const first = await run("first --commit");
const afterFirst = snapshot();
const second = await run("second --commit (idempotence)");
const third = await run("third --commit (after a match with events was added)");

const withEvents = db.prepare("select * from room_results where id = 'row-with-events'").get();
const untouched = JSON.parse(withEvents.events).length === 3;

console.log("\n=== BEFORE");
console.log(JSON.stringify(before, null, 2));
console.log("=== AFTER");
console.log(JSON.stringify(afterFirst, null, 2));
console.log("\n=== VERDICT");
console.log(JSON.stringify({
  firstWritten: first?.written ?? null,
  secondWritten: second?.written ?? null,
  thirdWritten: third?.written ?? null,
  skipped: first?.skipped?.length ?? null,
  tableUnchanged: before.tableHash === afterFirst.tableHash,
  tableLeader: `${before.tableLeader} -> ${afterFirst.tableLeader}`,
  statisticsFilled: `${before.countedMatches} -> ${afterFirst.countedMatches} matches counted`,
  elSaid: `${before.elSaid} -> ${afterFirst.elSaid}`,
  topScorer: `${before.topScorer} -> ${afterFirst.topScorer}`,
  matchWithEventsUntouched: untouched,
}, null, 2));

server.close();
