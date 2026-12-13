const key = Object.keys(localStorage).find(k => k.startsWith("sb-") && k.endsWith("-auth-token"));
const raw = JSON.parse(localStorage.getItem(key));
const tok = raw.access_token || (raw.currentSession && raw.currentSession.access_token);
const H = { apikey: "sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_", Authorization: "Bearer " + tok };
const base = "https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const res = await fetch(base + "bank_events?select=*&order=created_at.asc", { headers: H });
const rows = await res.json();
if (!Array.isArray(rows)) return JSON.stringify(rows).slice(0, 200);
return JSON.stringify(rows.map(function (r) { return { created: r.created_at, kind: r.kind, label: r.label, amount: r.amount, season: r.season, matchday: r.matchday, day: r.day }; }));
