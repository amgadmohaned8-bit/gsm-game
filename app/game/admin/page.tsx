"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import GsmMark from "@/components/GsmMark";
import "./admin.css";

type Overview = Record<"managers" | "accounts" | "active_24h" | "active_7d" | "new_7d" | "rooms" | "room_members" | "matches_done" | "transfers_24h" | "trophies" | "suspects", number>;
type Manager = { user_id: string; email: string | null; manager_name: string | null; league: string | null; club: string | null; room_id: string | null; last_sign_in: string | null; signed_up: string | null; played: number; won: number; trophies: number; transfers: number };
type Room = { id: string; code: string; league_id: string; season: string; created_at: string; owner: string | null; matchday: number; results: number; last_result: string | null; members: { user_id: string; club: string; name: string | null; last_sign_in: string | null }[] };
type Suspect = { user_id: string; manager_name: string | null; email: string | null; rule: string; severity: number; detail: string; seen_at: string };
type Detail = {
  contract: { manager_name?: string; selected_league?: string; selected_club?: string } | null; email: string | null;
  careers: { league_id: string; club_id: string }[]; trophies: { kind: string; season: string; league_id: string | null }[];
  transfers: { player_id: string; from_club: string; to_club: string; fee: number; kind: string; season: string; created_at: string }[];
  matches: { season: string; matchday: number; home_club: string; away_club: string; home_score: number; away_score: number; played_at: string | null }[];
  flags: { rule: string; severity: number; detail: string }[];
};

const TABS = [["overview", "Overview"], ["managers", "Managers"], ["rooms", "Leagues and rooms"], ["flags", "Cheat flags"]] as const;
type Tab = (typeof TABS)[number][0];
const SEVERITY = ["", "Low", "Medium", "High"];
const clubName = (id?: string | null) => (id ? clubs.find((c) => c.id === id)?.name ?? id : "-");
const leagueName = (id?: string | null) => (id ? leagueOf(id).name : "-");

