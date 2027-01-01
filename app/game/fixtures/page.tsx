"use client";

import { readResults } from "@/lib/football/results";
import { nextScheduledRow } from "@/lib/football/matchCache";
import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { useKickoffRoster, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { markRoundSeen } from "@/lib/football/replaySeen";
import { entranceFixture } from "@/lib/stadiumEntrance";

import { CONT_KICKOFF_CLOCK, continentalUnlock } from "@/lib/football/leagueGate";
import { alertState, askAlerts } from "@/lib/notify";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { boardStart } from "@/lib/football/careers";
import { loadDeductions } from "@/lib/football/bank";
import { getContractRow } from "@/lib/football/contractCache";
import { loadRoomPoints } from "@/lib/football/fifa";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { myRoom, nextSeasonPlanFor, seasonRows } from "@/lib/football/rooms";
import { sendFriendNotice } from "@/lib/football/friendlies";
import { currentLineup, loadSim, withTimeout, type SimContext } from "@/lib/football/strength";
import { playOnServer, playRoundOnServer, halftimeOnServer, ownPrefs, seasonTurnOnServer } from "@/lib/football/serverPlay";
import { activeSeason, nextSeason, seasonLabel } from "@/lib/football/season";
import { isCafCup } from "@/lib/football/africa";
import { cupTitle } from "@/lib/football/competitionNames";
import { cupForPosition, cafCup, fetchCont, fetchContSetup, roundLabel as contRoundLabel } from "@/lib/football/continental";
import { fetchCup, playCupRound, settleCup, recordCupWin, cupStatus, CUP_ROUNDS, type CupMatch, type PlayedCupRound } from "@/lib/football/cup";
import { euroRoundLabel, fetchEuro, fetchEuroSetups } from "@/lib/football/europe";
import { recordSeasonTrophies, summarizeSeason } from "@/lib/football/achievements";
import { evaluateBoard, type BoardMatch } from "@/lib/football/board";
import { calculateStandings, deductionsFor } from "@/lib/football/table";
import { nextSeasonPlan } from "@/lib/football/divisions";
import {
  firstKickoff,
  matchdayKickoff,
  formatKickoff,
  seasonKickoffHour,
  kickoffClockText,
  formatKickoffDay,
  KICKOFF_TIME_ZONE,
  splitDuration,
  CUP_AFTER_MATCHDAYS,
  cupKickoff,
} from "@/lib/football/schedule";
import {
  canKickOff,
  playMatchday,
  type PlayedMatchday,
  type StoredMatch,
} from "@/lib/football/matchday";
import GameHud from "@/components/GameHud";
import FixturesLoading from "./FixturesLoading";
import Icon from "@/components/Icon";
import TeamSheet from "@/components/TeamSheet";
import { saveLineup } from "@/lib/football/fitness";
import { teamRating } from "@/lib/football/squads";
import { squadOf, type Player } from "@/lib/football/squads";
import MatchStats from "@/components/MatchStats";
import MatchOverlay from "@/components/MatchOverlay";
import "./fixtures.css";


import { nowMs } from "@/lib/serverTime";
import "@/app/game/scale.css";
type ManagerData = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null; club_appointed_at?: string | null };
type Tab = "upcoming" | "results" | "all" | "round";
/** a match of mine in a cup, shown in the calendar next to the league matches */
type CupRow = { id: string; code: string; label: string; href: string; round?: number; gate?: number; season?: string; home_club: string; away_club: string; home_score: number | null; away_score: number | null; pens_home: number | null; pens_away: number | null; status: "scheduled" | "completed"; at: number | null };

function clubOf(id: string) {
  return clubs.find((club) => club.id === id);
}

