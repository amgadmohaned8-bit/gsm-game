"use client";

import { readResults } from "@/lib/football/results";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { evaluateBoard } from "@/lib/football/board";
import { boardStart } from "@/lib/football/careers";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { isCafCup } from "@/lib/football/africa";
import { entrantsOf as euroEntrants, euroStatus, fetchEuro, fetchEuroSetups, isEuroComp } from "@/lib/football/europe";
import { EGYPT_LEAGUE, contStatus, drawGroups, fetchCont, fetchContSetup, qualifyFromLeague, type ContSetup } from "@/lib/football/continental";
import { careerStats, stashCareer, switchCareer, syncCareers, type Career } from "@/lib/football/careers";
import { MAX_LEVEL, coachLevelFromXp, loadBadgeData, loadUnlocked, measure, progressOf, xpForLevel, xpOf } from "@/lib/football/badges";
import GsmMark from "@/components/GsmMark";
import Icon from "@/components/Icon";
import CafRoomTab from "@/components/CafRoomTab";
import "@/components/dx-theme.css";
import "./myteams.css";
import "./myteams-palette.css";

type Manager = { manager_name?: string | null; avatar?: string | null; selected_club: string | null; selected_league: string | null; room_id?: string | null; club_appointed_at?: string | null };
type Slot = { key: string; comp: string; club: string; kind: "league" | "cup" | "qualified"; status: string; career: Career; ended?: boolean };
type MatchRow = { league_id: string; season: string; matchday?: number | null; home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string };
type Season = { pos: number | null; teams: number | null; played: number; total: number; last: { home: string; away: string; hs: number; as: number; md: number | null } | null };

const MAX = 4;
const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** Your run in a CAF cup is over: you won it, or you were knocked out. */
async function cafEnded(userId: string, s: ContSetup): Promise<boolean> {
  try {
    const rows = await fetchCont(supabase, userId, s.comp_id, s.season);
    const st = contStatus(rows, s.club_id, drawGroups(userId, s.season, s.comp_id, s.egypt));
    return !!st.final || st.eliminated;
  } catch {
    return false;
  }
}

/** Same for the Champions League and the Europa League. */
async function euroEnded(userId: string, s: { comp_id: string; season: string; club_id: string; english: string[] }): Promise<boolean> {
  try {
    const rows = await fetchEuro(supabase, userId, s.comp_id, s.season);
    const st = euroStatus(rows, s.club_id, euroEntrants(s.comp_id, s.english));
    return !!st.final || st.eliminated;
  } catch {
    return false;
  }
}

