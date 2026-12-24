"use client";

/**
 * The awards ceremony of one league and one season.
 *
 * The page only finds out which career and season it is presenting and hands that to the
 * ceremony; the stage, the running order and the controls live in components/awards3d.
 * Nothing here writes: the official results are the ones the game already saved.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { activeSeason } from "@/lib/football/season";
import { emptyCeremony, loadCeremony, type Ceremony } from "@/lib/football/awardsCeremony";
import AwardsCeremony from "@/components/awards3d/AwardsCeremony";
import type { Phase } from "@/components/awards3d/director";
import GsmMark from "@/components/GsmMark";

type Loaded = { ceremony: Ceremony; preview: boolean };

export default function CeremonyPage() {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [auto, setAuto] = useState<Phase | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const asked = params.get("season");

      /* A design pass of the stage with no career behind it. It is compiled out of a
         production build, so no screen in the game can show invented awards. */
      /* A capture build may also open the design pass: NEXT_PUBLIC_AWARDS_PREVIEW is set only on the
         machine that records the ceremony, never in the deployed app, so a shipped build still has no
         screen that could show invented awards. "clean" drops the preview notice for the recording. */
      const previewAllowed = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_AWARDS_PREVIEW === "1";
      if (previewAllowed && params.has("stage")) {
        const at = params.get("auto");
        if (!cancelled) {
          setAuto(at ? (at as Phase) : undefined);
          setLoaded({ ceremony: emptyCeremony("premier-league", asked ?? ""), preview: !params.has("clean") });
        }
        return;
      }

      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) {
          router.replace("/");
          return;
        }
        const uid = auth.user.id;
        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("selected_club, selected_league, signed_at, room_id")
          .eq("user_id", uid)
          .maybeSingle();
        if (!contract?.signed_at || !contract.selected_club) {
          router.replace("/game/contract");
          return;
        }
        const leagueId = (contract.selected_league as string) || "premier-league";
        const clubId = contract.selected_club as string;
        const season = asked || (await activeSeason(supabase, uid, leagueId));

        const ceremony = season
          ? await loadCeremony(supabase, { userId: uid, leagueId, clubId, season, roomId: (contract.room_id as string | null) ?? null })
          : emptyCeremony(leagueId, "", clubId);

        if (!cancelled) setLoaded({ ceremony, preview: false });
      } catch (e) {
        console.error("Ceremony error:", e);
        if (!cancelled) setError("Could not open the ceremony.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (error) {
    return (
      <main className="fx-loading">
        <GsmMark size={54} />
        <p>{error}</p>
        <Link href="/game/awards">Back to the awards</Link>
      </main>
    );
  }

  if (!loaded) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Setting the stage...</p>
      </main>
    );
  }

  return <AwardsCeremony ceremony={loaded.ceremony} preview={loaded.preview} auto={auto} />;
}
