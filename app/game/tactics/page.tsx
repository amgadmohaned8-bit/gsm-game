"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import { currentLineup } from "@/lib/football/strength";
import { useTransfers } from "@/lib/football/useTransfers";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import TacticsBoard from "@/components/TacticsBoard";
import "./tactics.css";
import "@/app/game/scale.css";

export default function TacticsPage() {
  const router = useRouter();
  const { ctx, loading, error } = useTransfers();
  const [opponent, setOpponent] = useState<string | null>(null);
  /** which match that opponent is in, when it is not the league: "League Cup · Qualifying round" */
  const [oppComp, setOppComp] = useState<string | null>(null);

  const uid = ctx?.userId;
  const clubId = ctx?.clubId;
  useEffect(() => {
    if (!uid || !clubId) return;
    (async () => {
      try {
        // the next match, whichever competition it is in: league, the cup, or a continental tie
        const best = await resolveNextMatch(supabase, { userId: uid, clubId, leagueId: ctx?.leagueId });
        if (best) {
          setOpponent(best.club);
          setOppComp(best.comp);
        }
      } catch {
        /* scouting is optional */
      }
    })();
  }, [uid, clubId, ctx?.leagueId]);

  const squad = ctx?.state.squads[ctx.clubId] ?? [];
  const day = ctx && ctx.matchday !== null ? { key: ctx.roomId ?? ctx.userId, season: ctx.season, matchday: ctx.matchday } : undefined;
  const lineup = useMemo(() => (ctx ? currentLineup(ctx.userId, ctx.clubId, squad, day) : null), [ctx, squad, day]);
  const formation = lineup?.formation;

  if (loading || !ctx) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{error || "Loading the tactics board..."}</p>
      </main>
    );
  }

  return (
    <main className="tk">
      <div className="tk-bg" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/squad")} />

      <div className="tk-wrap">
        <header className="tk-head">
          <small>GSM tactics</small>
          <h1>{formation ?? "Tactics"}</h1>
        </header>

        <TacticsBoard
          userId={ctx.userId}
          clubId={ctx.clubId}
          squad={squad}
          day={day}
          formation={formation}
          opponent={opponent}
          opponentComp={oppComp}
          showAnalyst
        />
      </div>
    </main>
  );
}