export default function MyTeamsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uid, setUid] = useState("");
  const [manager, setManager] = useState<Manager | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [busy, setBusy] = useState("");
  const [me, setMe] = useState<{ level: number; pct: number; done: number; total: number; trophies: number } | null>(null);
  const [totals, setTotals] = useState({ played: 0, w: 0 });
  const [season, setSeason] = useState<Season | null>(null);
  /** the board's objectives for this club: the same report the board screen shows */
  const [board, setBoard] = useState<{ met: number; total: number; risk: boolean } | null>(null);
  const [tab, setTab] = useState<"teams" | "caf">("teams");
  const [cafName, setCafName] = useState("African cup");
  const [seasonKey, setSeasonKey] = useState("");

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/"); return; }
        const { data: contract } = await supabase.from("manager_contracts").select("manager_name, avatar, selected_club, selected_league, room_id, club_appointed_at").eq("user_id", user.id).maybeSingle();
        if (!contract?.selected_club) { router.replace("/game/leagues"); return; }
        const careers = await syncCareers(supabase, user.id, contract);
        // one accessor for results, over every season: the room's shared score laid over his own rows
        const { data: ms } = await readResults(supabase, { userId: user.id });
        const rows = (ms ?? []) as MatchRow[];
        const stats = careerStats(rows as never[], careers);

        // the season the manager is in right now: where he sits, how far the season has run, the last score
        const actLeague = contract.selected_league ?? "";
        const actClub = contract.selected_club ?? "";
        const mine = rows.filter((m) => m.league_id === actLeague && (m.home_club === actClub || m.away_club === actClub));
        const done = mine
          .filter((m) => m.status === "completed" && m.home_score !== null && m.away_score !== null)
          .sort((a, b) => (a.matchday ?? 0) - (b.matchday ?? 0));
        const lastRow = done[done.length - 1] ?? null;
        const seasonRow = stats.seasons.find((r) => r.league_id === actLeague) ?? stats.seasons[0] ?? null;
        setSeason({
          pos: seasonRow?.pos ?? null,
          teams: seasonRow?.teams ?? null,
          played: done.length,
          total: mine.length,
          last: lastRow
            ? {
                home: clubOf(lastRow.home_club)?.name ?? lastRow.home_club,
                away: clubOf(lastRow.away_club)?.name ?? lastRow.away_club,
                hs: lastRow.home_score as number,
                as: lastRow.away_score as number,
                md: lastRow.matchday ?? null,
              }
            : null,
        });

        // the objectives tile shows the board's targets, not the achievements record it used to print
        const actSeason = await activeSeason(supabase, user.id, actLeague);
        if (!off) setSeasonKey(actSeason);
        try {
          const thisSeason = mine.filter((m) => m.season === actSeason);
          const start = await boardStart(supabase, user.id, contract.club_appointed_at);
          const report = evaluateBoard(thisSeason as never[], actClub, start);
          // what the board itself counts: an objective it calls done or on track is one he is meeting
          if (!off) {
            setBoard({
              met: report.objectives.filter((o) => o.status === "done" || o.status === "on-track").length,
              total: report.objectives.length,
              risk: report.objectives.some((o) => o.status === "at-risk" || o.status === "failed"),
            });
          }
        } catch {
          /* the tile keeps its dash */
        }

        const list: Slot[] = [];
        for (const c of careers) {
          if (isEuroComp(c.league_id)) {
            let status = "European cup";
            let ended = false;
            try {
              const s = (await fetchEuroSetups(supabase, user.id)).find((x) => x.comp_id === c.league_id);
              if (s) {
                status = `Season ${seasonLabel(s.season)}`;
                ended = await euroEnded(user.id, s);
              }
            } catch { /* table missing: still show the slot */ }
            list.push({ key: c.league_id, comp: c.league_id, club: c.club_id, kind: "cup", status, career: c, ended });
            continue;
          }
          if (isCafCup(c.league_id)) {
            let status = "Continental cup";
            let ended = false;
            try {
              const s = await fetchContSetup(supabase, user.id, c.league_id);
              if (s) {
                status = `Season ${seasonLabel(s.season)}`;
                ended = await cafEnded(user.id, s);
              }
            } catch { /* table missing: still show the slot */ }
            list.push({ key: c.league_id, comp: c.league_id, club: c.club_id, kind: "cup", status, career: c, ended });
            continue;
          }
          const last = stats.seasons.find((r) => r.league_id === c.league_id);
          const status = last ? (last.done ? `${seasonLabel(last.season)} · finished ${ord(last.pos)}` : `${seasonLabel(last.season)} · ${ord(last.pos)} of ${last.teams}`) : "New career";
          list.push({ key: c.league_id, comp: c.league_id, club: c.club_id, kind: "league", status, career: c });
        }
        // clubs that finished in the Egyptian top four get a continental slot of their own
        for (const c of careers.filter((x) => x.league_id === EGYPT_LEAGUE)) {
          try {
            const q = await qualifyFromLeague(supabase, user.id, c.club_id);
            const s = q[q.length - 1];
            if (s && !list.some((x) => x.comp === s.comp_id && !x.ended) && !(await cafEnded(user.id, s))) {
              list.push({ key: `q-${s.comp_id}`, comp: s.comp_id, club: c.club_id, kind: "qualified", status: `Qualified · ${seasonLabel(s.season)}`, career: c });
            }
          } catch { /* shows up next visit */ }
        }

        if (off) return;
        setUid(user.id);
        setTotals({ played: stats.totals.played, w: stats.totals.w });
        setManager(contract as Manager);
        setSlots(list.filter((x) => !x.ended).slice(0, MAX));
      } catch (err) {
        console.error("My teams load error:", err);
        if (!off) setError("Could not load your teams. Check your connection and try again.");
      } finally {
        if (!off) setLoading(false);
      }
    })();
    return () => { off = true; };
  }, [router]);

  // the numbers of the profile card (they arrive a moment after the slots)
  useEffect(() => {
    if (!uid || !manager?.selected_club) return;
    let off = false;
    (async () => {
      try {
        const [data, unlocked, won] = await Promise.all([
          loadBadgeData(supabase, uid, manager.selected_club!),
          loadUnlocked(supabase, uid),
          supabase.from("trophies").select("kind").eq("user_id", uid),
        ]);
        const rows = progressOf(measure(data), unlocked);
        const xp = xpOf(rows.filter((r) => r.done).map((r) => r.id));
        const level = coachLevelFromXp(uid, xp);
        const from = xpForLevel(level);
        const to = xpForLevel(level + 1);
        const trophies = ((won.data ?? []) as { kind: string }[]).filter((t) => t.kind !== "objective").length;
        if (!off) setMe({ level, pct: level >= MAX_LEVEL ? 100 : Math.round(((xp - from) / Math.max(1, to - from)) * 100), done: rows.filter((r) => r.done).length, total: rows.length, trophies });
      } catch {
        /* the card shows without the numbers */
      }
    })();
    return () => { off = true; };
  }, [uid, manager?.selected_club]);

  async function enter(s: Slot) {
    if (busy || !manager) return;
    setBusy(s.key);
    setError("");
    try {
      const active = manager.selected_league === s.career.league_id && manager.selected_club === s.career.club_id;
      if (!active) await switchCareer(supabase, uid, manager, s.career);
      router.push(s.kind === "league" ? "/game/dashboard" : isEuroComp(s.comp) ? "/game/europe" : "/game/continental");
    } catch {
      setError("Could not open that team. Try again.");
      setBusy("");
    }
  }

  async function add() {
    if (busy || !manager) return;
    setBusy("add");
    try {
      await stashCareer(supabase, uid, manager as never);
      router.push("/game/leagues?add=1");
    } catch {
      setError("Could not start. Try again.");
      setBusy("");
    }
  }

  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    router.replace("/");
  }

  const empty = Math.max(0, MAX - slots.length);
  const winRate = totals.played ? Math.round((totals.w / totals.played) * 100) : 0;
  const xpPct = me && me.total ? Math.round((me.done / me.total) * 100) : 0;
  const mark = manager?.selected_league ? leagueOf(manager.selected_league) : null;
  /* The room's African competition has its own tab. It is only there for a manager who is in a
     shared league of the Egyptian one, which is the only league the two CAF cups are played in
     (supabase/functions/play-caf refuses any other room). */
  const cafRoom = !!manager?.room_id && String(manager?.selected_league ?? "").split("~")[0] === EGYPT_LEAGUE;

  return (
    <main className="mtm">
      <header className="mtm-top">
        <span className="mtm-brand"><GsmMark size={28} /><b>GSM</b></span>
        <div className="mtm-top-r">
          <button type="button" onClick={() => router.push("/game/manager")}><Icon name="user" size={16} /><span>Profile</span></button>
          <button type="button" onClick={signOut}><Icon name="logout" size={16} /><span>Sign out</span></button>
        </div>
      </header>

      <nav className="mtm-tabs" aria-label="Sections">
        <button type="button" className={tab === "teams" ? "is-on" : ""} onClick={() => setTab("teams")} aria-current={tab === "teams" ? "page" : undefined}>
          My teams
        </button>
        {cafRoom && (
          <button type="button" className={tab === "caf" ? "is-on" : ""} onClick={() => setTab("caf")} aria-current={tab === "caf" ? "page" : undefined}>
            {cafName}
          </button>
        )}
      </nav>

      <section className="mtm-stage" hidden={tab !== "teams"}>
        <div className="mtm-layout">
          <div className="mtm-left">
            <article className="mtm-hero" aria-label="Profile" aria-busy={loading}>
              <div className="mtm-hero-top">
                <div className="mtm-tools">
                  <button type="button" onClick={() => router.push("/game/settings")} aria-label="Settings"><Icon name="sliders" size={16} strokeWidth={2} /></button>
                  <button type="button" onClick={() => router.push("/game/social")} aria-label="Social"><Icon name="chat" size={16} strokeWidth={2} /></button>
                </div>
                {mark && <img className="mtm-mark" src={mark.logo} alt="" />}
              </div>
              <div className="mtm-me">
                <span className="mtm-avatar">{loading ? <span className="mtm-sk mtm-sk-avatar" /> : manager?.avatar ? <img src={manager.avatar} alt="" /> : <b>{(manager?.manager_name ?? "M").slice(0, 1).toUpperCase()}</b>}</span>
                <h1>{loading ? <span className="mtm-sk mtm-sk-name" /> : manager?.manager_name || "Manager"}</h1>
              </div>
              <div className="mtm-rank">
                <span className="mtm-shield">{loading ? <span className="mtm-sk mtm-sk-dot" /> : <b>{me?.level ?? "–"}</b>}</span>
                <span className="mtm-xp">
                  <small>{me ? coachTitle(me.level) : "Coach"}</small>
                  <i><b style={{ width: `${me?.pct ?? 0}%` }} /></i>
                </span>
                <span className="mtm-played"><b>{loading ? <span className="mtm-sk mtm-sk-num" /> : totals.played}</b><small>matches</small></span>
              </div>
            </article>

            <div className="mtm-pair">
              <button type="button" className="mtm-mini" onClick={add} disabled={!!busy}>
                <span className="mtm-mini-ic"><Icon name="squad" size={16} strokeWidth={2} /></span>
                <b>Join a league</b>
                <small>with a code</small>
              </button>
              <button type="button" className="mtm-mini" onClick={() => router.push("/game/board")}>
                <span className="mtm-mini-ic"><Icon name="contract" size={16} strokeWidth={2} /></span>
                <b>Board</b>
                <small>targets &amp; offers</small>
              </button>
            </div>

            <div className="mtm-mid">
              <button type="button" className="mtm-mission" onClick={() => router.push("/game/board")}>
                <small className="mtm-k">Objectives</small>
                <strong className="mtm-big">{loading ? <span className="mtm-sk mtm-sk-num" /> : board ? `${board.met} / ${board.total}` : "–"}</strong>
                <i className="mtm-bar"><b style={{ width: `${board && board.total ? Math.round((board.met / board.total) * 100) : 0}%` }} /></i>
                <small className="mtm-sub">{loading ? "the board's targets" : board?.risk ? "the board is worried" : "on track at the board"}</small>
              </button>
              <button type="button" className="mtm-news" onClick={() => router.push("/game/fixtures")}>
                <img className="mtm-news-bg" src="/images/stadium-night.jpg" alt="" />
                <small className="mtm-k"><i className="mtm-dot" />News</small>
                {loading ? (
                  <>
                    <span className="mtm-sk mtm-sk-head" />
                    <span className="mtm-sk mtm-sk-sub" />
                  </>
                ) : season?.last ? (
                  <>
                    <strong className="mtm-headline">{season.last.home} {season.last.hs}&ndash;{season.last.as} {season.last.away}</strong>
                    <small className="mtm-sub">{season.last.md ? `matchday ${season.last.md}` : "last match"} &middot; your result</small>
                  </>
                ) : (
                  <>
                    <strong className="mtm-headline">No result yet</strong>
                    <small className="mtm-sub">your first score lands here</small>
                  </>
                )}
              </button>
            </div>

            <div className="mtm-stats">
              <button type="button" className="mtm-stat" onClick={() => router.push("/game/achievements")}>
                <small>Achievements</small>
                <strong>{loading ? <span className="mtm-sk mtm-sk-num" /> : me ? `${me.done}/${me.total}` : "–"}</strong>
                <span className="mtm-obj"><Icon name="star" size={22} strokeWidth={1.4} /></span>
              </button>
              <button type="button" className="mtm-stat" onClick={() => router.push("/game/manager#mgr-history")}>
                <small>Win rate</small>
                <strong>{loading ? <span className="mtm-sk mtm-sk-num" /> : totals.played ? `${winRate}%` : "–"}</strong>
                <span className="mtm-obj"><Icon name="ball" size={22} strokeWidth={1.4} /></span>
              </button>
              <button type="button" className="mtm-stat" onClick={() => router.push("/game/standings")}>
                <small>Ranking</small>
                <strong>{loading ? <span className="mtm-sk mtm-sk-num" /> : season?.pos ? ord(season.pos) : "–"}</strong>
                <span className="mtm-obj"><Icon name="table" size={22} strokeWidth={1.4} /></span>
              </button>
              <button type="button" className="mtm-stat" onClick={() => router.push("/game/trophies")}>
                <small>Trophies</small>
                <strong>{loading ? <span className="mtm-sk mtm-sk-num" /> : me ? me.trophies : "–"}</strong>
                <span className="mtm-obj"><Icon name="flag" size={22} strokeWidth={1.4} /></span>
              </button>
            </div>
          </div>

          <div className="mtm-slots">
            <h2 className="mtm-h">Manager slots <b>{slots.length} / {MAX}</b></h2>
            {loading ? (
              <div className="mtm-grid" aria-busy="true">
                {Array.from({ length: MAX }).map((_, i) => <div key={i} className="mtm-slot mtm-skel" />)}
              </div>
            ) : (
              <div className="mtm-grid">
                {slots.map((s, i) => {
                  const l = leagueOf(s.comp);
                  const club = clubOf(s.club);
                  const active = manager?.selected_league === s.career.league_id && manager?.selected_club === s.career.club_id;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      className={`mtm-slot ${active ? "is-active" : ""}`}
                      onClick={() => enter(s)}
                      disabled={!!busy}
                    >
                      <span className="mtm-num">{i + 1}</span>
                      <span className="mtm-slot-body">
                        <span className="mtm-crest">{club?.logo ? <img src={club.logo} alt="" /> : <b>{(club?.name ?? s.club).slice(0, 2)}</b>}</span>
                        <span className="mtm-slot-text">
                          <strong className="mtm-club">{club?.name ?? s.club}</strong>
                          <span className="mtm-league">{l.name}</span>
                        </span>
                        {active && <span className="mtm-pill">Current</span>}
                      </span>
                      <span className="mtm-status">{busy === s.key ? "Opening…" : s.status}</span>
                    </button>
                  );
                })}
                {Array.from({ length: empty }).map((_, i) => (
                  <button key={`e${i}`} type="button" className="mtm-slot mtm-add" onClick={add} disabled={!!busy}>
                    <span className="mtm-num">{slots.length + i + 1}</span>
                    <span className="mtm-plus" aria-hidden="true" />
                    <strong className="mtm-start">Start new league</strong>
                  </button>
                ))}
              </div>
            )}
            {error && <p className="mtm-err" role="alert">{error}</p>}
          </div>
        </div>
      </section>

      {cafRoom && (
        <section className="mtm-stage mtm-caf-stage" hidden={tab !== "caf"}>
          <CafRoomTab
            /* the tab is for the career he has selected, so a switch on this page starts it again */
            key={`${manager?.selected_club ?? ""}:${manager?.selected_league ?? ""}:${seasonKey}`}
            userId={uid}
            clubId={manager?.selected_club ?? ""}
            leagueId={manager?.selected_league ?? ""}
            roomId={manager?.room_id ?? ""}
            season={seasonKey}
            managerName={manager?.manager_name ?? null}
            onName={setCafName}
          />
        </section>
      )}
    </main>
  );
}

function coachTitle(level: number) {
  return level < 3 ? "Rookie" : level < 6 ? "Semi-pro" : level < 10 ? "Professional" : level < 15 ? "Elite" : "Legend";
}

function ord(n: number) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
