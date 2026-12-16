/* The Egyptian Super Cup four come from the FINAL table, not the halfway one.
   Run: node scripts/check-egypt-super-final.mjs */
import { createJiti } from "jiti";
const jiti = createJiti(import.meta.url, { alias: { "@": "/downloads/gsm" } });

const CLUBS = [
  "al-ahly", "pyramids", "zamalek", "ceramica-cleopatra", "modern-sport",
  "al-ittihad", "arab-contractors", "petrojet", "canal", "tala3-el-gaish",
  "zed", "al-masry", "national-bank", "wadi-degla", "sharqia-enppi",
  "smouha", "abu-qir-fertilizers", "el-gouna", "petrol-asyut", "ghazl-el-mahalla",
];

/* a full double round-robin: 19 rounds each way, 38 matchdays */
function schedule() {
  const teams = CLUBS.slice();
  const rounds = [];
  for (let r = 0; r < teams.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < teams.length / 2; i++) pairs.push([teams[i], teams[teams.length - 1 - i]]);
    rounds.push(pairs);
    teams.splice(1, 0, teams.pop());
  }
  return rounds;
}

/* the first half belongs to the clubs near the top of the list, the second half to the
   clubs near the bottom: the halfway table and the final table are not the same four */
const strength = (i, second) => 100 - Math.abs(i - (second ? 15 : 3));

function season(seasonId, matchdays) {
  const rounds = schedule();
  const rows = [];
  let id = 0;
  for (let md = 1; md <= matchdays; md++) {
    const second = md > 19;
    const round = rounds[(md - 1) % 19];
    for (const [a, b] of round) {
      const home = second ? b : a;
      const away = second ? a : b;
      const homeStronger = strength(CLUBS.indexOf(home), second) > strength(CLUBS.indexOf(away), second);
      rows.push({
        id: `m${id++}`, season: seasonId, matchday: md, status: "completed",
        user_id: "u1", league_id: "egyptian-premier-league",
        home_club: home, away_club: away,
        home_score: homeStronger ? 2 : 0, away_score: homeStronger ? 0 : 2,
      });
    }
  }
  return rows;
}

function client(matches) {
  const db = { continental_seasons: [], continental_matches: [] };
  const api = (name) => {
    const state = { filters: [], order: [] };
    const done = () => {
      let rows = name === "league_matches" ? [...matches] : [...(db[name] ?? [])];
      for (const [c, v] of state.filters) rows = rows.filter((r) => r[c] === v);
      return { data: rows, error: null };
    };
    const q = {
      select: () => q,
      eq: (c, v) => { state.filters.push([c, v]); return q; },
      order: () => q,
      limit: () => ({ then: (res) => Promise.resolve({ data: done().data.slice(0, 1), error: null }).then(res) }),
      maybeSingle: () => Promise.resolve({ data: done().data[0] ?? null, error: null }),
      upsert: (rows) => {
        for (const row of (Array.isArray(rows) ? rows : [rows])) db[name].push(row);
        return { then: (res) => Promise.resolve({ data: null, error: null }).then(res) };
      },
      then: (res) => Promise.resolve(done()).then(res),
    };
    return q;
  };
  return { from: (name) => api(name), _db: db };
}

const { egyptSuperSetup } = await jiti.import("/downloads/gsm/lib/football/continental.ts");
const { calculateStandings } = await jiti.import("/downloads/gsm/lib/football/table.ts");
const { EGYPT_LEAGUE } = await jiti.import("/downloads/gsm/lib/football/africa.ts");

const SEASON = "2028-2029";
let bad = 0;
const check = (ok, label) => { console.log(`${ok ? "ok  " : "FAIL"} ${label}`); if (!ok) bad++; };

/* 1. halfway only: nothing qualifies */
{
  const rows = season(SEASON, 19);
  const c = client(rows);
  const setup = await egyptSuperSetup(c, "u1", "al-ahly", null);
  check(setup === null, "19 matchdays played: no Super Cup yet");
}

/* 2. full season: the four are the final table's top four */
{
  const rows = season(SEASON, 38);
  const c = client(rows);
  const finalTable = calculateStandings(rows, EGYPT_LEAGUE).map((r) => r.clubId);
  const halfwayTable = calculateStandings(rows.filter((m) => m.matchday <= 19), EGYPT_LEAGUE).map((r) => r.clubId);
  const setup = await egyptSuperSetup(c, "u1", finalTable[0], null);
  check(!!setup, "38 matchdays played: the Super Cup opens");
  if (setup) {
    check(setup.egypt.join() === finalTable.slice(0, 4).join(), `the four are the final table's top four (${setup.egypt.join(", ")})`);
    check(setup.egypt.join() !== halfwayTable.slice(0, 4).join(), `and not the halfway four (${halfwayTable.slice(0, 4).join(", ")})`);
    check(setup.season === SEASON, "carries the season it was played in");
  }
}

/* 3. a field saved under the old halfway rule, nothing played: refreshed */
{
  const rows = season(SEASON, 38);
  const c = client(rows);
  const finalTable = calculateStandings(rows, EGYPT_LEAGUE).map((r) => r.clubId);
  const halfwayTable = calculateStandings(rows.filter((m) => m.matchday <= 19), EGYPT_LEAGUE).map((r) => r.clubId);
  c._db.continental_seasons.push({ user_id: "u1", comp_id: "egypt-super-cup", season: SEASON, club_id: finalTable[0], egypt: halfwayTable.slice(0, 4), source: "league" });
  const setup = await egyptSuperSetup(c, "u1", finalTable[0], null);
  check(!!setup && setup.egypt.join() === finalTable.slice(0, 4).join(), "an unplayed halfway field is rewritten from the final table");
}

/* 4. a field already played: left alone */
{
  const rows = season(SEASON, 38);
  const c = client(rows);
  const halfwayTable = calculateStandings(rows.filter((m) => m.matchday <= 19), EGYPT_LEAGUE).map((r) => r.clubId);
  const finalTable = calculateStandings(rows, EGYPT_LEAGUE).map((r) => r.clubId);
  c._db.continental_seasons.push({ user_id: "u1", comp_id: "egypt-super-cup", season: SEASON, club_id: finalTable[0], egypt: halfwayTable.slice(0, 4), source: "league" });
  c._db.continental_matches.push({ user_id: "u1", comp_id: "egypt-super-cup", season: SEASON, round_no: 0, status: "completed", winner: halfwayTable[0] });
  const setup = await egyptSuperSetup(c, "u1", finalTable[0], null);
  check(!!setup && setup.egypt.join() === halfwayTable.slice(0, 4).join(), "a field that has already been played is left as it is");
}

console.log(bad ? `\n${bad} check(s) failed` : "\nall checks passed");
process.exit(bad ? 1 : 0);
