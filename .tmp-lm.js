const key = Object.keys(localStorage).find(k => k.startsWith("sb-") && k.endsWith("-auth-token"));
const raw = JSON.parse(localStorage.getItem(key));
const tok = raw.access_token || (raw.currentSession && raw.currentSession.access_token);
const H = { apikey: "sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_", Authorization: "Bearer " + tok };
const base = "https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const res = await fetch(base + "league_matches?select=matchday,home_club,away_club,status&league_id=eq.egyptian-premier-league", { headers: H });
const rows = await res.json();
if (!Array.isArray(rows)) return JSON.stringify(rows).slice(0, 200);
const byMd = {};
const clubs = new Set();
let done = 0;
for (const m of rows) {
  byMd[m.matchday] = (byMd[m.matchday] || 0) + 1;
  clubs.add(m.home_club); clubs.add(m.away_club);
  if (m.status === "completed") done++;
}
const mds = Object.keys(byMd).map(Number).sort((a, b) => a - b);
return JSON.stringify({ total: rows.length, completed: done, rounds: mds.length, first: mds[0], last: mds[mds.length - 1], perRound: byMd, clubs: clubs.size, oddRounds: mds.filter(x => x < 1 || x > 38) });