function ago(iso?: string | null) {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

/** Admin dashboard. The database decides who may see it (is_admin()); this page only asks. */
export default function AdminPage() {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "denied" | "ready" | "error">("loading");
  const [tab, setTab] = useState<Tab>("overview");
  const [ov, setOv] = useState<Overview | null>(null);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [flags, setFlags] = useState<Suspect[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/");
      const { data: ok } = await supabase.rpc("is_admin");
      if (!ok) return setState("denied");
      const [a, b, c, d] = await Promise.all([supabase.rpc("admin_overview"), supabase.rpc("admin_managers"), supabase.rpc("admin_rooms"), supabase.rpc("admin_suspects")]);
      if (a.error || b.error || c.error || d.error) throw a.error || b.error || c.error || d.error;
      setOv(a.data as Overview);
      setManagers((b.data ?? []) as Manager[]);
      setRooms((c.data ?? []) as Room[]);
      setFlags((d.data ?? []) as Suspect[]);
      setState("ready");
    } catch (err) {
      console.error("Admin dashboard error:", err);
      setState("error");
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  const openManager = useCallback(async (uid: string) => {
    setOpen(uid);
    setDetail(null);
    setLoadingDetail(true);
    const { data } = await supabase.rpc("admin_manager_detail", { uid });
    setDetail((data ?? null) as Detail | null);
    setLoadingDetail(false);
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return managers;
    return managers.filter((m) => [m.manager_name, m.email, clubName(m.club), leagueName(m.league)].some((x) => (x ?? "").toLowerCase().includes(t)));
  }, [managers, q]);
  const flagged = useMemo(() => new Set(flags.map((f) => f.user_id)), [flags]);

  if (state === "loading") return <main className="ad-center"><GsmMark size={56} /><p>Opening the control room...</p></main>;
  if (state === "denied") return <main className="ad-center"><h1>No access</h1><p>This page is for the game's admins.</p><button type="button" className="ad-btn" onClick={() => router.replace("/game/dashboard")}>Back to the game</button></main>;
  if (state === "error") return <main className="ad-center"><h1>The dashboard could not load</h1><p>Run supabase/041_admin.sql in the SQL editor, then try again.</p><button type="button" className="ad-btn" onClick={() => { setState("loading"); load(); }}>Try again</button></main>;

  const cards: [string, number | undefined, string][] = [
    ["Managers", ov?.managers, `${ov?.accounts ?? 0} accounts`],
    ["Active today", ov?.active_24h, `${ov?.active_7d ?? 0} this week`],
    ["New this week", ov?.new_7d, "signed up"],
    ["Rooms", ov?.rooms, `${ov?.room_members ?? 0} managers inside`],
    ["Matches played", ov?.matches_done, "in shared rooms"],
    ["Transfers today", ov?.transfers_24h, "last 24 hours"],
    ["Trophies won", ov?.trophies, "all managers"],
    ["Managers flagged", ov?.suspects, "see Cheat flags"],
  ];

  return (
    <main className="ad">
      <header className="ad-top">
        <button type="button" className="ad-btn" onClick={() => router.push("/game/dashboard")} aria-label="Back to the game">Back</button>
        <div><small>GSM</small><h1>Admin dashboard</h1></div>
        <button type="button" className="ad-btn" onClick={() => { setState("loading"); load(); }}>Refresh</button>
      </header>

      <nav className="ad-tabs" role="tablist" aria-label="Sections">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}{id === "flags" && flags.length > 0 && <b>{flags.length}</b>}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <section className="ad-cards">
          {cards.map(([label, n, sub]) => (
            <article key={label} className={label === "Managers flagged" && (n ?? 0) > 0 ? "is-alert" : ""}>
              <small>{label}</small><strong>{n ?? 0}</strong><span>{sub}</span>
            </article>
          ))}
        </section>
      )}

      {tab === "managers" && (
        <section>
          <input className="ad-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a manager, email, club or league" aria-label="Search managers" />
          <div className="ad-table" role="table">
            <div className="ad-row ad-head" role="row"><span>Manager</span><span>Club</span><span>League</span><span>Last seen</span><span>Played</span><span>Won</span><span>Cups</span><span>Moves</span></div>
            {shown.map((m) => (
              <button key={m.user_id} type="button" className={`ad-row ${flagged.has(m.user_id) ? "is-flag" : ""} ${open === m.user_id ? "is-open" : ""}`} onClick={() => openManager(m.user_id)}>
                <span><b>{m.manager_name || "No name"}</b><small>{m.email}</small></span>
                <span>{clubName(m.club)}</span><span>{leagueName(m.league)}</span><span>{ago(m.last_sign_in)}</span>
                <span>{m.played}</span><span>{m.won}</span><span>{m.trophies}</span><span>{m.transfers}</span>
              </button>
            ))}
            {shown.length === 0 && <p className="ad-empty">No manager matches this search.</p>}
          </div>
        </section>
      )}

      {tab === "rooms" && (
        <section className="ad-rooms">
          {rooms.map((r) => (
            <article key={r.id}>
              <header><div><strong>{leagueName(r.league_id)}</strong><small>Code {r.code} · owner {r.owner ?? "?"} · created {ago(r.created_at)}</small></div>
                <span className="ad-md">Matchday <b>{r.matchday}</b><small>{r.results} results · last {ago(r.last_result)}</small></span></header>
              <ul>
                {r.members.map((m) => (
                  <li key={m.user_id}><button type="button" onClick={() => { setTab("managers"); openManager(m.user_id); }}><b>{m.name ?? "No name"}</b> {clubName(m.club)}<small>{ago(m.last_sign_in)}</small></button></li>
                ))}
              </ul>
            </article>
          ))}
          {rooms.length === 0 && <p className="ad-empty">No rooms yet.</p>}
        </section>
      )}

      {tab === "flags" && (
        <section className="ad-flags">
          <p className="ad-note">A flag is a reason to take a look, not a verdict. The rules and their numbers are in supabase/041_admin.sql.</p>
          {flags.map((f, i) => (
            <button key={i} type="button" className={`ad-flag s${f.severity}`} onClick={() => { setTab("managers"); openManager(f.user_id); }}>
              <em>{SEVERITY[f.severity]}</em>
              <span><b>{f.rule}</b><small>{f.detail}</small></span>
              <span><b>{f.manager_name || "No name"}</b><small>{f.email} · {ago(f.seen_at)}</small></span>
            </button>
          ))}
          {flags.length === 0 && <p className="ad-empty">Nothing suspicious right now.</p>}
        </section>
      )}

      {open && (
        <aside className="ad-drawer" aria-label="Manager details">
          <header>
            <div><strong>{detail?.contract?.manager_name ?? "Manager"}</strong><small>{detail?.email}</small></div>
            <button type="button" className="ad-btn" onClick={() => { setOpen(null); setDetail(null); }} aria-label="Close">Close</button>
          </header>
          {loadingDetail && <p className="ad-empty">Loading...</p>}
          {detail && (
            <div className="ad-body">
              <p>{clubName(detail.contract?.selected_club)} · {leagueName(detail.contract?.selected_league)}</p>
              {detail.flags.length > 0 && (
                <section><h3>Flags</h3>{detail.flags.map((f, i) => <p key={i} className={`ad-chip s${f.severity}`}><b>{f.rule}</b> {f.detail}</p>)}</section>
              )}
              {detail.careers.length > 0 && <section><h3>Clubs managed</h3><p>{detail.careers.map((c) => `${clubName(c.club_id)} (${leagueName(c.league_id)})`).join(", ")}</p></section>}
              <section><h3>Trophies ({detail.trophies.length})</h3><p>{detail.trophies.length ? detail.trophies.map((t) => `${t.kind.replace("_", " ")} ${t.season}`).join(", ") : "None"}</p></section>
              <section><h3>Latest transfers</h3>
                {detail.transfers.map((t, i) => <p key={i} className="ad-line"><span>{t.kind} {t.player_id}</span><b>{t.fee}M</b><small>{ago(t.created_at)}</small></p>)}
                {detail.transfers.length === 0 && <p>None</p>}
              </section>
              <section><h3>Latest matches</h3>
                {detail.matches.map((m, i) => <p key={i} className="ad-line"><span>{clubName(m.home_club)} {m.home_score}-{m.away_score} {clubName(m.away_club)}</span><small>day {m.matchday} · {ago(m.played_at)}</small></p>)}
                {detail.matches.length === 0 && <p>None</p>}
              </section>
            </div>
          )}
        </aside>
      )}
    </main>
  );
}
