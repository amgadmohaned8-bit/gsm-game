"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { useKickoffRoster, takeDashboardKickoff } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

/**
 * The Egyptian Super Cup: the top four of the final table play 1v4 and 2v3,
 * then the final, as two matches back to back when the league season is done.
 * The entry appears once the league season is played out; until then it says it
 * has not opened yet.
 *
 * In a room the competition belongs to the room (play-caf writes it, every
 * member sees the same ties), so this screen reads the room's own rows. A
 * manager with no room reads his own. There is only ever one Super Cup.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DxBar from "@/components/DxBar";
import TeamSheet from "@/components/TeamSheet";
import MatchOverlay from "@/components/MatchOverlay";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { clubBlockStyle } from "@/lib/football/crestColors";
import {
  leagueProgress, EGYPT_LEAGUE, settleCont, recordContWin, playContRound,
  type ContMatch, type ContSetup, type PlayedContRound, roundLabel, egyptSuperDay, egyptSuperGate,
} from "@/lib/football/continental";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { leagueSeasonOver } from "@/lib/football/leagueGate";
import { formatKickoffClock, formatKickoffDay } from "@/lib/football/schedule";
import { nowMs } from "@/lib/serverTime";
import { fetchShared, sharedRoundLabel, type SharedTie } from "@/lib/football/cafShared";
import { activeSeason } from "@/lib/football/season";
import CupLeaders from "@/components/CupLeaders";
import { computeCupStats, type CupTie } from "@/lib/football/cupStats";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { squadOf } from "@/lib/football/squads";
import "./supercup.css";

type Tie = { home: string; away: string; label: string; mine: boolean; kickoff?: string };

/** the day of every round on the page, worked out from the last league matchday */
async function superDaysFor(client: Parameters<typeof egyptSuperDay>[0], userId: string, season: string, rows: ContMatch[]): Promise<Record<number, string>> {
  const days: Record<number, string> = {};
  for (const round of Array.from(new Set(rows.map((m) => m.round_no)))) {
    const day = await egyptSuperDay(client, userId, season, round);
    if (day) days[round] = day;
  }
  return days;
}
type View = { open: boolean; ties: Tie[]; myClub: string | null; season: string | null };

type Room = {
  roomId: string;
  season: string;
  myClub: string;
  managerName: string | null;
  seasonOver: boolean;
  seeded: boolean;
  status: string;
  winner: string | null;
  ties: SharedTie[];
};

type Result = { home_score: number; away_score: number; events?: unknown; pens_home: number | null; pens_away: number | null };

const DEMO_TIES: Tie[] = [
  { home: "zamalek", away: "zed", label: "Semi-final", mine: true, kickoff: "20:00" },
  { home: "al-ahly", away: "pyramids", label: "Semi-final", mine: false, kickoff: "22:00" },
];

