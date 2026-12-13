const key = Object.keys(localStorage).find(k => k.startsWith("sb-") && k.endsWith("-auth-token"));
const raw = JSON.parse(localStorage.getItem(key));
const tok = raw.access_token || (raw.currentSession && raw.currentSession.access_token);
const H = { apikey: "sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_", Authorization: "Bearer " + tok };
const r = await fetch("https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/bank_loans?select=principal,paid,interest,fees,status,due_day,fixed_term,created_at&order=created_at.asc", { headers: H });
const rows = await r.json();
const ev = await fetch("https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/bank_events?select=kind,amount,debt,note,created_at&order=created_at.asc", { headers: H });
const events = await ev.json();
return JSON.stringify({ loans: rows, events: Array.isArray(events) ? events.map(e => [e.created_at, e.kind, e.amount, e.debt, e.note]) : events });
