"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { useKickoffRoster, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import {
  cupKickoff,
  firstKickoff,
  formatKickoff,
  formatKickoffClock,
  formatKickoffDay,
  splitDuration,
  CUP_AFTER_MATCHDAYS,
} from "@/lib/football/schedule";
import { squadOf } from "@/lib/football/squads";
import CupLeaders from "@/components/CupLeaders";
import { computeCupStats, type CupTie } from "@/lib/football/cupStats";
import {
  CUP_ROUNDS,
  fetchTieDetails,
  cupStatus,
  playCupRound,
  recordCupWin,
  settleCup,
  type CupMatch,
  type PlayedCupRound,
} from "@/lib/football/cup";
import { baseLeague } from "@/lib/football/leagueIds";
import { cupTitle } from "@/lib/football/competitionNames";
import { CUP_PRIZE_FROM, PRIZE_MONEY } from "@/lib/football/prizes";
import { formatMoney } from "@/lib/football/finance";
import { clubBlockStyle } from "@/lib/football/crestColors";
import { LEAGUE_OVERRIDES } from "@/lib/football/trophyCatalog";
import GameHud from "@/components/GameHud";
import CupLoading from "./CupLoading";
import Icon from "@/components/Icon";
import MatchOverlay from "@/components/MatchOverlay";
import TeamSheet from "@/components/TeamSheet";
import "../fixtures/fixtures.css";
import "../super-cup/supercup.css";
import "./cup.css";

import { nowMs } from "@/lib/serverTime";
import "@/app/game/scale.css";
type ManagerData = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
const clubOf = (id: string) => clubs.find((c) => c.id === id);
const roundLabel = (no: number) => CUP_ROUNDS[no]?.label ?? "Cup";

