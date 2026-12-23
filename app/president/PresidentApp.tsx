"use client";

/**
 * مكتب رئيس الاتحاد — the FIFA president's office.
 *
 * A separate sign-in from the game: the president is not a manager, has no club
 * and no career, and this screen never touches the game shell. He enters the code
 * of a shared league and governs the clubs in it.
 *
 * One page, eight sections, each one act of the office: the overview, the table,
 * the money, a ruling, a fine, a points deduction, a registration ban, and the
 * register that records all of them. Nothing here is a mock: every number comes
 * from the league's own rows, and every act is written to president_actions.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { loadDeductions } from "@/lib/football/bank";
import { calculateStandings, deductionsFor, type Match } from "@/lib/football/table";
import { clubsOfLeague } from "@/lib/football/leagueClubs";
import { formatMoney } from "@/lib/football/finance";
import { clubNameAr } from "@/lib/football/egyptAr";
import {
  ACT_LABEL,
  capFine,
  clubFinance,
  isPresident,
  loadPresidentMoney,
  loadPresidentRooms,
  loadPresidentDebt,
  loadPresidentState,
  interestCharge,
  presidentAct,
  presidentInterest,
  presidentJoin,
  type PresidentActKind,
  type PresidentAction,
  type PresidentDebtClub,
  type PresidentMoneyClub,
  type PresidentRoom,
  type PresidentState,
} from "@/lib/football/fifa";
import { banEndText, buildClubBans, dayOf, matchesLabel, type ClubBan } from "@/lib/football/registration";
import { rememberPresident } from "@/lib/presidentCookie";

type Section = "overview" | "table" | "money" | "rulings" | "fine" | "points" | "reg" | "log" | "interest";

const SECTIONS: { id: Section; no: string; label: string }[] = [
  { id: "overview", no: "01", label: "نظرة عامة" },
  { id: "table", no: "02", label: "الترتيب" },
  { id: "money", no: "03", label: "المال" },
  { id: "rulings", no: "04", label: "الأحكام" },
  { id: "fine", no: "05", label: "الغرامة" },
  { id: "points", no: "06", label: "خصم النقاط" },
  { id: "reg", no: "07", label: "القيد" },
  { id: "log", no: "08", label: "السجل" },
  { id: "interest", no: "09", label: "الفائدة" },
];

const PRESIDENT_NAME = "محمد وليد";

/** "2.5" typed in millions becomes 2500000 euros. */
const toEuros = (millions: string) => Math.round((Number(millions.replace(/[^\d.]/g, "")) || 0) * 1_000_000);
/** euros back to a short millions figure for the input. */
const toMillions = (euros: number) => (euros / 1_000_000).toFixed(1).replace(/\.0$/, "");

/** Points the president took off each club, the shape calculateStandings wants. */
function deductionsOf(actions: PresidentAction[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of actions) {
    if (a.act !== "points" || !a.club_id) continue;
    out[a.club_id] = (out[a.club_id] ?? 0) + (Number(a.points) || 0);
  }
  return out;
}

