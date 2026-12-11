"use client";

import { baseLeague } from "@/lib/football/leagueIds";
import { allClubs as allLeagueClubs } from "@/lib/football/leagueClubs";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { GAME_NAV } from "@/lib/gameNav";
import { supabase } from "@/lib/supabase";
import GsmMark from "@/components/GsmMark";
import TrophyCelebration from "@/components/TrophyCelebration";
import { nowMs } from "@/lib/serverTime";
import Icon from "@/components/Icon";
import { buildFinance, formatMoney } from "@/lib/football/finance";
import { evaluateBoard } from "@/lib/football/board";
import { presidentName } from "@/lib/football/president";
import { calculateStandings } from "@/lib/football/table";
import { teamRating, type Player } from "@/lib/football/squads";
import { kitOf } from "@/lib/football/kits";
import { loadTransferState } from "@/lib/football/transfers";
import { settleOnServer } from "@/lib/football/serverPlay";
import { currentMatchday } from "@/lib/football/useTransfers";
import { InviteModal } from "@/components/RoomModals";
import { pendingCode } from "@/lib/football/rooms";
import PressConference from "@/components/PressConference";
import PresidentTalkPanel from "@/components/president-chat/PresidentTalkPanel";
import PresidentOfficeRoom from "@/components/president-chat/PresidentOfficeRoom";
import { chatKey, loadChat, presidentFacts, type PresMatch } from "@/lib/football/presidentTalk";
import type { Quote } from "@/lib/football/press";
import { syncCareers } from "@/lib/football/careers";
import { isCafCup } from "@/lib/football/africa";
import { qualifyFromLeague } from "@/lib/football/continental";
import { qualifyFromEngland, isEuroComp } from "@/lib/football/europe";

/** the pill on the next-match card is small: the cup rounds get a short name */
const CUP_SHORT: Record<number, string> = { 0: "Qualifying", 1: "R16", 2: "QF", 3: "SF", 4: "Final" };

type TrophyCounts = { league: number; league_cup: number; objective: number };
import { summarizeSeason, recordSeasonTrophies, type SeasonSummary } from "@/lib/football/achievements";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import "./dashboard.css";
import "./dashboard-zed.css";

type Manager = {
  manager_name: string;
  avatar: string | null;
  experience: string;
  selected_club: string | null;
  selected_league: string | null;
};

type Club = {
  id: string;
  name: string;
  city: string;
  stadium: string;
  logo: string;
};

const clubs: Record<string, Club> = Object.fromEntries(allLeagueClubs.map((club) => [club.id, club]));

const leagueNames: Record<string, string> = {
  "premier-league": "Premier League",
  "egyptian-premier-league": "Egyptian Premier League",
  "la-liga": "La Liga",
  "serie-a": "Serie A",
  bundesliga: "Bundesliga",
};

const navigation = GAME_NAV.map((n) => ({ ...n, active: false }));


type Row = { clubId: string; name: string; logo: string; played: number; gd: number; points: number };


/** counts up to a number once, unless the person prefers less motion */
function useCountUp(target: number | null, ms = 1100) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setValue(target); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}


