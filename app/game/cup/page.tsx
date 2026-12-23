"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { useKickoffRoster, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { baseSim, loadSim, withTimeout } from "@/lib/football/strength";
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
import { bestEleven, clubStrength, squadOf } from "@/lib/football/squads";
import {
  CUP_ROUNDS,
  cupStatus,
  playCupRound,
  recordCupWin,
  settleCup,
  type CupMatch,
  type PlayedCupRound,
} from "@/lib/football/cup";
import { baseLeague } from "@/lib/football/leagueIds";
import { cupTitle } from "@/lib/football/competitionNames";
import { clubBlockStyle } from "@/lib/football/crestColors";
import { LEAGUE_OVERRIDES } from "@/lib/football/trophyCatalog";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import Icon from "@/components/Icon";
import GameMenu from "@/components/GameMenu";
import { CAF_NAV } from "@/lib/gameNav";
import MatchOverlay from "@/components/MatchOverlay";
import TeamSheet from "@/components/TeamSheet";
import "../fixtures/fixtures.css";
import "../super-cup/supercup.css";
import "./cup.css";
import "../continental/continental.css";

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
      // the cup is a competition of its own: the clubs as they ship, never the career squads.
      // This runs before the rows are in hand, so only his own club is listed; every other club
      // falls back to its shipped rating inside the simulator, which is the same thing.
      const sim = baseSim([], club);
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
  // no team sheet: a cup of its own plays the club as it ships, so there is no eleven to pick
  const requestKickoff=()=>{if(!ready||saving)return;showEntrance(confirmKickoff);};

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
      const sim = baseSim(rows, myClub);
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
    // a moment after the effect: the cup has no team sheet to open, so it kicks off the way the
    // Play button does, and the effect body sets no state while it runs
    if (ready) queueMicrotask(() => { requestKickoff(); });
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
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Drawing the cup...</p>
      </main>
    );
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

  /* A domestic cup is played on its own, from the cups list: it uses the club as it ships -
     squadOf is the club's original squad and clubStrength its known rating - never the squad,
     training or tactic of his league career. */
  const baseSquad = myClub ? squadOf(myClub) : [];
  const baseEleven = baseSquad.length ? bestEleven(baseSquad, "4-3-3") : [];
  const baseRating = myClub ? clubStrength(myClub) : 0;
  const shown = bracketOpen ? null : shownRound;
  const stage = next ? roundLabel(next.round_no) : status.champion ? "Won" : status.eliminated && status.last ? `Out in the ${roundLabel(status.last.round_no)}` : "Draw";

  return (
    <main className="cf cf--red gx-grain">
      <div className="cf-glow" aria-hidden="true" />

      <GameHud
        season={season ? seasonLabel(season) : undefined}
        onBack={() => router.push("/game/dashboard")}
        menu={<GameMenu items={CAF_NAV} />}
      />

      <header className="cf-head">
        <img className="cf-mark" src="/trophies/egypt-cup.png" alt="" />
        <div className="cf-head-text">
          <p className="cf-kicker">
            <span>Egypt</span>
            <i>·</i>
            <span>{season ? seasonLabel(season) : ""}</span>
            <i>·</i>
            <span className="cf-stage">{stage}</span>
          </p>
          <h1>{cupTitle(manager?.selected_league)}</h1>
          <p className="cf-platform">Knockout football</p>
        </div>
        <img className="cf-cup" src="/trophies/egypt-cup.png" alt="" />
        <HeartbeatWave className="cf-head-wave" lines={4} />
      </header>

      <div className="cf-tabs" role="tablist" aria-label="Cup views">
        <button type="button" role="tab" aria-selected={!bracketOpen} onClick={() => setBracketOpen(false)}>This round</button>
        <button type="button" role="tab" aria-selected={bracketOpen} onClick={() => setBracketOpen(true)}>Bracket</button>
      </div>

      {!bracketOpen ? (
        <div className="cf-body">
          <section className="cf-hero" aria-label="Your next cup tie">
            <div className="cf-hero-top">
              <span className="cf-chip" data-state={status.eliminated ? "out" : "in"}>
                {status.champion ? "Won" : status.eliminated ? "Knocked out" : next ? (ready ? "Ready to play" : "Locked until kickoff") : "Waiting"}
              </span>
              {next && <span className="cf-when">{next.kickoff_at ? formatKickoffDay(next.kickoff_at) : ""}</span>}
            </div>

            {next ? (
              <>
                <div className="cf-tie">
                  <div className="cf-side">
                    {nextHome && <img className="cf-crest" src={nextHome.logo} alt="" width={34} height={34} />}
                    <span>
                      <strong>{nextHome?.name ?? next.home_club}</strong>
                      <small>{next.home_club === myClub ? "You, at home" : "Home"}</small>
                    </span>
                  </div>
                  <div className="cf-mid">
                    <span className="cf-gate">{ready ? "Kick-off" : t ? `${t.days}d ${t.hours}h ${t.minutes}m` : "Soon"}</span>
                    <button type="button" className="cf-play" disabled={!ready || saving} onClick={requestKickoff}>
                      {saving ? "Starting..." : ready ? "Play" : "Locked"}
                    </button>
                  </div>
                  <div className="cf-side cf-side--away">
                    {nextAway && <img className="cf-crest" src={nextAway.logo} alt="" width={34} height={34} />}
                    <span>
                      <strong>{nextAway?.name ?? next.away_club}</strong>
                      <small>{next.away_club === myClub ? "You, away" : "Away"}</small>
                    </span>
                  </div>
                </div>
                {!ready && <p className="cf-note">{roundLabel(next.round_no)} · {formatKickoffDay(next.kickoff_at)} at {formatKickoffClock(next.kickoff_at)}. The tie opens at kick-off.</p>}
              </>
            ) : (
              <div className="cf-done">
                {status.champion ? (
                  <>
                    <img className="cf-done-cup" src="/trophies/egypt-cup.png" alt="" />
                    <h2>Won</h2>
                    <p>The trophy is in your cabinet.</p>
                  </>
                ) : status.eliminated && status.last ? (
                  <>
                    <h2>Knocked out</h2>
                    <p>Your run ended in the {roundLabel(status.last.round_no)}.</p>
                  </>
                ) : (
                  <>
                    <h2>Waiting</h2>
                    <p>{entryRound ? `Your club goes straight into the ${entryRound.label} on ${entryRound.date}.` : "Your next cup tie will appear here."}</p>
                  </>
                )}
              </div>
            )}
            {error && <p className="cf-error" role="alert">{error}</p>}
          </section>

          <nav className="cf-rounds" aria-label="Rounds">
            {rounds.map((round) => {
              const played = round.matches.length > 0 && round.matches.every((m) => m.status === "completed");
              const now = !!next && next.round_no === round.no;
              return (
                <button
                  key={round.no}
                  type="button"
                  className="cf-round"
                  data-state={played ? "played" : now ? "now" : "locked"}
                  data-on={(shown?.no === round.no) || undefined}
                  onClick={() => setBracketOpen(false)}
                  aria-label={`${round.label}, ${round.date}`}
                >
                  <span>{round.no === 0 ? "QR" : round.no === 1 ? "R16" : round.no === 2 ? "QF" : round.no === 3 ? "SF" : "Final"}</span>
                </button>
              );
            })}
          </nav>

          <section className="cf-card cf-team" aria-label="Your team">
            <header>
              <h2>Your team</h2>
              <span>As the club ships</span>
            </header>
            <div className="cf-team-top">
              {clubOf(myClub) && <img className="cf-crest" src={clubOf(myClub)!.logo} alt="" width={40} height={40} />}
              <div>
                <strong>{clubOf(myClub)?.name ?? myClub}</strong>
                <small>{baseSquad.length} players · original squad</small>
              </div>
              <div className="cf-strength">
                <span>Rating</span>
                <b>{baseRating}</b>
              </div>
            </div>
            <ul className="cf-xi">
              {baseEleven.map((p) => (
                <li key={p.id}>
                  <i data-pos={p.position}>{p.position}</i>
                  <span>{p.name}</span>
                  <b>{p.rating}</b>
                </li>
              ))}
            </ul>
            <footer>
              <p>Played on its own, so it is the club as it ships: its original squad and its known rating. Your career squad, your training and your tactic do not reach this competition.</p>
            </footer>
          </section>

          <section className="cf-card cf-fixtures" aria-label="This round">
            <header>
              <h2>{shownRound ? shownRound.label : "The cup"}</h2>
              <span>{shownRound ? `${shownRound.date} · ${shownRound.clock}` : "Draw"}</span>
            </header>
            <ul>
              {(shownRound?.matches ?? []).map((m) => {
                const home = clubOf(m.home_club);
                const away = clubOf(m.away_club);
                const mine = m.home_club === myClub || m.away_club === myClub;
                return (
                  <li key={m.id} className="cf-row" data-mine={mine || undefined}>
                    <span className="cf-club cf-club--home">
                      {home && <img src={home.logo} alt="" />}
                      <strong>{home?.name ?? m.home_club}</strong>
                    </span>
                    {m.status === "completed" ? (
                      <b className="cf-score">
                        {m.home_score}<i>–</i>{m.away_score}
                        {m.pens_home !== null && <small>{m.pens_home}–{m.pens_away} pens</small>}
                      </b>
                    ) : (
                      <span className="cf-vs">v</span>
                    )}
                    <span className="cf-club cf-club--away">
                      {away && <img src={away.logo} alt="" />}
                      <strong>{away?.name ?? m.away_club}</strong>
                    </span>
                  </li>
                );
              })}
              {shownRound && shownRound.matches.length === 0 && (
                <li className="cf-row cf-row--tbd">
                  <span className="cf-club cf-club--home"><strong>To be decided</strong></span>
                  <span className="cf-vs">v</span>
                  <span className="cf-club cf-club--away"><strong>To be decided</strong></span>
                </li>
              )}
            </ul>
          </section>
        </div>
      ) : (
        <div className="cf-body cf-bracket">
          <section className="cf-card cf-bracket-card" aria-label="Cup bracket">
            <header>
              <h2>The road to the cup</h2>
              <span>One match a round, penalties if level</span>
            </header>
            <div className="cf-br">
              {rounds.map((round) => (
                <div key={round.no} className="cf-br-col">
                  <h3>{round.label}</h3>
                  {round.matches.map((m) => {
                    const mine = m.home_club === myClub || m.away_club === myClub;
                    return (
                      <article key={m.id} className="cf-br-tie" data-mine={mine || undefined}>
                        {([["home", m.home_club, m.home_score], ["away", m.away_club, m.away_score]] as [string, string, number | null][]).map(([side, clubId, score]) => {
                          const club = clubOf(clubId);
                          return (
                            <div key={side} className="cf-br-team" data-win={m.status === "completed" && m.winner === clubId ? true : undefined}>
                              {club && <img src={club.logo} alt="" width={20} height={20} />}
                              <span>{club?.name ?? clubId}</span>
                              <b>{score ?? "–"}</b>
                            </div>
                          );
                        })}
                        {m.pens_home !== null && <p className="cf-br-legs"><span>pens {m.pens_home}–{m.pens_away}</span></p>}
                        {mine && m.status !== "completed" && (
                          <button type="button" className="cf-play" disabled={!ready || saving} onClick={requestKickoff}>
                            {saving ? "Starting..." : ready ? "Play" : "Locked"}
                          </button>
                        )}
                      </article>
                    );
                  })}
                  {Array.from({ length: Math.max(0, round.ties - round.matches.length) }).map((_, i) => (
                    <div key={`tbd-${i}`} className="cf-br-tie is-tbd">
                      <div className="cf-br-team"><span>To be decided</span></div>
                      <div className="cf-br-team"><span>To be decided</span></div>
                    </div>
                  ))}
                </div>
              ))}
              <div className="cf-br-col cf-br-prize">
                <img src="/trophies/egypt-cup.png" alt="" />
                <span>{cupTitle(manager?.selected_league)}</span>
              </div>
            </div>
          </section>
        </div>
      )}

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

/** The identity's own line: a wave that peaks, flows and repeats (CAF Interclub, November 2025). */
function HeartbeatWave({ className = "", lines = 3 }: { className?: string; lines?: number }) {
  return (
    <svg className={`cf-wave ${className}`} viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <path
          key={i}
          d={`M0 ${34 + i * 3} C 40 ${34 + i * 3}, 60 ${8 + i * 4}, 96 ${8 + i * 4} S 150 ${52 - i * 3}, 190 ${52 - i * 3} S 240 ${30 + i * 3}, 276 ${14 + i * 2} S 330 ${44 - i * 2}, 400 ${26 + i * 2}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={i === 0 ? 2 : 1}
          opacity={1 - i * 0.28}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
