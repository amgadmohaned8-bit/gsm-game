#!/usr/bin/env node
/**
 * One-time backfill: record the events of matches played before the game saved them.
 *
 * Writes room_results.events (a shared league) and league_matches.events (a career played alone).
 * A match that already has events is never touched, and a generated set that does not reconcile
 * to the stored score is skipped and reported instead of written. The seed is the fixture, so a
 * second run writes the same rows, not more of them - and if it stops halfway, running it again
 * finishes the job.
 *
 * Dry run by default. It prints what it would write and changes nothing.
 *
 *   node scripts/backfill-events.mjs --url https://<project>.supabase.co --key <service role key> \
 *     --season 2026-2027 [--table room_results|league_matches|both] [--commit]
 *
 * Run it on a scratch database first. On the real one, apply it after the code is deployed.
 */
import { backfillEvents } from "../supabase/functions/_shared/src/lib/football/backfill.ts";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);

const url = arg("url", process.env.SUPABASE_URL ?? "");
const key = arg("key", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
const season = arg("season", "");
const table = arg("table", "both");
const commit = flag("commit");

if (!url || !key) {
  console.error("Need --url and --key (the service role key). Nothing was changed.");
  process.exit(2);
}
if (!season) {
  console.error("Need --season, for example --season 2026-2027. Nothing was changed.");
  process.exit(2);
}

const rest = async (path, init = {}) => {
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res;
};

const COLUMNS = "id, season, matchday, home_club, away_club, home_score, away_score, events";

/** A match needs events when the column is empty. The filter is on the server, so a re-run sees only the gaps. */
async function gaps(name) {
  const res = await fetch(
    `${url.replace(/\/$/, "")}/rest/v1/${name}?select=${COLUMNS}&season=eq.${encodeURIComponent(season)}&or=(events.is.null,events.eq.[])&order=matchday.asc`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } }
  );
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  return res.json();
}

const log = { table: {}, written: 0, skipped: [], events: 0 };

for (const name of table === "both" ? ["room_results", "league_matches"] : [table]) {
  const rows = await gaps(name);
  log.table[name] = { gaps: rows.length };
  for (const row of rows) {
    const out = backfillEvents(row);
    if (!out.ok) {
      log.skipped.push({ table: name, matchday: row.matchday, home: row.home_club, away: row.away_club, score: `${row.home_score}-${row.away_score}`, reason: out.reason });
      continue;
    }
    if (!commit) {
      log.written += 1;
      log.events += out.events.length;
      continue;
    }
    /* the row is written only while it still has no events: two runs at once cannot both write it */
    await rest(`${name}?id=eq.${row.id}&or=(events.is.null,events.eq.[])`, {
      method: "PATCH",
      body: JSON.stringify({ events: out.events }),
    });
    log.written += 1;
    log.events += out.events.length;
  }
}

console.log(JSON.stringify({ season, commit, ...log, skippedCount: log.skipped.length }, null, 2));
if (log.skipped.length) {
  console.error(`${log.skipped.length} matches were left alone. Each one is listed above with the reason.`);
}
