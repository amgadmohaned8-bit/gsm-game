"use client";

// Sponsors: four slots, one per stand of the club's stadium. The deal is the
// manager's own, saved against his club and the season he is in.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { preloadStadium, wantedVariant } from "@/lib/stadium";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import {
  EMPTY_SLOTS,
  STANDS,
  loadSlots,
  saveSlots,
  type Slots,
  type StandKey,
} from "@/lib/sponsors";
import SponsorsView from "./SponsorsView";

export default function SponsorsPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [slots, setSlots] = useState<Slots>(EMPTY_SLOTS);
  const [committed, setCommitted] = useState<Slots>(EMPTY_SLOTS);
  const [activeSlot, setActiveSlot] = useState(0);
  const [anim, setAnim] = useState<{ stand: StandKey; tick: number; mode?: "pick" | "focus" } | null>(null);
  const tick = useRef(0);
  const [club, setClub] = useState<{ id: string; name: string; league: string; season: string } | null>(null);

  // the stadium is the slowest thing on the screen: start it with the data, not after it
  useEffect(() => {
    void preloadStadium(wantedVariant());
  }, []);

  useEffect(() => {
    let dead = false;
    (async () => {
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
          .select("selected_club, selected_league")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!contract?.selected_club) {
          router.replace("/game/leagues");
          return;
        }
        const league = contract.selected_league || "premier-league";
        const season = await activeSeason(supabase, user.id, league);
        const dealt = await loadSlots(supabase, user.id, contract.selected_club, season);
        if (dead) return;
        setClub({
          id: contract.selected_club,
          name: clubs.find((c) => c.id === contract.selected_club)?.name ?? contract.selected_club,
          league,
          season,
        });
        setSlots(dealt);
        setCommitted(dealt);
      } catch {
        if (!dead) setClub({ id: "", name: "Your club", league: "premier-league", season: "" });
      } finally {
        if (!dead) setReady(true);
      }
    })();
    return () => {
      dead = true;
    };
  }, [router]);

  const pick = useCallback(
    (key: string) => {
      const stand = STANDS[activeSlot].key;
      const next = { ...slots, [stand]: slots[stand] === key ? null : key };
      setSlots(next);
      tick.current += 1;
      setAnim({ stand, tick: tick.current, mode: "pick" });
    },
    [activeSlot, slots, club]
  );

  const confirmAll = useCallback(async () => {
    const all = { ...slots };
    setCommitted(all);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && club?.id) await saveSlots(supabase, user.id, club.id, club.season, all);
  }, [slots, club]);

  if (!ready) {
    return <div className="sp-stage" aria-busy="true" />;
  }

  return (
    <SponsorsView
      clubName={club?.name ?? "Your club"}
      season={club?.season ? seasonLabel(club.season) : "this season"}
      slots={slots}
      committed={committed}
      onConfirm={confirmAll}
      activeSlot={activeSlot}
      anim={anim}
      onSlot={(i) => {
        setActiveSlot(i);
        tick.current += 1;
        setAnim({ stand: STANDS[i].key, tick: tick.current, mode: "focus" });
      }}
      onPick={pick}
      onContinue={() => router.push("/game/myteams")}
      onBack={() => router.back()}
    />
  );
}
