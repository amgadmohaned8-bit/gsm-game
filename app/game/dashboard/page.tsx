"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { exactSavedEleven, markDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

import { baseLeague } from "@/lib/football/leagueIds";
import { cupTitle } from "@/lib/football/competitionNames";
import { sharedCompName } from "@/lib/football/cafShared";
import { egyptSuperSetup } from "@/lib/football/continental";
import { allClubs as allLeagueClubs } from "@/lib/football/leagueClubs";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { GAME_NAV } from "@/lib/gameNav";
import { supabase } from "@/lib/supabase";
import { cupKickoff, CUP_AFTER_MATCHDAYS } from "@/lib/football/schedule";
import GsmMark from "@/components/GsmMark";
import TrophyCelebration from "@/components/TrophyCelebration";
import { nowMs } from "@/lib/serverTime";
import Icon from "@/components/Icon";
import { buildFinance } from "@/lib/football/finance";
import { evaluateBoard } from "@/lib/football/board";
import { presidentName } from "@/lib/football/president";
import { calculateStandings, deductionsFor } from "@/lib/football/table";
import { clubMoney, loadRoomPoints } from "@/lib/football/fifa";
import { type Player } from "@/lib/football/squads";
import { teamStrength } from "@/lib/football/strength";
import { loadTransferState } from "@/lib/football/transfers";
import { settleOnServer } from "@/lib/football/serverPlay";
import { currentMatchday, useTransfers } from "@/lib/football/useTransfers";
import { InviteModal } from "@/components/RoomModals";
import { pendingCode } from "@/lib/football/rooms";
import PressConference from "@/components/PressConference";
import PresidentOffice from "@/components/president-chat/PresidentOffice";
import { presidentFacts, type PresMatch } from "@/lib/football/presidentTalk";
import type { Quote } from "@/lib/football/press";
import { syncCareers } from "@/lib/football/careers";
import { boardStart } from "@/lib/football/careers";
import { isCafCup } from "@/lib/football/africa";
import { qualifyFromLeague } from "@/lib/football/continental";
import { qualifyFromEurope, isEuroComp } from "@/lib/football/europe";

/** the pill on the next-match card is small: the cup rounds get a short name */
const CUP_SHORT: Record<number, string> = { 0: "Qualifying", 1: "R16", 2: "QF", 3: "SF", 4: "Final" };

type TrophyCounts = { league: number; league_cup: number; objective: number };
import { summarizeSeason, recordSeasonTrophies, type SeasonSummary } from "@/lib/football/achievements";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import DashboardView from "./DashboardView";

/* Squad, tactics and the market all wait on the same club context. The dashboard has already read
   most of that by the time it draws, so the club is read once more in the background while he is
   looking at it: the first tap on any of those screens then finds the answer waiting instead of
   paying for the whole chain again. Nothing is drawn from it here. */
function ClubContextWarm() {
  useTransfers();
  return null;
}

/* Started only once the dashboard has drawn, and only when the browser is idle, so it never
   competes with the screen he is actually looking at. */
function WarmClubContext() {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const idle = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) {
      const id = idle(() => setGo(true), { timeout: 2_500 });
      return () => (globalThis as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const timer = globalThis.setTimeout(() => setGo(true), 1_500);
    return () => globalThis.clearTimeout(timer);
  }, []);
  return go ? <ClubContextWarm /> : null;
}
import "./dashboard.css";
import "./dashboard-zed.css";
import { getContractRow } from "@/lib/football/contractCache";
import { seasonMatchRows } from "@/lib/football/matchCache";