function outcome(match: StoredMatch, myClub: string) {
  if (match.status !== "completed") return null;
  const home = match.home_club === myClub;
  const gf = (home ? match.home_score : match.away_score) ?? 0;
  const ga = (home ? match.away_score : match.home_score) ?? 0;
  return gf > ga ? "win" : gf < ga ? "loss" : "draw";
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function FixturesPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [matches, setMatches] = useState<StoredMatch[]>([]);
  const [cut, setCut] = useState(0);
  const [season, setSeason] = useState("");
  const [cupRows, setCupRows] = useState<CupRow[]>([]);
  const [seasonPlayed, setSeasonPlayed] = useState<Record<string, number>>({});
  const [roomPts, setRoomPts] = useState<Record<string, number>>({});
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0); // set after mount: nowMs() during the first render breaks static prerendering
  const [tab, setTab] = useState<Tab>("upcoming");
  const [statsOf, setStatsOf] = useState<StoredMatch | null>(null);
  const [pickedRound, setPickedRound] = useState(0); // 0 = the latest round that was played
  const [saving, setSaving] = useState(false);
  const liveSquad = useRef<Player[]>([]);
  /** the rating of the eleven he fields, so the studio says the number his Lineups page says */
  const [myRating, setMyRating] = useState(0);
  const [playing, setPlaying] = useState<PlayedMatchday | null>(null);
  const [cupPlaying, setCupPlaying] = useState<PlayedCupRound | null>(null);
  const [cupBusy, setCupBusy] = useState(false);
  const [cupSheet, setCupSheet] = useState<{ squad: import("@/lib/football/squads").Player[]; fitness: Record<string, number>; tie: CupMatch } | null>(null);
  const [cupError, setCupError] = useState("");
  const [cupReload, setCupReload] = useState(0);
  const [permission, setPermission] = useState<string>("default");
  const [sheet, setSheet] = useState<{ squad: import("@/lib/football/squads").Player[]; fitness: Record<string, number> } | null>(null);

  const fetchMatches = useCallback(
    async (uid: string, league: string, seasonName: string): Promise<StoredMatch[]> => {
      // one accessor for results, so the fixtures list shows the room's score like every other screen
      // (this screen also opens a played match's detail, so it asks for the events with the row)
      const { data, error: fetchError } = await readResults(supabase, { userId: uid, leagueId: league, season: seasonName, events: true });

      if (fetchError) throw fetchError;
      return (data ?? []) as StoredMatch[];
    },
    []
  );

  /* The matchday is played by an edge function, and the first call of the day pays its cold start.
     One question that costs nothing, asked while the screen is still opening, leaves the function
     warm - so the tap that starts the round does not wait for it to boot. */
  useEffect(() => {
    void supabase.functions.invoke("play-matchday-v2", { body: { ping: true } }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/");
          return;
        }

        /* the shell has already asked for this row on this screen, so the shared copy answers
           without another round trip; it carries every column the fixtures page reads */
        const { data: contract, error: contractError } = await getContractRow(supabase, user.id);

        if (contractError) throw contractError;

        if (!contract?.selected_club || !contract?.selected_league) {
          router.replace("/game/leagues");
          return;
        }

        // a career inside one of the CAF cups keeps all its matches on the cup page
        if (isCafCup(contract.selected_league)) {
          router.replace("/game/continental");
          return;
        }

        const current = await activeSeason(supabase, user.id, contract.selected_league);
        /* the fixtures, the point deductions and the room's points are three separate reads and
           none of them needs another's answer: one wave instead of three waits in a row */
        const [rowsNow, cutNow, roomPtsNow] = await Promise.all([
          fetchMatches(user.id, contract.selected_league, current),
          loadDeductions(supabase, user.id, contract.selected_league, current, false),
          contract.room_id ? loadRoomPoints(supabase, contract.room_id, current) : Promise.resolve({}),
        ]);
        let rows = rowsNow;
        setCut(cutNow);
        setRoomPts(roomPtsNow);

        // first visit: build the whole season with its dates
        if (rows.length === 0) {
          const season = await seasonRows(
            supabase,
            user.id,
            contract.selected_league,
            current,
            contract.room_id
          );

          for (let i = 0; i < season.length; i += 190) {
            const { error: insertError } = await supabase
              .from("league_matches")
              .insert(season.slice(i, i + 190));
            if (insertError) throw insertError;
          }

          rows = await fetchMatches(user.id, contract.selected_league, current);
        }

        // an older season has no dates yet: give each undated matchday the current default kickoff
        const undated = [
          ...new Set(
            rows.filter((r) => r.status === "scheduled" && !r.kickoff_at).map((r) => r.matchday)
          ),
        ].sort((a, b) => a - b);

        if (undated.length > 0) {
          const first = firstKickoff();
          const pending = [
            ...new Set(rows.filter((r) => r.status === "scheduled").map((r) => r.matchday)),
          ].sort((a, b) => a - b);

          await Promise.all(
            undated.map((day) =>
              supabase
                .from("league_matches")
                .update({ kickoff_at: matchdayKickoff(first, pending.indexOf(day) + 1).toISOString() })
                .eq("user_id", user.id)
                .eq("league_id", contract.selected_league)
                .eq("season", current)
                .eq("matchday", day)
                .is("kickoff_at", null)
            )
          );

          rows = await fetchMatches(user.id, contract.selected_league, current);
        }

        if (!cancelled) {
          setSeason(current);
          setUserId(user.id);
          setManager(contract as ManagerData);
          setMatches(rows);
        }
      } catch (err) {
        console.error("Fixtures loading error:", err);
        if (!cancelled) setError("Could not load the match centre. Refresh the page.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [router, fetchMatches]);

  // the clock behind the countdown
  // paused while a match is on screen, so the broadcast is never re-rendered every second
  const watching = !!playing;
  useEffect(() => {
    if (watching) return;
    setNow(nowMs());
    const timer = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(timer);
  }, [watching]);

  useEffect(() => {
    void alertState().then((a) => setPermission(a === "none" ? "unsupported" : a));
  }, []);

  const myClub = manager?.selected_club ?? "";

  /* The round this manager still owes, read from his own rows in league_matches, not from the merged
     ones. readResults lays the room's shared score over his row and calls the round completed
     (lib/football/results.ts), so this screen used to offer him the round after it; the server reads
     his own row, still scheduled, and refused the round it was offered ("Play the earlier matchday
     first."). nextScheduledRow now reads league_matches straight,
     for the same reason. The room's score still counts in the list, the table and the stats: only
     the match this screen starts comes from his own row. */
  const [ownNext, setOwnNext] = useState<StoredMatch | null>(null);
  const loadOwnNext = useCallback(async () => {
    if (!userId || !manager?.selected_league || !season || !myClub) return;
    const { data } = await nextScheduledRow(supabase, userId, manager.selected_league, season, myClub);
    setOwnNext(((data ?? [])[0] as StoredMatch | undefined) ?? null);
  }, [userId, manager?.selected_league, season, myClub]);
  useEffect(() => { void loadOwnNext(); }, [loadOwnNext, matches]);

  // my cup matches (league cup, CAF cups, Europe) join the calendar
  useEffect(() => {
    if (!userId || !manager || !season) return;
    let off = false;
    (async () => {
      const out: CupRow[] = [];
      const mineIn = (h: string, a: string) => h === manager.selected_club || a === manager.selected_club;
      /* the three cup calendars are separate competitions: the league cup, the two CAF cups and
         the European ones were read one after another, four or five waits in a row on a screen
         that has already drawn. They go out together now, and the ties of the CAF and European
         cups are read together too. */
      const cupRows: CupRow[] = [];
      const cafRows: CupRow[] = [];
      const euroRows: CupRow[] = [];
      const cupJob = (async () => {
      try {
        for (const c of await fetchCup(supabase, userId, season, manager.selected_league)) {
          if (mineIn(c.home_club, c.away_club)) cupRows.push({ id: `cup-${c.id}`, code: "CUP", label: cupTitle(manager.selected_league), href: "/game/cup", home_club: c.home_club, away_club: c.away_club, home_score: c.home_score, away_score: c.away_score, pens_home: c.pens_home, pens_away: c.pens_away, status: c.status, at: c.kickoff_at ? new Date(c.kickoff_at).getTime() : null, round: c.round_no });
        }
      } catch { /* no league cup yet */ }
      })();
      const cafJob = (async () => {
      try {
        const comps = ["caf-champions-league", "caf-confederation-cup"];
        const setups = await Promise.all(comps.map((comp) => fetchContSetup(supabase, userId, comp).catch(() => null)));
        const ties = await Promise.all(setups.map((setup, i) => (setup ? fetchCont(supabase, userId, comps[i], setup.season).catch(() => []) : Promise.resolve([]))));
        for (let i = 0; i < comps.length; i++) {
          const comp = comps[i];
          const setup = setups[i];
          if (!setup) continue;
          for (const c of ties[i]) {
            if (mineIn(c.home_club, c.away_club)) cafRows.push({ id: `cont-${c.id}`, code: "CAF", label: `${cafCup(comp)?.name ?? "CAF"} · ${contRoundLabel(c.round_no)} · ${CONT_KICKOFF_CLOCK}, after league match ${continentalUnlock(c.round_no)}`, href: "/game/continental", home_club: c.home_club, away_club: c.away_club, home_score: c.home_score, away_score: c.away_score, pens_home: c.pens_home, pens_away: c.pens_away, status: c.status, round: c.round_no, season: setup.season, gate: setup.source === "standalone" ? 0 : continentalUnlock(c.round_no), at: c.kickoff_at ? new Date(c.kickoff_at).getTime() : c.played_at ? new Date(c.played_at).getTime() : null });
          }
        }
      } catch { /* no CAF cup */ }
      })();
      const euroJob = (async () => {
      try {
        const setups = await fetchEuroSetups(supabase, userId).catch(() => []);
        const ties = await Promise.all(setups.map((setup) => fetchEuro(supabase, userId, setup.comp_id, setup.season).catch(() => [])));
        for (let i = 0; i < setups.length; i++) {
          const setup = setups[i];
          for (const c of ties[i]) {
            if (mineIn(c.home_club, c.away_club)) euroRows.push({ id: `euro-${c.id}`, code: setup.comp_id.toUpperCase(), label: `${setup.comp_id === "ucl" ? "Champions League" : "Europa League"} · ${euroRoundLabel(c.round_no)} · ${CONT_KICKOFF_CLOCK}, after league match ${continentalUnlock(c.round_no)}`, href: "/game/europe", home_club: c.home_club, away_club: c.away_club, home_score: c.home_score, away_score: c.away_score, pens_home: c.pens_home, pens_away: c.pens_away, status: c.status, round: c.round_no, season: setup.season, gate: setup.source === "standalone" ? 0 : continentalUnlock(c.round_no), at: c.kickoff_at ? new Date(c.kickoff_at).getTime() : c.played_at ? new Date(c.played_at).getTime() : null });
          }
        }
      } catch { /* no European cup */ }
      })();
      await Promise.all([cupJob, cafJob, euroJob]);
      out.push(...cupRows, ...cafRows, ...euroRows);
      // a continental campaign belongs to the season it was drawn in: the gate
      // reads that season's league, not whichever season the player is in now
      const seasons = [...new Set(out.map((r) => r.season).filter(Boolean))] as string[];
      if (seasons.length && manager?.selected_league) {
        try {
          const { data } = await supabase
            .from("league_matches")
            .select("season, home_club, away_club, status")
            .eq("user_id", userId)
            .eq("league_id", manager.selected_league)
            .eq("status", "completed")
            .in("season", seasons);
          const bySeason: Record<string, number> = {};
          for (const m of (data ?? []) as { season: string; home_club: string; away_club: string }[]) {
            if (m.home_club !== manager.selected_club && m.away_club !== manager.selected_club) continue;
            bySeason[m.season] = (bySeason[m.season] ?? 0) + 1;
          }
          if (!off) setSeasonPlayed(bySeason);
        } catch { /* the gate falls back to this season's count */ }
      }
      if (!off) setCupRows(out);
    })();
    return () => { off = true; };
  }, [userId, manager, season, matches, cupReload]);

  const mine = useMemo(
    () =>
      matches
        // this season and this league only: the same rows the dashboard reads, so the two screens cannot
        // name a different "next match" even if the fetch above ever widens
        .filter((m) => m.season === season && m.league_id === manager?.selected_league && (m.home_club === myClub || m.away_club === myClub))
        .sort((a, b) => a.matchday - b.matchday),
    [matches, myClub, season, manager?.selected_league]
  );

  /** the hour this season kicks off: its own matchday 1, not a constant, not a stored minute */
  const seasonHour = seasonKickoffHour(matches.find((m) => m.matchday === 1)?.kickoff_at ?? matches[0]?.kickoff_at);
  // his own unplayed round first: the merged rows can call a round played that he still owes
  const next = ownNext ?? mine.find((m) => m.status === "scheduled");
  const ready = !!next && canKickOff(next, now);
  const remaining =
    next?.kickoff_at ? new Date(next.kickoff_at).getTime() - now : 0;
  const t = splitDuration(remaining);

  /* The cup can come before the next league game. When it does, the hero card is the tie,
     with the same countdown and the same lock the cup page shows, and the league card
     follows underneath. Once the tie is played it stops being scheduled and the league
     card takes the hero slot back on its own. */
  const cupFirst = (() => {
    const firstKick = matches.find((m) => m.matchday === 1)?.kickoff_at;
    if (!firstKick) return null;
    const row = cupRows
      .filter((c) => c.status === "scheduled" && typeof c.round === "number")
      .sort((a, b) => (a.round ?? 0) - (b.round ?? 0))[0];
    if (!row) return null;
    const at = cupKickoff(
      new Date(firstKick),
      row.round ?? 0,
      row.code === "CUP" ? season : null,
      row.code === "CUP" ? manager?.selected_league : null
    ).getTime();
    const leagueAt = next?.kickoff_at ? Date.parse(next.kickoff_at) : Number.POSITIVE_INFINITY;
    if (!(at < leagueAt)) return null;
    const home = row.home_club === myClub;
    return { row, at, home, oppId: home ? row.away_club : row.home_club };
  })();
  const cupT = cupFirst ? splitDuration(cupFirst.at - now) : null;

  const standings = useMemo(() => {
    const out = deductionsFor(roomPts, myClub, cut);
    return calculateStandings(matches, undefined, Object.keys(out).length ? out : undefined);
  }, [matches, cut, myClub, roomPts]);
  const position = standings.findIndex((s) => s.clubId === myClub) + 1;

  /* Who goes down and who comes up for the season after this one. The same rule and the same
     table the server uses when it turns the season (lib/football/divisions), so the card below
     names the same clubs the new fixtures will be built from. */
  const seasonPlan = useMemo(
    () => nextSeasonPlan(manager?.selected_league, calculateStandings(matches, manager?.selected_league), season),
    [matches, season, manager?.selected_league]
  );

  const visible = mine.filter((m) =>
    tab === "all"
      ? true
      : tab === "upcoming"
        ? m.status === "scheduled"
        : m.status === "completed"
  );
  type CalItem = { at: number; league?: StoredMatch; cup?: CupRow };
  const cupVisible = cupRows.filter((c) => (tab === "all" ? true : tab === "upcoming" ? c.status === "scheduled" : c.status === "completed"));
  const calendar: CalItem[] = [
    ...visible.map((m) => ({ at: m.kickoff_at ? new Date(m.kickoff_at).getTime() : Number.MAX_SAFE_INTEGER - m.matchday, league: m })),
    ...cupVisible.map((c) => ({ at: c.at ?? Number.MAX_SAFE_INTEGER, cup: c })),
  ].sort((x, y) => x.at - y.at);
  // the next league cup tie of mine, once its kickoff has come: it can be played right here
  const playableCupId = cupRows
    .filter((c) => c.code === "CUP" && c.status === "scheduled" && c.at !== null && now >= c.at)
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))[0]?.id;
  const rows = tab === "results" ? [...visible].reverse() : visible;
  const items = tab === "results" ? [...calendar].reverse() : calendar;

  // every match of one matchday, all clubs: the arrows move between rounds
  const lastRound = useMemo(() => matches.reduce((n, m) => Math.max(n, m.matchday), 0), [matches]);
  const latestPlayed = useMemo(() => matches.reduce((n, m) => (m.status === "completed" ? Math.max(n, m.matchday) : n), 0), [matches]);
  const round = Math.min(lastRound, Math.max(1, pickedRound || latestPlayed || next?.matchday || 1));
  const roundMatches = useMemo(() => matches.filter((m) => m.matchday === round).sort((a, b) => (a.home_club < b.home_club ? -1 : 1)), [matches, round]);

  const cupMatch = cupRows.find(c=>c.id===playableCupId);
  const entrance = entranceFixture("league",next,myClub,next?`Matchday ${next.matchday}`:"League");
  const cupEntrance = entranceFixture("cup",cupMatch&&{...cupMatch,id:cupMatch.id.slice(4)},myClub,cupMatch?`${cupMatch.label} · ${CUP_ROUNDS[cupMatch.round??0]?.label??"Cup"}`:"Cup");
  const showLeague = useStadiumKickoff(entrance,!!(ready&&!playing&&!saving));
  const showCup = useStadiumKickoff(cupEntrance,!!(cupMatch&&!cupPlaying&&!cupBusy));
  const leagueSquad = useKickoffRoster(ready&&next&&manager?{user:userId,club:myClub,league:manager.selected_league,room:manager.room_id,season,day:next.matchday}:null);
  const cupSquad = useKickoffRoster(cupMatch&&manager?{user:userId,club:myClub,league:manager.selected_league,room:manager.room_id,season,day:CUP_AFTER_MATCHDAYS[cupMatch.round??0]??1}:null);
  const confirmedLeague = () => { setSheet(null); void startMatch(); };
  const confirmedCup = () => { setCupSheet(null); void playCup(); };
  const requestLeague = () => { if(!ready||saving)return; if(!leagueSquad){void openSheet();return;} showLeague(confirmedLeague); };
  const requestCup = () => { if(!cupMatch||cupBusy)return; if(!cupSquad){void openCupSheet();return;} showCup(confirmedCup); };

  const openSheet = useCallback(async () => {
    if (!next || !ready || saving || !manager) return;
    setSaving(true);
    try {
      const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id ?? null, season, matchday: next.matchday, leagueId: manager?.selected_league, readOnly: true }), 8000);
      setSheet({ squad: sim.squads?.[myClub] ?? squadOf(myClub), fitness: sim.fitness ?? {} });
    } catch {
      setSheet({ squad: squadOf(myClub), fitness: {} });
    } finally {
      setSaving(false);
    }
  }, [next, ready, saving, manager, userId, myClub, season]);

  async function startMatch() {
    if (!next || !ready || saving || !manager) return;

    setSaving(true);
    setError("");

    try {
      /* The squads and the server's scores do not need each other: the server reads the saved
         lineup and the tactic by itself. They used to go one after the other, which was two
         round trips before the match could even start. */
      const [sim, served] = await Promise.all([
        withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager.room_id, season, matchday: next.matchday, leagueId: manager.selected_league }), 8000)
          .catch((): SimContext => ({ bonus: {}, roomId: manager.room_id, squads: undefined })),
        // the server decides the scores (it reads the same lineup and tactic): the page only shows them
        withTimeout(playOnServer(supabase, season, next.matchday, ownPrefs(userId)), 25000),
      ]);
      liveSquad.current = sim.squads?.[myClub] ?? squadOf(myClub);
      setMyRating(teamRating(currentLineup(userId, myClub, liveSquad.current, { key: manager.room_id ?? userId, season, matchday: next.matchday }).starters));
      // the eleven that play are saved: it is what tires them
      void saveLineup(supabase, userId, season, next.matchday, myClub, currentLineup(userId, myClub, liveSquad.current, { key: manager.room_id ?? userId, season, matchday: next.matchday }).starters.map((p) => p.id));
      const result = await withTimeout(
        playMatchday(supabase, matches, next.matchday, myClub, manager.room_id ?? userId, sim, served, {
          /* the round is decided before the ten rows are written: draw it there, so the result is
             on screen while the save finishes behind it. The writes are the same writes. */
          onSimulated: (out) => { if (out.mine) setPlaying(out); },
        }),
        20000
      );
      setPlaying(result);
      // he played this round himself, so the "you have not watched it" prompt has nothing to say about it
      markRoundSeen(userId, season, next.matchday);
      // the round is his no more: read the next one he owes, so the card does not offer it again
      void loadOwnNext();
    } catch (err) {
      console.error("Start match error:", err);
      // the server's own words when it said why ("not kicked off yet", "play the earlier matchday first"),
      // otherwise the retry line: the fixture is still unplayed either way
      setError(err instanceof Error && err.message ? err.message : "The match could not start. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // A dashboard handoff is one in-memory intent for the exact eligible fixture. Links by themselves never kick off.
  const openedFromHub = useRef(false);
  useEffect(() => {
    if (loading || !now || openedFromHub.current) return;
    const url = new URL(window.location.href);
    if (takeDashboardKickoff("/game/fixtures",next?.id,userId)) {
      openedFromHub.current=true; if(ready)void startMatch(); return;
    }
    if (url.searchParams.get("play") !== "1") return;
    openedFromHub.current = true;
    url.searchParams.delete("play");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (ready) void openSheet();
  // The explicit handoff is consumed once; keep the existing effect cadence.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, now, ready, openSheet, next?.id, userId]);

  /** what the manager can change at half-time, and how it is saved */
  function halftimeProps(match: StoredMatch) {
    if (!manager) return undefined;
    const squad = liveSquad.current;
    if (squad.length < 14) return undefined;
    return {
      clubId: myClub,
      apply: async (change: { style: "attack" | "balanced" | "defend" }) => {
        // the server redraws the second half and saves the new score (once per match).
        // The page does not redraw it itself: a score is the server's to change, so a failure
        // here means "try again", not a second-half score invented on the phone.
        return await withTimeout(halftimeOnServer(supabase, match.id, change.style, ownPrefs(userId)), 25000);
      },
    };
  }

  /** a cup tie opens the team sheet first, exactly like a league match */
  async function openCupSheet() {
    if (cupBusy || !manager) return;
    setCupBusy(true);
    setCupError("");
    try {
      const league = manager.selected_league || "premier-league";
      const rows = await fetchCup(supabase, userId, season, league);
      const nextTie = cupStatus(rows, myClub).next;
      if (!nextTie || new Date(nextTie.kickoff_at).getTime() > nowMs()) throw new Error("This cup round is not open yet.");
      let squad = squadOf(myClub);
      let fitness: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager.room_id, season, matchday: null, leagueId: league }), 8000);
        squad = sim.squads?.[myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch {
        /* the saved lineup is used */
      }
      setCupSheet({ squad, fitness, tie: nextTie });
    } catch (err) {
      console.error("Cup team sheet error:", err);
      setCupError(err instanceof Error && err.message.includes("not open") ? err.message : "The cup team sheet could not open. Check your connection and try again.");
    } finally {
      setCupBusy(false);
    }
  }

  /** the league cup is played from here too: the same round, the same server, the same result as on the cup page */
  async function playCup() {
    if (cupBusy || !manager) return;
    setCupBusy(true);
    setCupError("");
    try {
      const league = manager.selected_league || "premier-league";
      const rows = await fetchCup(supabase, userId, season, league);
      const nextTie = cupStatus(rows, myClub).next;
      if (!nextTie || new Date(nextTie.kickoff_at).getTime() > nowMs()) throw new Error("This cup round is not open yet.");
      const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager.room_id, season, matchday: null, leagueId: league }), 8000).catch(() => ({ bonus: {} as Record<string, number>, roomId: manager.room_id, squads: undefined }));
      const served = await withTimeout(playRoundOnServer(supabase, "cup", season, nextTie.round_no, null, ownPrefs(userId)), 25000);
      setCupPlaying(await playCupRound(supabase, rows, nextTie.round_no, myClub, manager.room_id ?? userId, sim, served));
    } catch (err) {
      console.error("Cup match error:", err);
      setCupError(err instanceof Error && err.message.includes("not open") ? err.message : "The cup match could not start. Check your connection and try again.");
    } finally {
      setCupBusy(false);
    }
  }

  async function closeCup() {
    setCupPlaying(null);
    try {
      const league = manager?.selected_league || "premier-league";
      const { data: opener } = await supabase.from("league_matches").select("kickoff_at").eq("user_id", userId).eq("league_id", league).eq("season", season).eq("matchday", 1).limit(1);
      if (opener?.[0]?.kickoff_at) {
        const start = new Date(opener[0].kickoff_at);
        const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id, season, matchday: null, leagueId: league }), 8000).catch(() => ({ bonus: {} as Record<string, number>, roomId: manager?.room_id ?? null, squads: undefined }));
        const next = await settleCup(supabase, userId, season, myClub, start, nowMs(), manager?.room_id ?? userId, sim, league);
        await recordCupWin(supabase, userId, season, myClub, next, league);
      }
    } catch { /* the bracket settles on the cup page */ }
    setCupReload((n) => n + 1);
  }

  async function closeMatch() {
    const played = playing?.mine?.match ?? null;
    setPlaying(null);
    /* His round is played and the match screen is gone: this is where the round's terraces get
       made. All six, offscreen, because this is the one moment in the round he is certain to be
       here. The feed no longer takes a stand of its own: a capture is a whole 3D scene, and
       drawing one behind the posts froze the social screen.
       Nothing here waits for it. `captureStands` lets this screen paint and settle first, builds
       one stadium for the whole run instead of one per stand, hands the thread back between
       stands, and does nothing at all for a round whose pictures are already stored. */
    void import("@/lib/stadiumCapture").then((m) => m.captureStands(6)).catch(() => undefined);
    if (manager) {
      try {
        const fresh = await fetchMatches(userId, manager.selected_league, season);
        setMatches(fresh);
        void tellFriend(played, fresh);
        // the board has the last word after every result
        const boardFrom = await boardStart(supabase, userId, (manager as { club_appointed_at?: string | null }).club_appointed_at);
        if (evaluateBoard(fresh as unknown as BoardMatch[], manager.selected_club, boardFrom).sacked) {
          router.replace("/game/sacked");
        }
      } catch {
        /* the list refreshes on the next visit */
      }
    }
  }

  /** when the opponent is a friend of this shared league, he is told the match was played */
  async function tellFriend(played: { id: string; matchday: number; home_club: string; away_club: string } | null, fresh: { id: string; matchday?: number; status?: string; home_score: number | null; away_score: number | null }[]) {
    if (!played || !manager?.room_id) return;
    try {
      const final = fresh.find((m) => m.id === played.id);
      if (!final || final.home_score === null || final.away_score === null) return;
      // only the round being played announces itself: a catch-up match from an earlier
      // round is old news by the time he gets to it
      const latest = fresh.filter((m) => m.status === "completed" && typeof m.matchday === "number").reduce((top, m) => Math.max(top, m.matchday as number), 0);
      if (latest > played.matchday) return;
      const opponent = played.home_club === myClub ? played.away_club : played.home_club;
      const room = await myRoom(supabase, manager.room_id);
      const pal = room?.members.find((m) => m.club_id === opponent && m.user_id !== userId);
      if (!pal) return;
      // he may have played this same shared fixture already: then he lived through it and needs no alert
      const mine = await supabase
        .from("league_matches")
        .select("id, status")
        .eq("user_id", pal.user_id)
        .eq("league_id", manager.selected_league)
        .eq("season", season)
        .eq("matchday", played.matchday)
        .eq("home_club", played.home_club)
        .eq("away_club", played.away_club)
        .eq("status", "completed")
        .limit(1);
      if (mine.data?.length) return;
      // the room's own result is the score both managers see, not this client's simulation
      const shared = await supabase
        .from("room_results")
        .select("home_score, away_score")
        .eq("room_id", manager.room_id)
        .eq("season", season)
        .eq("matchday", played.matchday)
        .eq("home_club", played.home_club)
        .eq("away_club", played.away_club)
        .limit(1);
      const result = shared.data?.[0];
      if (!result || result.home_score === null || result.away_score === null) return;
      await sendFriendNotice(supabase, { to: pal.user_id, from: userId, fromName: manager.manager_name || "A friend", season, home: played.home_club, away: played.away_club, hs: result.home_score, as: result.away_score, kind: "league", matchday: played.matchday });
    } catch { /* the message is optional */ }
  }

  async function startNewSeason() {
    if (!manager || restarting) return;
    setRestarting(true);
    setError("");

    try {
      // the server turns the season when it can: one request, one season, and a second press does nothing
      const turned = await seasonTurnOnServer(supabase, season);
      if (turned) {
        setMatches(await fetchMatches(userId, manager.selected_league, turned.season));
        setSeason(turned.season);
        setConfirmRestart(false);
        setTab("upcoming");
        return;
      }

      // keep this season's trophies before the table moves on
      await recordSeasonTrophies(
        supabase,
        userId,
        manager.selected_club,
        manager.selected_league,
        season,
        summarizeSeason(manager.selected_club, matches as never[])
      );

      const upcoming = nextSeason(season);
      const plan = await nextSeasonPlanFor(supabase, userId, manager.selected_league, season);
      const clubsOfNext = plan.clubs;
      if (!clubsOfNext.includes(manager.selected_club ?? "")) {
        router.push("/game/sacked");
        return;
      }
      const fixtures = await seasonRows(supabase, userId, manager.selected_league, upcoming, manager.room_id, clubsOfNext);

      for (let i = 0; i < fixtures.length; i += 190) {
        const { error: insertError } = await supabase
          .from("league_matches")
          .insert(fixtures.slice(i, i + 190));
        if (insertError) throw insertError;
      }

      setMatches(await fetchMatches(userId, manager.selected_league, upcoming));
      setSeason(upcoming);
      setConfirmRestart(false);
      setTab("upcoming");
    } catch (err) {
      console.error("New season error:", err);
      setError("Could not start the new season. Try again.");
    } finally {
      setRestarting(false);
    }
  }

  async function enableAlerts() {
    { const a = await askAlerts(); setPermission(a === "none" ? "unsupported" : a); }
  }

  if (loading) {
    /* the screen's own frame first, the season when it lands: see FixturesLoading */
    return <FixturesLoading onBack={() => router.push("/game/dashboard")} />;
  }

  if (!manager) {
    return (
      <main className="fx-loading">
        <p>{error || "Could not load the match centre."}</p>
        <button type="button" onClick={() => router.push("/game/dashboard")}>
          Back to dashboard
        </button>
      </main>
    );
  }

  const nextHome = next ? clubOf(next.home_club) : null;
  const nextAway = next ? clubOf(next.away_club) : null;
  const played = mine.filter((m) => m.status === "completed").length;
  /* the hour the next cup tie kicks off, when it is not the league's own hour: the cup semi-finals
     were moved to 9 PM, and the line above the calendar has to say so instead of calling every
     matchday a 7 PM one */
  const nextCupAt = cupRows.filter((c) => c.status === "scheduled" && c.at !== null).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))[0]?.at ?? null;
  const leagueHour = next?.kickoff_at ? seasonKickoffHour(next.kickoff_at) : seasonHour;
  const cupHour = nextCupAt !== null ? seasonKickoffHour(new Date(nextCupAt).toISOString()) : null;

  return (
    <main className="fx gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud season={season ? seasonLabel(season) : undefined} onBack={() => router.push("/game/dashboard")} />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <h1>
              <span className="gx-slant">Match</span>
              <span className="gx-slant">centre</span>
            </h1>
            <p>
              League matchdays kick off at {kickoffClockText(leagueHour)} Cairo time
              {cupHour !== null && cupHour !== leagueHour ? `, and your next cup tie at ${kickoffClockText(cupHour)}` : ""}. A match is only
              played when you press start.
            </p>
            <p className="fx-progress">
              {played} of {mine.length} played
              {position > 0 && played > 0 ? `, ${position}${["th", "st", "nd", "rd"][position % 10 > 3 || [11, 12, 13].includes(position) ? 0 : position % 10]} in the league` : ""}
            </p>
          </div>

          {cupFirst && (
            <article className="fx-next gx-cut" aria-label="Your next cup match">
              <header>
                <span>{cupFirst.row.label} · {CUP_ROUNDS[cupFirst.row.round ?? 0]?.label ?? "Cup"}</span>
                <time>{formatKickoff(new Date(cupFirst.at).toISOString())}</time>
              </header>

              <div className="fx-versus">
                <div className="fx-team">
                  {clubOf(cupFirst.row.home_club)?.logo && <img src={clubOf(cupFirst.row.home_club)!.logo} alt="" />}
                  <strong>{clubOf(cupFirst.row.home_club)?.name ?? cupFirst.row.home_club}</strong>
                  <small>{cupFirst.home ? "Your club, home" : "Home"}</small>
                </div>
                <i>VS</i>
                <div className="fx-team">
                  {clubOf(cupFirst.row.away_club)?.logo && <img src={clubOf(cupFirst.row.away_club)!.logo} alt="" />}
                  <strong>{clubOf(cupFirst.row.away_club)?.name ?? cupFirst.row.away_club}</strong>
                  <small>{cupFirst.home ? "Away" : "Your club, away"}</small>
                </div>
              </div>

              {cupT && cupFirst.at > now && (
                <div className="fx-count" role="timer" aria-label="Time to kickoff">
                  {[
                    ["Days", cupT.days],
                    ["Hours", cupT.hours],
                    ["Min", cupT.minutes],
                    ["Sec", cupT.seconds],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <b key={`${label}-${value}`}>{pad(value as number)}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
              )}

              <button type="button" className="gx-btn fx-start" onClick={() => router.push("/game/cup")} disabled>
                Locked until kickoff
                <Icon name="ball" size={22} />
              </button>
            </article>
          )}

          {next ? (
            <article className="fx-next gx-cut" aria-label="Your next league match">
              <header>
                <span>Matchday {next.matchday} of {mine.length}</span>
                <time>{next.kickoff_at ? formatKickoff(next.kickoff_at) : "Date to be set"}</time>
              </header>

              <div className="fx-versus">
                <div className="fx-team">
                  {nextHome && <img src={nextHome.logo} alt="" />}
                  <strong>{nextHome?.name}</strong>
                  <small>{next.home_club === myClub ? "Your club, home" : "Home"}</small>
                </div>
                <i>VS</i>
                <div className="fx-team">
                  {nextAway && <img src={nextAway.logo} alt="" />}
                  <strong>{nextAway?.name}</strong>
                  <small>{next.away_club === myClub ? "Your club, away" : "Away"}</small>
                </div>
              </div>

              {!ready && next.kickoff_at && (
                <div className="fx-count" role="timer" aria-label="Time to kickoff">
                  {[
                    ["Days", t.days],
                    ["Hours", t.hours],
                    ["Min", t.minutes],
                    ["Sec", t.seconds],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <b key={`${label}-${value}`}>{pad(value as number)}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className={`gx-btn fx-start ${ready ? "is-ready" : ""}`}
                onClick={requestLeague}
                disabled={!ready || saving}
              >
                {saving ? "Kicking off..." : ready ? "Start match" : "Waiting for kickoff"}
                <Icon name="ball" size={22} />
              </button>

              {error && (
                <p className="fx-error" role="alert">
                  {error}
                </p>
              )}
            </article>
          ) : (
            <article className="fx-next fx-done gx-cut">
              <Icon name="star" size={34} />
              <h2>Season complete</h2>
              <p>
                You finished {position}
                {["th", "st", "nd", "rd"][position % 10 > 3 || [11, 12, 13].includes(position) ? 0 : position % 10]} in
                the league.
              </p>
              {manager?.selected_league === "egyptian-premier-league" && cupForPosition(position) && (
                <p className="fx-done-warn">
                  You qualified for the {cafCup(cupForPosition(position) as string)?.name}. It opens next season, alongside the league: start the new season and play your first league matches to unlock its first round.
                </p>
              )}
              {(seasonPlan.relegated.length > 0 || seasonPlan.promoted.length > 0) && (
                <div className="fx-drop">
                  <p>
                    <b>Relegated</b>{" "}
                    {seasonPlan.relegated.map((id) => clubOf(id)?.name ?? id).join(", ")}
                  </p>
                  <p>
                    <b>Promoted</b>{" "}
                    {seasonPlan.promoted.map((id) => clubOf(id)?.name ?? id).join(", ")}
                  </p>
                  {seasonPlan.relegated.includes(myClub) && (
                    <p className="fx-done-warn">
                      Your club finished in the drop zone and goes down. The board has let you go:
                      take another job to stay in this league.
                    </p>
                  )}
                </div>
              )}
              {!confirmRestart ? (
                <div className="fx-done-actions">
                  <button type="button" className="fx-ghost" onClick={() => router.push("/game/awards")}>
                    Season awards and prize money
                  </button>
                  <button type="button" className="gx-btn" onClick={() => setConfirmRestart(true)}>
                    Play {seasonLabel(nextSeason(season))} with {clubOf(myClub)?.name ?? "your club"}
                  </button>
                  <button type="button" className="fx-ghost" onClick={() => router.push("/game/leagues")}>
                    Change league or club
                  </button>
                </div>
              ) : (
                <div className="fx-done-actions" role="group" aria-label="Confirm a new season">
                  <p className="fx-done-warn">
                    The new season has {mine.length} rounds, with kickoffs at {kickoffClockText(seasonHour)} Cairo time. This season stays in your history and
                    the club balance starts again.
                  </p>
                  <button type="button" className="gx-btn" onClick={startNewSeason} disabled={restarting}>
                    {restarting ? "Building the season..." : "Yes, start it"}
                  </button>
                  <button type="button" className="fx-ghost" onClick={() => setConfirmRestart(false)} disabled={restarting}>
                    Not yet
                  </button>
                </div>
              )}
            </article>
          )}
        </section>

        {permission !== "unsupported" && (
          <div className="fx-alerts">
            <Icon name="chat" size={18} />
            {permission === "granted" ? (
              <span>Match alerts are on. You will be notified when a matchday kicks off.</span>
            ) : permission === "denied" ? (
              <span>Alerts are blocked in your browser. Allow notifications for this site to turn them on.</span>
            ) : (
              <>
                <span>Get a notification when a matchday kicks off.</span>
                <button type="button" onClick={enableAlerts}>
                  Turn on alerts
                </button>
              </>
            )}
          </div>
        )}

        <section className="fx-calendar gx-cut" aria-label="Season calendar">
          <div className="fx-cal-head">
            <h2>Season calendar</h2>
            <div className="fx-tabs" role="tablist">
              {(["upcoming", "results", "all", "round"] as Tab[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                >
                  {id === "upcoming" ? "Upcoming" : id === "results" ? "Results" : id === "all" ? "All" : "Round"}
                </button>
              ))}
            </div>
          </div>

          {tab === "round" ? (
            <div className="fx-round">
              <div className="fx-round-nav">
                <button type="button" aria-label="Previous matchday" disabled={round <= 1} onClick={() => setPickedRound(round - 1)}>&#8249;</button>
                <div>
                  <strong>Matchday {round}</strong>
                  <small>{roundMatches[0]?.kickoff_at ? formatKickoffDay(roundMatches[0].kickoff_at) : "All results of the round"}</small>
                </div>
                <button type="button" aria-label="Next matchday" disabled={round >= lastRound} onClick={() => setPickedRound(round + 1)}>&#8250;</button>
              </div>
              <p className="fx-r-hint">Tap a played match to see its statistics.</p>
              <ul className="fx-round-list">
                {roundMatches.map((m) => {
                  const h = clubOf(m.home_club), a = clubOf(m.away_club);
                  const done = m.status === "completed";
                  const mineRow = m.home_club === myClub || m.away_club === myClub;
                  return (
                    <li key={m.id} className={`${mineRow ? "is-mine" : ""} ${done ? "is-open" : ""}`.trim() || undefined}
                      {...(done ? { role: "button", tabIndex: 0, "aria-label": `Statistics: ${h?.name ?? m.home_club} ${m.home_score} - ${m.away_score} ${a?.name ?? m.away_club}`, onClick: () => setStatsOf(m), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setStatsOf(m); } } } : {})}>
                      <span className="fx-r-home">{h?.name ?? m.home_club}{h && <img src={h.logo} alt="" />}</span>
                      <b className="fx-r-score">{done ? `${m.home_score} - ${m.away_score}` : "vs"}</b>
                      <span className="fx-r-away">{a && <img src={a.logo} alt="" />}{a?.name ?? m.away_club}</span>
                    </li>
                  );
                })}
                {roundMatches.length === 0 && <li className="fx-empty">No matches in this round.</li>}
              </ul>
            </div>
          ) : items.length === 0 ? (
            <p className="fx-empty">
              {tab === "results"
                ? "No matches played yet. Your results will appear here."
                : "Nothing left to play this season."}
            </p>
          ) : (
            <>
              {items.some((item) => item.league?.status === "completed") && (
                <p className="fx-r-hint">Tap a played match to open its report: the result, the statistics and the two elevens.</p>
              )}
              <ul className="fx-rows">
              {items.map((item) => {
                if (item.cup) {
                  const c = item.cup;
                  const isHome = c.home_club === myClub;
                  const opp = clubOf(isHome ? c.away_club : c.home_club);
                  const mineGoals = (isHome ? c.home_score : c.away_score) ?? 0;
                  const theirGoals = (isHome ? c.away_score : c.home_score) ?? 0;
                  const res = c.status === "completed" ? (mineGoals > theirGoals ? "win" : mineGoals < theirGoals ? "loss" : (c.pens_home ?? 0) !== (c.pens_away ?? 0) ? ((isHome ? (c.pens_home ?? 0) > (c.pens_away ?? 0) : (c.pens_away ?? 0) > (c.pens_home ?? 0)) ? "win" : "loss") : "draw") : null;
                  // a continental round opens once the league has played the matchday it follows
                  const opensAfter = c.gate ?? 0;
                  const done = c.season && seasonPlayed[c.season] !== undefined ? seasonPlayed[c.season] : played;
                  const gateLeft = Math.max(0, opensAfter - done);
                  return (
                    <li key={c.id} className="fx-cuprow">
                      <span className="fx-md">{c.code}</span>
                      <span className="fx-date">
                        {c.at
                          ? formatKickoffDay(new Date(c.at).toISOString())
                          : opensAfter > 0
                            ? `After league match ${opensAfter}`
                            : "Ready to play"}
                        <small>{c.label}</small>
                      </span>
                      <span className="fx-ha">{isHome ? "Home" : "Away"}</span>
                      <span className="fx-opp">
                        {opp && <img src={opp.logo} alt="" />}
                        {opp?.name}
                      </span>
                      {res ? (
                        <span className="fx-score" data-result={res}>
                          {c.home_score}-{c.away_score}
                          {c.pens_home !== null && c.pens_away !== null && (
                            <small className="fx-pens">{c.pens_home}-{c.pens_away} pens</small>
                          )}
                        </span>
                      ) : (
                        c.code === "CUP" && playableCupId === c.id ? (
                          <button type="button" className="fx-state is-play" disabled={cupBusy} onClick={requestCup}>{cupBusy ? "Opening..." : "Play"}</button>
                        ) : gateLeft > 0 ? (
                          <button type="button" className="fx-state" disabled title={`Opens after league match ${opensAfter}`}>Locked</button>
                        ) : (
                          <button type="button" className="fx-state" onClick={() => router.push(c.href)}>Open</button>
                        )
                      )}
                    </li>
                  );
                }
                const m = item.league!;
                const isHome = m.home_club === myClub;
                const me = clubOf(myClub);
                const opp = clubOf(isHome ? m.away_club : m.home_club);
                const result = outcome(m, myClub);
                /* the score, always his side first, so a home win can never read as the opponent's */
                const ours = isHome ? m.home_score : m.away_score;
                const theirs = isHome ? m.away_score : m.home_score;
                const usName = me?.name ?? "Us";
                const oppName = opp?.name ?? "Opponent";
                const isNext = next?.id === m.id;
                // a played match opens its report: the same statistics sheet the round view opens
                const reportable = !!result && m.home_score !== null && m.away_score !== null;
                const openReport = () => { if (reportable) setStatsOf(m); };
                return (
                  <li
                    key={m.id}
                    className={[isNext ? "is-next" : "", reportable ? "is-open" : ""].filter(Boolean).join(" ") || undefined}
                    {...(reportable
                      ? {
                          role: "button",
                          tabIndex: 0,
                          "aria-label": `Match report: ${usName} ${ours}-${theirs} ${oppName}, matchday ${m.matchday}`,
                          onClick: openReport,
                          onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openReport(); } },
                        }
                      : {})}
                  >
                    <span className="fx-md">{m.matchday}</span>
                    <span className="fx-date">
                      {m.kickoff_at ? formatKickoffDay(m.kickoff_at) : "-"}
                      {m.kickoff_at && <small>{new Date(m.kickoff_at).toLocaleTimeString("en-GB", { timeZone: KICKOFF_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true })}</small>}
                    </span>
                    <span className="fx-ha">{isHome ? "Home" : "Away"}</span>
                    <span className="fx-opp">
                      {opp && <img src={opp.logo} alt="" />}
                      {opp?.name}
                    </span>
                    {result ? (
                      <span className="fx-score" data-result={result} title={`${usName} ${ours}-${theirs} ${oppName}`}>
                        <small className="fx-score-us">{usName}</small>
                        {ours}-{theirs}
                      </span>
                    ) : (
                      <span className="fx-state">{isNext ? (ready ? "Ready" : "Next") : "Scheduled"}</span>
                    )}
                  </li>
                );
              })}
              </ul>
            </>
          )}
        </section>
      </div>

      {statsOf && statsOf.home_score !== null && statsOf.away_score !== null && (
        <MatchStats
          homeClub={statsOf.home_club}
          awayClub={statsOf.away_club}
          homeScore={statsOf.home_score}
          awayScore={statsOf.away_score}
          label={`Matchday ${statsOf.matchday}`}
          /* The events of this match were not saved (a match another manager of the room played: its
             score arrives from the room with no events), and the screen used to re-simulate it here
             with the squads the game shipped on day one. That drew an eleven the club no longer has -
             Al Ahly with players who had left and without the men it signed since. The score and the
             numbers are still shown; the two elevens are left out rather than made up. */
          events={statsOf.events ?? []}
          onClose={() => setStatsOf(null)}
        />
      )}

      {playing?.mine && (
        playing.mine && (
          <MatchOverlay
            homeClub={playing.mine.match.home_club}
            awayClub={playing.mine.match.away_club}
            homeXi={playing.mine.result.homeXi}
          awayXi={playing.mine.result.awayXi}
          homeScore={playing.mine.result.home_score}
            awayScore={playing.mine.result.away_score}
            events={playing.mine.result.events}
            myClub={myClub}
            label={`Matchday ${playing.mine.match.matchday}`}
            teamRatings={{ home: playing.mine.match.home_club === myClub ? myRating : undefined, away: playing.mine.match.away_club === myClub ? myRating : undefined }}
            press={{ userId, season: playing.mine.match.season, matchday: playing.mine.match.matchday, kind: "league", roomId: manager?.room_id, managerName: manager?.manager_name }}
            halftime={halftimeProps(playing.mine.match)}
            othersTitle={`Other results, \u2067الجولة ${playing.mine.match.matchday}\u2069`}
            others={playing.others.map(({ match }) => match)}
            closeLabel="Back to match centre"
            onClose={closeMatch}
          />
        )
      )}
      {cupError && <p className="fx-error" role="alert">{cupError}</p>}
      {cupPlaying?.mine && (
        <MatchOverlay
          homeClub={cupPlaying.mine.match.home_club}
          awayClub={cupPlaying.mine.match.away_club}
          homeXi={cupPlaying.mine.result.homeXi}
          awayXi={cupPlaying.mine.result.awayXi}
          homeScore={cupPlaying.mine.result.home_score}
          awayScore={cupPlaying.mine.result.away_score}
          events={cupPlaying.mine.result.events}
          penalties={cupPlaying.mine.result.pens_home !== null ? [cupPlaying.mine.result.pens_home, cupPlaying.mine.result.pens_away ?? 0] : null}
          myClub={myClub}
          label={`${cupTitle(manager.selected_league)} · ${CUP_ROUNDS[cupPlaying.mine.match.round_no]?.label ?? "Cup"}`}
          teamRatings={{ home: cupPlaying.mine.match.home_club === myClub ? myRating : undefined, away: cupPlaying.mine.match.away_club === myClub ? myRating : undefined }}
          press={{ userId, season: cupPlaying.mine.match.season, matchday: cupPlaying.mine.match.round_no, kind: "cup", roomId: manager?.room_id, managerName: manager?.manager_name }}
          othersTitle="Other results"
          others={cupPlaying.others.map(({ match }) => ({ id: match.id, home_club: match.home_club, away_club: match.away_club, home_score: match.home_score, away_score: match.away_score, pens: match.pens_home !== null ? `pens ${match.pens_home}-${match.pens_away}` : undefined }))}
          closeLabel="Back to match centre"
          onClose={closeCup}
        />
      )}
      {sheet && next && (
        <TeamSheet
          userId={userId}
          clubId={myClub}
          squad={sheet.squad}
          day={{ key: manager?.room_id ?? userId, season, matchday: next.matchday }}
          fitness={sheet.fitness}
          opponent={clubOf(next.home_club === myClub ? next.away_club : next.home_club)?.name ?? "the opponent"}
          onCancel={() => setSheet(null)}
          onConfirm={() => showLeague(confirmedLeague)}
        />
      )}
      {cupSheet && (
        <TeamSheet
          userId={userId}
          clubId={myClub}
          squad={cupSheet.squad}
          day={{ key: manager?.room_id ?? userId, season, matchday: CUP_AFTER_MATCHDAYS[cupSheet.tie.round_no] ?? 1 }}
          fitness={cupSheet.fitness}
          opponent={clubOf(cupSheet.tie.home_club === myClub ? cupSheet.tie.away_club : cupSheet.tie.home_club)?.name ?? "the opponent"}
          onCancel={() => setCupSheet(null)}
          onConfirm={() => showCup(confirmedCup, entranceFixture("cup",cupSheet.tie,myClub,cupEntrance?.line??"Cup"))}
        />
      )}
    </main>
  );
}