/** "#a50044" -> "rgba(165,0,68,.17)", so a club colour can tint a row */
function hexA(hex: string, a: number) {
  const h = (hex || "").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(227,178,88,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** the kick-off pill: "2D 04H 18M", or null once the match has started */
function kickoffIn(iso: string | null, _tick: number): string | null {
  if (!iso) return null;
  const left = new Date(iso).getTime() - nowMs();
  if (left <= 0) return null;
  const s = Math.floor(left / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}D ${two(h)}H ${two(m)}M`;
  if (h > 0) return `${h}H ${two(m)}M`;
  return `${m}M ${two(x)}S`;
}

/** the kick-off clock in Cairo, "21:00" */
function kickoffTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Cairo" }).format(new Date(iso));
  } catch { return null; }
}

/** the match day, "SAT 12 DEC" */
function kickoffDay(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "Africa/Cairo" })
      .format(new Date(iso)).replace(/,/g, "").toUpperCase();
  } catch { return null; }
}

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [manager, setManager] = useState<Manager | null>(null);
  const [club, setClub] = useState<Club | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [mySquad, setMySquad] = useState<Player[]>([]);
  const [roomOpen, setRoomOpen] = useState(false);
  const [pressOpen, setPressOpen] = useState(false);
  /** the president's card walks him into the office, and the man in the office opens the talk */
  const [officeOpen, setOfficeOpen] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [hasThread, setHasThread] = useState(false);
  const [matches, setMatches] = useState<PresMatch[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasCont, setHasCont] = useState(false);
  const [hasEuro, setHasEuro] = useState(false);
  /** the shared game menu sends "?open=press" or "?open=room" to the hub */
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    try {
      const w = new URLSearchParams(window.location.search).get("open");
      if (w === "press" || w === "room") setWanted(w);
    } catch { /* no panel */ }
  }, []);
  const [table, setTable] = useState<Row[]>([]);
  const [form, setForm] = useState<("W" | "D" | "L")[]>([]);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [season, setSeason] = useState("");
  const [seasonDone, setSeasonDone] = useState(false);
  const [userId, setUserId] = useState("");
  const [summary, setSummary] = useState<SeasonSummary | null>(null);
  const [, setCounts] = useState<TrophyCounts>({ league: 0, league_cup: 0, objective: 0 });
  const [nextMatch, setNextMatch] = useState<{ matchday: number; opponent: string; home: boolean; kickoff: string | null; cup?: { round: number } } | null>(null);

  useEffect(() => {
    if (!wanted || !club || !manager) return;
    if (wanted === "room") setRoomOpen(true);
    else if (nextMatch) setPressOpen(true);
    else return;
    setWanted(null);
    try { window.history.replaceState(null, "", "/game/dashboard"); } catch { /* fine */ }
  }, [wanted, club, manager, nextMatch]);

  useEffect(() => {
    if (!menuOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      try {
        const { data: authData, error: authError } =
          await supabase.auth.getUser();

        if (authError || !authData.user) {
          router.replace("/");
          return;
        }

        const { data, error } = await supabase
          .from("manager_contracts")
          .select(
            "manager_name, avatar, experience, selected_club, selected_league, signed_at, room_id"
          )
          .eq("user_id", authData.user.id)
          .maybeSingle();

        if (error) throw error;

        if (!data?.signed_at) {
          router.replace("/game/contract");
          return;
        }

        // an invite link was opened before logging in: finish joining that league first
        if (pendingCode()) {
          router.replace("/game/leagues");
          return;
        }

        if (!data.selected_club) {
          router.replace("/game/leagues");
          return;
        }

        // a stand-alone CAF cup career lives on its own page
        if (isCafCup(data.selected_league)) {
          router.replace("/game/continental");
          return;
        }

        // a stand-alone European cup career lives on its own page
        if (isEuroComp(data.selected_league)) {
          router.replace("/game/europe");
          return;
        }

        const selectedClub = clubs[data.selected_club];

        if (!selectedClub) {
          router.replace(`/game/team-selection${data.selected_league ? `?league=${encodeURIComponent(data.selected_league)}` : ""}`);
          return;
        }

        // club balance comes from the club tier and the matches it has played
        let clubBalance: number | null = null;
        let currentSeason = "";
        let seasonSummary: SeasonSummary | null = null;
        const trophyCounts: TrophyCounts = { league: 0, league_cup: 0, objective: 0 };
        let tableRows: Row[] = [];
        let formRows: ("W" | "D" | "L")[] = [];
        let seasonMatches: PresMatch[] = [];
        let nextFixture: { matchday: number; opponent: string; home: boolean; kickoff: string | null; cup?: { round: number } } | null = null;
        try {
          const season = await activeSeason(supabase, authData.user.id, data.selected_league || "premier-league");
          currentSeason = season;
          const { data: matchData } = await supabase
            .from("league_matches")
            .select("home_club, away_club, home_score, away_score, status, matchday, kickoff_at, played_at")
            .eq("user_id", authData.user.id)
            .eq("league_id", data.selected_league || "premier-league")
            .eq("season", season);

          seasonMatches = (matchData ?? []) as PresMatch[];

          // the board has the last word: a sacked manager goes to the offers
          if (evaluateBoard((matchData ?? []) as never[], data.selected_club, (data as { club_appointed_at?: string | null }).club_appointed_at).sacked) {
            router.replace("/game/sacked");
            return;
          }

          const served = await settleOnServer(supabase);
          const ts = await loadTransferState(supabase, authData.user.id, data.selected_club, season, currentMatchday(matchData ?? []), data.selected_league, true, !served);
          clubBalance = buildFinance(data.selected_club, matchData ?? [], ts.net * 1_000_000).balance;
          setMySquad(ts.squads[data.selected_club] ?? []);

          tableRows = calculateStandings((matchData ?? []) as never[], undefined, { [data.selected_club]: ts.bank.deduction }) as Row[];
          formRows = (matchData ?? [])
            .filter((m) => m.status === "completed" && m.home_score !== null && m.away_score !== null && (m.home_club === data.selected_club || m.away_club === data.selected_club))
            .sort((a, b) => b.matchday - a.matchday)
            .slice(0, 5)
            .map((m) => {
              const home = m.home_club === data.selected_club;
              const f = home ? m.home_score : m.away_score;
              const a = home ? m.away_score : m.home_score;
              return f > a ? "W" : f < a ? "L" : "D";
            }) as ("W" | "D" | "L")[];

          seasonSummary = summarizeSeason(data.selected_club, (matchData ?? []) as never[]);

          // trophies saved from earlier seasons and cups
          const { data: won } = await supabase
            .from("trophies")
            .select("kind, season, league_id")
            .eq("user_id", authData.user.id);
          const saved = new Set((won ?? []).map((t: { kind: string; season: string; league_id?: string | null }) => `${t.kind}|${t.season}|${t.league_id ?? "premier-league"}`));
          for (const t of won ?? []) {
            const k = (t as { kind: keyof TrophyCounts }).kind;
            if (k in trophyCounts) trophyCounts[k] += 1;
          }
          // this season's league title and objective count as soon as the season ends
          // a finished season is saved for good, so a new season never erases it
          if (seasonSummary.complete) {
            await recordSeasonTrophies(supabase, authData.user.id, data.selected_club, data.selected_league || "premier-league", season, seasonSummary);
          }
          if (seasonSummary.leagueTitle && !saved.has(`league|${season}|${data.selected_league || "premier-league"}`)) trophyCounts.league += 1;
          if (seasonSummary.objectiveMet && !saved.has(`objective|${season}|${data.selected_league || "premier-league"}`)) trophyCounts.objective += 1;

          const upcoming = (matchData ?? [])
            .filter(
              (m) =>
                m.status === "scheduled" &&
                (m.home_club === data.selected_club || m.away_club === data.selected_club)
            )
            .sort((a, b) => a.matchday - b.matchday)[0];

          if (upcoming) {
            const home = upcoming.home_club === data.selected_club;
            nextFixture = {
              matchday: upcoming.matchday,
              opponent: home ? upcoming.away_club : upcoming.home_club,
              home,
              kickoff: upcoming.kickoff_at,
            };
          }

          // the League Cup is a match too: when the tie comes before the next league game, the card shows the cup
          try {
          const { data: cupData } = await supabase
            .from("cup_matches")
            .select("home_club, away_club, round_no, kickoff_at")
            .eq("user_id", authData.user.id)
            .eq("status", "scheduled")
            .order("round_no", { ascending: true })
            .limit(40);
          const tie = ((cupData ?? []) as { home_club: string; away_club: string; round_no: number; kickoff_at: string }[]).find(
            (m) => m.home_club === data.selected_club || m.away_club === data.selected_club
          );
          if (tie) {
            const tieWhen = Date.parse(tie.kickoff_at);
            const leagueWhen = nextFixture?.kickoff ? Date.parse(nextFixture.kickoff) : Number.POSITIVE_INFINITY;
            if (!nextFixture || (Number.isFinite(tieWhen) && tieWhen < leagueWhen)) {
              const home = tie.home_club === data.selected_club;
              nextFixture = {
                matchday: 0,
                opponent: home ? tie.away_club : tie.home_club,
                home,
                kickoff: tie.kickoff_at,
                cup: { round: tie.round_no },
              };
            }
          }
          } catch {
            /* no cup row yet: the league card stands */
          }
        } catch {
          clubBalance = null;
        }

        void syncCareers(supabase, authData.user.id, data as never);

        // finishing 1st-4th in Egypt opens a CAF competition in the next season
        let qualified = false;
        if (data.selected_league === "egyptian-premier-league") {
          try {
            const list = await qualifyFromLeague(supabase, authData.user.id, data.selected_club);
            qualified = list.some((x) => x.club_id === data.selected_club);
          } catch {
            /* run supabase/014_continental.sql */
          }
        }
        // finishing 1st-6th in England opens the Champions League or the Europa League in the next season
        let euro = false;
        if (baseLeague(data.selected_league) === "premier-league") {
          try {
            const list = await qualifyFromEngland(supabase, authData.user.id, data.selected_club, data.selected_league);
            euro = list.length > 0;
          } catch {
            /* run supabase/026_europe.sql */
          }
        }
        if (!cancelled) {
          setHasCont(qualified);
          setHasEuro(euro);
          setRoomId((data as { room_id?: string | null }).room_id ?? null);
          setManager(data as Manager);
          setClub(selectedClub);
          setBalance(clubBalance);
          setNextMatch(nextFixture);
          setTable(tableRows);
          setForm(formRows);
          setMatches(seasonMatches);
          setUserId(authData.user.id);
          setSummary(seasonSummary);
          setSeason(currentSeason);
          setSeasonDone(!!seasonSummary?.complete);
          setCounts(trophyCounts);
        }
      } catch (error) {
        console.error("Dashboard loading error:", error);

        if (!cancelled) {
          alert("Could not load your club dashboard.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      alert("Could not sign out. Please try again.");
      return;
    }

    router.replace("/");
  }

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const shownBalance = useCountUp(balance);
  const shownRating = useCountUp(mySquad.length ? teamRating(mySquad) : null, 900);

  useEffect(() => {
    if (!officeOpen || !userId || !club) return;
    setHasThread(loadChat(chatKey(userId, club.id)).length > 0);
  }, [officeOpen, userId, club]);

  if (loading) {
    return (
      <main className="gsm-dashboard-loading">
        <div className="loading-emblem"><GsmMark size={64} /></div>
        <span>Preparing your club...</span>
      </main>
    );
  }

  if (!manager || !club) return null;

  const leagueName =
    leagueNames[baseLeague(manager.selected_league) || ""] || "Competition";

  const myIndex = table.findIndex((row) => row.clubId === club.id);
  const myRow = myIndex >= 0 ? table[myIndex] : null;

  const opp = nextMatch ? clubs[nextMatch.opponent] : undefined;
  const homeClub = nextMatch ? (nextMatch.home ? club : opp) : club;
  const awayClub = nextMatch ? (nextMatch.home ? opp : club) : undefined;
  const strength = mySquad.length ? Math.round(shownRating) : 0;

  const top = table.slice(0, 5);
  const meOutside = myIndex >= 5;
  const timeLeft = kickoffIn(nextMatch?.kickoff ?? null, tick);
  const clockTime = kickoffTime(nextMatch?.kickoff ?? null);
  const clockDay = kickoffDay(nextMatch?.kickoff ?? null);
  const venue = nextMatch ? (nextMatch.home ? club.stadium : opp?.stadium ?? leagueName) : null;
  const best = [...mySquad].sort((a, b) => b.rating - a.rating).slice(0, 3);
  const wins = form.filter((f) => f === "W").length;
  const formWord = !form.length ? "Pre-season" : wins >= 4 ? "On fire" : wins === 3 ? "On form" : wins === 2 ? "Steady" : wins === 1 ? "Wobbling" : "Off colour";

  // what the president can see when the manager talks to him: this save, nothing else
  const president = presidentName(club.id);
  const talkFacts = talkOpen
    ? presidentFacts({
        clubId: club.id,
        clubName: club.name,
        league: leagueName,
        season: season ? seasonLabel(season) : "",
        manager: manager.manager_name,
        position: myIndex >= 0 ? myIndex + 1 : null,
        teams: table.length,
        matches,
        squad: mySquad,
        balance,
        next: nextMatch,
      })
    : null;

  const row = (r: Row, rank: number, mine: boolean) => {
    const [c1, c2] = kitOf(r.clubId);
    return (
      <li
        key={r.clubId}
        className={`dx-trow r${rank <= 5 ? rank : 5}${mine ? " is-me" : ""}`}
      >
        <span className="dx-rail" style={{ background: `linear-gradient(180deg,${c1},${c2})` }} aria-hidden="true" />
        <span className="dx-rk">{rank}</span>
        <span className="dx-cl">
          <span className="dx-lg" style={{ boxShadow: `0 0 0 1.2px ${hexA(c1, 0.62)}, 0 3px 7px rgba(0,0,0,.42)` }}>
            <img src={r.logo} alt="" />
          </span>
          <span className="dx-nm">{r.name}</span>
        </span>
        <span className="dx-pl">{r.played}</span>
        <span className="dx-pt">{r.points}</span>
      </li>
    );
  };

  return (
    <main className="dx">
      <div className="dx-haze" aria-hidden="true" />
      <TrophyCelebration />

      <header className="dx-top">
        <button type="button" className="dx-ico" onClick={() => setMenuOpen(true)} aria-label="Open game menu" aria-expanded={menuOpen} aria-controls="dx-drawer">
          <Icon name="menu" size={22} />
        </button>
        <div className="dx-id">
          <span className="dx-crest"><img src={club.logo} alt="" /></span>
          <div>
            <small>{leagueName}{season ? ` · ${seasonLabel(season)}` : ""}</small>
            <strong>{club.name}</strong>
          </div>
        </div>
        <span className="dx-grow" />
        <button type="button" className="dx-pill dx-money" onClick={() => router.push("/game/finances")} aria-label="Open the finances">
          <Icon name="wallet" size={15} />
          <b>{balance !== null ? formatMoney(shownBalance) : "—"}</b>
        </button>
        {(nextMatch || seasonDone) && (
          <span className="dx-pill dx-md">
            <small>{nextMatch ? (nextMatch.cup ? "League Cup" : "Matchday") : "Season"}</small>
            <b>{nextMatch ? (nextMatch.cup ? CUP_SHORT[nextMatch.cup.round] ?? "Cup" : nextMatch.matchday) : "Done"}</b>
          </span>
        )}
      </header>

      <div className="dx-body">
        <section className="dx-match" aria-label="Next match">
          <div className="dx-match-top">
            <span>{nextMatch?.cup ? "League Cup" : leagueName}{venue ? ` · ${venue}` : ""}</span>
            <em>{nextMatch ? "Next up" : seasonDone ? "Season finished" : "Pre-season"}</em>
          </div>

          <div className={`dx-match-mid${nextMatch ? "" : " is-single"}`}>
            <div className="dx-team">
              <span className="dx-plate"><img src={homeClub?.logo} alt="" /></span>
              <strong>{homeClub?.name ?? club.name}</strong>
            </div>
            <div className="dx-ko">
              <b className={clockTime ? undefined : "is-small"}>{clockTime ?? (seasonDone ? "Done" : "TBC")}</b>
              {timeLeft && <span className="dx-cd"><i aria-hidden="true" />Kick-off in <b>{timeLeft}</b></span>}
              <small>{clockDay ?? (nextMatch ? "Kick-off time to be set" : seasonDone ? "The season is over" : "Waiting for the calendar")}</small>
            </div>
            {nextMatch && (
              <div className="dx-team">
                {awayClub ? <span className="dx-plate"><img src={awayClub.logo} alt="" /></span> : <span className="dx-plate is-blank" />}
                <strong>{awayClub?.name ?? "—"}</strong>
              </div>
            )}
          </div>

          {form.length > 0 && (
            <ul className="dx-form" aria-label={`Last ${form.length} results, newest first`}>
              {form.map((r, i) => <li key={i} className={`is-${r}`}>{r}</li>)}
            </ul>
          )}

          <div className="dx-match-actions">
            {/* with a fixture waiting, this goes straight into the match; with none, the match centre */}
            <button type="button" className="dx-cta" onClick={() => router.push(nextMatch ? (nextMatch.cup ? "/game/cup" : "/game/fixtures?play=1") : "/game/fixtures")}>
              {seasonDone && !nextMatch ? "See the season" : "Play match"}
            </button>
            <div className="dx-sub">
              <button type="button" onClick={() => router.push("/game/tactics")}>Tactics</button>
              <button type="button" onClick={() => router.push("/game/squad")}>Squad</button>
            </div>
          </div>
        </section>

        <aside className="dx-side">
          <button type="button" className="dx-card dx-table" onClick={() => router.push("/game/standings")} aria-label="Open the league table">
            <span className="dx-thead"><span>#</span><span>Club</span><span>P</span><span>Pts</span></span>
            {top.length > 0 ? (
              <ul className="dx-rows">
                {top.map((r, i) => row(r, i + 1, r.clubId === club.id))}
                {meOutside && myRow && <li className="dx-split" aria-hidden="true" />}
                {meOutside && myRow && row(myRow, myIndex + 1, true)}
              </ul>
            ) : (
              <span className="dx-empty">The table appears once your calendar is ready.</span>
            )}
          </button>

          <div className="dx-tiles">
            <button type="button" className="dx-tile" onClick={() => router.push("/game/squad")}>
              <span className="dx-ring" aria-hidden="true"><b>{strength || "—"}</b></span>
              <span className="dx-tile-txt"><small>Squad</small><b>{formWord}</b></span>
            </button>
            <button type="button" className="dx-tile" onClick={() => setOfficeOpen(true)} aria-haspopup="dialog" aria-label={`كلم ${president}، رئيس ${club.name}`}>
              <img className="dx-face" src="/images/president-static.webp" alt="" />
              <span className="dx-tile-txt is-ar"><small>President</small><b>مستنيك في المكتب</b></span>
              <span className="dx-chev" aria-hidden="true">›</span>
            </button>
          </div>
        </aside>

        {(form.length > 0 || best.length > 0) && (
          <section className="dx-strip" aria-label="The run of form and the men carrying the side">
            <div className="dx-sf">
              <small>The run</small>
              {form.length > 0 ? (
                <ul className="dx-sf-row" aria-label={`Last ${form.length} results, newest first`}>
                  {form.map((r, i) => <li key={i} className={`is-${r}`}>{r}</li>)}
                </ul>
              ) : (
                <p className="dx-sf-none">No results yet this season.</p>
              )}
              <b>{formWord}</b>
            </div>
            {best.length > 0 && (
              <div className="dx-sm">
                <small>Key men</small>
                <div className="dx-sm-row">
                  {best.map((p) => (
                    <button key={p.id} type="button" className="dx-pcard" onClick={() => router.push("/game/squad")}>
                      <b>{p.rating}</b>
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {menuOpen && <div className="dx-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <aside id="dx-drawer" className={`dx-drawer ${menuOpen ? "is-open" : ""}`} aria-label="Game menu" aria-hidden={!menuOpen} inert={!menuOpen}>
        <header>
          <h2>Menu</h2>
          <button type="button" ref={closeRef} onClick={() => setMenuOpen(false)} aria-label="Close menu"><Icon name="close" size={22} /></button>
        </header>
        <nav>
          {navigation.map((item) => {
            const open = Boolean(item.href || (item.action === "press" ? nextMatch : item.action));
            return (
              <button
                key={item.label}
                type="button"
                disabled={!open}
                onClick={() => {
                  setMenuOpen(false);
                  if (item.action === "room") setRoomOpen(true);
                  else if (item.action === "press") setPressOpen(true);
                  else if (item.href) router.push(item.href);
                }}
              >
                <Icon name={item.icon} size={26} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/cup"); }}><Icon name="star" size={26} /><span>League Cup</span></button>
          {hasCont && <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/continental"); }}><Icon name="star" size={26} /><span>CAF Cup</span></button>}
          {hasEuro && <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/europe"); }}><Icon name="star" size={26} /><span>Europe</span></button>}
          <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/board"); }}><Icon name="flag" size={26} /><span>Board</span></button>
          <button type="button" onClick={() => { setMenuOpen(false); void handleLogout(); }}><Icon name="logout" size={26} /><span>Sign out</span></button>
        </nav>
      </aside>
    {pressOpen && club && manager && nextMatch && (
        <PressConference
          myClub={club.id}
          oppClub={nextMatch.opponent}
          cup={false}
          home={nextMatch.home}
          seed={`${userId}|${season}|league|${nextMatch.matchday}`}
          label={`Matchday ${nextMatch.matchday}`}
          onDone={async (quotes: Quote[]) => {
            setPressOpen(false);
            if (!quotes.length) return;
            try {
              await supabase.from("press_quotes").upsert(
                {
                  user_id: userId,
                  room_id: roomId,
                  manager_name: (manager as { manager_name?: string }).manager_name ?? null,
                  club_id: club.id,
                  opponent_id: nextMatch.opponent,
                  season,
                  kind: "league",
                  matchday: nextMatch.matchday,
                  quotes,
                },
                { onConflict: "user_id,season,kind,matchday" }
              );
            } catch {
              /* ignore */
            }
          }}
        />
      )}
    {officeOpen && (
        <PresidentOfficeRoom
          president={president}
          club={club.name}
          crest={club.logo}
          status={myIndex >= 0 ? `المركز ${myIndex + 1} · ${myRow?.points ?? 0} نقطة` : "الموسم لسه ما بدأش"}
          returning={hasThread}
          onTalk={() => {
            setOfficeOpen(false);
            setTalkOpen(true);
          }}
          onLeave={() => setOfficeOpen(false)}
        />
      )}
    {talkOpen && talkFacts && (
        <PresidentTalkPanel
          facts={talkFacts}
          userId={userId}
          clubId={club.id}
          onClose={() => {
            setTalkOpen(false);
            setOfficeOpen(true);
          }}
        />
      )}
    {roomOpen && club && manager && (
        <InviteModal
          userId={userId}
          roomId={roomId}
          leagueId={manager.selected_league ?? ""}
          season={season}
          clubId={club.id}
          onClose={() => setRoomOpen(false)}
          onCreated={setRoomId}
        />
      )}
    </main>
  );
}
