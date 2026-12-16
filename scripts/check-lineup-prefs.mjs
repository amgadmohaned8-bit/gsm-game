/* The eleven he saved is the eleven that plays.
   Two faults, both checked here:
   1. a copy of the lineup that is behind the table can no longer take the pitch (prefsMerge);
   2. the engine fields the saved eleven as it is, and a man who is no longer at the club costs
      his one place, not the whole eleven (strength.currentLineup).
   Run: node scripts/check-lineup-prefs.mjs */

import { createJiti } from "jiti";
const jiti = createJiti(import.meta.url, { alias: { "@": "/downloads/gsm" } });

/* a browser's storage, which is all the engine needs */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

const { mergeSavedPrefs } = await jiti.import("/downloads/gsm/lib/football/prefsMerge.ts");
const { currentLineup } = await jiti.import("/downloads/gsm/lib/football/strength.ts");
const { squadOf, bestEleven } = await jiti.import("/downloads/gsm/lib/football/squads.ts");

let failed = 0;
function check(name, ok, detail = "") {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const USER = "user-1";
const CLUB = "zed";
const own = (k) => k.startsWith(`gsm-lineup:${USER}:`) || k.startsWith(`gsm-tactic:${USER}:`);
const KEY = `gsm-lineup:${USER}:${CLUB}`;
const eleven = bestEleven(squadOf(CLUB), "4-3-3").map((p) => p.id);
const other = bestEleven(squadOf(CLUB), "4-3-3").slice().reverse().map((p) => p.id);
const row = (v, ts) => ({ k: KEY, v, ts });

const OLD = JSON.stringify({ formation: "4-3-3", starters: other, slots: true });
const NEW = JSON.stringify({ formation: "4-3-3", starters: eleven, slots: true });

/* ---------- 1. which copy plays ---------- */
console.log("the copy that plays:");

{
  // the page saved later than the table: the page is the newest
  const m = mergeSavedPrefs([row(OLD, 1_000)], { [KEY]: NEW, [`gsm-ts:${KEY}`]: "2000" }, own);
  check("a page newer than the table plays its eleven", m.entries.length === 1 && m.entries[0][1] === NEW);
  check("and that copy is written back with its own time", m.writeBack.length === 1 && m.writeBack[0].ts >= 2000);
}

{
  // the page is behind the table: the table plays, and the page cannot overwrite it
  const m = mergeSavedPrefs([row(NEW, 5_000)], { [KEY]: OLD, [`gsm-ts:${KEY}`]: "1000" }, own);
  check("a page behind the table does not take the pitch", m.entries.length === 0);
  check("the older copy is reported as stale", m.stale.length === 1 && m.stale[0].tableTs === 5_000);
  check("and it is not written back over the table", m.writeBack.length === 0);
}

{
  // a page that sends no stamp keeps working as before: its copy plays
  const m = mergeSavedPrefs([row(OLD, 5_000)], { [KEY]: NEW }, own);
  check("a page with no stamp still plays its own eleven", m.entries.length === 1 && m.entries[0][1] === NEW);
  check("and reaches the table", m.writeBack.length === 1);
}

{
  // the same copy on both sides: nothing to write
  const m = mergeSavedPrefs([row(NEW, 5_000)], { [KEY]: NEW, [`gsm-ts:${KEY}`]: "5000" }, own);
  check("an identical copy is not written again", m.writeBack.length === 0);
  check("and still plays", m.entries.length === 1);
}

{
  // the stamps themselves are not lineup keys
  const m = mergeSavedPrefs([], { [KEY]: NEW, [`gsm-ts:${KEY}`]: "2000" }, own);
  check("the stamp is not mistaken for a saved lineup", m.entries.every(([k]) => own(k)));
}

/* ---------- 2. the engine fields the saved eleven ---------- */
console.log("the engine:");
const season = "2026-2027";
const squad = squadOf(CLUB);

store.clear();
store.set(KEY, NEW);

// a matchday on which every man he picked is available: the saved eleven has to come back untouched
const clean = [];
for (let matchday = 1; matchday <= 38; matchday++) {
  const lu = currentLineup(USER, CLUB, squad, { key: USER, season, matchday });
  if (lu.starters.map((p) => p.id).join(",") === eleven.join(",")) clean.push(matchday);
}
check("there is a matchday where his saved eleven plays exactly as saved", clean.length > 0, `${clean.length} of 38`);
{
  const lu = currentLineup(USER, CLUB, squad, { key: USER, season, matchday: clean[0] ?? 1 });
  check("his formation is kept", lu.formation === "4-3-3");
}

store.clear();
store.set(KEY, JSON.stringify({ formation: "4-3-3", starters: eleven }));
{
  const lu = currentLineup(USER, CLUB, squad, { key: USER, season, matchday: clean[0] ?? 1 });
  check(
    "a lineup saved without the slot flag is still the same eleven",
    lu.starters.map((p) => p.id).sort().join(",") === eleven.slice().sort().join(","),
    lu.starters.map((p) => p.id).join(",")
  );
}

store.clear();
store.set(KEY, NEW);
{
  // one of his starters is no longer at the club: one place changes, not the eleven
  const gone = eleven[8];
  const short = squad.filter((p) => p.id !== gone);
  const lu = currentLineup(USER, CLUB, short, { key: USER, season, matchday: clean[0] ?? 1, noAbsence: true });
  const keptInPlace = eleven.every((id, i) => id === gone || lu.starters[i]?.id === id);
  check("one man missing costs his one place, not the eleven", keptInPlace && lu.starters.length === 11, lu.starters.map((p) => p.id).join(","));
  check("and the empty place is filled by another man, not by the missing one", !lu.starters.some((p) => p.id === gone));
}

{
  // a man who cannot play is replaced, and the other ten keep their slots
  let tested = 0;
  for (let matchday = 1; matchday <= 38 && !tested; matchday++) {
    const lu = currentLineup(USER, CLUB, squad, { key: USER, season, matchday });
    const out = eleven.filter((id, i) => lu.starters[i]?.id !== id);
    if (out.length === 1) {
      tested = 1;
      const rest = eleven.filter((id) => id !== out[0]);
      const keptRest = lu.starters.every((p, i) => eleven[i] === out[0] || p.id === eleven[i]);
      check(`matchday ${matchday}: the unavailable starter is replaced, the other ten stay`, keptRest && rest.length === 10);
    }
  }
  if (!tested) console.log("  ok   (no matchday in this season has exactly one unavailable starter — skipped)");
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
