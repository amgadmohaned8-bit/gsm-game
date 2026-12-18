"use client";

import { useStadiumKickoff } from "@/components/stadium/StadiumEntrance";
import { useKickoffRoster } from "@/lib/stadiumSavedLineup";
import { entranceFixture } from "@/lib/stadiumEntrance";

/**
 * The African competitions, inside the Cups screen.
 *
 * They belong to the room, not to one manager: the entrants, the draw and the
 * results are the same for every member, so two friends who qualify meet each
 * other for real. This block only reads them; the server (play-caf) writes.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useTransfers } from "@/lib/football/useTransfers";
import { allClubs } from "@/lib/football/leagueClubs";
import { squadOf } from "@/lib/football/squads";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { fetchShared, sharedCompName, sharedRoundLabel, sharedRounds, SHARED_COMPS, type SharedTie } from "@/lib/football/cafShared";

/** every cup that belongs to the room, the Egyptian Super Cup included: it is played at
    the end of the room's own season, so it belongs with the rest of them */
const ROOM_COMPS = SHARED_COMPS;
import TeamSheet from "@/components/TeamSheet";
import MatchOverlay from "@/components/MatchOverlay";
import "./room-cups.css";

const clubOf = (id: string) => allClubs.find((c) => c.id === id);

type Manager = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };
type Played = { tie: SharedTie; result: { home_score: number; away_score: number; pens_home: number | null; pens_away: number | null; winner: string; events?: unknown[] } };

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export default function RoomCups({ open, onOpenChange }: Props) {
  const { ctx } = useTransfers();
  const [manager, setManager] = useState<Manager | null>(null);
  const [season, setSeason] = useState("");
  const [comps, setComps] = useState<Record<string, Awaited<ReturnType<typeof fetchShared>> | null>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<{ squad: ReturnType<typeof squadOf>; fitness: Record<string, number>; tie: SharedTie; compId: string } | null>(null);
  const [playing, setPlaying] = useState<Played | null>(null);

  const myClub = manager?.selected_club ?? "";
  const roomId = manager?.room_id ?? null;

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data: contract } = await supabase.from("manager_contracts").select("manager_name, selected_club, selected_league, room_id").eq("user_id", auth.user.id).maybeSingle();
    if (!contract?.selected_club) return;
    setManager(contract as Manager);
    const current = await activeSeason(supabase, auth.user.id, contract.selected_league || "premier-league");
    setSeason(current);
    if (!contract.room_id) { setComps({}); return; }
    const out: Record<string, Awaited<ReturnType<typeof fetchShared>> | null> = {};
    for (const comp of ROOM_COMPS) out[comp.compId] = await fetchShared(supabase, contract.room_id, comp.compId, current);
    setComps(out);
  }, []);

  useEffect(() => { load().catch(() => setError("Could not load the African competitions.")); }, [load]);

  const ask = useCallback(async (compId: string, action: "ensure" | "play", roundNo?: number) => {
    const { data, error: fnError } = await supabase.functions.invoke("play-caf", { body: { room_id: roomId, comp_id: compId, season, action, round_no: roundNo } });
    if (fnError) {
      let message = "The competition could not start.";
      try { message = (await (fnError as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
      throw new Error(message);
    }
    return data;
  }, [roomId, season]);

  const openSheet = useCallback(async (tie: SharedTie, compId: string) => {
    if (!ctx || busy) return;
    setBusy(true); setError("");
    try {
      let squad = squadOf(myClub);
      let fitness: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId: ctx.userId, clubId: myClub, roomId, season, matchday: null, leagueId: manager?.selected_league, readOnly: true }), 8000);
        squad = sim.squads?.[myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch { /* the saved lineup is used */ }
      setSheet({ squad, fitness, tie, compId });
    } finally { setBusy(false); }
  }, [busy, ctx, myClub, roomId, season, manager]);

  const kickOff = useCallback(async () => {
    if (!sheet || busy) return;
    setBusy(true); setError("");
    try {
      const tie = sheet.tie;
      const data = await ask(sheet.compId, "play", tie.round_no);
      const result = data?.results?.[tie.id];
      if (!result) throw new Error("The server did not return a result for this tie.");
      setPlaying({ tie, result });
      setSheet(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The match could not start.");
    } finally { setBusy(false); }
  }, [sheet, busy, ask, load]);

  const sections = useMemo(() => ROOM_COMPS.map((comp) => {
    const data = comps[comp.compId];
    const ties = data?.ties ?? [];
    const mine = ties.find((t) => t.status === "scheduled" && (t.home_club === myClub || t.away_club === myClub)) ?? null;
    return { comp, data, ties, rounds: sharedRounds(comp.compId), mine };
  }), [comps, myClub]);

  const visibleTie=sections.find((entry)=>entry.mine)?.mine;
  const entranceFor=(tie:SharedTie,comp:string)=>entranceFixture("shared",tie,myClub,`${sharedCompName(comp)} · ${sharedRoundLabel(comp,tie.round_no)}`);
  const defaultSpec=visibleTie&&sections.find((entry)=>entry.mine?.id===visibleTie.id)?.comp.compId;
  const otherSpecs=sections.flatMap((entry)=>{const spec=entry.mine&&entry.mine.id!==visibleTie?.id?entranceFor(entry.mine,entry.comp.compId):null;return spec?[spec]:[];});
  const warm=useStadiumKickoff(visibleTie&&defaultSpec?entranceFor(visibleTie,defaultSpec):null,!!(open&&visibleTie&&!busy&&!playing),otherSpecs);
  const saved=useKickoffRoster(open&&roomId&&ctx&&myClub?{user:ctx.userId,club:myClub,room:roomId,league:manager?.selected_league,season,day:null,shared:true}:null);
  const direct=useRef(false);
  const playTie=(tie:SharedTie,compId:string)=>{
    if(busy||!ctx||tie.status!=="scheduled")return;
    if(!saved){void openSheet(tie,compId);return;}
    warm(()=>{direct.current=true;setSheet({squad:saved,fitness:{},tie,compId});},entranceFor(tie,compId));
  };
  useEffect(()=>{if(!direct.current||!sheet)return;direct.current=false;void kickOff().finally(()=>setSheet(null));},[sheet,kickOff]);

  if (!roomId) return null;


  return (
    <>
      {open && (
      <div className="af-room-modal" role="dialog" aria-modal="true" aria-label="African competitions">
    <section className="af-room">
      <header className="af-room-head">
        <h2>The room&rsquo;s cups</h2>
        <p>Your room plays these together · {season ? seasonLabel(season) : ""}</p>
        <button type="button" className="af-close" onClick={() => onOpenChange(false)} aria-label="Close">×</button>
      </header>

      {error && <p className="af-error" role="alert">{error}</p>}

      {sections.map(({ comp, data, ties, rounds, mine }) => {
        const entrants = data?.entrants ?? [];
        const status = data?.competition?.status ?? "open";
        const winner = data?.competition?.winner_club ?? null;
        return (
          <article key={comp.compId} className="af-comp" aria-label={comp.name}>
            <header className="af-comp-head">
              <div>
                <h3>{sharedCompName(comp.compId)}</h3>
                <p>{status === "open" ? comp.blurb : `${entrants.length} clubs · ${ties.filter((t) => t.status === "completed").length} of ${ties.length} matches played`}</p>
              </div>
              {winner && <span className="af-winner">Won by {clubOf(winner)?.name ?? winner}</span>}
            </header>

            {mine && (
              <div className="af-next">
                <div>
                  <small>{sharedRoundLabel(comp.compId, mine.round_no)}</small>
                  <strong>{clubOf(mine.home_club)?.name ?? mine.home_club} v {clubOf(mine.away_club)?.name ?? mine.away_club}</strong>
                </div>
                <button type="button" className="af-btn" disabled={busy} onClick={() => playTie(mine, comp.compId)}>{busy ? "Opening..." : "Play match"}</button>
              </div>
            )}

            {status === "open" && (
              <button type="button" className="af-btn is-ghost" disabled={busy} onClick={async () => {
                setBusy(true); setError("");
                try { await ask(comp.compId, "ensure"); await load(); }
                catch (e) { setError(e instanceof Error ? e.message : "Could not open the competition."); }
                finally { setBusy(false); }
              }}>{busy ? "Checking the table..." : "Open the competition"}</button>
            )}

            {entrants.length > 0 && (
              <ul className="af-entrants">
                {entrants.map((e) => (
                  <li key={e.club_id} className={e.club_id === myClub ? "is-me" : undefined}>
                    <span>{clubOf(e.club_id)?.name ?? e.club_id}</span>
                    <small>{e.manager_id ? "manager" : "computer"}</small>
                  </li>
                ))}
              </ul>
            )}

            {ties.length > 0 && (
              <div className="af-bracket">
                {rounds.map((round) => {
                  const list = ties.filter((t) => t.round_no === round.no);
                  if (!list.length) return null;
                  return (
                    <div key={round.no} className="af-round">
                      <h4>{sharedRoundLabel(comp.compId, round.no)}</h4>
                      <ul>
                        {list.map((t) => (
                          <li key={t.id} className={t.home_club === myClub || t.away_club === myClub ? "is-me" : undefined}>
                            <span>{clubOf(t.home_club)?.name ?? t.home_club}</span>
                            <b>{t.status === "completed" ? `${t.home_score}-${t.away_score}` : "v"}</b>
                            <span>{clubOf(t.away_club)?.name ?? t.away_club}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        );
      })}

      {sheet && !direct.current && !busy && (
        <TeamSheet
          squad={sheet.squad}
          fitness={sheet.fitness}
          clubId={myClub}
          userId={ctx?.userId ?? ""}
          day={{ key: roomId ?? ctx?.userId ?? "", season, matchday: sheet.tie.round_no }}
          opponent={sheet.tie.home_club === myClub ? sheet.tie.away_club : sheet.tie.home_club}
          onCancel={() => setSheet(null)}
          onConfirm={() => warm(() => { void kickOff(); },entranceFor(sheet.tie,sheet.compId))}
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
          myClub={myClub}
          label={`${sharedCompName(playing.tie.comp_id)} · ${sharedRoundLabel(playing.tie.comp_id, playing.tie.round_no)}`}
          press={{ userId: ctx?.userId ?? "", season, matchday: playing.tie.round_no, kind: "cup", roomId, managerName: manager?.manager_name ?? null }}
          othersTitle={`Other results, ${sharedRoundLabel(playing.tie.comp_id, playing.tie.round_no)}`}
          others={[]}
          closeLabel="Back to the cups"
          onClose={() => setPlaying(null)}
        />
      )}
    </section>
      </div>
      )}
    </>
  );
}