function when(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function PresidentApp() {
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<PresidentRoom[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [state, setState] = useState<PresidentState | null>(null);
  const [ownCut, setOwnCut] = useState<{ club: string; points: number } | null>(null);
  const [money, setMoney] = useState<PresidentMoneyClub[]>([]);
  const [debts, setDebts] = useState<PresidentDebtClub[]>([]);
  const [section, setSection] = useState<Section>("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");

  /* ---------- who is signed in ---------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const user = data.user;
        if (!user) {
          if (!cancelled) setAllowed(null);
          return;
        }
        const ok = await isPresident(supabase);
        if (cancelled) return;
        // Keep the marker the game routes read in step with the answer.
        rememberPresident(ok);
        setAllowed(ok);
        if (ok) setRooms(await loadPresidentRooms(supabase));
      } catch {
        if (!cancelled) setAllowed(false);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** The bank's deduction for the president's own club, when he manages one in this room. */
  const ownBankCut = useCallback(async (roomId: string, season: string): Promise<{ club: string; points: number } | null> => {
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id;
      if (!uid) return null;
      const { data: c } = await supabase.from("manager_contracts").select("selected_club, selected_league, room_id").eq("user_id", uid).maybeSingle();
      const row = c as { selected_club?: string | null; selected_league?: string | null; room_id?: string | null } | null;
      if (!row?.selected_club || row.room_id !== roomId || !season) return null;
      const bank = await loadDeductions(supabase, uid, row.selected_league ?? "", season, false);
      return { club: row.selected_club, points: bank };
    } catch {
      return null;
    }
  }, []);

  const loadRoom = useCallback(async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const [s, m, d] = await Promise.all([
        loadPresidentState(supabase, id),
        loadPresidentMoney(supabase, id),
        loadPresidentDebt(supabase, id),
      ]);
      setState(s);
      /* the president's own club, when he also manages one in this room: his bank deduction belongs
         in the same table every manager sees (deductionsFor), and this screen used to drop it */
      setOwnCut(await ownBankCut(id, s?.season ?? ""));
      setMoney(m.clubs ?? []);
      setDebts(d ?? []);
      setRoomId(id);
    } catch (err) {
      console.error(err);
      setError("تعذر فتح ملف الدوري. أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  }, [ownBankCut]);

  const reload = useCallback(async () => {
    if (roomId) await loadRoom(roomId);
  }, [roomId, loadRoom]);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) {
        setError("البريد أو كلمة المرور غير صحيحة.");
        return;
      }
      const ok = await isPresident(supabase);
      rememberPresident(ok);
      setAllowed(ok);
      if (ok) setRooms(await loadPresidentRooms(supabase));
      else setError("هذا الحساب ليس حساب رئيس الاتحاد.");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Out of the office and back into the game.
   *
   * The office and the game share one session, so signing out here ends the game session too.
   * The office's own sign-in form only lets a president in, so leaving him there was a dead end:
   * he wants his manager account back. The game's own door is where that happens.
   */
  const signOut = async () => {
    await supabase.auth.signOut();
    // The marker belongs to the account that was signed in, not the browser.
    rememberPresident(false);
    setAllowed(null);
    setState(null);
    setRoomId(null);
    setRooms([]);
    window.location.assign("/");
  };

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await presidentJoin(supabase, code);
      if (!res.ok || !res.room_id) {
        setError("لا يوجد دوري بهذا الكود.");
        return;
      }
      setRooms(await loadPresidentRooms(supabase));
      await loadRoom(res.room_id);
    } catch (err) {
      console.error(err);
      setError("تعذر الدخول إلى الدوري. أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  };

  const runAct = async (input: Parameters<typeof presidentAct>[1], done: string) => {
    setBusy(true);
    setError("");
    setFlash("");
    try {
      await presidentAct(supabase, input);
      setFlash(done);
      await reload();
    } catch (err) {
      console.error(err);
      setError("لم يُسجَّل القرار. أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  };

  /* ---------- the league, worked out ---------- */
  const matches = (state?.matches ?? []) as unknown as Match[];
  /* one recipe for the league table (lib/football/table.ts): the president's deductions for every
     club plus his own bank deduction. Another manager's bank deduction is private to him, so this
     screen cannot show it - the standings page each manager opens is the complete one. */
  const deductions = useMemo(
    () => deductionsFor(deductionsOf(state?.actions ?? []), ownCut?.club, ownCut?.points ?? 0),
    [state?.actions, ownCut]
  );
  // a room whose league the club list does not know would draw another league's
  // clubs; in that case let the table read the league from the matches themselves
  const leagueKey = state?.league_id && clubsOfLeague(state.league_id).length ? state.league_id : undefined;
  const standings = useMemo(
    () => calculateStandings(matches, leagueKey, deductions),
    [matches, leagueKey, deductions]
  );
  const byClub = useMemo(() => {
    const map = new Map<string, { name: string; manager: string; logo: string }>();
    for (const row of standings) map.set(row.clubId, { name: clubNameAr(row.clubId, row.name), manager: "", logo: row.logo });
    for (const c of state?.clubs ?? []) {
      const hit = map.get(c.club_id);
      if (hit) hit.manager = c.manager_name ?? "—";
    }
    return map;
  }, [standings, state?.clubs]);

  const nameOf = (id: string | null | undefined) => (id ? byClub.get(id)?.name ?? clubNameAr(id, id) : "—");
  const logoOf = (id: string | null | undefined) => (id ? byClub.get(id)?.logo ?? "" : "");

  const finances = useMemo(() => {
    const out = new Map<string, ReturnType<typeof clubFinance>>();
    for (const row of money) out.set(row.club_id, clubFinance(row, state?.actions ?? []));
    return out;
  }, [money, state?.actions]);

  const played = matches.filter((m) => m.status === "completed").length;
  const totalIn = [...finances.values()].reduce((s, f) => s + f.totalIncome, 0);
  const totalOut = [...finances.values()].reduce((s, f) => s + f.totalExpenses, 0);
  const clubCount = state?.clubs.length ?? 0;
  const currentMatchday = matches.reduce((max, m) => Math.max(max, Number(m.matchday) || 0), 0) || 1;

  /* ---------- gates ---------- */
  if (!ready) {
    return (
      <div className="president-root" dir="rtl" lang="ar">
        <div className="pres-stage pres-full">
          <div className="pres-col">
            <div className="pres-body">
              <div className="pres-note">جارٍ التحميل…</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (allowed === null) {
    return (
      <div className="president-root" dir="rtl" lang="ar">
        <div className="pres-stage pres-full">
          <div className="pres-col">
            <div className="pres-mast">
              <span className="pres-mark pres-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/fifa-wordmark.svg" alt="FIFA" />
              </span>
              <div className="pres-office">
                <b>رئيس الاتحاد</b>
                <span>مكتب الرئيس · الفيفا</span>
              </div>
            </div>
            <div className="pres-body">
              <div className="pres-auth">
                <div className="pres-panel">
                  <header>
                    <b>دخول مكتب الرئيس</b>
                    <em>حساب الاتحاد</em>
                  </header>
                  <form className="pres-auth-form" onSubmit={signIn}>
                    <label className="pres-field">
                      <span>البريد</span>
                      <input className="pres-inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
                    </label>
                    <label className="pres-field">
                      <span>كلمة المرور</span>
                      <input className="pres-inp" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
                    </label>
                    {error && <div className="pres-note pres-bad">{error}</div>}
                    <button className="pres-btn" type="submit" disabled={busy}>
                      {busy ? "جارٍ الدخول…" : "دخول"}
                    </button>
                  </form>
                  <div className="pres-docfoot">هذا الحساب لا يلعب في الدوري ولا يملك ناديًا. صلاحيته الحكم فقط.</div>
                  <button className="pres-btn pres-quiet" type="button" onClick={() => window.location.assign("/")}>
                    الدخول كلاعب
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (allowed === false) {
    return (
      <div className="president-root" dir="rtl" lang="ar">
        <div className="pres-stage pres-full">
          <div className="pres-col">
            <div className="pres-body">
              <div className="pres-note pres-bad">هذا الحساب ليس حساب رئيس الاتحاد.</div>
              <div className="pres-note">حساب المدير بيدخل من بوابة اللعبة، مش من مكتب الرئيس.</div>
              <button className="pres-btn" onClick={() => window.location.assign("/")}>
                الدخول كلاعب
              </button>
              <button className="pres-btn pres-quiet" onClick={signOut}>
                خروج من حساب الاتحاد
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="president-root" dir="rtl" lang="ar">
        <div className="pres-stage pres-full">
          <div className="pres-col">
            <div className="pres-mast">
              <span className="pres-mark pres-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/fifa-wordmark.svg" alt="FIFA" />
              </span>
              <div className="pres-office">
                <b>رئيس الاتحاد</b>
                <span>مكتب الرئيس · الفيفا</span>
              </div>
              <div className="pres-grow" />
              <div className="pres-mast-end">
                <span className="pres-who">
                  <b>{PRESIDENT_NAME}</b>
                </span>
                <button className="pres-out" onClick={signOut}>
                  خروج
                </button>
              </div>
            </div>
            <div className="pres-body">
              <div className="pres-runhead">
                <h1>الدوري</h1>
                <div className="pres-meta">أدخل كود الدوري لفتح ملفه</div>
              </div>
              <div className={rooms.length === 0 ? "pres-cols pres-cols-solo" : "pres-cols"}>
                <div className="pres-stack">
                  <div className="pres-panel">
                    <header>
                      <b>كود الدوري</b>
                      <em>ستة أحرف</em>
                    </header>
                    <form className="pres-auth-form" onSubmit={join}>
                      <input
                        className="pres-inp pres-code-inp"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        placeholder="G7K2QD"
                        maxLength={8}
                        required
                      />
                      {error && <div className="pres-note pres-bad">{error}</div>}
                      <button className="pres-btn" type="submit" disabled={busy}>
                        {busy ? "جارٍ الفتح…" : "افتح الدوري"}
                      </button>
                    </form>
                  </div>
                </div>
                {rooms.length > 0 && (
                <div className="pres-stack">
                  <div className="pres-sect">
                    <span>دوريات فتحتها</span>
                    <i />
                    <em>{rooms.length}</em>
                  </div>
                  <div className="pres-list">
                    {rooms.length === 0 && <div className="pres-note">لا دوري بعد. الكود يأتي من مالك الدوري.</div>}
                    {rooms.map((r) => (
                      <button key={r.room_id} className="pres-item pres-as-button" onClick={() => loadRoom(r.room_id)}>
                        <div>
                          <b>{r.league_id}</b>
                          <small>
                            موسم {r.season} · كود <span className="pres-num" dir="ltr">{r.code}</span>
                          </small>
                        </div>
                        <div className="pres-side">
                          <b>افتح</b>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const leagueName = state.league_id === "egypt" || state.league_id.includes("egypt") ? "الدوري المصري" : state.league_id;
  const roomCode = rooms.find((r) => r.room_id === state.room_id)?.code ?? "";

  return (
    <div className="president-root" dir="rtl" lang="ar">
      <div className="pres-stage">
        <aside className="pres-rail">
          {SECTIONS.map((s) => (
            <a key={s.id} className={section === s.id ? "pres-on" : ""} href="#" onClick={(e) => { e.preventDefault(); setSection(s.id); setFlash(""); setError(""); }}>
              <b>{s.no}</b>
              {s.label}
            </a>
          ))}
          <div className="pres-foot">
            ملف الاتحاد
            <br />
            {state.season}
          </div>
        </aside>

        <div className="pres-col">
          <div className="pres-mast">
            <span className="pres-mark">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/fifa-wordmark.svg" alt="FIFA" />
            </span>
            <div className="pres-office">
              <b>رئيس الاتحاد</b>
              <span>مكتب الرئيس · الفيفا</span>
            </div>
            <div className="pres-grow" />
            <div className="pres-comp">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/league-logos/egyptian-premier-league.png" alt="" />
              <div>
                <b>{leagueName}</b>
                <span>
                  موسم {state.season} · الجولة <i>{currentMatchday}</i> من 38
                </span>
              </div>
            </div>
            <div className="pres-mast-end">
              <span className="pres-who">
                <b>{PRESIDENT_NAME}</b>
              </span>
              <span className="pres-code">{roomCode}</span>
              <button className="pres-out" onClick={signOut}>
                خروج
              </button>
            </div>
          </div>

          <nav className="pres-tabs">
            {SECTIONS.map((s) => (
              <a key={s.id} className={section === s.id ? "pres-on" : ""} href="#" onClick={(e) => { e.preventDefault(); setSection(s.id); setFlash(""); setError(""); }}>
                <b>{s.no}</b>
                {s.label}
              </a>
            ))}
          </nav>

          <div className="pres-body">
            {flash && <div className="pres-note pres-good">{flash}</div>}
            {error && <div className="pres-note pres-bad">{error}</div>}

            {section === "overview" && (
              <>
                <div className="pres-runhead">
                  <h1>{leagueName}</h1>
                  <div className="pres-meta">
                    موسم {state.season} · الجولة <b>{currentMatchday}</b> من 38
                  </div>
                  <div className="pres-grow" />
                  <div className="pres-tags">
                    <span className="pres-tag">
                      <b>{clubCount}</b> ناديًا
                    </span>
                    <span className="pres-tag">
                      <b>{state.actions.length}</b> قرارًا
                    </span>
                    <span className="pres-tag pres-hot">
                      <b>{state.actions.filter((a) => a.act === "fine").length}</b> غرامة
                    </span>
                  </div>
                </div>

                <div className="pres-figs">
                  <div className="pres-fig">
                    <small>مباريات لعبت</small>
                    <b>{played}</b>
                    <i>هذا الموسم</i>
                  </div>
                  <div className="pres-fig">
                    <small>إجمالي الداخل</small>
                    <b dir="ltr">{formatMoney(totalIn)}</b>
                    <i className="pres-up">تذاكر وجوائز وبيع لاعبين</i>
                  </div>
                  <div className="pres-fig">
                    <small>إجمالي الخارج</small>
                    <b dir="ltr">{formatMoney(totalOut)}</b>
                    <i className="pres-dn">أجور ومصاريف وشراء</i>
                  </div>
                  <div className="pres-fig">
                    <small>قرارات الاتحاد</small>
                    <b>{state.actions.length}</b>
                    <i>مسجلة في السجل</i>
                  </div>
                </div>

                <div className="pres-cols">
                  <div className="pres-stack">
                    <div className="pres-sect">
                      <span>الترتيب</span>
                      <i />
                      <em>أول 8 من {standings.length}</em>
                    </div>
                    <div className="pres-tbl pres-t5">
                      <div className="pres-row pres-head">
                        <span />
                        <span>النادي</span>
                        <span className="pres-n">لعب</span>
                        <span className="pres-n">نقاط</span>
                      </div>
                      {standings.slice(0, 8).map((row, i) => (
                        <div key={row.clubId} className={`pres-row ${i < 3 ? "pres-top" : ""}`}>
                          <span className="pres-pos">{i + 1}</span>
                          <span className="pres-club">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={row.logo} alt="" />
                            <b>{clubNameAr(row.clubId, row.name)}</b>
                          </span>
                          <span className="pres-n">{row.played}</span>
                          <span className="pres-pts">{row.points}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pres-stack">
                    <div className="pres-sect">
                      <span>آخر قراراتك</span>
                      <i />
                      <em />
                    </div>
                    <div className="pres-list">
                      {state.actions.length === 0 && <div className="pres-note">لم تصدر قرارًا بعد.</div>}
                      {state.actions.slice(0, 4).map((a) => (
                        <div key={a.id} className="pres-item">
                          <div>
                            <b>
                              {ACT_LABEL[a.act]} · {nameOf(a.club_id)}
                              {a.amount ? ` ${formatMoney(a.amount)}` : ""}
                            </b>
                            <small>
                              <span className={`pres-mark-dot ${a.act === "fine" ? "" : "pres-good"}`} />
                              {a.reason || "بدون نص"} · الجولة {a.matchday ?? currentMatchday}
                            </small>
                          </div>
                          <div className="pres-side">
                            <b>{when(a.created_at)}</b>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {section === "table" && (
              <>
                <div className="pres-runhead">
                  <h1>الترتيب</h1>
                  <div className="pres-meta">
                    {leagueName} · موسم {state.season}
                  </div>
                </div>
                <div className="pres-tbl pres-stand">
                  <div className="pres-row pres-head">
                    <span />
                    <span>النادي</span>
                    <span className="pres-n">لعب</span>
                    <span className="pres-n">ف</span>
                    <span className="pres-n">ت</span>
                    <span className="pres-n">خ</span>
                    <span className="pres-n">له</span>
                    <span className="pres-n">عليه</span>
                    <span className="pres-n">+/-</span>
                    <span className="pres-n">نقاط</span>
                  </div>
                  {standings.map((row, i) => {
                    const cut = deductions[row.clubId] ?? 0;
                    return (
                      <div key={row.clubId} className={`pres-row ${i < 3 ? "pres-top" : ""} ${cut ? "sel" : ""}`}>
                        <span className="pres-pos">{i + 1}</span>
                        <span className="pres-club">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={row.logo} alt="" />
                          <b>{clubNameAr(row.clubId, row.name)}</b>
                          {cut > 0 && <i className="pres-hm" />}
                        </span>
                        <span className="pres-n">{row.played}</span>
                        <span className="pres-n">{row.won}</span>
                        <span className="pres-n">{row.drawn}</span>
                        <span className="pres-n">{row.lost}</span>
                        <span className="pres-n">{row.gf}</span>
                        <span className="pres-n">{row.ga}</span>
                        <span className="pres-n">{row.gd}</span>
                        <span className="pres-pts">{row.points}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="pres-note">
                  النقطة الذهبية تعني أن الاتحاد خصم نقاطًا من النادي. الخصم مسجل في السجل بالجولة والسبب.
                </div>
              </>
            )}

            {section === "money" && (
              <MoneySection
                state={state}
                money={money}
                finances={finances}
                nameOf={nameOf}
                logoOf={logoOf}
                currentMatchday={currentMatchday}
                busy={busy}
                onAct={runAct}
              />
            )}

            {section === "fine" && (
              <FineSection
                state={state}
                money={money}
                finances={finances}
                nameOf={nameOf}
                logoOf={logoOf}
                currentMatchday={currentMatchday}
                busy={busy}
                onAct={runAct}
              />
            )}

            {section === "points" && (
              <PointsSection
                state={state}
                standings={standings}
                deductions={deductions}
                matches={matches}
                nameOf={nameOf}
                logoOf={logoOf}
                currentMatchday={currentMatchday}
                busy={busy}
                onAct={runAct}
              />
            )}

            {section === "rulings" && (
              <RulingSection state={state} nameOf={nameOf} logoOf={logoOf} currentMatchday={currentMatchday} busy={busy} onAct={runAct} />
            )}

            {section === "reg" && (
              <RegistrationSection state={state} nameOf={nameOf} logoOf={logoOf} currentMatchday={currentMatchday} busy={busy} onAct={runAct} />
            )}

            {section === "interest" && (
              <InterestSection
                state={state}
                debts={debts}
                nameOf={nameOf}
                logoOf={logoOf}
                currentMatchday={currentMatchday}
                reload={reload}
              />
            )}

            {section === "log" && <LogSection actions={state.actions} nameOf={nameOf} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================ sections ============================ */

type ActFn = (input: Parameters<typeof presidentAct>[1], done: string) => Promise<void>;

function ClubPicker({
  state,
  value,
  onChange,
  nameOf,
  logoOf,
  withAll,
}: {
  state: PresidentState;
  value: string;
  onChange: (v: string) => void;
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  withAll?: boolean;
}) {
  return (
    <div className="pres-chips">
      {withAll && (
        <button type="button" className={`pres-chip ${value === "" ? "pres-on" : ""}`} onClick={() => onChange("")}>
          كل الأندية
        </button>
      )}
      {state.clubs.map((c) => (
        <button key={c.club_id} type="button" className={`pres-chip ${value === c.club_id ? "pres-on" : ""}`} onClick={() => onChange(c.club_id)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoOf(c.club_id)} alt="" />
          {nameOf(c.club_id)}
        </button>
      ))}
    </div>
  );
}

function MoneySection({
  state,
  money,
  finances,
  nameOf,
  logoOf,
  currentMatchday,
  busy,
  onAct,
}: {
  state: PresidentState;
  money: PresidentMoneyClub[];
  finances: Map<string, ReturnType<typeof clubFinance>>;
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  busy: boolean;
  onAct: ActFn;
}) {
  const [club, setClub] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [act, setAct] = useState<PresidentActKind>("award");

  const euros = toEuros(amount);
  const balance = club ? finances.get(club)?.balance ?? 0 : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club || euros <= 0) return;
    let taken = euros;
    let debt = 0;
    if (act === "lower" && euros > balance) {
      const cap = capFine(balance, euros);
      taken = cap.taken;
      debt = cap.debt;
    }
    await onAct(
      { roomId: state.room_id, act, clubId: club, amount: taken, debt, reason, matchday: currentMatchday },
      `${ACT_LABEL[act]} على ${nameOf(club)} بمبلغ ${formatMoney(taken)}${debt ? ` ومتبقٍ ${formatMoney(debt)} دينًا` : ""}`
    );
    setAmount("");
    setReason("");
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>المال</h1>
        <div className="pres-meta">ما يملكه كل نادٍ، وما فعله الاتحاد به</div>
      </div>

      <div className="pres-tbl pres-money">
        <div className="pres-row pres-head">
          <span>النادي</span>
          <span className="pres-n">مدير</span>
          <span className="pres-n">الرصيد</span>
          <span className="pres-n">داخل</span>
          <span className="pres-n">خارج</span>
          <span className="pres-n">قرارات</span>
        </div>
        {money.map((row) => {
          const f = finances.get(row.club_id);
          const acts = state.actions.filter((a) => a.club_id === row.club_id && ["fine", "lower", "award", "raise", "payout"].includes(a.act)).length;
          return (
            <div key={row.club_id} className={`pres-row ${club === row.club_id ? "pres-sel" : ""}`}>
              <span className="pres-club">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoOf(row.club_id)} alt="" />
                <b>{nameOf(row.club_id)}</b>
              </span>
              <span className="pres-n">{row.manager_name ?? "—"}</span>
              <span className="pres-pts" dir="ltr">
                {formatMoney(f?.balance ?? 0)}
              </span>
              <span className="pres-n" dir="ltr">
                {formatMoney(f?.totalIncome ?? 0)}
              </span>
              <span className="pres-n" dir="ltr">
                {formatMoney(f?.totalExpenses ?? 0)}
              </span>
              <span className="pres-n">{acts}</span>
            </div>
          );
        })}
      </div>

      <div className="pres-sect">
        <span>قرار مالي</span>
        <i />
        <em>يُضاف إلى دفتر النادي في الحال</em>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <div className="pres-chips">
          {(["award", "raise", "payout", "lower"] as PresidentActKind[]).map((k) => (
            <button key={k} type="button" className={`pres-chip ${act === k ? "pres-on" : ""}`} onClick={() => setAct(k)}>
              {ACT_LABEL[k]}
            </button>
          ))}
        </div>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} />
        <div className="pres-field">
          <span>المبلغ بالمليون يورو</span>
          <input className="pres-inp" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2.0" />
        </div>
        {club && (
          <div className="pres-note">
            رصيد {nameOf(club)} الآن <b dir="ltr">{formatMoney(balance)}</b>
            {act === "lower" && balance <= 0 && " — لا رصيد، فلا شيء يُخصم. الدين يُسجل في الغرامة."}
          </div>
        )}
        <div className="pres-field">
          <span>السبب</span>
          <textarea className="pres-inp" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب القرار، كما سيقرأه المدير" />
        </div>
        <button className={`pres-btn ${act === "lower" ? "pres-punish" : ""}`} type="submit" disabled={busy || !club || euros <= 0}>
          {busy ? "جارٍ التسجيل…" : `${ACT_LABEL[act]}${club ? ` على ${nameOf(club)}` : ""}`}
        </button>
      </form>
    </>
  );
}

function FineSection({
  state,
  money,
  finances,
  nameOf,
  logoOf,
  currentMatchday,
  busy,
  onAct,
}: {
  state: PresidentState;
  money: PresidentMoneyClub[];
  finances: Map<string, ReturnType<typeof clubFinance>>;
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  busy: boolean;
  onAct: ActFn;
}) {
  const [club, setClub] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  const asked = toEuros(amount);
  const balance = club ? finances.get(club)?.balance ?? 0 : 0;
  const cap = capFine(balance, asked);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club || asked <= 0) return;
    await onAct(
      { roomId: state.room_id, act: "fine", clubId: club, amount: cap.taken, debt: cap.debt, reason, matchday: currentMatchday },
      cap.debt > 0
        ? `غرامة على ${nameOf(club)}: أُخذ ${formatMoney(cap.taken)} والباقي ${formatMoney(cap.debt)} دينًا على النادي`
        : `غرامة على ${nameOf(club)} بمبلغ ${formatMoney(cap.taken)}`
    );
    setAmount("");
    setReason("");
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>غرامة</h1>
        <div className="pres-meta">تُخصم من رصيد النادي وتُسجل في دفتره وفي سجلك</div>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} />
        <div className="pres-field">
          <span>المبلغ بالمليون يورو</span>
          <input className="pres-inp" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2.0" />
        </div>
        {club && asked > 0 && (
          <div className="pres-effect">
            <div className="pres-fxrow">
              <span className="pres-t">الرصيد</span>
              <div className="pres-m">{formatMoney(balance)}</div>
            </div>
            <div className="pres-fxrow">
              <span className="pres-t">يُؤخذ</span>
              <div className="pres-m">{formatMoney(cap.taken)}</div>
            </div>
            {cap.debt > 0 && (
              <div className="pres-fxrow">
                <span className="pres-t">دين</span>
                <div className="pres-m">
                  {formatMoney(cap.debt)} <i>الباقي الذي لا يغطيه الرصيد</i>
                </div>
              </div>
            )}
            <div className="pres-fxrow">
              <span className="pres-t">بعد</span>
              <div className="pres-m">{formatMoney(Math.max(0, balance - cap.taken))}</div>
            </div>
          </div>
        )}
        <div className="pres-field">
          <span>السبب</span>
          <textarea className="pres-inp" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الغرامة" />
        </div>
        <div className="pres-note">حد معلن: الغرامة لا تنزل بالرصيد تحت الصفر. تأخذ ما في الخزينة، والباقي يُسجل دينًا على النادي.</div>
        <button className="pres-btn pres-punish" type="submit" disabled={busy || !club || asked <= 0}>
          {busy ? "جارٍ التسجيل…" : "أصدر الغرامة"}
        </button>
      </form>

      <div className="pres-sect">
        <span>غرامات هذا الموسم</span>
        <i />
        <em>{state.actions.filter((a) => a.act === "fine").length}</em>
      </div>
      <div className="pres-list">
        {state.actions
          .filter((a) => a.act === "fine")
          .slice(0, 6)
          .map((a) => (
            <div key={a.id} className="pres-item">
              <div>
                <b>
                  {nameOf(a.club_id)} · {formatMoney(a.amount)}
                  {a.debt > 0 ? ` + ${formatMoney(a.debt)} دينًا` : ""}
                </b>
                <small>{a.reason || "بدون نص"}</small>
              </div>
              <div className="pres-side">
                <b>{when(a.created_at)}</b>
              </div>
            </div>
          ))}
        {state.actions.filter((a) => a.act === "fine").length === 0 && <div className="pres-note">لا غرامات بعد.</div>}
      </div>
    </>
  );
}

function PointsSection({
  state,
  standings,
  deductions,
  matches,
  nameOf,
  logoOf,
  currentMatchday,
  busy,
  onAct,
}: {
  state: PresidentState;
  standings: ReturnType<typeof calculateStandings>;
  deductions: Record<string, number>;
  matches: Match[];
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  busy: boolean;
  onAct: ActFn;
}) {
  const [club, setClub] = useState("");
  const [points, setPoints] = useState("3");
  const [reason, setReason] = useState("");

  const cut = Number(points) || 0;
  const after = useMemo(() => {
    if (!club || cut <= 0) return null;
    const next = { ...deductions, [club]: (deductions[club] ?? 0) + cut };
    const rows = calculateStandings(matches, state.league_id, next);
    const pos = rows.findIndex((r) => r.clubId === club);
    const before = standings.findIndex((r) => r.clubId === club);
    return {
      position: pos + 1,
      beforePosition: before + 1,
      points: rows[pos]?.points ?? 0,
      beforePoints: standings[before]?.points ?? 0,
      moved: before - pos,
    };
  }, [club, cut, deductions, matches, state.league_id, standings]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club || cut <= 0) return;
    await onAct(
      { roomId: state.room_id, act: "points", clubId: club, points: cut, reason, matchday: currentMatchday },
      `خصم ${cut} نقاط من ${nameOf(club)}`
    );
    setReason("");
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>خصم نقاط</h1>
        <div className="pres-meta">يُطبَّق على الجدول في الحال، ويظهر للمديرين في صفحاتهم</div>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} />
        <div className="pres-field">
          <span>عدد النقاط</span>
          <input className="pres-inp" dir="ltr" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} />
        </div>
        <div className="pres-field">
          <span>السبب</span>
          <textarea className="pres-inp" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الخصم" />
        </div>
        {after && (
          <div className="pres-effect">
            <div className="pres-fxrow">
              <span className="pres-t">قبل</span>
              <div className="pres-m">
                المركز {after.beforePosition} · {after.beforePoints} نقطة
              </div>
            </div>
            <div className="pres-fxrow">
              <span className="pres-t">بعد</span>
              <div className="pres-m">
                المركز {after.position} · {after.points} نقطة
                {after.moved !== 0 && <i>{after.moved > 0 ? `يصعد ${after.moved}` : `ينزل ${-after.moved}`} مركزًا</i>}
              </div>
            </div>
          </div>
        )}
        <button className="pres-btn pres-punish" type="submit" disabled={busy || !club || cut <= 0}>
          {busy ? "جارٍ التسجيل…" : "اخصم النقاط"}
        </button>
      </form>

      <div className="pres-sect">
        <span>خصومات هذا الموسم</span>
        <i />
        <em>{state.actions.filter((a) => a.act === "points").length}</em>
      </div>
      <div className="pres-list">
        {state.actions
          .filter((a) => a.act === "points")
          .slice(0, 6)
          .map((a) => (
            <div key={a.id} className="pres-item">
              <div>
                <b>
                  {nameOf(a.club_id)} · {a.points} نقاط
                </b>
                <small>{a.reason || "بدون نص"}</small>
              </div>
              <div className="pres-side">
                <b>{when(a.created_at)}</b>
              </div>
            </div>
          ))}
        {state.actions.filter((a) => a.act === "points").length === 0 && <div className="pres-note">لا خصم نقاط بعد.</div>}
      </div>
    </>
  );
}

function RulingSection({
  state,
  nameOf,
  logoOf,
  currentMatchday,
  busy,
  onAct,
}: {
  state: PresidentState;
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  busy: boolean;
  onAct: ActFn;
}) {
  const [club, setClub] = useState("");
  const [reason, setReason] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    await onAct(
      { roomId: state.room_id, act: "ruling", clubId: club || null, reason, matchday: currentMatchday },
      "سُجل القرار وأُرسل إلى مدير النادي"
    );
    setReason("");
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>حكم</h1>
        <div className="pres-meta">قرار مكتوب لا يغيّر مالًا ولا نقاطًا، ويصل إلى المدير في إشعاره</div>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} withAll />
        <div className="pres-field">
          <span>نص القرار</span>
          <textarea className="pres-inp" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ما قرره الاتحاد، بالتفصيل" />
        </div>
        <button className="pres-btn" type="submit" disabled={busy || !reason.trim()}>
          {busy ? "جارٍ التسجيل…" : "أصدر القرار"}
        </button>
      </form>

      <div className="pres-sect">
        <span>الأحكام</span>
        <i />
        <em>{state.actions.filter((a) => a.act === "ruling").length}</em>
      </div>
      <div className="pres-list">
        {state.actions
          .filter((a) => a.act === "ruling")
          .slice(0, 8)
          .map((a) => (
            <div key={a.id} className="pres-item">
              <div>
                <b>{a.club_id ? nameOf(a.club_id) : "الدوري"}</b>
                <small>{a.reason}</small>
              </div>
              <div className="pres-side">
                <b>{when(a.created_at)}</b>
              </div>
            </div>
          ))}
        {state.actions.filter((a) => a.act === "ruling").length === 0 && <div className="pres-note">لا أحكام بعد.</div>}
      </div>
    </>
  );
}

function RegistrationSection({
  state,
  nameOf,
  logoOf,
  currentMatchday,
  busy,
  onAct,
}: {
  state: PresidentState;
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  busy: boolean;
  onAct: ActFn;
}) {
  const [club, setClub] = useState("");
  const [length, setLength] = useState("3");
  const [reason, setReason] = useState("");

  /* The ban starts at the matchday the league is about to play, not at the last one of
     the fixture list: a club banned in the winter break is banned from the next match. */
  const issueMatchday = useMemo(() => {
    const done = state.matches.reduce(
      (max, m) => (m.status === "completed" && m.home_score != null ? Math.max(max, Number(m.matchday) || 0) : max),
      0
    );
    return Math.min(38, (done || currentMatchday) + 1);
  }, [state.matches, currentMatchday]);

  const bans = useMemo(
    () =>
      buildClubBans(
        state.actions.map((a) => ({
          act: a.act,
          club_id: a.club_id,
          player_id: a.player_id,
          matches: a.matches,
          reason: a.reason,
          season: a.season,
          matchday: a.matchday,
          created_at: a.created_at,
        }))
      ),
    [state.actions]
  );

  const today = dayOf(state.season, issueMatchday);
  const live = (b: ClubBan) => !b.lifted && today <= b.toDay;
  const openBans = bans.filter(live);
  const onClub = bans.find((b) => b.clubId === club && live(b)) ?? null;

  const count = Math.max(0, Math.round(Number(length.replace(/[^0-9]/g, "")) || 0));

  /* what the two buttons would do, said before he presses them */
  const ends = useMemo(() => {
    if (!count) return null;
    const from = dayOf(state.season, issueMatchday);
    const ban: ClubBan = {
      clubId: club,
      matches: count,
      season: state.season,
      matchday: issueMatchday,
      fromDay: from,
      toDay: from + count - 1,
      reason,
      createdAt: "",
      lifted: false,
    };
    return banEndText(ban, state.season);
  }, [count, club, state.season, issueMatchday, reason]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club || count <= 0) return;
    await onAct(
      { roomId: state.room_id, act: "suspend", clubId: club, matches: count, reason, matchday: issueMatchday },
      `أوقف الاتحاد قيد ${nameOf(club)} — ${matchesLabel(count)}`
    );
    setReason("");
  };

  const lift = async () => {
    if (!club) return;
    await onAct(
      { roomId: state.room_id, act: "lift", clubId: club, reason, matchday: issueMatchday },
      `رُفع إيقاف قيد ${nameOf(club)}`
    );
    setReason("");
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>القيد</h1>
        <div className="pres-meta">إيقاف قيد النادي يمنع تسجيل لاعبين جدد، ولا يمسّ أي لاعب</div>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} />
        {onClub && (
          <div className="pres-ph">
            قيد {nameOf(club)} موقوف الآن: لا يسجّل لاعبًا جديدًا حتى {banEndText(onClub, state.season)}. البيع مسموح.
          </div>
        )}
        <div className="pres-field">
          <span>عدد المباريات</span>
          <input className="pres-inp" dir="ltr" inputMode="numeric" value={length} onChange={(e) => setLength(e.target.value)} />
        </div>
        {ends && (
          <div className="pres-effect">
            <span>ينتهي بعد {matchesLabel(count)}</span>
            <b>{ends}</b>
          </div>
        )}
        <div className="pres-field">
          <span>السبب</span>
          <textarea className="pres-inp" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب إيقاف قيد النادي" />
        </div>
        <div className="pres-note">
          القيد على النادي لا على اللاعب: يمنع الانتقالات الواردة والتسجيل حتى نهاية المدة، ولا يوقف أي لاعب عن قائمة المباراة، والبيع يبقى مسموحًا.
        </div>
        <div className="pres-chips">
          <button className="pres-btn pres-punish" type="submit" disabled={busy || !club || count <= 0}>
            {busy ? "جارٍ التسجيل…" : "أوقف قيد النادي"}
          </button>
          <button className="pres-btn pres-quiet" type="button" onClick={lift} disabled={busy || !club}>
            ارفع القيد
          </button>
        </div>
      </form>

      <div className="pres-sect">
        <span>قيد الأندية</span>
        <i />
        <em>{openBans.length}</em>
      </div>
      <div className="pres-list">
        {bans.length === 0 && <div className="pres-note">لا قيد على أي نادٍ في هذا الدوري.</div>}
        {bans
          .slice()
          .reverse()
          .map((b) => {
            const on = live(b);
            return (
              <div key={`${b.clubId}-${b.createdAt}`} className="pres-item">
                <div>
                  <b>
                    <i className={`pres-mark-dot ${on ? "" : "pres-good"}`} aria-hidden="true" />
                    {nameOf(b.clubId)} · {on ? "قيد ساري" : b.lifted ? "مرفوع" : "منتهٍ"} · {matchesLabel(b.matches)}
                  </b>
                  <small>
                    {b.reason || "بدون نص"} · ينتهي مع {banEndText(b, state.season)}
                  </small>
                </div>
                <div className="pres-side">
                  <b>{when(b.createdAt)}</b>
                </div>
              </div>
            );
          })}
      </div>
    </>
  );
}

function InterestSection({
  state,
  debts,
  nameOf,
  logoOf,
  currentMatchday,
  reload,
}: {
  state: PresidentState;
  debts: PresidentDebtClub[];
  nameOf: (id: string | null | undefined) => string;
  logoOf: (id: string | null | undefined) => string;
  currentMatchday: number;
  reload: () => Promise<void>;
}) {
  const [club, setClub] = useState("");
  const [rate, setRate] = useState("5");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  const row = debts.find((d) => d.club_id === club);
  const debt = row?.debt ?? 0;
  const percent = Number(rate.replace(/[^0-9.]/g, "")) || 0;
  const valid = percent >= 1 && percent <= 50;
  const charge = interestCharge(debt, valid ? percent : 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!club || !valid || debt <= 0 || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const res = await presidentInterest(supabase, {
        roomId: state.room_id,
        clubId: club,
        rate: percent,
        reason,
        matchday: currentMatchday,
      });
      if (!res.ok) {
        setSaid({ ok: false, text: `لا دين على ${nameOf(club)}، فلم تُحتسب فائدة.` });
        return;
      }
      const before = (res.debt_before ?? debt) * 1_000_000;
      const after = (res.debt_after ?? debt + charge) * 1_000_000;
      const added = (res.charge ?? charge) * 1_000_000;
      setSaid({
        ok: true,
        text: `فائدة ${percent}% على ${nameOf(club)}: أُضيف ${formatMoney(added)} إلى الدين، وصار ${formatMoney(after)} بعد أن كان ${formatMoney(before)}`,
      });
      setReason("");
      await reload();
    } catch (err) {
      console.error(err);
      setSaid({ ok: false, text: "لم تُسجَّل الفائدة. أعد المحاولة." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="pres-runhead">
        <h1>فائدة على الدين</h1>
        <div className="pres-meta">نسبة من دين النادي تُضاف إلى الدين مرة واحدة، لا تتكرر</div>
      </div>

      <form className="pres-panel" onSubmit={submit}>
        <ClubPicker state={state} value={club} onChange={setClub} nameOf={nameOf} logoOf={logoOf} />

        <div className="pres-field">
          <span>النسبة من 1% إلى 50%</span>
          <input
            className="pres-inp"
            dir="ltr"
            inputMode="decimal"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder="5"
          />
        </div>
        <div className="pres-chips">
          {[5, 10, 25, 50].map((r) => (
            <button key={r} type="button" className={`pres-chip ${percent === r ? "pres-on" : ""}`} onClick={() => setRate(String(r))}>
              <span className="pres-num" dir="ltr">{r}%</span>
            </button>
          ))}
        </div>

        {club && debt <= 0 && (
          <div className="pres-note pres-bad">لا دين على {nameOf(club)}: لا قروض نشطة في البنك، فلا شيء تُحتسب عليه فائدة.</div>
        )}

        {club && debt > 0 && (
          <div className="pres-effect">
            <div className="pres-fxrow">
              <span className="pres-t">الدين الآن</span>
              <div className="pres-m">
                <span className="pres-num" dir="ltr">{formatMoney(debt * 1_000_000)}</span>
                <i>{row?.loans === 1 ? "قرض نشط واحد" : `${row?.loans ?? 0} قروض نشطة`}</i>
              </div>
            </div>
            <div className="pres-fxrow">
              <span className="pres-t">الفائدة</span>
              <div className="pres-m">
                <span className="pres-num" dir="ltr">{valid ? `${percent}%` : "—"}</span>
              </div>
            </div>
            <div className="pres-fxrow">
              <span className="pres-t">تُضاف</span>
              <div className="pres-m">
                <span className="pres-num" dir="ltr">{valid ? formatMoney(charge * 1_000_000) : "—"}</span>
              </div>
            </div>
            <div className="pres-fxrow">
              <span className="pres-t">الدين بعدها</span>
              <div className="pres-m">
                <span className="pres-num" dir="ltr">{valid ? formatMoney((debt + charge) * 1_000_000) : "—"}</span>
              </div>
            </div>
          </div>
        )}

        <div className="pres-field">
          <span>السبب</span>
          <textarea className="pres-inp" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الفائدة" />
        </div>

        <div className="pres-note">
          حد معلن: الفائدة تُحتسب على دين البنك فقط، وهو أصل القرض وفوائده ورسومه وغراماته ناقص المسدد. متبقي
          الغرامة المسجل في سجلك ليس دينًا بنكيًا، ولا تدخل عليه فائدة.
        </div>

        {said && <div className={`pres-note ${said.ok ? "pres-good" : "pres-bad"}`}>{said.text}</div>}

        <button className="pres-btn pres-punish" type="submit" disabled={busy || !club || !valid || debt <= 0}>
          {busy ? "جارٍ التسجيل…" : "أضف الفائدة إلى الدين"}
        </button>
      </form>

      <div className="pres-sect">
        <span>فائدة هذا الموسم</span>
        <i />
        <em>{state.actions.filter((a) => a.act === "interest").length}</em>
      </div>
      <div className="pres-list">
        {state.actions
          .filter((a) => a.act === "interest")
          .slice(0, 6)
          .map((a) => (
            <div key={a.id} className="pres-item">
              <div>
                <b>
                  {nameOf(a.club_id)} · <span className="pres-num" dir="ltr">{a.rate}%</span> · {formatMoney(a.amount)}
                </b>
                <small>{a.reason || "بدون نص"}</small>
              </div>
              <div className="pres-side">
                <b>{when(a.created_at)}</b>
              </div>
            </div>
          ))}
        {state.actions.filter((a) => a.act === "interest").length === 0 && <div className="pres-note">لا فائدة على أي نادٍ بعد.</div>}
      </div>
    </>
  );
}

function LogSection({ actions, nameOf }: { actions: PresidentAction[]; nameOf: (id: string | null | undefined) => string }) {
  return (
    <>
      <div className="pres-runhead">
        <h1>السجل</h1>
        <div className="pres-meta">كل قرار صادر عن المكتب، بالترتيب، لا يُعدَّل ولا يُحذف</div>
        <div className="pres-grow" />
        <div className="pres-tags">
          <span className="pres-tag">
            <b>{actions.length}</b> قرارًا
          </span>
        </div>
      </div>

      <div className="pres-reg">
        <div className="pres-regrow pres-head">
          <span>#</span>
          <span>النوع والنادي</span>
          <span>التفصيل</span>
          <span>السبب</span>
          <span>الجولة والوقت</span>
        </div>
        {actions.map((a, i) => (
          <div key={a.id} className="pres-regrow">
            <span className="pres-no" dir="ltr">
              #{String(actions.length - i).padStart(3, "0")}
            </span>
            <span className="pres-what">
              <i />
              {ACT_LABEL[a.act]}
              <em>·</em>
              {a.club_id ? nameOf(a.club_id) : "الدوري"}
            </span>
            <span className="pres-val">
              {a.act === "interest" ? (
                <span className="pres-num" dir="ltr">
                  {a.rate}% · {formatMoney(a.amount)}
                </span>
              ) : a.amount ? (
                <span className="pres-num" dir="ltr">
                  {formatMoney(a.amount)}
                </span>
              ) : a.points ? (
                <span className="pres-num">{a.points} نقاط</span>
              ) : a.matches ? (
                <span className="pres-num">{a.matches} مباريات</span>
              ) : (
                <span className="pres-num">—</span>
              )}
            </span>
            <span className="pres-why">{a.reason || "بدون نص"}</span>
            <span className="pres-when">
              الجولة {a.matchday ?? "—"} · {when(a.created_at)}
            </span>
          </div>
        ))}
        {actions.length === 0 && <div className="pres-note">السجل فارغ.</div>}
      </div>
      <div className="pres-docfoot">السجل يُكتب مرة واحدة. لا يستطيع الرئيس ولا المدير تعديل قرار بعد صدوره.</div>
    </>
  );
}
