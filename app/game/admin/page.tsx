"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { buildFinance, formatMoney } from "@/lib/football/finance";
import { creditLimit, gameDay, owed, ratingOf, type Loan } from "@/lib/football/bank";
import { seasonLabel } from "@/lib/football/season";
import { transfersNet, type Deal } from "@/lib/football/transfers";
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

const TABS = [["overview", "Overview"], ["managers", "Managers"], ["rooms", "Leagues and rooms"], ["flags", "Cheat flags"], ["money", "Money"]] as const;
type Tab = (typeof TABS)[number][0];

/* ---------- the money tab ---------- */

type MoneyMatch = { matchday: number; home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string };
type MoneyDeal = { from_club: string; to_club: string; fee: number };
type Money = {
  ok: boolean;
  reason?: string;
  club: string;
  league: string;
  season: string;
  manager_name: string | null;
  matches: MoneyMatch[];
  deals: MoneyDeal[];
  friendlies: number;
  awards: number;
  renewals: number;
  loans: Loan[];
  score: number;
};

function booksOf(money: Money) {
  const club = money.club;
  // the transfer line is the same four pieces lib/football/transfers.ts adds up
  const deals = transfersNet(money.deals as unknown as Deal[], club);
  const friendlies = Number(money.friendlies) || 0;
  const awards = Number(money.awards) || 0;
  const renewals = Number(money.renewals) || 0;
  // a loan puts its cash in the balance, so it belongs in the same line the game puts it in
  const loanCash = money.loans.reduce((s, l) => s + Number(l.principal) - Number(l.paid), 0);
  const transfers = deals + friendlies + awards - renewals + loanCash;

  const finance = buildFinance(club, money.matches as never, transfers * 1_000_000);
  const played = money.matches.filter((m) => m.status === "completed").length;
  const day = gameDay(money.season, played + 1);
  const active = money.loans.filter((l) => l.status === "active");
  const debt = money.loans.reduce((s, l) => s + owed(l), 0); // principal + interest + fees - paid
  const balance = finance.balance / 1_000_000;
  const seasonNet = finance.net / 1_000_000;
  const opening = finance.opening / 1_000_000 - transfers; // before any deal or loan
  // what the ledger says the balance must be, next to what the club actually holds
  const expected = opening + transfers + seasonNet;
  const gap = balance - expected;
  const ratio = finance.totalExpenses > 0 ? finance.totalIncome / finance.totalExpenses : 0;
  const dueIn = active.length ? Math.min(...active.map((l) => l.due_day - day)) : null;
  const home = money.matches.filter((m) => m.status === "completed" && m.home_club === club).length;

  const trouble: { key: "gap" | "borrowed" | "cannot" | "losing"; text: string }[] = [];
  if (Math.abs(gap) > 0.05) trouble.push({ key: "gap", text: `${formatMoney(Math.abs(gap) * 1_000_000)} of the balance is not explained by the ledger.` });
  if (loanCash > balance / 3 && loanCash > 0) trouble.push({ key: "borrowed", text: `${formatMoney(loanCash * 1_000_000)} of the ${formatMoney(balance * 1_000_000)} balance came from the bank, more than a third of it.` });
  if (debt > balance && debt > 0) trouble.push({ key: "cannot", text: `The club owes ${formatMoney(debt * 1_000_000)}, more than it holds: it could not repay the loan today.` });
  if (seasonNet < 0) trouble.push({ key: "losing", text: `Out ran in by ${formatMoney(Math.abs(seasonNet) * 1_000_000)} this season.` });

  return {
    finance, club, played, home, day, active, debt, balance, seasonNet, opening, transfers, gap, ratio, dueIn, trouble,
    loanCash, deals, friendlies, awards, renewals,
    borrowedShare: balance > 0 ? Math.min(1, Math.max(0, loanCash / balance)) : 0,
    grade: ratingOf(money.score),
    limit: creditLimit(money.score),
  };
}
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
  const [me, setMe] = useState("");
  const [moneyFor, setMoneyFor] = useState<{ uid: string | null; name: string | null }>({ uid: null, name: null });
  const [money, setMoney] = useState<Money | null>(null);
  const [moneyBusy, setMoneyBusy] = useState(false);
  const [moneyError, setMoneyError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/");
      setMe(user.id);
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

  /** Load one club's books. uid null means the admin's own career. */
  const loadMoney = useCallback(async (uid: string | null, name: string | null) => {
    setMoneyFor({ uid, name });
    setMoney(null);
    setMoneyError("");
    setMoneyBusy(true);
    try {
      const target = uid ?? me;
      if (!target) throw new Error("No account loaded yet");
      const { data, error } = await supabase.rpc("admin_money", { uid: target });
      if (error) throw error;
      setMoney((data ?? null) as Money | null);
    } catch (err) {
      console.error("Money tab error:", err);
      setMoneyError(err instanceof Error ? err.message : "The money tab could not load");
    } finally {
      setMoneyBusy(false);
    }
  }, [me]);

  /** The tab opens on the admin's own club; a manager row switches it to theirs. */
  const openMoney = useCallback((uid: string | null, name: string | null) => {
    setTab("money");
    void loadMoney(uid, name);
  }, [loadMoney]);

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
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => (id === "money" ? openMoney(moneyFor.uid, moneyFor.name) : setTab(id))}>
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

      {tab === "money" && (
        <MoneyTab
          money={money}
          busy={moneyBusy}
          error={moneyError}
          viewing={moneyFor.uid ? moneyFor.name || "this manager" : null}
          onRetry={() => loadMoney(moneyFor.uid, moneyFor.name)}
          onHome={() => openMoney(null, null)}
        />
      )}

      {open && (
        <aside className="ad-drawer" aria-label="Manager details">
          <header>
            <div><strong>{detail?.contract?.manager_name ?? "Manager"}</strong><small>{detail?.email}</small></div>
            <div className="ad-drawer-btns">
              <button type="button" className="ad-btn" onClick={() => { const m = managers.find((x) => x.user_id === open); openMoney(open, m?.manager_name ?? null); }}>Money</button>
              <button type="button" className="ad-btn" onClick={() => { setOpen(null); setDetail(null); }} aria-label="Close">Close</button>
            </div>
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

/* ---------- the money tab ---------- */

const HEADLINE: Record<string, string> = {
  gap: "THE BALANCE DOES NOT MATCH THE LEDGER",
  borrowed: "THE CLUB IS LIVING ON BORROWED MONEY",
  cannot: "THE LOAN IS BIGGER THAN THE CLUB",
  losing: "THE CLUB IS LOSING MONEY",
};

function MoneyTab({ money, busy, error, viewing, onRetry, onHome }: {
  money: Money | null;
  busy: boolean;
  error: string;
  viewing: string | null;
  onRetry: () => void;
  onHome: () => void;
}) {
  if (busy) return <p className="ad-empty">Working out the books...</p>;
  if (error) {
    return (
      <section className="ad-empty">
        <p>The money tab could not load: {error}</p>
        <p>Run supabase/044_admin_money.sql in the SQL editor, then try again.</p>
        <p><button type="button" className="ad-btn" onClick={onRetry}>Try again</button></p>
      </section>
    );
  }
  if (!money) return <p className="ad-empty">Nothing loaded yet.</p>;
  if (!money.ok) return <p className="ad-empty">This manager has no club yet, so there are no books to read.</p>;

  const b = booksOf(money);
  const euros = (millions: number) => formatMoney(millions * 1_000_000);
  const signed = (millions: number) => `${millions < 0 ? "−" : "+"} ${euros(Math.abs(millions))}`;
  const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
  const { incomeByType, expensesByType, totalIncome, totalExpenses } = b.finance;

  const moneyIn = [
    { label: "TV money", value: incomeByType.tv },
    { label: "Prize money", value: incomeByType.prize },
    { label: "Sponsors", value: incomeByType.sponsors },
    { label: `Gate, ${b.home} home ${b.home === 1 ? "game" : "games"}`, value: incomeByType.gate },
  ].sort((x, y) => y.value - x.value);

  const moneyOut = [
    { label: "Wages", value: expensesByType.wages },
    { label: "Running the club", value: expensesByType.operations },
    { label: "Win bonuses", value: expensesByType.bonuses },
  ].sort((x, y) => y.value - x.value);

  const tone = b.trouble.length ? "warn" : "ok";
  const transferLine = b.deals + b.friendlies + b.awards - b.renewals;

  return (
    <section className="ad-money">
      <div className="ad-mwho">
        <h2>{clubName(b.club)}</h2>
        <p>
          {leagueName(money.league)} · {seasonLabel(money.season)} · {b.played} of 38 played
          {viewing ? ` · ${viewing}'s club` : " · your own club"}
        </p>
        {viewing && <button type="button" className="ad-btn" onClick={onHome}>My club</button>}
      </div>

      <section className="ad-cards">
        <article>
          <small>Club balance</small>
          <strong>{euros(b.balance)}</strong>
          <span>{euros(b.balance - b.loanCash)} own · {euros(b.loanCash)} borrowed</span>
          <div className="ad-split">
            <b className="own" style={{ width: `${(1 - b.borrowedShare) * 100}%` }} />
            <b className="debt" style={{ width: `${b.borrowedShare * 100}%` }} />
          </div>
        </article>
        <article>
          <small>In this season</small>
          <strong style={{ color: "#6EE7B7" }}>{euros(totalIncome / 1_000_000)}</strong>
          <span>
            against {euros(totalExpenses / 1_000_000)} out
            {b.ratio > 0 ? ` · €${b.ratio.toFixed(2)} for every €1` : ""}
          </span>
        </article>
        {b.active.length > 0 ? (
          <article className="is-debt">
            <small>Owed to the bank</small>
            <strong>{euros(b.debt)}</strong>
            <span>
              {euros(b.active.reduce((s, l) => s + Number(l.principal), 0))} principal +{" "}
              {euros(b.debt - b.active.reduce((s, l) => s + Number(l.principal) - Number(l.paid), 0))} interest and fees
            </span>
            <span>
              at {Math.round(Math.max(...b.active.map((l) => Number(l.rate))) * 1000) / 10}% · {b.dueIn === null ? "no due date" : b.dueIn <= 0 ? "overdue" : `due in ${b.dueIn} ${b.dueIn === 1 ? "game" : "games"}`}
            </span>
          </article>
        ) : (
          <article>
            <small>Owed to the bank</small>
            <strong>{euros(0)}</strong>
            <span>Nothing borrowed · {b.grade.grade} rating, {euros(b.limit)} of credit</span>
          </article>
        )}
      </section>

      <section className={`ad-verdict ${tone}`}>
        <em className="tag">{tone === "ok" ? "The books add up" : "Something is off"}</em>
        <div>
          <b>{tone === "ok" ? "EVERY EURO IS ACCOUNTED FOR" : HEADLINE[b.trouble[0].key]}</b>
          {tone === "ok" ? (
            <p>
              The balance is exactly what the ledger says it should be: <code>{euros(b.opening)} opening {signed(transferLine)} transfers {signed(b.loanCash)} loan {signed(b.seasonNet)} season = {euros(b.balance)}</code>.
              {" "}Money in beat money out <b>{euros(totalIncome / 1_000_000)} to {euros(totalExpenses / 1_000_000)}</b>
              {b.home > 0 && <>, and the club is still earning on matchdays: <b>{euros(incomeByType.gate)}</b> of gate from {b.home} home {b.home === 1 ? "game" : "games"}</>}.
            </p>
          ) : (
            <p>{b.trouble.map((t) => t.text).join(" ")}</p>
          )}
        </div>
      </section>

      <section className="ad-books">
        <article className="in">
          <h3>Money in <b>{euros(totalIncome / 1_000_000)}</b></h3>
          {moneyIn.map((row) => (
            <div className="ad-mline" key={row.label}>
              <span>{row.label}</span>
              <i><u style={{ width: `${share(row.value, totalIncome)}%` }} /></i>
              <em>{share(row.value, totalIncome)}%</em>
              <b>{euros(row.value / 1_000_000)}</b>
            </div>
          ))}
          {totalIncome === 0 && <p className="ad-empty">No round played yet, so nothing has come in.</p>}
        </article>
        <article className="out">
          <h3>Money out <b>{euros(totalExpenses / 1_000_000)}</b></h3>
          {moneyOut.map((row) => (
            <div className="ad-mline" key={row.label}>
              <span>{row.label}</span>
              <i><u style={{ width: `${share(row.value, totalExpenses)}%` }} /></i>
              <em>{share(row.value, totalExpenses)}%</em>
              <b>{euros(row.value / 1_000_000)}</b>
            </div>
          ))}
          {totalExpenses === 0 && <p className="ad-empty">No round played yet, so nothing has gone out.</p>}
        </article>
      </section>

      <p className="ad-note">
        <b>What this tab can and cannot see:</b> wages, TV, sponsors, gate and prize are the game&apos;s own fixed tier numbers, not a player-by-player wage bill or a ticket price, and the transfer line is sales minus signings plus friendlies, awards, renewal fees and the cash of any loan. The loan itself is real (bank_loans, with interest and a due day). The president has no stored claims to check against, so the verdict audits the numbers, not his words.
      </p>
    </section>
  );
}
