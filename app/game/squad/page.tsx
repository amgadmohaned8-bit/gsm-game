"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import { useTransfers } from "@/lib/football/useTransfers";
import GsmMark from "@/components/GsmMark";
import SquadBoard from "@/components/SquadBoard";
import "@/app/game/scale.css";

export default function SquadPage() {
  const router = useRouter();
  const { ctx, loading, error: loadError, reload: reloadClub } = useTransfers();
  const [nextTie, setNextTie] = useState<{ club: string; comp: string | null; matchday: number } | null>(null);

  // which match this eleven is being set up for: the cup tie, the league game, or a continental night
  useEffect(() => {
    if (!ctx?.userId || !ctx.clubId) return;
    let off = false;
    (async () => {
      try {
        const best = await resolveNextMatch(supabase, { userId: ctx.userId, clubId: ctx.clubId, leagueId: ctx.leagueId });
        if (!off && best) setNextTie({ club: best.club, comp: best.comp, matchday: best.matchday });
      } catch {
        /* the header keeps just the club name */
      }
    })();
    return () => { off = true; };
  }, [ctx?.userId, ctx?.clubId, ctx?.leagueId]);

  if (loading || !ctx) {
    // a load that failed says so and offers the retry, instead of spinning forever
    if (!loading && loadError) {
      return (
        <main className="fx-loading">
          <GsmMark size={60} />
          <p>{loadError}</p>
          <button type="button" className="gx-btn" onClick={() => void reloadClub()}>Try again</button>
        </main>
      );
    }
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Loading your squad...</p>
      </main>
    );
  }

  return (
    <SquadBoard
      ctx={{
        userId: ctx.userId,
        roomId: ctx.roomId,
        clubId: ctx.clubId,
        leagueId: ctx.leagueId,
        season: ctx.season,
        matchday: ctx.matchday,
        squads: ctx.state.squads,
        matches: ctx.matches,
        leagueKey: ctx.leagueKey,
      }}
      nextTie={nextTie}
      onExit={() => router.push("/game/dashboard")}
      onTactics={() => router.push("/game/tactics")}
    />
  );
}
