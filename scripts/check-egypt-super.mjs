import { createJiti } from "jiti";
const jiti = createJiti(import.meta.url, { alias: { "@": "/downloads/gsm" } });
const mod = await jiti.import("/downloads/gsm/lib/football/continental.ts");

const db = { continental_seasons: [], continental_matches: [], trophies: [] };

function table(name) {
  const state = { filters: [], orderBy: [] };
  const done = () => {
    let rows = [...(db[name] ?? [])];
    for (const [col, val] of state.filters) rows = rows.filter((r) => r[col] === val);
    for (const [col, dir] of [...state.orderBy].reverse()) {
      rows.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === "desc" ? -1 : 1));
    }
    return { data: rows, error: null };
  };
  const api = {
    select: () => api,
    eq: (col, val) => { state.filters.push([col, val]); return api; },
    order: (col, opts) => { state.orderBy.push([col, opts?.ascending === false ? "desc" : "asc"]); return api; },
    limit: (n) => ({ then: (res) => Promise.resolve({ data: done().data.slice(0, n), error: null }).then(res) }),
    upsert: (rows, opts) => {
      const list = Array.isArray(rows) ? rows : [rows];
      const key = (opts?.onConflict ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      for (const row of list) {
        const idx = key.length ? db[name].findIndex((r) => key.every((k) => r[k] === row[k])) : -1;
        if (idx >= 0) { if (!opts?.ignoreDuplicates) db[name][idx] = { ...db[name][idx], ...row }; }
        else db[name].push({ id: `${name}-${db[name].length + 1}`, ...row });
      }
      return { then: (res) => Promise.resolve({ data: null, error: null }).then(res) };
    },
    update: (patch) => ({
      eq: (col, val) => {
        for (const r of db[name]) if (r[col] === val) Object.assign(r, patch);
        return { then: (res) => Promise.resolve({ data: null, error: null }).then(res) };
      },
    }),
    then: (res) => Promise.resolve(done()).then(res),
  };
  return api;
}
const fake = { from: (name) => table(name) };

const clubs = ["zamalek", "al-ahly", "pyramids", "zed"];
const setup = { comp_id: "egypt-super-cup", season: "2026-2027", club_id: "zed", egypt: clubs, source: "league" };

const round = async () => (await jiti.import("/downloads/gsm/lib/football/continental.ts")).settleCont(fake, "u1", setup);

let rows = await round();
const semis = rows.filter((r) => r.round_no === 0).sort((a, b) => a.slot - b.slot);
console.log("semis:", semis.map((r) => `${r.home_club} v ${r.away_club}`).join(" | "));
console.log("round 1 exists before semis decided:", rows.some((r) => r.round_no === 1));
if (semis.length !== 2) throw new Error("expected two semi-finals");
if (semis[0].home_club !== "zamalek" || semis[0].away_club !== "zed") throw new Error("1v4 wrong");
if (semis[1].home_club !== "al-ahly" || semis[1].away_club !== "pyramids") throw new Error("2v3 wrong");

// zamalek and al-ahly win their semis
for (const r of db.continental_matches) {
  if (r.round_no === 0) { r.status = "completed"; r.winner = r.home_club; r.home_score = 2; r.away_score = 0; }
}
rows = await round();
const final = rows.find((r) => r.round_no === 1);
console.log("final:", final ? `${final.home_club} v ${final.away_club}` : "missing");
if (!final || final.home_club !== "zamalek" || final.away_club !== "al-ahly") throw new Error("final not built from the two winners");

// the manager runs Zamalek here, and Zamalek win it: the trophy goes to him
const asZamalek = { ...setup, club_id: "zamalek" };
for (const r of db.continental_matches) if (r.round_no === 1) { r.status = "completed"; r.winner = "zamalek"; }
await mod.recordContWin(fake, "u1", asZamalek, db.continental_matches);
console.log("trophies:", JSON.stringify(db.trophies.map((t) => ({ user: t.user_id, kind: t.kind, club: t.club_id, comp: t.league_id }))));
if (db.trophies.length !== 1 || db.trophies[0].club_id !== "zamalek") throw new Error("trophy not written");

// the other club wins: the Zamalek manager gets nothing
db.trophies.length = 0;
for (const r of db.continental_matches) if (r.round_no === 1) r.winner = "al-ahly";
await mod.recordContWin(fake, "u1", asZamalek, db.continental_matches);
console.log("trophies when the other club wins:", db.trophies.length);
if (db.trophies.length !== 0) throw new Error("trophy written for the wrong club");

console.log("ALL CHECKS PASSED");
