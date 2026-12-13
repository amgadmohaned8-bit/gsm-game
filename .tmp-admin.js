const key = Object.keys(localStorage).find(k => k.startsWith("sb-") && k.endsWith("-auth-token"));
const raw = JSON.parse(localStorage.getItem(key));
const tok = raw.access_token || (raw.currentSession && raw.currentSession.access_token);
const H = { apikey: "sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_", Authorization: "Bearer " + tok, "Content-Type": "application/json" };
const base = "https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const res = await fetch(base + "rpc/admin_money_all", { method: "POST", headers: H, body: "{}" });
if (res.status !== 200) return JSON.stringify({ status: res.status, body: (await res.text()).slice(0, 200) });
const data = await res.json();
const out = data.map(function (m) {
  return {
    manager: m.manager_name, club: m.club, league: m.league, season: m.season,
    loans: (m.loans || []).map(function (l) {
      return { principal: l.principal, rate: l.rate, paid: l.paid, status: l.status, taken_day: l.taken_day, taken_matchday: l.taken_matchday, taken_season: l.taken_season, due_day: l.due_day, fixed_term: l.fixed_term, created: l.created_at };
    })
  };
});
return JSON.stringify(out);
