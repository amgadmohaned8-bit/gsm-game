// Checks the player id ledger. Run before a build: node scripts/check-player-ids.mjs
//
//   --gate <ref>   also compares every id -> name against the catalog as it resolved at <ref>.
//                  An empty diff is the condition for shipping the freeze.
//
// Fails (exit 1) on: a catalog line whose id is missing or whose name moved, a frozen id the
// catalog no longer produces, a duplicate id, or a shared-copy mismatch.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadCatalog, catalogRows, repoRoot } from "./lib/load-catalog.mjs";

const frozenPath = join(repoRoot, "lib/football/playerIds.frozen.ts");
const sharedPath = join(repoRoot, "supabase/functions/_shared/src/lib/football/playerIds.frozen.ts");

if (!existsSync(frozenPath)) {
  console.error("playerIds.frozen.ts is missing. Run: node scripts/freeze-player-ids.mjs --ref <sha>");
  process.exit(1);
}

function parseFrozen(text) {
  const body = text.slice(text.indexOf("`") + 1, text.lastIndexOf("`"));
  const rows = new Map();
  for (const line of body.trim().split("\n")) {
    if (!line) continue;
    const [id, name, position, age, rating, origin] = line.split("|");
    rows.set(id, { id, name, position, age: Number(age), rating: Number(rating), origin: origin || "" });
  }
  return rows;
}

const problems = [];
const frozen = parseFrozen(readFileSync(frozenPath, "utf8"));

const mainText = readFileSync(frozenPath, "utf8");
const sharedText = existsSync(sharedPath) ? readFileSync(sharedPath, "utf8") : "";
if (sharedText !== "// @ts-nocheck\n" + mainText) problems.push("the shared copy of playerIds.frozen.ts is out of date");

const catalog = (() => {
  try {
    return loadCatalog(null);
  } catch (e) {
    const message = String((e && e.message) || e);
    const own = message.split("\n").find((l) => l.includes("playerIds") || l.includes("frozen id") || l.includes("No frozen")) || message.split("\n")[0];
    console.error("! the catalog refused to build: " + own.trim());
    process.exit(1);
  }
})();
const rows = catalogRows(catalog);
catalog.cleanup();

const seen = new Set();
for (const r of rows) {
  if (seen.has(r.id)) problems.push(`duplicate id ${r.id}`);
  seen.add(r.id);
  const f = frozen.get(r.id);
  if (!f) {
    problems.push(`catalog line ${r.club} #${r.index} ("${r.name}") resolved to ${r.id}, which the freeze does not know`);
    continue;
  }
  if (f.name !== r.name) problems.push(`${r.id}: freeze says "${f.name}", catalog says "${r.name}"`);
  else if (f.position !== r.position || f.age !== r.age || f.rating !== r.rating) {
    console.log(`  attribute change ${r.id}: ${f.position} ${f.age} ${f.rating} -> ${r.position} ${r.age} ${r.rating} (allowed)`);
  }
}
for (const id of frozen.keys()) {
  if (!seen.has(id)) problems.push(`frozen id ${id} ("${frozen.get(id).name}") is not produced by the catalog any more`);
}

const argGate = process.argv.indexOf("--gate");
if (argGate > -1) {
  const ref = process.argv[argGate + 1];
  const old = loadCatalog(ref);
  const oldRows = catalogRows(old);
  old.cleanup();
  const before = new Map(oldRows.map((r) => [r.id, r.name]));
  const after = new Map(rows.map((r) => [r.id, r.name]));
  let diff = 0;
  for (const [id, name] of before) {
    if (!after.has(id)) {
      console.log(`  gone   ${id} "${name}"`);
      diff++;
    } else if (after.get(id) !== name) {
      console.log(`  moved  ${id}: "${name}" -> "${after.get(id)}"`);
      diff++;
    }
  }
  for (const [id, name] of after) {
    if (!before.has(id)) {
      console.log(`  added  ${id} "${name}"`);
      diff++;
    }
  }
  console.log(`gate ${ref}: ${before.size} ids before, ${after.size} after, ${diff} differences`);
  if (diff !== 0) problems.push(`the id -> name map differs from ${ref} in ${diff} places`);
}

console.log(`${rows.length} catalog ids, ${frozen.size} frozen ids, ${problems.length} problems`);
for (const p of problems) console.error("  ! " + p);
process.exit(problems.length ? 1 : 0);
