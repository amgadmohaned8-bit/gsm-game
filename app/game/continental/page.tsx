"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { exactSavedEleven, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

import Flag from "@/components/Flag";
import Link from "next/link";
import { continentalOpen, continentalUnlock, leagueRounds } from "@/lib/football/leagueGate";
import { daysToContinental } from "@/lib/football/schedule";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { seasonLabel } from "@/lib/football/season";
import { resetCareerData } from "@/lib/football/careerReset";
import { loadCareers, switchCareer } from "@/lib/football/careers";
import { isCafCup } from "@/lib/football/africa";
import { squadOf, type Player } from "@/lib/football/squads";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { loadTransferState } from "@/lib/football/transfers";
import {
  CONT_ROUNDS,
  CONT_UNLOCK,
  EGYPT_LEAGUE,
  EGYPT_SUPER_ID,
  EGYPT_SUPER_ROUNDS,
  egyptSuperSetup,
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
  type PlayedContRound,
} from "@/lib/football/continental";
import GsmMark from "@/components/GsmMark";
import CompBackdrop from "@/components/CompBackdrop";
import TrophyCelebration from "@/components/TrophyCelebration";
import GameHud from "@/components/GameHud";
import Icon from "@/components/Icon";
import MatchOverlay from "@/components/MatchOverlay";
import "../fixtures/fixtures.css";
import "../cup/cup.css";
import "./continental.css";
import "@/app/game/scale.css";

type Manager = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };
type Tab = "groups" | "knockout" | "squad";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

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
  const [tab, setTab] = useState<Tab>("groups");
  // the Super Cup has no group tables; it opens on its one match
  useEffect(() => { if (setup?.comp_id === "caf-super-cup" || setup?.comp_id === EGYPT_SUPER_ID) setTab("knockout"); }, [setup?.comp_id]);

  const settle = useCallback(async (uid: string, s: ContSetup) => {
    const next = await settleCont(supabase, uid, s);
    await recordContWin(supabase, uid, s, next);
    setRows(next);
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

  // the squad as it is today, signings included
  const [live, setLive] = useState<Player[] | null>(null);
  useEffect(() => {
    if (!userId || !setup?.club_id) return;
    let off = false;
    void loadTransferState(supabase, userId, setup.club_id, setup.season, null, manager?.selected_league)
      .then((st) => { if (!off) setLive(st.squads[setup.club_id] ?? null); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [userId, setup?.club_id, setup?.season, manager?.selected_league]);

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
  const ready = !!next && (standalone || egyptSuper || continentalOpen(progress, next.round_no));
  const finished = !!status?.final;
  const mySquad = useMemo(() => [...(live && live.length ? live : squadOf(myClub))].sort((a, b) => b.rating - a.rating), [myClub, live]);

  const entrance=entranceFixture("continental",next,myClub,`${cup?.name??"Continental cup"} · ${next&&setup?roundLabel(next.round_no,setup.comp_id):""}`);
  const showEntrance=useStadiumKickoff(entrance,!!(ready&&!playing&&!saving));
  const requestKickoff=()=>{
    if(!ready||saving)return;
    if(!live?.length||!exactSavedEleven(userId,myClub,mySquad)){setError("Save an eligible starting eleven in Lineups before playing.");router.push("/game/squad");return;}
    showEntrance(()=>void startMatch());
  };
  useEffect(()=>{
    if(!loading&&next&&setup&&userId&&takeDashboardKickoff("/game/continental",next.id,userId)&&ready)void startMatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[loading,next?.id,setup,userId,ready]);

  async function startMatch() {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      // a manager with no league career has no transfer or fitness state yet: the squads alone decide it
      const sim = await loadSim(supabase, { userId, clubId: myClub, roomId: null, season: setup!.season, matchday: null, leagueId: manager?.selected_league }).catch(() => undefined);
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
      <main className="fx-loading">
        <p>{error || "No continental competition yet. Finish the Egyptian league season in the top four and you qualify for the CAF Champions League (1st-2nd) or the Confederation Cup (3rd-4th) in the next season."}</p>
        <p>The Egyptian Super Cup is the other way in: the top four of your league at the end of the season play it there and then, first against fourth and second against third, then the final.</p>
        <button type="button" onClick={() => router.push("/game/myteams")}>Back to my teams</button>
      </main>
    );
  }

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
              <span className="gx-slant">{superCup || egyptSuper ? "Cup" : cup.id === "caf-champions-league" ? "League" : "Cup"}</span>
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
                <time>{ready ? "Ready" : `After league match ${unlockAt}`}</time>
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
              {!ready && <p className="cn-lock">League matches played: {progress} of {unlockAt}. This round opens once the league has played matchday {unlockAt}, {daysToContinental(progress, next.round_no)} day{daysToContinental(progress, next.round_no) === 1 ? "" : "s"} from now; the league rests on the continental day.</p>}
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

        <nav className="cn-tools" aria-label="Your team">
          <Link href="/game/squad">Lineup</Link>
          <Link href="/game/tactics">Tactics</Link>
        </nav>

        <nav className="cn-tabs" role="tablist" aria-label="Competition views">
          {(superCup ? ([["knockout", "The match"], ["squad", "Your squad"]] as [Tab, string][]) : ([["groups", "Groups"], ["knockout", "Knockout"], ["squad", "Your squad"]] as [Tab, string][])).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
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

        {tab === "squad" && (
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
