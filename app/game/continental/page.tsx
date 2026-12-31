"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { exactSavedEleven, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

import { continentalOpen, continentalUnlock, leagueRounds } from "@/lib/football/leagueGate";
import { daysToContinental, formatKickoffClock, formatKickoffDay } from "@/lib/football/schedule";
import { nowMs } from "@/lib/serverTime";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { seasonLabel } from "@/lib/football/season";
import { resetCareerData } from "@/lib/football/careerReset";
import { loadCareers, switchCareer } from "@/lib/football/careers";
import { isCafCup } from "@/lib/football/africa";
import { squadOf, type Player } from "@/lib/football/squads";
import { baseSim, loadSim, withTimeout } from "@/lib/football/strength";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { CAF_NAV } from "@/lib/gameNav";
import {
  CONT_ROUNDS,
  EGYPT_LEAGUE,
  EGYPT_SUPER_ID,
  EGYPT_SUPER_ROUNDS,
  egyptSuperSetup,
  egyptSuperDay,
  egyptSuperGate,
  cafCup,
  contStatus,
  drawGroups,
  fetchContSetup,
  isGroupRound,
  leagueProgress,
  playContRound,
  qualifyFromLeague,
  recordContWin,
  roundLabel,
  settleCont,
  GROUP_NAMES,
  type ContMatch,
  type ContSetup,
  type GroupRow,
  type PlayedContRound,
} from "@/lib/football/continental";
import GsmMark from "@/components/GsmMark";
import CompBackdrop from "@/components/CompBackdrop";
import Icon from "@/components/Icon";
import Flag from "@/components/Flag";
import TrophyCelebration from "@/components/TrophyCelebration";
import GameHud from "@/components/GameHud";
import GameMenu from "@/components/GameMenu";
import MatchOverlay from "@/components/MatchOverlay";
import "../fixtures/fixtures.css";
import "../cup/cup.css";
import "./continental.css";
import "@/app/game/scale.css";

type Manager = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };
type View = "hub" | "bracket";
type Tab = "groups" | "knockout" | "squad";

const clubOf = (id: string) => clubs.find((c) => c.id === id);
const nameOf = (id: string) => clubOf(id)?.name ?? id;

/** What each competition is called on its own screen. */
const TITLES: Record<string, string> = {
  "caf-champions-league": "Champions League",
  "caf-confederation-cup": "Confederation Cup",
  "caf-super-cup": "CAF Super Cup",
  [EGYPT_SUPER_ID]: "Egyptian Super Cup",
};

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

/** A round's short name on the rhythm line: MD1-MD6, QF, SF, Final. */
function shortRound(no: number, compId: string) {
  if (compId === "caf-super-cup") return "The match";
  if (compId === EGYPT_SUPER_ID) return no === 0 ? "Semi" : "Final";
  if (isGroupRound(no)) return `MD${no + 1}`;
  return no === 6 ? "QF" : no === 7 ? "SF" : "Final";
}