type Manager = {
  manager_name: string;
  avatar: string | null;
  experience: string;
  selected_club: string | null;
  selected_league: string | null;
  room_id?: string | null;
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
  /* true the moment the club and its fixture are known, which is before the money, the table
     deductions and the trophy shelf have come back: the screen draws then and fills in after */
  const [shellReady, setShellReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [manager, setManager] = useState<Manager | null>(null);
  const [club, setClub] = useState<Club | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [mySquad, setMySquad] = useState<Player[]>([]);
  const [roomOpen, setRoomOpen] = useState(false);
  const [pressOpen, setPressOpen] = useState(false);
  /** the president's card walks him into the office, and the man in the office opens the talk */
  const [talkOpen, setTalkOpen] = useState(false);
  const [matches, setMatches] = useState<PresMatch[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasCont, setHasCont] = useState(false);
  const [hasEuro, setHasEuro] = useState(false);
  /** the shared game menu sends "?open=press" or "?open=room" to the hub */
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    try {
      const w = new URLSearchParams(window.location.search).get("open");
      if (w === "press" || w === "room" || w === "president") setWanted(w);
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
  const [nextMatch, setNextMatch] = useState<{ id: string; matchday: number; opponent: string; home: boolean; kickoff: string | null; cup?: { round: number }; cont?: { comp: string; round: number } } | null>(null);
  const [hasSuper, setHasSuper] = useState(false);

  useEffect(() => {
    if (!wanted || !club || !manager) return;
    if (wanted === "president") setTalkOpen(true);
    else if (wanted === "room") setRoomOpen(true);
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

        const { data, error } = await getContractRow(supabase, authData.user.id);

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

        // settling sales is the server's job and it does not need anything this page is
        // about to read, so it starts here and is collected later instead of blocking the load
        const settlePromise = settleOnServer(supabase);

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
        let nextFixture: { id: string; matchday: number; opponent: string; home: boolean; kickoff: string | null; cup?: { round: number }; cont?: { comp: string; round: number } } | null = null;
        try {
          const [season, boardFrom] = await Promise.all([
            activeSeason(supabase, authData.user.id, data.selected_league || "premier-league"),
            boardStart(supabase, authData.user.id, (data as { club_appointed_at?: string | null }).club_appointed_at, data.room_id ?? null),
          ]);
          currentSeason = season;
          // the trophy shelf and the cup read tables the transfer branch never touches:
          // they leave with it, so the page does not wait for them after the money
          const shelfPromise = Promise.all([
            supabase.from("trophies").select("kind, season, league_id").eq("user_id", authData.user.id),
            supabase
              .from("cup_matches")
              .select("id, home_club, away_club, round_no, kickoff_at")
              .eq("user_id", authData.user.id)
              .eq("status", "scheduled")
              // this career's own cup: without the season and the league an old season's tie could be read as the next match
              .eq("season", season)
              .eq("league_id", data.selected_league || "premier-league")
              .order("round_no", { ascending: true })
              .limit(40),
          ]);
          const { data: matchData } = await seasonMatchRows(
            supabase,
            authData.user.id,
            data.selected_league || "premier-league",
            season,
            /* the dashboard shows the table, the form and one fixture: it never reads a single
               match event, and asking for them was reading ~13KB x 380 with the rows */
            { events: false }
          );

          seasonMatches = (matchData ?? []) as PresMatch[];

          // the board has the last word: a sacked manager goes to the offers
          if (evaluateBoard((matchData ?? []) as never[], data.selected_club, boardFrom).sacked) {
            router.replace("/game/sacked");
            return;
          }

          /* Draw now, fill later. Everything below this line - the transfer branch, the club's
             money, the room's points, the trophy shelf, the cup tie, the continental place - is
             the tail of the load, and the screen does not need any of it to be a correct screen:
             the fixture, the two crests and the countdown are the page. It used to wait for the
             whole chain before painting anything, which is what he saw as the game hanging. */
          const firstUp = (matchData ?? [])
            .filter((m) => m.status === "scheduled" && (m.home_club === data.selected_club || m.away_club === data.selected_club))
            .sort((a, b) => a.matchday - b.matchday)[0];
          if (!cancelled) {
            setManager(data as Manager);
            setClub(selectedClub);
            setUserId(authData.user.id);
            setRoomId((data as { room_id?: string | null }).room_id ?? null);
            setSeason(currentSeason);
            setMatches(seasonMatches);
            if (firstUp) {
              const atHome = firstUp.home_club === data.selected_club;
              setNextMatch({
                id: firstUp.id,
                matchday: firstUp.matchday,
                opponent: atHome ? firstUp.away_club : firstUp.home_club,
                home: atHome,
                kickoff: firstUp.kickoff_at,
              });
            }
            setShellReady(true);
          }

          // the transfer state and the room points do not need each other, and neither
          // needs the board check: one round of requests instead of three in a row
          const transferBranch = (async () => {
            // the server settles any sale that is due; the page then only reads the result.
            // the settle was started before the season was read, so its wait is already over
            const served = await settlePromise;
            return loadTransferState(supabase, authData.user.id, data.selected_club, season, currentMatchday(matchData ?? [], data.selected_club), data.selected_league, true, !served, data.room_id ?? null);
          })();
          const [ts, roomPoints] = await Promise.all([
            transferBranch,
            data.room_id ? loadRoomPoints(supabase, data.room_id, season) : Promise.resolve({}),
          ]);
          // the president's money and the prizes banked in earlier seasons belong in this number too:
          // they used to reach the finances page alone, so an award showed up on one screen and nowhere else
          clubBalance = (
            await clubMoney(supabase, {
              userId: authData.user.id,
              clubId: data.selected_club,
              roomId: data.room_id ?? null,
              season,
              matches: (matchData ?? []) as never,
              transfersNet: ts.net * 1_000_000,
            })
          ).balance;
          setMySquad(ts.squads[data.selected_club] ?? []);
          const deductions = deductionsFor(roomPoints, data.selected_club, ts.bank.deduction);
          tableRows = calculateStandings((matchData ?? []) as never[], undefined, deductions) as Row[];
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

          // the tail of the load: the trophy shelf, the cup, the continental tie and the
          // qualification checks read different tables, so they go out together
          const [wonRes, cupData] = await shelfPromise;
          const won = wonRes.data;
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
              id: upcoming.id,
              matchday: upcoming.matchday,
              opponent: home ? upcoming.away_club : upcoming.home_club,
              home,
              kickoff: upcoming.kickoff_at,
            };
          }

          // the League Cup is a match too: when the tie comes before the next league game, the card shows the cup
          try {
          const tie = ((cupData?.data ?? []) as { id: string; home_club: string; away_club: string; round_no: number; kickoff_at: string }[]).find(
            (m) => m.home_club === data.selected_club || m.away_club === data.selected_club
          );
          if (tie) {
            // the cup keeps the league's hour, and the stored row can lag behind a corrected
            // calendar, so the card takes the hour the engine computes for that round
            const firstKick = (matchData ?? []).find((m) => m.matchday === 1)?.kickoff_at;
            const tieKick = firstKick ? cupKickoff(new Date(firstKick), tie.round_no, season, data.selected_league || "premier-league").toISOString() : tie.kickoff_at;
            const tieWhen = Date.parse(tieKick);
            const leagueWhen = nextFixture?.kickoff ? Date.parse(nextFixture.kickoff) : Number.POSITIVE_INFINITY;
            if (!nextFixture || (Number.isFinite(tieWhen) && tieWhen < leagueWhen)) {
              const home = tie.home_club === data.selected_club;
              nextFixture = {
                id: tie.id,
                matchday: 0,
                opponent: home ? tie.away_club : tie.home_club,
                home,
                kickoff: tieKick,
                cup: { round: tie.round_no },
              };
            }
          }
          } catch {
            /* no cup row yet: the league card stands */
          }

          // a continental tie is a match too, the Super Cup included: the card shows
          // whichever of the league, the cup and the continental cups comes first
          try {
            const { data: contData } = await supabase
              .from("continental_matches")
              .select("id, comp_id, round_no, home_club, away_club, kickoff_at")
              .eq("user_id", authData.user.id)
              .eq("status", "scheduled")
              .order("kickoff_at", { ascending: true })
              .limit(60);
            const rows = ((contData ?? []) as { id: string; comp_id: string; round_no: number; home_club: string; away_club: string; kickoff_at: string | null }[])
              .filter((m) => !!m.kickoff_at);
            const tie = rows.find((m) => m.home_club === data.selected_club || m.away_club === data.selected_club);
            if (tie?.kickoff_at) {
              const tieWhen = Date.parse(tie.kickoff_at);
              const nextWhen = nextFixture?.kickoff ? Date.parse(nextFixture.kickoff) : Number.POSITIVE_INFINITY;
              if (!nextFixture || (Number.isFinite(tieWhen) && tieWhen < nextWhen)) {
                const home = tie.home_club === data.selected_club;
                nextFixture = {
                  id: tie.id,
                  matchday: 0,
                  opponent: home ? tie.away_club : tie.home_club,
                  kickoff: tie.kickoff_at,
                  home,
                  cont: { comp: tie.comp_id, round: tie.round_no },
                };
              }
            }
          } catch {
            /* no continental row yet */
          }

          // The Egyptian Super Cup enters the menu once the league season is played out.
          // In a room the competition belongs to the room, so the entry opens the room's own
          // cup; a manager with no room opens his own. Either way there is one Super Cup.
          if (data.selected_league === "egyptian-premier-league") {
            try {
              const roomId = (data as { room_id?: string | null }).room_id ?? null;
              if (roomId) {
                const { data: roomCup } = await supabase
                  .from("caf_competitions")
                  .select("comp_id")
                  .eq("room_id", roomId)
                  .eq("comp_id", "egypt-super-cup")
                  .eq("season", season)
                  .maybeSingle();
                setHasSuper(!!roomCup);
              } else {
                const cup = await egyptSuperSetup(supabase, authData.user.id, data.selected_club, null);
                setHasSuper(!!cup);
              }
            } catch {
              /* no Super Cup yet */
            }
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
        // a league's own route: England 1st-4th to the Champions League and 5th-6th to the Europa,
        // Germany 1st-4th and 5th, each into its own competition instance
        let euro = false;
        if (["premier-league", "bundesliga"].includes(baseLeague(data.selected_league) ?? "")) {
          try {
            const list = await qualifyFromEurope(supabase, authData.user.id, data.selected_club, data.selected_league);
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
          setLoadError(true);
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
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      alert("Could not sign out. Please try again.");
      return;
    }

    router.replace("/");
  }

  /* The countdown is the only thing on this screen that changes on its own, so it is the only
     thing that should re-render: the timer stores the text it shows and React skips the render
     when the text is the same, which is every tick except the one that changes it. */
  const [countdown, setCountdown] = useState<string | null>(null);
  const kickoffIso = nextMatch?.kickoff ?? null;
  useEffect(() => {
    if (!kickoffIso) { setCountdown(null); return; }
    const update = () => setCountdown((prev) => {
      const next = kickoffIn(kickoffIso, 0);
      return next === prev ? prev : next;
    });
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [kickoffIso]);
  /* the one team strength every screen shows: the rating of the eleven he fields, read from the
     same place the lineups page, the friendlies board and the tactics board read it */
  const shownRating = useCountUp(mySquad.length && club ? teamStrength(userId, club.id, mySquad) : null, 900);

  const kickoffPath = nextMatch?.cup ? "/game/cup" : nextMatch?.cont ? (nextMatch.cont.comp==="egypt-super-cup"?"/game/super-cup":"/game/continental") : "/game/fixtures";
  const dashboardFixture = nextMatch && club ? entranceFixture(nextMatch.cup?"cup":nextMatch.cont?"continental":"league",{id:nextMatch.id,home_club:nextMatch.home?club.id:nextMatch.opponent,away_club:nextMatch.home?nextMatch.opponent:club.id},club.id,nextMatch.cup?`${cupTitle(manager?.selected_league)} · Round ${nextMatch.cup.round+1}`:nextMatch.cont?sharedCompName(nextMatch.cont.comp):`Matchday ${nextMatch.matchday}`):null;
  const canPlay=!!(nextMatch?.id && (nextMatch.kickoff ? Date.parse(nextMatch.kickoff)<=nowMs() : !nextMatch.cup&&!nextMatch.cont));
  const kickoff=useStadiumKickoff(dashboardFixture,!!(canPlay&&!loading));
  function requestDashboardMatch() {
    if(!canPlay || !nextMatch || !club) {router.push(kickoffPath);return;}
    const day={key:roomId??userId,season,matchday:nextMatch.cup?CUP_AFTER_MATCHDAYS[nextMatch.cup.round]??1:nextMatch.matchday||1};
    if(!exactSavedEleven(userId,club.id,mySquad,nextMatch.cont?undefined:day)){
      router.push(nextMatch.cont?"/game/squad":`${kickoffPath}?play=1`);return;
    }
    kickoff(()=>{markDashboardKickoff(kickoffPath,nextMatch.id,userId);router.push(kickoffPath);});
  }

  if (loading && !shellReady) {
    return (
      <main className="gsm-dashboard-loading">
        <div className="loading-emblem"><GsmMark size={64} /></div>
        <span>Preparing your club...</span>
      </main>
    );
  }

  if (loadError && !manager) {
    return (
      <main className="gsm-dashboard-loading">
        <div className="loading-emblem"><GsmMark size={64} /></div>
        <span>The club could not be loaded.</span>
        <button type="button" className="dx-retry" onClick={() => window.location.reload()}>
          Try again
        </button>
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
  const timeLeft = countdown;
  const clockTime = kickoffTime(nextMatch?.kickoff ?? null);
  const clockDay = kickoffDay(nextMatch?.kickoff ?? null);
  const venue = nextMatch ? (nextMatch.home ? club.stadium : opp?.stadium ?? leagueName) : null;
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

  // what the office itself says about the club: where he stands in the table above
  const roomStatus = myIndex >= 0
    ? `المركز ${myIndex + 1} · ${myRow?.points ?? 0} نقطة`
    : seasonDone
      ? "الموسم خلص"
      : "بداية الموسم";

  return (
    <main className="dx mn">
      <TrophyCelebration />
      <WarmClubContext />

      <DashboardView
        clubName={club.name}
        clubLogo={club.logo}
        leagueName={leagueName}
        season={season ? seasonLabel(season) : ""}
        pillLabel={nextMatch ? (nextMatch.cup ? cupTitle(manager.selected_league) : nextMatch.cont ? sharedCompName(nextMatch.cont.comp) : "Matchday") : seasonDone ? "Season" : "Matchday"}
        pillValue={nextMatch ? (nextMatch.cup ? CUP_SHORT[nextMatch.cup.round] ?? "Cup" : nextMatch.cont ? (nextMatch.cont.comp === "egypt-super-cup" ? "Super" : String(nextMatch.cont.round)) : String(nextMatch.matchday)) : seasonDone ? "Done" : "—"}
        myClubId={club.id}
        match={{
          comp: nextMatch?.cup ? cupTitle(manager.selected_league) : nextMatch?.cont ? sharedCompName(nextMatch.cont.comp) : leagueName,
          venue,
          home: { id: homeClub?.id ?? club.id, name: homeClub?.name ?? club.name, logo: homeClub?.logo },
          away: nextMatch ? { id: awayClub?.id, name: awayClub?.name ?? "—", logo: awayClub?.logo } : null,
          time: clockTime,
          day: clockDay,
          countdown: timeLeft,
          live: Boolean(nextMatch),
        }}
        rows={top}
        me={myRow}
        meOutside={meOutside}
        myRank={myIndex >= 0 ? myIndex + 1 : null}
        squadRating={strength}
        balance={balance}
        formWord={formWord}
        form={form}
        president={president}
        nextOpponent={nextMatch ? opp?.name ?? null : null}
        menuOpen={menuOpen}
        onMenu={() => setMenuOpen(true)}
        onBack={() => {
          if (window.history.length > 1) router.back();
          else router.push("/game/myteams");
        }}
        /* the button used to read PLAY MATCH for a league fixture that has not kicked off either:
           tapping it only sent him to the fixtures page. It is locked whenever the match cannot start. */
        /* locked until the tail of the load is in: the eleven and the money are not known yet,
           and a Play that cannot start the match is the thing this button was fixed to stop */
        playLocked={!!nextMatch && (!canPlay || loading)}
        onPlay={requestDashboardMatch}
        onTactics={() => router.push("/game/tactics")}
        onSquad={() => router.push("/game/squad")}
        onLeague={() => router.push("/game/standings")}
        onClub={(id) => router.push(`/game/club/${id}`)}
        onPresident={() => setTalkOpen(true)}
      />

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
          <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/cup"); }}><Icon name="star" size={26} /><span>{cupTitle(manager.selected_league)}</span></button>
          {hasSuper && <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/super-cup"); }}><Icon name="star" size={26} /><span>Super Cup</span></button>}
          {hasCont && <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/continental"); }}><Icon name="star" size={26} /><span>CAF Cup</span></button>}
          {hasEuro && <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/europe"); }}><Icon name="star" size={26} /><span>Europe</span></button>}
          <button type="button" onClick={() => { setMenuOpen(false); router.push("/game/board"); }}><Icon name="flag" size={26} /><span>Board</span></button>
          <button type="button" onClick={() => { setMenuOpen(false); void handleLogout(); }}><Icon name="logout" size={26} /><span>Sign out</span></button>
        </nav>
      </aside>
    {/* the heading names the competition the press is about: a cup or continental tie is not a
        league matchday, and the league number it used to carry was a zero for those */}
    {pressOpen && club && manager && nextMatch && (
        <PressConference
          myClub={club.id}
          oppClub={nextMatch.opponent}
          cup={!!nextMatch.cup}
          home={nextMatch.home}
          seed={`${userId}|${season}|${nextMatch.cup ? "cup" : "league"}|${nextMatch.matchday}`}
          label={nextMatch.cup ? `${cupTitle(manager.selected_league)} · Round ${nextMatch.cup.round + 1}` : nextMatch.cont ? sharedCompName(nextMatch.cont.comp) : `Matchday ${nextMatch.matchday}`}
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
                  /* a cup conference is not a league round: writing it as "league" put it on the
                     league matchday's post and overwrote whatever he had said about that round */
                  kind: nextMatch.cup ? "cup" : "league",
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
    {talkOpen && talkFacts && (
        <PresidentOffice
          facts={talkFacts}
          userId={userId}
          clubId={club.id}
          president={president}
          club={club.name}
          crest={club.logo}
          status={roomStatus}
          onLeave={() => setTalkOpen(false)}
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