export default function CupPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsSeason, setNeedsSeason] = useState(false);
  const [userId, setUserId] = useState("");
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [season, setSeason] = useState("");
  const [first, setFirst] = useState<Date>(() => firstKickoff());
  const [rows, setRows] = useState<CupMatch[]>([]);
  const [now, setNow] = useState(0); // set after mount: nowMs() during the first render breaks static prerendering
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState<PlayedCupRound | null>(null);
  const [sheet, setSheet] = useState<{ squad: import("@/lib/football/squads").Player[]; fitness: Record<string, number> } | null>(null);
  /* the bracket is folded away until he asks for it: it is the heaviest thing on the page */
  const [bracketOpen, setBracketOpen] = useState(false);

  const refresh = useCallback(
    async (uid: string, seasonName: string, club: string, start: Date, seed?: string | null, leagueId = "premier-league") => {
      const sim = await loadSim(supabase, { userId: uid, clubId: club, roomId: seed, season: seasonName, matchday: null, leagueId });
      const next = await settleCup(supabase, uid, seasonName, club, start, nowMs(), seed ?? uid, sim, leagueId);
      await recordCupWin(supabase, uid, seasonName, club, next, leagueId);
      setRows(next);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/");
          return;
        }

        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("manager_name, selected_club, selected_league, room_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (!contract?.selected_club) {
          router.replace("/game/leagues");
          return;
        }

        const seasonName = await activeSeason(supabase, user.id, contract.selected_league);

        // the cup calendar hangs off matchday 1 of the league season
        const { data: opener } = await supabase
          .from("league_matches")
          .select("kickoff_at")
          .eq("user_id", user.id)
          .eq("league_id", contract.selected_league)
          .eq("season", seasonName)
          .eq("matchday", 1)
          .limit(1);

        const start = opener?.[0]?.kickoff_at ? new Date(opener[0].kickoff_at) : null;

        if (!start) {
          if (!cancelled) {
            setNeedsSeason(true);
            setManager(contract as ManagerData);
            setLoading(false);
          }
          return;
        }

        if (cancelled) return;
        setUserId(user.id);
        setManager(contract as ManagerData);
        setSeason(seasonName);
        setFirst(start);
        await refresh(user.id, seasonName, contract.selected_club, start, contract.room_id, contract.selected_league || "premier-league");
      } catch (err) {
        console.error("Cup load error:", err);
        if (!cancelled) setError("Could not load the cup. Run supabase/003_cup.sql first, then try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [router, refresh]);

  // The bracket is read when the page opens. A tab left open across a result would keep
  // showing the old card, so the page reads it again whenever it comes back to the screen.
  useEffect(() => {
    function again() {
      const club = manager?.selected_club;
      if (document.visibilityState !== "visible" || !userId || !season || !club) return;
      void refresh(userId, season, club, first, manager?.room_id, manager?.selected_league || "premier-league").catch(() => undefined);
    }
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [userId, season, first, manager, refresh]);

  useEffect(() => {
    setNow(nowMs());
    const timer = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(timer);
  }, []);

  const myClub = manager?.selected_club ?? "";

  /* the cup's three numbers, from the events the ties saved: no rebuild, no seed */
  const [cupTies, setCupTies] = useState<CupTie[]>([]);
  useEffect(() => {
    if (!userId || !season) return;
    let off = false;
    (async () => {
      try {
        /* a read that never settles must not hold anything up: the panel fills in when it can, and
           the page renders the bracket whether or not the cup's detail arrives */
        const map = await withTimeout(fetchTieDetails(supabase, manager?.room_id ?? userId, season, manager?.selected_league || "premier-league"), 8000);
        if (!off && map) setCupTies([...map.values()] as unknown as CupTie[]);
      } catch {
        /* no tie details on this database: the panel says so instead of guessing */
      }
    })();
    return () => { off = true; };
  }, [userId, season, manager?.room_id, manager?.selected_league]);
  const cupStats = useMemo(() => computeCupStats(cupTies), [cupTies]);
  const status = useMemo(() => cupStatus(rows, myClub), [rows, myClub]);
  const next = status.next;
  const ready = !!next && new Date(next.kickoff_at).getTime() <= now;
  const t = next ? splitDuration(new Date(next.kickoff_at).getTime() - now) : null;

  const rounds = useMemo(
    () =>
      CUP_ROUNDS.map((round) => ({
        ...round,
        date: formatKickoffDay(cupKickoff(first, round.no, season, manager?.selected_league).toISOString()),
        clock: formatKickoffClock(cupKickoff(first, round.no, season, manager?.selected_league).toISOString()),
        matches: rows.filter((m) => m.round_no === round.no),
      })),
    [rows, first, season, manager?.selected_league]
  );

  const shownRound = useMemo(() => {
    if (next) return rounds.find((r) => r.no === next.round_no) ?? null;
    const played = rounds.filter((r) => r.matches.length);
    return played.length ? played[played.length - 1] : null;
  }, [rounds, next]);

  const entryRound = useMemo(() => {
    if (!rows.length || status.next || status.last || status.champion) return null;
    return rounds.find((r) => r.no === 1) ?? null;
  }, [rows, status, rounds]);

  const entrance=entranceFixture("cup",next,myClub,`${cupTitle(manager?.selected_league)} · ${next?CUP_ROUNDS[next.round_no]?.label??"Cup":"Cup"}`);
  const showEntrance=useStadiumKickoff(entrance,!!(ready&&!playing&&!saving));
  const savedSquad=useKickoffRoster(ready&&next&&manager?{user:userId,club:myClub,league:manager.selected_league,room:manager.room_id,season,day:CUP_AFTER_MATCHDAYS[next.round_no]??1}:null);
  const confirmKickoff=()=>{setSheet(null);void startMatch();};
  const requestKickoff=()=>{if(!ready||saving)return;if(!savedSquad){void openSheet();return;}showEntrance(confirmKickoff);};

  /** the team sheet comes first, like a league match */
  const openSheet = useCallback(async () => {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      let squad = squadOf(myClub);
      let fitness: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id, season, matchday: null, leagueId: manager?.selected_league, readOnly: true }), 8000);
        squad = sim.squads?.[myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch {
        /* the saved lineup is used */
      }
      setSheet({ squad, fitness });
    } finally {
      setSaving(false);
    }
  }, [next, ready, saving, manager, userId, myClub, season]);

  async function startMatch() {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      const sim = await loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id, season, matchday: null, leagueId: manager?.selected_league });
      const served = await withTimeout(playRoundOnServer(supabase, "cup", season, next.round_no, null, ownPrefs(userId)), 25000);
      const result = await playCupRound(supabase, rows, next.round_no, myClub, manager?.room_id ?? userId, sim, served);
      // The phone does not know the pins a tie may be played to, so a shoot-out it rolls itself
      // is not the stored one. Read the round back and show what the server saved, never the
      // device's own version: the screen and the row have to agree.
      try {
        const fresh = await settleCup(supabase, userId, season, myClub, first, nowMs(), manager?.room_id ?? userId, sim, manager?.selected_league || "premier-league");
        setRows(fresh);
        if (result.mine) {
          const stored = fresh.find((m) => m.id === result.mine!.match.id);
          if (stored && stored.status === "completed") {
            result.mine = {
              match: stored,
              result: {
                ...result.mine.result,
                home_score: stored.home_score ?? result.mine.result.home_score,
                away_score: stored.away_score ?? result.mine.result.away_score,
                pens_home: stored.pens_home,
                pens_away: stored.pens_away,
                winner: stored.winner ?? result.mine.result.winner,
              },
            };
          }
        }
      } catch {
        /* the bracket refreshes when the match closes */
      }
      setPlaying(result);
    } catch (err) {
      console.error("Cup match error:", err);
      // a refusal from the server says why (too early, earlier round first); only a real
      // network failure is a connection problem, so never blame the connection for both
      const refusal = err instanceof Error && !(err instanceof TypeError) && err.message;
      setError(refusal ? `The match could not start. ${refusal}` : "The match could not start. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // The dashboard can open the sheet, but only its explicit Kick off button plays the round.
  const openedFromHub = useRef(false);
  useEffect(() => {
    if (loading || !now || openedFromHub.current) return;
    const url = new URL(window.location.href);
    if (takeDashboardKickoff("/game/cup",next?.id,userId)) {
      openedFromHub.current=true; if(ready)void startMatch(); return;
    }
    if (url.searchParams.get("play") !== "1") return;
    openedFromHub.current = true;
    url.searchParams.delete("play");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (ready) void openSheet();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, now, ready, openSheet, next?.id, userId]);

  async function closeMatch() {
    setPlaying(null);
    try {
      await refresh(userId, season, myClub, first, manager?.room_id, manager?.selected_league || "premier-league");
    } catch {
      /* the bracket refreshes on the next visit */
    }
  }

  if (loading) {
    /* the screen's own frame first, the ties when they land: see CupLoading */
    return <CupLoading onBack={() => router.push("/game/dashboard")} />;
  }

  if (needsSeason || !manager) {
    return (
      <main className="fx-loading">
        <p>{needsSeason ? "Open the match centre once so the season calendar is built, then come back." : error}</p>
        <button type="button" onClick={() => router.push(needsSeason ? "/game/fixtures" : "/game/dashboard")}>
          {needsSeason ? "Open match centre" : "Back to dashboard"}
        </button>
      </main>
    );
  }

  const nextHome = next ? clubOf(next.home_club) : null;
  const nextAway = next ? clubOf(next.away_club) : null;
  /* the final, once it is played: who took the cup and who lost it, for the prize line */
  const playedFinal = status.final && status.final.status === "completed" && status.final.winner ? status.final : null;
  const beatenFinalist = playedFinal
    ? playedFinal.winner === playedFinal.home_club
      ? playedFinal.away_club
      : playedFinal.home_club
    : null;
  /* a final played before the cup started paying keeps the payout it already had */
  const finalPaid =
    !!playedFinal?.played_at && Date.parse(playedFinal.played_at) >= Date.parse(CUP_PRIZE_FROM);

  return (
    <main className="fx cp gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud
        season={season ? seasonLabel(season) : undefined}
        onBack={() => router.push("/game/dashboard")}
      />

      <div className="fx-body">
        <div className="sc-wrap sc-embed">
          <section className="sc-hero">
            <span className="sc-eyebrow">Egypt Cup</span>
            <div className="sc-trophy-box">
              {/* the trophy that is actually handed over: the historic Egypt Cup.
                  The lotus design unveiled in 2019 was rejected by the FA and never awarded. */}
              <img className="sc-trophy" src="/trophies/egypt-cup.png" alt="The Egypt Cup trophy" />
            </div>
            <div className="sc-floor" aria-hidden="true" />
            <h1 className="sc-title">Egypt Cup</h1>
            <p className="sc-sub">
              Eight clubs fight through a qualifying round, then 16 clubs play knockout football.
              One match a round, thirty minutes of extra time if it is level and penalties only after that, and a cup day between league weeks.
            </p>
            {/* the cup's money, on the page where it is won: what each side of the final is paid */}
            <p className="cp-prize">
              <span className="cp-prize-tag">Prize money</span>
              <span className="cp-prize-money">
                <b>{formatMoney(PRIZE_MONEY.cup, false, 0)}</b> winner
              </span>
              <span className="cp-prize-money">
                <b>{formatMoney(PRIZE_MONEY.cupRunnerUp, false, 0)}</b> runners-up
              </span>
              <span className="cp-prize-note">
                {playedFinal
                  ? finalPaid
                    ? `Paid when the final ended: ${clubOf(playedFinal.winner as string)?.name ?? playedFinal.winner} took ${formatMoney(PRIZE_MONEY.cup, false, 0)} and ${clubOf(beatenFinalist as string)?.name ?? beatenFinalist} took ${formatMoney(PRIZE_MONEY.cupRunnerUp, false, 0)}.`
                    : "This final was played before the cup started paying: its winner's money comes at the season's end, and the runners-up get nothing."
                  : "Paid into the club's treasury the moment the final is played."}
              </span>
            </p>
            {!next && (
              <p className="sc-lock" role="status">
                {status.champion
                  ? "Won. The trophy is in your cabinet."
                  : status.eliminated && status.last
                    ? `Knocked out in the ${roundLabel(status.last.round_no)}.`
                    : entryRound
                      ? `Your club goes straight into the ${entryRound.label} on ${entryRound.date}.`
                      : "Your next cup tie will appear here."}
              </p>
            )}
          </section>

          {shownRound && shownRound.matches.length > 0 && (
            <div className="sc-ties">
              {shownRound.matches.map((m) => {
                const done = m.status === "completed";
                const mine = m.home_club === myClub || m.away_club === myClub;
                const home = clubOf(m.home_club);
                const away = clubOf(m.away_club);
                return (
                  <div key={m.id} className={`sc-fixture${mine ? " is-mine" : ""}`}>
                    <div className="sc-fixture-band">
                      <span>{roundLabel(m.round_no)}</span>
                      <span>{season ? seasonLabel(season) : ""}</span>
                    </div>
                    <div className="sc-board">
                      <div
                        className={`sc-team${clubBlockStyle(m.home_club).accent ? " is-light" : ""}`}
                        style={{ "--club": clubBlockStyle(m.home_club).color, "--accent": clubBlockStyle(m.home_club).accent ?? "transparent" } as CSSProperties}
                      >
                        {home?.logo ? <img className="sc-crest" src={home.logo} alt="" /> : null}
                        <span className="sc-team-name">{home?.name ?? m.home_club}</span>
                      </div>
                      <div className="sc-centre">
                        <span className="sc-cup" aria-hidden="true"><img src="/trophies/egypt-cup.png" alt="" /></span>
                        <span className="sc-kick-label">{done ? "Full time" : m.round_no === 4 ? "Kick-off · Neutral ground" : "Kick-off"}</span>
                        <span className="sc-kick">
                          {done
                            ? `${m.home_score}-${m.away_score}${m.pens_home !== null ? ` (${m.pens_home}-${m.pens_away} pens)` : ""}`
                            : m.kickoff_at
                              ? new Date(m.kickoff_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
                              : "TBD"}
                        </span>
                      </div>
                      <div
                        className={`sc-team is-away${clubBlockStyle(m.away_club).accent ? " is-light" : ""}`}
                        style={{ "--club": clubBlockStyle(m.away_club).color, "--accent": clubBlockStyle(m.away_club).accent ?? "transparent" } as CSSProperties}
                      >
                        {away?.logo ? <img className="sc-crest" src={away.logo} alt="" /> : null}
                        <span className="sc-team-name">{away?.name ?? m.away_club}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {next && t && !ready && (
            <div className="sc-count" role="timer" aria-label="Time to kick-off">
              {[
                ["Days", t.days],
                ["Hours", t.hours],
                ["Min", t.minutes],
                ["Sec", t.seconds],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <b>{pad(value as number)}</b>
                  <small>{label}</small>
                </div>
              ))}
            </div>
          )}

          {next && (
            <div className="sc-acts">
              <button type="button" className="sc-btn is-primary" disabled={!ready || saving} onClick={requestKickoff}>
                {saving ? "Starting..." : ready ? "Start match" : "Locked until kickoff"}
              </button>
            </div>
          )}

          {error && <p className="fx-error" role="alert">{error}</p>}
        </div>

        <section className="cp-bracket" aria-label="Cup bracket">
          <button
            type="button"
            className="cp-toggle"
            aria-expanded={bracketOpen}
            aria-controls="cp-bracket-body"
            onClick={() => setBracketOpen((v) => !v)}
          >
            <span>Bracket</span>
            <i aria-hidden="true" className={bracketOpen ? "is-open" : ""} />
          </button>
          <div id="cp-bracket-body" className="cp-scroll" tabIndex={0} hidden={!bracketOpen}>
            {rounds.map((round) => (
              <div className="cp-round" key={round.no}>
                <header>
                  <strong>{round.label}</strong>
                  <small>{round.date} · {round.clock}</small>
                </header>

                {round.matches.length > 0
                  ? round.matches.map((m) => (
                      <Tie
                        key={m.id}
                        match={m}
                        myClub={myClub}
                        ready={ready}
                        saving={saving}
                        onStart={requestKickoff}
                      />
                    ))
                  : Array.from({ length: round.ties }, (_, i) => (
                      <div className="cp-tie is-tbd" key={i}>
                        <div className="cp-side"><span>To be decided</span></div>
                        <div className="cp-side"><span>To be decided</span></div>
                      </div>
                    ))}
              </div>
            ))}
          </div>
        </section>

        <CupLeaders stats={cupStats} emptyNote="The cup's numbers fill in as ties are played: a tie counts from the moment it records what happened in it." />
      </div>

      {sheet && next && (
        <TeamSheet
          userId={userId}
          clubId={myClub}
          squad={sheet.squad}
          day={{ key: manager?.room_id ?? userId, season, matchday: CUP_AFTER_MATCHDAYS[next.round_no] ?? 1 }}
          fitness={sheet.fitness}
          opponent={clubOf(next.home_club === myClub ? next.away_club : next.home_club)?.name ?? "the opponent"}
          onCancel={() => setSheet(null)}
          onConfirm={() => showEntrance(confirmKickoff)}
        />
      )}

      {playing?.mine && (
        <MatchOverlay
          homeClub={playing.mine.match.home_club}
          awayClub={playing.mine.match.away_club}
          homeXi={playing.mine.result.homeXi}
          awayXi={playing.mine.result.awayXi}
          homeScore={playing.mine.result.home_score}
          awayScore={playing.mine.result.away_score}
          events={playing.mine.result.events}
          penalties={
            playing.mine.result.pens_home !== null
              ? [playing.mine.result.pens_home, playing.mine.result.pens_away ?? 0]
              : null
          }
          myClub={myClub}
          label={`${cupTitle(manager?.selected_league)} · ${roundLabel(playing.mine.match.round_no)}`}
          press={{ userId, season: playing.mine.match.season, matchday: playing.mine.match.round_no, kind: "cup", roomId: manager?.room_id, managerName: manager?.manager_name }}
          othersTitle={`Other results, ${roundLabel(playing.mine.match.round_no)}`}
          others={playing.others.map(({ match }) => ({
            id: match.id,
            home_club: match.home_club,
            away_club: match.away_club,
            home_score: match.home_score,
            away_score: match.away_score,
            pens:
              match.pens_home !== null ? `pens ${match.pens_home}-${match.pens_away}` : undefined,
          }))}
          closeLabel="Back to the cup"
          onClose={closeMatch}
        />
      )}
    </main>
  );
}

function Tie({
  match,
  myClub,
  ready,
  saving,
  onStart,
}: {
  match: CupMatch;
  myClub: string;
  ready: boolean;
  saving: boolean;
  onStart: () => void;
}) {
  const done = match.status === "completed";
  const mine = match.home_club === myClub || match.away_club === myClub;
  // the only control on the bracket: your own tie, while it is still to be played
  const playable = mine && !done;

  const side = (id: string, score: number | null, pens: number | null) => {
    const club = clubOf(id);
    const won = done && match.winner === id;
    return (
      <div className={`cp-side ${won ? "is-won" : done ? "is-lost" : ""} ${id === myClub ? "is-me" : ""}`}>
        {club && <img src={club.logo} alt="" />}
        <span>{club?.name ?? id}</span>
        {done && (
          <b>
            {score}
            {pens !== null && <sup>({pens})</sup>}
          </b>
        )}
      </div>
    );
  };

  return (
    <div className={`cp-tie ${mine ? "is-mine" : ""}`}>
      {side(match.home_club, match.home_score, match.pens_home)}
      {side(match.away_club, match.away_score, match.pens_away)}
      {playable && (
        <button type="button" className="cp-start" disabled={!ready || saving} onClick={onStart}>
          {saving ? "Starting..." : ready ? "Start match" : "Locked until kickoff"}
        </button>
      )}
    </div>
  );
}