export default function ContinentalPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const [manager, setManager] = useState<Manager | null>(null);
  const [setup, setSetup] = useState<ContSetup | null>(null);
  const [rows, setRows] = useState<ContMatch[]>([]);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState<PlayedContRound | null>(null);
  const [view, setView] = useState<View>("hub");
  const [picked, setPicked] = useState<number | null>(null);
  /* the Super Cups keep the page they had before the redesign, tabs and all. They open on the
     knockout tab, which is worked out where the tab is read instead of being pushed in by an
     effect - the page sets no state from an effect body. */
  /* the Egyptian Super Cup waits for its own kick-off, so the page needs a clock */
  const [now, setNow] = useState(() => nowMs());
  /* the Super Cup day is worked out from the last league matchday, never read from the row */
  const [superDay, setSuperDay] = useState<string | null>(null);
  useEffect(() => { const timer = setInterval(() => setNow(nowMs()), 30_000); return () => clearInterval(timer); }, []);
  const [chosenTab, setChosenTab] = useState<Tab | null>(null);
  const tab: Tab =
    chosenTab ?? (setup?.comp_id === "caf-super-cup" || setup?.comp_id === EGYPT_SUPER_ID ? "knockout" : "groups");

  const settle = useCallback(async (uid: string, s: ContSetup) => {
    const next = await settleCont(supabase, uid, s);
    await recordContWin(supabase, uid, s, next);
    setRows(next);
    // the Super Cup day is worked out from the last league matchday, here beside the rows it
    // belongs to, so the wait and the date on screen come from the same read
    const openRound = next.find((m) => m.status === "scheduled")?.round_no ?? 0;
    if (s.comp_id === EGYPT_SUPER_ID) setSuperDay(openRound ? await egyptSuperDay(supabase, uid, s.season, openRound) : null);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/"); return; }
        const { data: contract } = await supabase.from("manager_contracts").select("manager_name, selected_club, selected_league, room_id").eq("user_id", user.id).maybeSingle();
        // a standalone Super Cup is one match between two picked clubs, so it needs no league career
        const superSetup = await fetchContSetup(supabase, user.id, "caf-super-cup");
        if (!contract?.selected_club && !superSetup) { router.replace("/game/leagues"); return; }

        let found: ContSetup | null = null;
        if (superSetup && !contract?.selected_club) {
          found = superSetup;
          if (!cancelled) {
            setUserId(user.id);
            setManager({ manager_name: null, selected_club: superSetup.club_id, selected_league: EGYPT_LEAGUE, room_id: null });
            setSetup(found);
            await settle(user.id, found);
            setLoading(false);
          }
          return;
        }
        if (!contract?.selected_club) { router.replace("/game/leagues"); return; }
        if (isCafCup(contract.selected_league)) {
          found = await fetchContSetup(supabase, user.id, contract.selected_league);
        } else if (contract.selected_league === EGYPT_LEAGUE) {
          const list = await qualifyFromLeague(supabase, user.id, contract.selected_club);
          found = list.find((x) => x.club_id === contract.selected_club) ?? null;
        } else {
          router.replace("/game/dashboard");
          return;
        }
        // a standalone Super Cup is its own competition: fall back to it when the career qualifies for nothing
        if (!found && superSetup) found = superSetup;
        // the Egyptian Super Cup happens at the end of the league season, from the final table
        if (!found && contract?.selected_club && contract.selected_league === EGYPT_LEAGUE) {
          found = await egyptSuperSetup(supabase, user.id, contract.selected_club, contract.room_id ?? null);
        }

        if (cancelled) return;
        setUserId(user.id);
        setManager(contract as Manager);
        setSetup(found);
        if (found) {
          await settle(user.id, found);
          if (found.source === "league") setProgress(await leagueProgress(supabase, user.id, found.season, found.club_id));
        }
      } catch (err) {
        console.error("Continental load error:", err);
        if (!cancelled) setError("Could not load the competition. Run supabase/014_continental.sql first, then try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [router, settle]);

  const myClub = setup?.club_id ?? "";
  const superCup = setup?.comp_id === "caf-super-cup";
  const egyptSuper = setup?.comp_id === EGYPT_SUPER_ID;
  const cup = setup ? (superCup ? { id: "caf-super-cup", name: "CAF Super Cup" } : egyptSuper ? { id: EGYPT_SUPER_ID, name: "Egyptian Super Cup" } : cafCup(setup.comp_id)) : undefined;
  const standalone = setup?.source === "standalone";
  const groups = useMemo(() => (setup && setup.comp_id !== "caf-super-cup" && setup.comp_id !== EGYPT_SUPER_ID ? drawGroups(userId, setup.season, setup.comp_id, setup.egypt) : []), [setup, userId]);
  const status = useMemo(() => (setup && (groups.length || setup.comp_id === "caf-super-cup" || setup.comp_id === EGYPT_SUPER_ID) ? contStatus(rows, myClub, groups, setup.comp_id) : null), [rows, myClub, groups, setup]);
  const next = status?.next ?? null;
  // a continental round opens once the league has played the matchday it follows; the league
  // rests on the continental day itself, so the two never share a day
  const unlockAt = next ? continentalUnlock(next.round_no) : leagueRounds(manager?.selected_league);
  // a Super Cup semi-final opens on its day, and its final only once the semi-finals are played
  const egyptSuperOpen = egyptSuperGate(superDay, now);
  const ready = !!next && (standalone || (egyptSuper ? egyptSuperOpen : continentalOpen(progress, next.round_no)));
  const finished = !!status?.final;

  /* ---- the team on the pitch: the same read the league match makes ----
     A continental match is played with `loadSim(..., matchday: null)`: today's squads, signings
     and training included, the saved eleven and the saved tactic. The screen reads exactly that,
     on every open, so a transfer or a training session made anywhere shows here as it will play. */
  const [live, setLive] = useState<Player[] | null>(null);
  const [bonus, setBonus] = useState(0);

  const readTeam = useCallback(async () => {
    if (!userId || !setup?.club_id) return;
    // a competition played on its own uses the club as it ships: nothing of his career reaches it
    if (setup.source === "standalone") return;
    try {
      const sim = await withTimeout(loadSim(supabase, { userId, clubId: setup.club_id, roomId: manager?.room_id ?? null, season: setup.season, matchday: null, leagueId: manager?.selected_league, readOnly: true }), 8000);
      setLive(sim.squads?.[setup.club_id] ?? null);
      setBonus(sim.bonus?.[setup.club_id] ?? 0);
    } catch {
      setLive((cur) => cur ?? squadOf(setup.club_id));
    }
  }, [userId, setup?.club_id, setup?.season, manager?.room_id, manager?.selected_league]);

  useEffect(() => { void readTeam(); }, [readTeam]);
  // a transfer or a training session finished on another screen shows the moment this one is back
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") void readTeam(); };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [readTeam]);

  const baseTeam = setup?.source === "standalone";
  // a competition played on its own uses the club as it ships: nothing of his career reaches it
  const liveFor = baseTeam ? null : live;
  const bonusFor = baseTeam ? 0 : bonus;
  const mySquad = useMemo(
    () => [...(baseTeam ? squadOf(myClub) : liveFor && liveFor.length ? liveFor : squadOf(myClub))].sort((a, b) => b.rating - a.rating),
    [myClub, liveFor, baseTeam]
  );
  const elevenReady = useMemo(
    () => (baseTeam ? !!mySquad.length : !!(userId && myClub && mySquad.length && exactSavedEleven(userId, myClub, mySquad))),
    [userId, myClub, mySquad, baseTeam]
  );

  const entrance = entranceFixture("continental", next, myClub, `${cup?.name ?? "Continental cup"} · ${next && setup ? roundLabel(next.round_no, setup.comp_id) : ""}`);
  const showEntrance = useStadiumKickoff(entrance, !!(ready && !playing && !saving));
  const requestKickoff = () => {
    if (!ready || saving) return;
    // a competition of its own plays the club as it ships, so it needs no saved eleven
    if (!standalone && (!liveFor?.length || !exactSavedEleven(userId, myClub, mySquad))) { setError("Save an eligible starting eleven in Lineups before playing."); router.push("/game/squad"); return; }
    showEntrance(() => void startMatch());
  };
  useEffect(() => {
    if (!loading && next && setup && userId && takeDashboardKickoff("/game/continental", next.id, userId) && ready) void startMatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, next?.id, setup, userId, ready]);

  async function startMatch() {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      // a manager with no league career has no transfer or fitness state yet: the squads alone decide it
      // a competition of its own is played with the club as it ships, exactly as its screen shows
      const sim = standalone ? baseSim(rows, myClub) : await loadSim(supabase, { userId, clubId: myClub, roomId: null, season: setup!.season, matchday: null, leagueId: manager?.selected_league }).catch(() => undefined);
      // matches are played by the server; the Super Cup is one match but it is a match like any other
      const served = await withTimeout(playRoundOnServer(supabase, "cont", setup!.season, next.round_no, setup!.comp_id, ownPrefs(userId)), 25000);
      const res = await playContRound(supabase, rows, next.round_no, myClub, userId, sim, served);
      setPlaying(res);
    } catch (err) {
      console.error("Continental match error:", err);
      setError(`The match could not start. ${err instanceof Error ? err.message : "Check your connection and try again."}`);
    } finally {
      setSaving(false);
    }
  }

  async function closeMatch() {
    setPlaying(null);
    if (setup) {
      try { await settle(userId, setup); } catch { /* refreshes on the next visit */ }
      void readTeam();
    }
  }

  /** The competition is over: its slot goes away and you go back to your other team. */
  async function finishCareer() {
    if (!setup || !manager || saving) return;
    setSaving(true);
    try {
      await resetCareerData(supabase, userId, setup.comp_id, setup.club_id);
      const others = (await loadCareers(supabase, userId)).filter((c) => c.league_id !== setup.comp_id);
      if (others.length) {
        await switchCareer(supabase, userId, { selected_league: manager.selected_league, selected_club: manager.selected_club, room_id: manager.room_id ?? null }, others[0]);
        router.push("/game/myteams");
      } else {
        router.push("/game/leagues");
      }
    } catch (err) {
      console.error(err);
      setError("Could not close this competition. Try again.");
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Opening the competition...</p>
      </main>
    );
  }

  const back = () => router.push("/game/myteams");

  // the standalone Super Cup needs no league career: it is one match between two picked clubs
  if (!setup || !cup || !status || (!manager && !superCup)) {
    return (
      <main className="cf cf--gold">
        {/* the way back is in the header on every other competition screen: this one had none */}
        <GameHud onBack={back} menu={<GameMenu items={CAF_NAV} />} />
        <div className="cf-empty-card">
          <p>{error || "No continental competition yet. Finish the Egyptian league season in the top four and you qualify for the CAF Champions League (1st-2nd) or the Confederation Cup (3rd-4th) in the next season."}</p>
          <p>The Egyptian Super Cup is the other way in: the top four of your league at the end of the season play it there and then, first against fourth and second against third, then the final.</p>
          <button type="button" className="cf-play" onClick={back}>Back to my teams</button>
        </div>
      </main>
    );
  }

  const compId = setup.comp_id;
  /* Only the Champions League and the Confederation Cup wear the Interclub design. The two Super
     Cups keep the page they had before this branch, unchanged. */
  if (compId !== "caf-champions-league" && compId !== "caf-confederation-cup") {
  const nextHome = next ? clubOf(next.home_club) : null;
  const nextAway = next ? clubOf(next.away_club) : null;
  const knockout = (superCup ? [{ no: 0, label: "The match", ties: 1 }] : egyptSuper ? EGYPT_SUPER_ROUNDS.map((r) => ({ ...r })) : CONT_ROUNDS.filter((r) => r.no >= 6)).map((r) => ({ ...r, matches: rows.filter((m) => m.round_no === r.no) }));
  const theme = cup.id === "caf-champions-league" ? { "--cn1": "#caa24a", "--cn2": "#5b3a00" } : { "--cn1": "#e5cf2a", "--cn2": "#1d6b3a" };

  return (
    <main className="fx cp cn gx-grain" style={theme as React.CSSProperties}>
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />
      <CompBackdrop comp={cup.id} />
      {finished && <TrophyCelebration />}

      <GameHud season={seasonLabel(setup.season)} onBack={back} />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <img className="cn-emblem" src={`/league-logos/${cup.id}.png`} alt="" />
            <h1>
              <span className="gx-slant">{superCup ? "Super" : egyptSuper ? "Egyptian" : cup.id === "caf-champions-league" ? "Champions" : "Confederation"}</span>
              <span className="gx-slant">{egyptSuper ? "Super Cup" : superCup ? "Cup" : cup.id === "caf-champions-league" ? "League" : "Cup"}</span>
            </h1>
            <p>
              {egyptSuper
                ? "The top four of your league at the end of the season: first against fourth, second against third, then the final. Level after 90 minutes plays thirty minutes of extra time, and a shoot-out only if it is still level."
                : superCup
                ? "One match: the Champions League winner against the Confederation Cup winner. Level after 90 minutes plays thirty minutes of extra time, and a shoot-out only if it is still level."
                : "16 clubs in four groups of four, home and away. The top two of each group go through to the quarter-finals, then the semi-finals and the final."}
              {superCup || egyptSuper ? "" : standalone ? " Your own career: play every round when you are ready." : " It runs alongside your Egyptian league season: the CAF rounds open once your league season is over."}
            </p>
          </div>

          {next ? (
            <article className="fx-next gx-cut" aria-label="Your next match">
              <header>
                <span>{roundLabel(next.round_no, setup.comp_id)}</span>
                <time>{ready ? "Ready" : egyptSuper && superDay ? `${formatKickoffDay(superDay)} · kick-off ${formatKickoffClock(superDay)}` : `After league match ${unlockAt}`}</time>
              </header>
              <div className="fx-versus">
                <div className="fx-team">
                  {nextHome && <img src={nextHome.logo} alt="" />}
                  <strong>{nextHome?.name}</strong>
                  <small>{next.home_club === myClub ? "Your club" : "Home"}</small>
                </div>
                <i>V</i>
                <div className="fx-team">
                  {nextAway && <img src={nextAway.logo} alt="" />}
                  <strong>{nextAway?.name}</strong>
                  <small>{next.away_club === myClub ? "Your club" : "Away"}</small>
                </div>
              </div>
              {!ready && (egyptSuper ? (
                <p className="cn-lock">
                  {roundLabel(next.round_no, EGYPT_SUPER_ID)} · {superDay ? `${formatKickoffDay(superDay)} at ${formatKickoffClock(superDay)}` : "date to be set"}.
                  {next.round_no === 1 ? " It opens once both semi-finals are played." : " It opens on its day."}
                </p>
              ) : (
                <p className="cn-lock">League matches played: {progress} of {unlockAt}. This round opens once the league has played matchday {unlockAt}, {daysToContinental(progress, next.round_no)} day{daysToContinental(progress, next.round_no) === 1 ? "" : "s"} from now; the league rests on the continental day.</p>
              ))}
              <button type="button" className={`gx-btn fx-start ${ready ? "is-ready" : ""}`} disabled={!ready || saving} onClick={requestKickoff}>
                {saving ? "Starting..." : ready ? "Start match" : "Locked"}
              </button>
              {error && <p className="fx-error" role="alert">{error}</p>}
            </article>
          ) : (
            <article className="fx-next fx-done gx-cut" aria-label="Your competition">
              {status.champion ? (
                <>
                  <img className="cp-win" src={`/trophies/${cup.id}.png`} alt="" />
                  <h2>{superCup ? "You won the Super Cup." : egyptSuper ? "You won the Egyptian Super Cup." : "Champions of Africa"}</h2>
                  <p>The trophy is in your cabinet.</p>
                </>
              ) : status.eliminated ? (
                <>
                  <Icon name="close" size={30} />
                  <h2>{status.last?.round_no === 8 ? "Runners-up" : "Knocked out"}</h2>
                  <p>{superCup ? "You lost the Super Cup." : egyptSuper ? (status.last?.round_no === 1 ? "You lost the final. So close." : "You went out in the semi-finals.") : status.outInGroup ? "Your run ended in the group stage." : status.last?.round_no === 8 ? "You lost the final. So close." : `Your run ended in the ${status.last ? roundLabel(status.last.round_no, setup.comp_id) : "knockouts"}.`}</p>
                </>
              ) : (
                <>
                  <Icon name="calendar" size={30} />
                  <h2>Waiting</h2>
                  <p>Your next tie appears when the round before it is finished.</p>
                </>
              )}
              {(finished || status.eliminated) && (
                standalone ? (
                  <button type="button" className="gx-btn fx-start is-ready" disabled={saving} onClick={finishCareer}>
                    {saving ? "Closing..." : "Finish and go back to your team"}
                  </button>
                ) : (
                  <button type="button" className="gx-btn fx-start is-ready" onClick={back}>Back to my teams</button>
                )
              )}
              {error && <p className="fx-error" role="alert">{error}</p>}
            </article>
          )}
        </section>

        {/* the squad and the eleven live in the game menu: a competition screen offers no second way in */}
        {!egyptSuper && (
          <nav className="cn-tools" aria-label="Your team">
            <Link href="/game/squad">Lineup</Link>
            <Link href="/game/tactics">Tactics</Link>
          </nav>
        )}

        <nav className="cn-tabs" role="tablist" aria-label="Competition views">
          {(superCup ? ([["knockout", "The match"], ["squad", "Your squad"]] as [Tab, string][]) : ([["groups", "Groups"], ["knockout", "Knockout"], ...(egyptSuper ? [] : [["squad", "Your squad"] as [Tab, string]])] as [Tab, string][])).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setChosenTab(id)}>{label}</button>
          ))}
        </nav>

        {tab === "groups" && (
          <section className="cn-groups" aria-label="Group tables">
            {status.tables.map((table, g) => (
              <div className={`cn-group ${g === status.myGroup ? "is-mine" : ""}`} key={g}>
                <h3>Group {GROUP_NAMES[g]}</h3>
                <table>
                  <thead><tr><th>#</th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead>
                  <tbody>
                    {table.map((r, i) => {
                      const c = clubOf(r.clubId);
                      return (
                        <tr key={r.clubId} className={`${i < 2 ? "is-through" : ""} ${r.clubId === myClub ? "is-me" : ""}`}>
                          <td>{i + 1}</td>
                          <td><span className="cn-club">{c && <img src={c.logo} alt="" />}<em>{c?.name ?? r.clubId}</em></span></td>
                          <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                          <td>{r.gd > 0 ? `+${r.gd}` : r.gd}</td><td><b>{r.points}</b></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}

        {tab === "knockout" && (
          <section className="cp-bracket" aria-label="Knockout bracket">
            <div className="cp-scroll" tabIndex={0}>
              {knockout.map((round) => (
                <div className="cp-round" key={round.no}>
                  <header><strong>{round.label}</strong><small>{!standalone ? "After the league season" : ""}</small></header>
                  {round.matches.length > 0
                    ? round.matches.map((m) => <Tie key={m.id} match={m} myClub={myClub} />)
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
        )}

        {tab === "squad" && !egyptSuper && (
          <section className="cn-squad" aria-label="Your squad">
            {(["GK", "DF", "MF", "FW"] as const).map((pos) => (
              <div key={pos} className="cn-pos">
                <h3>{{ GK: "Goalkeepers", DF: "Defenders", MF: "Midfielders", FW: "Forwards" }[pos]}</h3>
                {mySquad.filter((p) => p.position === pos).map((p) => (
                  <div className="cn-player" key={p.id}>
                    <span className="cn-no">{p.number ?? "-"}</span>
                    <strong><Flag code={p.nationality} />{p.name}</strong>
                    <small>{p.nationality} · {p.age}</small>
                    <b>{p.rating}</b>
                  </div>
                ))}
              </div>
            ))}
          </section>
        )}
      </div>

      {playing?.mine && (
        <MatchOverlay
          homeClub={playing.mine.match.home_club}
          awayClub={playing.mine.match.away_club}
          homeXi={playing.mine.result.homeXi}
          awayXi={playing.mine.result.awayXi}
          homeScore={playing.mine.result.home_score}
          awayScore={playing.mine.result.away_score}
          events={playing.mine.result.events}
          penalties={playing.mine.result.pens_home !== null ? [playing.mine.result.pens_home, playing.mine.result.pens_away ?? 0] : null}
          myClub={myClub}
          label={`${cup.name} · ${roundLabel(playing.mine.match.round_no, setup.comp_id)}`}
          othersTitle={`Other results, ${roundLabel(playing.mine.match.round_no, setup.comp_id)}`}
          others={playing.others.map(({ match }) => ({
            id: match.id,
            home_club: match.home_club,
            away_club: match.away_club,
            home_score: match.home_score,
            away_score: match.away_score,
            pens: match.pens_home !== null ? `pens ${match.pens_home}-${match.pens_away}` : undefined,
          }))}
          closeLabel="Back to the competition"
          onClose={closeMatch}
        />
      )}
    </main>
  );
  }
  const interclub = isCafCup(compId);
  const tone = compId === "caf-champions-league" ? "cf--gold" : "cf--yellow";
  const platform = true;
  const title = TITLES[compId] ?? cup.name;
  const trophy = `/trophies/${cup.id}.png`;
  const shownView: View = view;

  const nextHome = next ? clubOf(next.home_club) : null;
  const nextAway = next ? clubOf(next.away_club) : null;

  const rounds = superCup
    ? [{ no: 0, label: "The match" }]
    : egyptSuper
      ? EGYPT_SUPER_ROUNDS.map((r) => ({ no: r.no, label: r.label }))
      : CONT_ROUNDS.map((r) => ({ no: r.no, label: r.label }));
  const tiesIn = (no: number) =>
    superCup ? 1 : egyptSuper ? (EGYPT_SUPER_ROUNDS.find((r) => r.no === no)?.ties ?? 1) : (CONT_ROUNDS.find((r) => r.no === no)?.ties ?? 1);

  const stateOf = (no: number) => {
    const matches = rows.filter((m) => m.round_no === no);
    if (matches.length && matches.every((m) => m.status === "completed")) return "played";
    if (next && next.round_no === no) return "now";
    if (next && no > next.round_no) return "locked";
    return "locked";
  };

  const shownNo = picked ?? next?.round_no ?? status.last?.round_no ?? rounds[0]?.no ?? 0;
  const shown = rounds.find((r) => r.no === shownNo) ?? rounds[0];
  const shownMatches = rows.filter((m) => m.round_no === shownNo).sort((a, b) => a.slot - b.slot);

  const myTable: GroupRow[] | null = status.myGroup >= 0 ? status.tables[status.myGroup] : null;
  const otherTables = status.tables.map((table, i) => ({ name: GROUP_NAMES[i], table })).filter((_, i) => i !== status.myGroup);

  /** The last few group results of a club, oldest first: the form the table shows. */
  const formOf = (clubId: string) =>
    rows
      .filter((m) => isGroupRound(m.round_no) && m.status === "completed" && (m.home_club === clubId || m.away_club === clubId))
      .sort((a, b) => a.round_no - b.round_no)
      .slice(-5)
      .map((m) => {
        const mine = (m.home_club === clubId ? m.home_score : m.away_score) ?? 0;
        const theirs = (m.home_club === clubId ? m.away_score : m.home_score) ?? 0;
        return mine > theirs ? "W" : mine < theirs ? "L" : "D";
      });

  const stageText = next
    ? roundLabel(next.round_no, compId)
    : finished
      ? status.champion ? "Champions" : "Campaign over"
      : "Waiting";

  const chip = status.champion
    ? "Champions"
    : status.eliminated
      ? "Knocked out"
      : next
        ? ready ? "Ready to play" : `Opens after league match ${unlockAt}`
        : "Waiting";
  const when = next?.kickoff_at ? formatKickoffDay(next.kickoff_at) : next ? roundLabel(next.round_no, compId) : "";

  const bracketRounds = superCup
    ? [{ no: 0, label: "The match" }]
    : egyptSuper
      ? EGYPT_SUPER_ROUNDS.map((r) => ({ no: r.no, label: r.label }))
      : CONT_ROUNDS.filter((r) => r.no >= 6).map((r) => ({ no: r.no, label: r.label }));

  return (
    <main className={`cf ${tone} gx-grain`}>
      <div className="cf-glow" aria-hidden="true" />
      {finished && <TrophyCelebration />}

      <GameHud season={seasonLabel(setup.season)} onBack={back} menu={<GameMenu items={CAF_NAV} />} />

      <header className="cf-head">
        <img className="cf-mark" src={`/league-logos/${cup.id}.png`} alt={cup.name} />
        <div className="cf-head-text">
          <p className="cf-kicker">
            <span>{interclub || superCup ? "CAF Interclub" : "Egypt"}</span>
            <i>·</i>
            <span>{seasonLabel(setup.season)}</span>
            <i>·</i>
            <span className="cf-stage">{stageText}</span>
          </p>
          <h1>{title}</h1>
          {platform && <p className="cf-platform">The Heartbeat of African Football</p>}
        </div>
        <img className="cf-cup" src={trophy} alt="" />
        <HeartbeatWave className="cf-head-wave" lines={4} />
      </header>

      {(
        <div className="cf-tabs" role="tablist" aria-label="Competition views">
          <button type="button" role="tab" aria-selected={view === "hub"} onClick={() => setView("hub")}>Groups &amp; fixtures</button>
          <button type="button" role="tab" aria-selected={view === "bracket"} onClick={() => setView("bracket")}>Knockout</button>
        </div>
      )}

      {shownView === "hub" ? (
        <div className="cf-body">
          <section className="cf-hero" aria-label="Your next match">
            <div className="cf-hero-top">
              <span className="cf-chip" data-state={status.eliminated ? "out" : "in"}>{chip}</span>
              {when && <span className="cf-when">{when}</span>}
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
                    <span className="cf-gate">{ready ? "Ready" : `After league match ${unlockAt}`}</span>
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
                {!ready && (
                  <p className="cf-note">
                    League matches played: {progress} of {unlockAt}. This round opens once the league has played matchday {unlockAt}, {daysToContinental(progress, next.round_no)} day{daysToContinental(progress, next.round_no) === 1 ? "" : "s"} from now; the league rests on the continental day.
                  </p>
                )}
              </>
            ) : (
              <div className="cf-done">
                {status.champion ? (
                  <>
                    <img className="cf-done-cup" src={trophy} alt="" />
                    <h2>{superCup ? "You won the Super Cup." : egyptSuper ? "You won the Egyptian Super Cup." : "Champions of Africa"}</h2>
                    <p>The trophy is in your cabinet.</p>
                  </>
                ) : status.eliminated ? (
                  <>
                    <h2>{status.last?.round_no === 8 ? "Runners-up" : "Knocked out"}</h2>
                    <p>{superCup ? "You lost the Super Cup." : egyptSuper ? (status.last?.round_no === 1 ? "You lost the final. So close." : "You went out in the semi-finals.") : status.outInGroup ? "Your run ended in the group stage." : status.last?.round_no === 8 ? "You lost the final. So close." : `Your run ended in the ${status.last ? roundLabel(status.last.round_no, compId) : "knockouts"}.`}</p>
                  </>
                ) : (
                  <>
                    <h2>Waiting</h2>
                    <p>Your next tie appears when the round before it is finished.</p>
                  </>
                )}
                {(finished || status.eliminated) && (
                  standalone ? (
                    <button type="button" className="cf-play" disabled={saving} onClick={finishCareer}>
                      {saving ? "Closing..." : "Finish and go back to your team"}
                    </button>
                  ) : (
                    <button type="button" className="cf-play" onClick={back}>Back to my teams</button>
                  )
                )}
              </div>
            )}
            {error && <p className="cf-error" role="alert">{error}</p>}
          </section>

          <nav className="cf-rounds" aria-label="Rounds">
            {rounds.map((r) => {
              const state = stateOf(r.no);
              const gate = !superCup && !egyptSuper && state === "locked" ? continentalUnlock(r.no) : null;
              return (
                <button
                  key={r.no}
                  type="button"
                  className="cf-round"
                  data-state={state}
                  data-on={r.no === shownNo || undefined}
                  onClick={() => setPicked(r.no)}
                  aria-label={`${r.label}${gate ? `, opens after league match ${gate}` : ""}`}
                >
                  <span>{shortRound(r.no, compId)}</span>
                  {gate !== null && <em>{gate}</em>}
                </button>
              );
            })}
          </nav>

          <section className="cf-card cf-fixtures" aria-label="Matches">
            <header>
              <h2>{shown.label}</h2>
              <span>{shownMatches[0]?.kickoff_at ? formatKickoffDay(shownMatches[0].kickoff_at) : "Date to be set"}</span>
            </header>
            <ul>
              {shownMatches.map((m) => {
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
              {Array.from({ length: Math.max(0, tiesIn(shownNo) - shownMatches.length) }).map((_, i) => (
                <li key={`tbd-${i}`} className="cf-row cf-row--tbd">
                  <span className="cf-club cf-club--home"><strong>To be decided</strong></span>
                  <span className="cf-vs">v</span>
                  <span className="cf-club cf-club--away"><strong>To be decided</strong></span>
                </li>
              ))}
            </ul>
          </section>

          {myTable && (
            <section className="cf-card cf-table" aria-label="Your group">
              <header>
                <h2>Group {GROUP_NAMES[status.myGroup]}</h2>
                <span>Top two go through</span>
              </header>
              <table>
                <thead>
                  <tr><th>#</th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th className="cf-formcol">Form</th></tr>
                </thead>
                <tbody>
                  {myTable.map((r, i) => (
                    <tr key={r.clubId} data-through={i < 2 || undefined} data-me={r.clubId === myClub || undefined}>
                      <td>{i + 1}</td>
                      <td>
                        <span className="cf-club">
                          {clubOf(r.clubId) && <img src={clubOf(r.clubId)!.logo} alt="" width={20} height={20} />}
                          <strong>{nameOf(r.clubId)}</strong>
                        </span>
                      </td>
                      <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                      <td>{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                      <td className="cf-pts">{r.points}</td>
                      <td className="cf-formcol">
                        <span className="cf-form">{formOf(r.clubId).map((f, k) => <i key={k} data-r={f} />)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {otherTables.length > 0 && (
            <section className="cf-card cf-others" aria-label="The other groups">
              <header><h2>The other groups</h2><span>Winners and runners-up reach the quarter-finals</span></header>
              <div className="cf-others-grid">
                {otherTables.map((g) => (
                  <div key={g.name} className="cf-mini">
                    <h3>{g.name}</h3>
                    <ol>
                      {g.table.map((r, k) => (
                        <li key={r.clubId} data-through={k < 2 || undefined} data-me={r.clubId === myClub || undefined}>
                          {clubOf(r.clubId) && <img src={clubOf(r.clubId)!.logo} alt="" width={16} height={16} />}
                          <span>{nameOf(r.clubId)}</span>
                          <b>{r.points}</b>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="cf-body cf-bracket">
          <section className="cf-card cf-bracket-card" aria-label="Knockout bracket">
            <header>
              <h2>The road to the trophy</h2>
              <span>{superCup ? "One match" : "One match per tie, penalties if level"}</span>
            </header>
            <div className="cf-br">
              {bracketRounds.map((round, col) => {
                const ties = rows.filter((m) => m.round_no === round.no).sort((a, b) => a.slot - b.slot);
                return (
                  <div key={round.no} className="cf-br-col" data-col={col}>
                    <h3>{round.label}</h3>
                    {ties.map((m) => {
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
                          {m.pens_home !== null && (
                            <p className="cf-br-legs"><span>pens {m.pens_home}–{m.pens_away}</span></p>
                          )}
                        </article>
                      );
                    })}
                    {Array.from({ length: Math.max(0, tiesIn(round.no) - ties.length) }).map((_, i) => (
                      <div key={`tbd-${i}`} className="cf-br-tie is-tbd">
                        <div className="cf-br-team"><span>To be decided</span></div>
                        <div className="cf-br-team"><span>To be decided</span></div>
                      </div>
                    ))}
                    {col < bracketRounds.length - 1 && <HeartbeatWave className="cf-br-wave" lines={1} />}
                  </div>
                );
              })}
              <div className="cf-br-col cf-br-prize">
                <img src={trophy} alt="" />
                <span>{title}</span>
              </div>
            </div>
          </section>
        </div>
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
          penalties={playing.mine.result.pens_home !== null ? [playing.mine.result.pens_home, playing.mine.result.pens_away ?? 0] : null}
          myClub={myClub}
          label={`${cup.name} · ${roundLabel(playing.mine.match.round_no, setup.comp_id)}`}
          othersTitle={`Other results, ${roundLabel(playing.mine.match.round_no, setup.comp_id)}`}
          others={playing.others.map(({ match }) => ({
            id: match.id,
            home_club: match.home_club,
            away_club: match.away_club,
            home_score: match.home_score,
            away_score: match.away_score,
            pens: match.pens_home !== null ? `pens ${match.pens_home}-${match.pens_away}` : undefined,
          }))}
          closeLabel="Back to the competition"
          onClose={closeMatch}
        />
      )}
    </main>
  );
}

function Tie({ match, myClub }: { match: ContMatch; myClub: string }) {
  const done = match.status === "completed";
  const mine = match.home_club === myClub || match.away_club === myClub;
  const side = (id: string, score: number | null, pens: number | null) => {
    const club = clubOf(id);
    const won = done && match.winner === id;
    return (
      <div className={`cp-side ${won ? "is-won" : done ? "is-lost" : ""} ${id === myClub ? "is-me" : ""}`}>
        {club && <img src={club.logo} alt="" />}
        <span>{club?.name ?? id}</span>
        {done && <b>{score}{pens !== null && <sup>({pens})</sup>}</b>}
      </div>
    );
  };
  return (
    <div className={`cp-tie ${mine ? "is-mine" : ""}`}>
      {side(match.home_club, match.home_score, match.pens_home)}
      {side(match.away_club, match.away_score, match.pens_away)}
    </div>
  );
}