export default function SuperCupPage() {
  const router = useRouter();
  const params = useSearchParams();
  // the design preview is opt-in through an env var that production never sets
  const demo = process.env.NEXT_PUBLIC_SUPER_CUP_DEMO === "1" ? params.get("demo") : null;
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<{ squad: ReturnType<typeof squadOf>; fitness: Record<string, number>; tie: SharedTie } | null>(null);
  const [playing, setPlaying] = useState<{ tie: SharedTie; result: Result } | null>(null);
  // his own career's competition: the rows live in continental_matches, the same as the other cups
  const [userId, setUserId] = useState("");
  const [soloSetup, setSoloSetup] = useState<ContSetup | null>(null);
  const [soloRows, setSoloRows] = useState<ContMatch[]>([]);
  /* the Super Cup days come from the last league matchday, computed, never from the row */
  const [superDays, setSuperDays] = useState<Record<number, string>>({});
  const [soloSheet, setSoloSheet] = useState<{ squad: ReturnType<typeof squadOf>; fitness: Record<string, number>; match: ContMatch } | null>(null);
  const [soloPlaying, setSoloPlaying] = useState<PlayedContRound | null>(null);
  const [soloBusy, setSoloBusy] = useState(false);

  const loadRoom = useCallback(async (roomId: string, myClub: string, managerName: string | null) => {
    const season = await activeSeason(supabase, (await supabase.auth.getUser()).data.user?.id ?? "", EGYPT_LEAGUE);
    const shared = await fetchShared(supabase, roomId, "egypt-super-cup", season);
    const played = await leagueProgress(supabase, (await supabase.auth.getUser()).data.user?.id ?? "", season, myClub);
    setRoom({
      roomId,
      season,
      myClub,
      managerName,
      seasonOver: leagueSeasonOver(played, EGYPT_LEAGUE),
      seeded: shared.ties.length > 0,
      status: shared.competition?.status ?? "open",
      winner: shared.competition?.winner_club ?? null,
      ties: shared.ties,
    });
  }, []);

  useEffect(() => {
    if (demo) {
      setView({ open: demo === "open", ties: DEMO_TIES, myClub: "zed", season: "2026/27" });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        const user = auth?.user;
        if (!user) { router.replace("/"); return; }
        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("manager_name, selected_club, selected_league, room_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!contract?.selected_club) { router.replace("/game/leagues"); return; }
        // a room member's Super Cup is the room's: the same four clubs for everybody in it
        if (contract.room_id) {
          setUserId(user.id);
          await loadRoom(contract.room_id, contract.selected_club, contract.manager_name ?? null);
          return;
        }
        const { data: setup } = await supabase
          .from("continental_seasons")
          .select("season, club_id, egypt")
          .eq("user_id", user.id)
          .eq("comp_id", "egypt-super-cup")
          .order("season", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!setup) { router.replace("/game/dashboard"); return; }
        const egypt = (setup.egypt ?? []) as string[];
        const mine = contract.selected_club as string;
        const played = await leagueProgress(supabase, user.id, setup.season as string, mine);
        const open = leagueSeasonOver(played, EGYPT_LEAGUE);
        const ties: Tie[] = egypt.length >= 4
          ? [
              { home: egypt[0], away: egypt[3], label: "Semi-final", mine: egypt[0] === mine || egypt[3] === mine },
              { home: egypt[1], away: egypt[2], label: "Semi-final", mine: egypt[1] === mine || egypt[2] === mine },
            ]
          : [];
        if (!cancelled) setView({ open, ties, myClub: mine, season: (setup.season as string) ?? null });
        // the two semi-finals are rows like any other cup's, and they settle the moment the screen opens
        const full: ContSetup = { comp_id: "egypt-super-cup", season: setup.season as string, club_id: mine, egypt, source: "league" };
        setUserId(user.id);
        setSoloSetup(full);
        try {
          const rows = await settleCont(supabase, user.id, full);
          await recordContWin(supabase, user.id, full, rows);
          if (!cancelled) {
            setSoloRows(rows);
            setSuperDays(await superDaysFor(supabase, user.id, full.season, rows));
          }
        } catch { /* the entry shows again next visit */ }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [demo, router, loadRoom]);

  /* the Super Cup's three numbers, from the events play-caf saved with each played tie */
  const cupStats = useMemo(
    () =>
      computeCupStats(
        ((room?.ties ?? []) as unknown as { home_club: string; away_club: string; home_score: number | null; away_score: number | null; events?: unknown[] | null }[]).map((t) => ({
          home_club: t.home_club,
          away_club: t.away_club,
          home_score: t.home_score,
          away_score: t.away_score,
          events: (t.events ?? null) as CupTie["events"],
        }))
      ),
    [room]
  );

  const byId = useMemo(() => new Map(clubs.map((c) => [c.id, c])), []);

  /** the room's next tie for this club, if there is one */
  const myTie = useMemo(() => {
    if (!room) return null;
    return room.ties.find((t) => t.status === "scheduled" && (t.home_club === room.myClub || t.away_club === room.myClub)) ?? null;
  }, [room]);

  const ask = useCallback(async (action: "ensure" | "play", roundNo?: number) => {
    if (!room) return null;
    const { data, error: fnError } = await supabase.functions.invoke("play-caf", {
      body: { room_id: room.roomId, comp_id: "egypt-super-cup", season: room.season, action, round_no: roundNo },
    });
    if (fnError) {
      let message = "The competition could not start.";
      try { message = (await (fnError as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
      throw new Error(message);
    }
    return data;
  }, [room]);

  const openCompetition = useCallback(async () => {
    if (!room || busy) return;
    setBusy(true);
    setError("");
    try {
      await ask("ensure");
      await loadRoom(room.roomId, room.myClub, room.managerName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the competition.");
    } finally {
      setBusy(false);
    }
  }, [ask, busy, loadRoom, room]);

  const openSheet = useCallback(async () => {
    if (!room || !myTie || busy) return;
    setBusy(true);
    setError("");
    try {
      let squad = squadOf(room.myClub);
      let fitness: Record<string, number> = {};
      try {
        const { data: auth } = await supabase.auth.getUser();
        const sim = await withTimeout(loadSim(supabase, {
          userId: auth?.user?.id ?? "", clubId: room.myClub, roomId: room.roomId,
          season: room.season, matchday: null, leagueId: EGYPT_LEAGUE, readOnly: true,
        }), 8000);
        squad = sim.squads?.[room.myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch { /* the saved lineup is used */ }
      setSheet({ squad, fitness, tie: myTie });
    } finally {
      setBusy(false);
    }
  }, [busy, myTie, room]);

  const kickOff = useCallback(async () => {
    if (!sheet || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await ask("play", sheet.tie.round_no);
      const result = (data?.results ?? {})[sheet.tie.id] as Result | undefined;
      if (!result) throw new Error("The server did not return a result for this tie.");
      setPlaying({ tie: sheet.tie, result });
      setSheet(null);
      if (room) await loadRoom(room.roomId, room.myClub, room.managerName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The match could not start.");
    } finally {
      setBusy(false);
    }
  }, [ask, busy, loadRoom, room, sheet]);

  /** his own competition's next tie, once the two semi-finals have settled */
  const soloNext = useMemo(() => {
    if (!view?.myClub) return null;
    return soloRows.find((m) => m.status === "scheduled" && (m.home_club === view.myClub || m.away_club === view.myClub)) ?? null;
  }, [soloRows, view]);

  const openSoloSheet = useCallback(async () => {
    if (!soloNext || !view?.myClub || soloBusy) return;
    setSoloBusy(true);
    setError("");
    try {
      let squad = squadOf(view.myClub);
      let fitness: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId, clubId: view.myClub, roomId: null, season: view.season ?? "", matchday: null, leagueId: EGYPT_LEAGUE }), 8000);
        squad = sim.squads?.[view.myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch { /* the saved lineup is used */ }
      setSoloSheet({ squad, fitness, match: soloNext });
    } finally {
      setSoloBusy(false);
    }
  }, [soloBusy, soloNext, userId, view]);

  const kickOffSolo = useCallback(async () => {
    if (!soloSheet || !soloSetup || !view?.myClub || soloBusy) return;
    setSoloBusy(true);
    setError("");
    try {
      const roundNo = soloSheet.match.round_no;
      const sim = await loadSim(supabase, { userId, clubId: view.myClub, roomId: null, season: soloSetup.season, matchday: null, leagueId: EGYPT_LEAGUE }).catch(() => undefined);
      const served = await withTimeout(playRoundOnServer(supabase, "cont", soloSetup.season, roundNo, soloSetup.comp_id, ownPrefs(userId)), 25000);
      const res = await playContRound(supabase, soloRows, roundNo, view.myClub, userId, sim, served);
      setSoloPlaying(res);
      setSoloSheet(null);
      const rows = await settleCont(supabase, userId, soloSetup);
      await recordContWin(supabase, userId, soloSetup, rows);
      setSoloRows(rows);
      setSuperDays(await superDaysFor(supabase, userId, soloSetup.season, rows));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The match could not start.");
    } finally {
      setSoloBusy(false);
    }
  }, [soloBusy, soloRows, soloSetup, soloSheet, userId, view]);

  /* the same wait the competition page enforces: his tie is locked until its own day, open on it */
  const soloDay = soloNext ? superDays[soloNext.round_no] ?? null : null;
  const soloLocked = !egyptSuperGate(soloDay, nowMs());

  const roomEntrance=entranceFixture("shared",myTie,room?.myClub??"","Egyptian Super Cup");
  const soloEntrance=entranceFixture("continental",soloNext,view?.myClub??"","Egyptian Super Cup");
  const showRoom=useStadiumKickoff(roomEntrance,!!(myTie&&room?.seasonOver&&!busy&&!playing));
  const showSolo=useStadiumKickoff(soloEntrance,!!(soloNext&&view?.open&&!soloBusy&&!soloPlaying));
  const roomSquad=useKickoffRoster(myTie&&room&&userId?{user:userId,club:room.myClub,league:EGYPT_LEAGUE,room:room.roomId,season:room.season,day:null,shared:true}:null);
  const soloSquad=useKickoffRoster(soloNext&&view?.myClub&&userId?{user:userId,club:view.myClub,league:EGYPT_LEAGUE,season:view.season??"",day:null}:null);
  const directRoom=useRef(false),directSolo=useRef(false);
  const requestRoom=()=>{
    if(!room?.seasonOver||!myTie||busy)return;
    if(!roomSquad){void openSheet();return;}
    showRoom(()=>{directRoom.current=true;setSheet({squad:roomSquad,fitness:{},tie:myTie});});
  };
  const acceptSolo=(squad:NonNullable<typeof soloSquad>,match:NonNullable<typeof soloNext>)=>{directSolo.current=true;setSoloSheet({squad,fitness:{},match});};
  const requestSolo=()=>{
    if(!view?.open||!soloNext||soloBusy||soloLocked)return;
    if(!soloSquad){void openSoloSheet();return;}
    showSolo(()=>acceptSolo(soloSquad,soloNext));
  };
  useEffect(()=>{if(!directRoom.current||!sheet)return;directRoom.current=false;void kickOff().finally(()=>setSheet(null));},[sheet,kickOff]);
  useEffect(()=>{if(!directSolo.current||!soloSheet)return;directSolo.current=false;void kickOffSolo().finally(()=>setSoloSheet(null));},[soloSheet,kickOffSolo]);
  useEffect(()=>{
    if(!userId||!soloNext||!view?.open||!soloSquad)return;
    if(takeDashboardKickoff("/game/super-cup",soloNext.id,userId))acceptSolo(soloSquad,soloNext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[userId,soloNext?.id,view?.open,soloSquad]);

  if (failed) {
    return (
      <main className="sc-wrap">
        <DxBar title="Super Cup" onBack={() => router.push("/game/dashboard")} />
        <p className="sc-lock" role="alert">The Super Cup could not load. Check your connection and try again.</p>
      </main>
    );
  }

  // ---------- the room's own competition ----------
  if (room) {
    const rounds = [0, 1, 2];
    const winnerClub = room.winner ? byId.get(room.winner)?.name ?? room.winner : null;
    return (
      <main className="sc-wrap">
        <DxBar title="Super Cup" onBack={() => router.push("/game/dashboard")} season={room.season} />
        <section className="sc-hero">
          <span className="sc-eyebrow">Egyptian Super Cup</span>
          <div className="sc-trophy-box">
            <img className="sc-trophy" src="/trophies/egypt-super-cup.png" alt="The Egyptian Super Cup trophy" />
          </div>
          <div className="sc-floor" aria-hidden="true" />
          <h1 className="sc-title">Super Cup</h1>
          <p className="sc-sub">
            The top four of the final table play 1v4 and 2v3, then the final. The two beaten semi-finalists
            play for third place. Three matches, when the league season is done. Prize money: €20M to the
            winner, €10M to the runners-up, €5M to third place.
          </p>
          {winnerClub && <p className="sc-lock" role="status">Won by {winnerClub}.</p>}
          {!winnerClub && !room.seasonOver && (
            <p className="sc-lock" role="status">Not opened yet. The three matches are played when the league season ends.</p>
          )}
          {!winnerClub && room.seasonOver && !room.seeded && (
            <p className="sc-lock" role="status">The four are seeded from the final table, once the last matchday is played.</p>
          )}
        </section>

        {room.ties.length > 0 && (
          <div className="sc-ties">
            {rounds.map((roundNo) => {
              const list = room.ties.filter((t) => t.round_no === roundNo);
              if (!list.length) return null;
              return list.map((t) => {
                const done = t.status === "completed";
                return (
                  <div key={t.id} className={`sc-fixture${t.home_club === room.myClub || t.away_club === room.myClub ? " is-mine" : ""}`}>
                    <div className="sc-fixture-band">
                      <span>{sharedRoundLabel("egypt-super-cup", roundNo)}</span>
                      <span>{room.season}</span>
                    </div>
                    <div className="sc-board">
                      <div className={`sc-team${clubBlockStyle(t.home_club).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.home_club).color, "--accent": clubBlockStyle(t.home_club).accent ?? "transparent" } as CSSProperties}>
                        {byId.get(t.home_club)?.logo ? <img className="sc-crest" src={byId.get(t.home_club)!.logo} alt="" /> : null}
                        <span className="sc-team-name">{byId.get(t.home_club)?.name ?? t.home_club}</span>
                      </div>
                      <div className="sc-centre">
                        <span className="sc-cup" aria-hidden="true"><img src="/trophies/egypt-super-cup.png" alt="" /></span>
                        <span className="sc-kick-label">{done ? "Full time" : "Kick-off"}</span>
                        <span className="sc-kick">
                          {done
                            ? `${t.home_score}-${t.away_score}${t.pens_home !== null ? ` (${t.pens_home}-${t.pens_away} pens)` : ""}`
                            : t.kickoff_at ? new Date(t.kickoff_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "TBD"}
                        </span>
                      </div>
                      <div className={`sc-team is-away${clubBlockStyle(t.away_club).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.away_club).color, "--accent": clubBlockStyle(t.away_club).accent ?? "transparent" } as CSSProperties}>
                        {byId.get(t.away_club)?.logo ? <img className="sc-crest" src={byId.get(t.away_club)!.logo} alt="" /> : null}
                        <span className="sc-team-name">{byId.get(t.away_club)?.name ?? t.away_club}</span>
                      </div>
                    </div>
                  </div>
                );
              });
            })}
          </div>
        )}

        <div className="sc-acts">
          {myTie && room.seasonOver && (
            <button type="button" className="sc-btn is-primary" disabled={busy} onClick={requestRoom}>
              {busy ? "Starting..." : "Start match"}
            </button>
          )}
          {!room.seeded && (
            <button type="button" className="sc-btn is-primary" disabled={busy} onClick={openCompetition}>
              {busy ? "Checking the table..." : "Open the competition"}
            </button>
          )}
        </div>
        {error && <p className="sc-lock" role="alert">{error}</p>}

        {sheet && !directRoom.current && !busy && (
          <TeamSheet
            squad={sheet.squad}
            fitness={sheet.fitness}
            clubId={room.myClub}
            userId={""}
            day={{ key: room.roomId, season: room.season, matchday: sheet.tie.round_no }}
            opponent={byId.get(sheet.tie.home_club === room.myClub ? sheet.tie.away_club : sheet.tie.home_club)?.name ?? "the opponent"}
            onCancel={() => setSheet(null)}
            onConfirm={() => showRoom(() => { void kickOff(); })}
          />
        )}

        {playing && (
          <MatchOverlay
            homeClub={playing.tie.home_club}
            awayClub={playing.tie.away_club}
            homeScore={playing.result.home_score}
            awayScore={playing.result.away_score}
            events={playing.result.events as never}
            penalties={playing.result.pens_home !== null ? [playing.result.pens_home, playing.result.pens_away ?? 0] : null}
            myClub={room.myClub}
            label={`Egyptian Super Cup · ${sharedRoundLabel("egypt-super-cup", playing.tie.round_no)}`}
            press={{ userId: "", season: room.season, matchday: playing.tie.round_no, kind: "cup", roomId: room.roomId, managerName: room.managerName }}
            othersTitle={`Other results, ${sharedRoundLabel("egypt-super-cup", playing.tie.round_no)}`}
            others={[]}
            closeLabel="Back to the Super Cup"
            onClose={() => setPlaying(null)}
          />
        )}
      </main>
    );
  }

  // ---------- his own career's competition ----------
  if (!view) {
    return (
      <main className="sc-wrap">
        <DxBar title="Super Cup" onBack={() => router.push("/game/dashboard")} />
        <p className="sc-lock" role="status">Opening the Super Cup...</p>
      </main>
    );
  }

  return (
    <main className="sc-wrap">
      <DxBar title="Super Cup" onBack={() => router.push("/game/dashboard")} season={view.season ?? undefined} />
      <section className="sc-hero">
        <span className="sc-eyebrow">Egyptian Super Cup</span>
        <div className="sc-trophy-box">
          {/* the real trophy, not a drawn stand-in */}
          <img className="sc-trophy" src="/trophies/egypt-super-cup.png" alt="The Egyptian Super Cup trophy" />
        </div>
        <div className="sc-floor" aria-hidden="true" />
        <h1 className="sc-title">Super Cup</h1>
        <p className="sc-sub">
          The top four of the final table play 1v4 and 2v3, then the final. The two beaten semi-finalists
          play for third place. Three matches, when the league season is done. Prize money: €20M to the
          winner, €10M to the runners-up, €5M to third place.
        </p>
        {view.open ? null : (
          <p className="sc-lock" role="status">
            Not opened yet. The three matches are played when the league season ends.
          </p>
        )}
      </section>

      {soloRows.length > 0 && (
        <div className="sc-ties">
          {soloRows.map((m) => {
            const done = m.status === "completed";
            const mineTie = m.home_club === view.myClub || m.away_club === view.myClub;
            return (
              <div key={m.id} className={`sc-fixture${mineTie ? " is-mine" : ""}`}>
                <div className="sc-fixture-band">
                  <span>{roundLabel(m.round_no, "egypt-super-cup")}</span>
                  <span>{view.season ?? ""}</span>
                </div>
                <div className="sc-board">
                  <div className={`sc-team${clubBlockStyle(m.home_club).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(m.home_club).color, "--accent": clubBlockStyle(m.home_club).accent ?? "transparent" } as CSSProperties}>
                    {byId.get(m.home_club)?.logo ? <img className="sc-crest" src={byId.get(m.home_club)!.logo} alt="" /> : null}
                    <span className="sc-team-name">{byId.get(m.home_club)?.name ?? m.home_club}</span>
                  </div>
                  <div className="sc-centre">
                    <span className="sc-cup" aria-hidden="true"><img src="/trophies/egypt-super-cup.png" alt="" /></span>
                    <span className="sc-kick-label">{done ? "Full time" : "Kick-off"}</span>
                    <span className="sc-kick">
                      {done
                        ? `${m.home_score}-${m.away_score}${m.pens_home !== null ? ` (${m.pens_home}-${m.pens_away} pens)` : ""}`
                        : superDays[m.round_no] ? `${formatKickoffDay(superDays[m.round_no])} · ${formatKickoffClock(superDays[m.round_no])}` : "date to be set"}
                    </span>
                  </div>
                  <div className={`sc-team is-away${clubBlockStyle(m.away_club).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(m.away_club).color, "--accent": clubBlockStyle(m.away_club).accent ?? "transparent" } as CSSProperties}>
                    {byId.get(m.away_club)?.logo ? <img className="sc-crest" src={byId.get(m.away_club)!.logo} alt="" /> : null}
                    <span className="sc-team-name">{byId.get(m.away_club)?.name ?? m.away_club}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CupLeaders
        stats={cupStats}
        emptyNote="The Super Cup's numbers fill in as ties are played: a tie counts from the moment it records what happened in it."
      />

      {soloRows.length === 0 && view.ties.length > 0 && (
        <div className="sc-ties">
          {view.ties.map((t) => (
            <div key={`${t.home}-${t.away}`} className={`sc-fixture ${t.mine ? "is-mine" : ""}`}>
              <div className="sc-fixture-band">
                <span>{t.label}</span>
                <span>{view.season ?? ""}</span>
              </div>
              <div className="sc-board">
                <div className={`sc-team${clubBlockStyle(t.home).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.home).color, "--accent": clubBlockStyle(t.home).accent ?? "transparent" } as CSSProperties}>
                  {byId.get(t.home)?.logo ? <img className="sc-crest" src={byId.get(t.home)!.logo} alt="" /> : null}
                  <span className="sc-team-name">{byId.get(t.home)?.name ?? t.home}</span>
                </div>
                <div className="sc-centre">
                  <span className="sc-cup" aria-hidden="true">
                    <img src="/trophies/egypt-super-cup.png" alt="" />
                  </span>
                  <span className="sc-kick-label">Kick-off</span>
                  <span className="sc-kick">{t.kickoff ?? "date to be set"}</span>
                </div>
                <div className={`sc-team is-away${clubBlockStyle(t.away).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.away).color, "--accent": clubBlockStyle(t.away).accent ?? "transparent" } as CSSProperties}>
                  {byId.get(t.away)?.logo ? <img className="sc-crest" src={byId.get(t.away)!.logo} alt="" /> : null}
                  <span className="sc-team-name">{byId.get(t.away)?.name ?? t.away}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="sc-acts">
        {soloNext && view.open && (
          <button type="button" className="sc-btn is-primary" disabled={soloBusy || soloLocked} onClick={requestSolo}>
            {soloBusy ? "Starting..." : soloLocked ? (soloDay ? `Opens ${formatKickoffDay(soloDay)} · ${formatKickoffClock(soloDay)}` : "Opens on its own day") : "Start match"}
          </button>
        )}
      </div>
      {error && <p className="sc-lock" role="alert">{error}</p>}

      {soloSheet && !directSolo.current && !soloBusy && view.myClub && (
        <TeamSheet
          squad={soloSheet.squad}
          fitness={soloSheet.fitness}
          clubId={view.myClub}
          userId={userId}
          day={{ key: userId, season: view.season ?? "", matchday: soloSheet.match.round_no }}
          opponent={byId.get(soloSheet.match.home_club === view.myClub ? soloSheet.match.away_club : soloSheet.match.home_club)?.name ?? "the opponent"}
          onCancel={() => setSoloSheet(null)}
          onConfirm={() => showSolo(() => { void kickOffSolo(); })}
        />
      )}

      {soloPlaying?.mine && view.myClub && (
        <MatchOverlay
          homeClub={soloPlaying.mine.match.home_club}
          awayClub={soloPlaying.mine.match.away_club}
          homeXi={soloPlaying.mine.result.homeXi}
          awayXi={soloPlaying.mine.result.awayXi}
          homeScore={soloPlaying.mine.result.home_score}
          awayScore={soloPlaying.mine.result.away_score}
          events={soloPlaying.mine.result.events as never}
          penalties={soloPlaying.mine.result.pens_home !== null ? [soloPlaying.mine.result.pens_home, soloPlaying.mine.result.pens_away ?? 0] : null}
          myClub={view.myClub}
          label={`Egyptian Super Cup · ${roundLabel(soloPlaying.mine.match.round_no, "egypt-super-cup")}`}
          othersTitle={`Other results, ${roundLabel(soloPlaying.mine.match.round_no, "egypt-super-cup")}`}
          others={[]}
          closeLabel="Back to the Super Cup"
          onClose={() => setSoloPlaying(null)}
        />
      )}
    </main>
  );
}
