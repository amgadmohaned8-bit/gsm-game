"use client";

/**
 * The African competitions, shared by everyone in the room.
 *
 * The rows belong to the room, not to one manager: the entrants, the draw and the
 * results are the same for every member, so two friends who qualify meet each other
 * for real. This page only reads them; the server (play-caf) is the only writer.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useTransfers } from "@/lib/football/useTransfers";
import { allClubs } from "@/lib/football/leagueClubs";
import { squadOf } from "@/lib/football/squads";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { fetchShared, sharedCompName, sharedRoundLabel, sharedRounds, SHARED_COMPS, type SharedTie } from "@/lib/football/cafShared";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import TeamSheet from "@/components/TeamSheet";
import MatchOverlay from "@/components/MatchOverlay";
import "./africa.css";

type Manager = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };

const clubOf = (id: string) => allClubs.find((c) => c.id === id);

type Played = { tie: SharedTie; result: { home_score: number; away_score: number; pens_home: number | null; pens_away: number | null; winner: string; events?: unknown[] } };

export default function AfricaPage() {
  const router = useRouter();
  const { ctx, loading: ctxLoading } = useTransfers();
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
    if (!auth.user) { router.replace("/"); return; }
    const { data: contract } = await supabase.from("manager_contracts").select("manager_name, selected_club, selected_league, room_id").eq("user_id", auth.user.id).maybeSingle();
    if (!contract?.selected_club) { router.replace("/game/leagues"); return; }
    setManager(contract as Manager);
    const current = await activeSeason(supabase, auth.user.id, contract.selected_league || "premier-league");
    setSeason(current);
    if (!contract.room_id) { setComps({}); return; }
    const out: Record<string, Awaited<ReturnType<typeof fetchShared>> | null> = {};
    for (const comp of SHARED_COMPS) out[comp.compId] = await fetchShared(supabase, contract.room_id, comp.compId, current);
    setComps(out);
  }, [router]);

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
      if (result) setPlaying({ tie, result });
      else throw new Error("The server did not return a result for this tie.");
      setSheet(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The match could not start.");
    } finally { setBusy(false); }
  }, [sheet, busy, ask, load]);

  const sections = useMemo(() => SHARED_COMPS.map((comp) => {
    const data = comps[comp.compId];
    const ties = data?.ties ?? [];
    const rounds = sharedRounds(comp.compId);
    const mine = ties.find((t) => t.status === "scheduled" && (t.home_club === myClub || t.away_club === myClub)) ?? null;
    return { comp, data, ties, rounds, mine };
  }), [comps, myClub]);

  if (ctxLoading) {
    return <main className="af-loading"><GsmMark size={54} /><p>Reading the African competitions...</p></main>;
  }

  return (
    <main className="af">
      <GameHud onBack={() => router.push("/game/dashboard")} />
      <header className="af-head">
        <p>African competitions · {season ? seasonLabel(season) : ""}</p>
        <h1>The African cups</h1>
        <p className="af-sub">
          {roomId
            ? "Your room plays these together: the same entrants, the same draw and the same results for every manager in it."
            : "These cups belong to a shared room. Join a room in the Egyptian league to play them."}
        </p>
      </header>

      {!roomId && (
        <section className="af-card">
          <strong>No room yet</strong>
          <p>The African competitions are played by a room, so that the managers in it meet each other. Create or join a room first.</p>
        </section>
      )}

      {error && <p className="af-error" role="alert">{error}</p>}

      {roomId && sections.map(({ comp, data, ties, rounds, mine }) => {
        const entrants = data?.entrants ?? [];
        const status = data?.competition?.status ?? "open";
        const winner = data?.competition?.winner_club ?? null;
        return (
          <section key={comp.compId} className="af-comp" aria-label={comp.name}>
            <header className="af-comp-head">
              <div>
                <h2>{sharedCompName(comp.compId)}</h2>
                <p>
                  {status === "open"
                    ? "Opens when the table is complete: the top four of the room go through, 1st and 2nd here and 3rd and 4th to the Confederation Cup."
                    : `${entrants.length} clubs · ${ties.filter((t) => t.status === "completed").length} of ${ties.length} matches played`}
                </p>
              </div>
              {winner && <span className="af-winner">Won by {clubOf(winner)?.name ?? winner}</span>}
            </header>

            {mine && (
              <article className="af-next">
                <div>
                  <small>{sharedRoundLabel(comp.compId, mine.round_no)}</small>
                  <strong>
                    {clubOf(mine.home_club)?.name ?? mine.home_club} v {clubOf(mine.away_club)?.name ?? mine.away_club}
                  </strong>
                </div>
                <button type="button" className="af-btn" disabled={busy} onClick={() => openSheet(mine, comp.compId)}>
                  {busy ? "Opening..." : "Team sheet"}
                </button>
              </article>
            )}

            {status === "open" && (
              <button type="button" className="af-btn is-ghost" disabled={busy} onClick={async () => {
                setBusy(true); setError("");
                try { await ask(comp.compId, "ensure"); await load(); }
                catch (e) { setError(e instanceof Error ? e.message : "Could not open the competition."); }
                finally { setBusy(false); }
              }}>
                {busy ? "Checking the table..." : "Open the competition"}
              </button>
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
                      <h3>{sharedRoundLabel(comp.compId, round.no)}</h3>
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
          </section>
        );
      })}

      {sheet && (
        <TeamSheet
          squad={sheet.squad}
          fitness={sheet.fitness}
          clubId={myClub}
          userId={ctx?.userId ?? ""}
          day={{ key: roomId ?? ctx?.userId ?? "", season, matchday: sheet.tie.round_no }}
          opponent={sheet.tie.home_club === myClub ? sheet.tie.away_club : sheet.tie.home_club}
          onCancel={() => setSheet(null)}
          onConfirm={() => { void kickOff(); }}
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
          othersTitle={`Other matches, ${sharedRoundLabel(playing.tie.comp_id, playing.tie.round_no)}`}
          others={[]}
          closeLabel="Back to the competitions"
          onClose={() => setPlaying(null)}
        />
      )}
    </main>
  );
}
