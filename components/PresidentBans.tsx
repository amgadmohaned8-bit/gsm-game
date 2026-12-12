"use client";

/**
 * Loads the FIFA president's registration bans once, for the whole game shell.
 *
 * A ban is not a page: it changes who can be named in a matchday squad, so the
 * squad list, the lineup and the match result all have to know it at once. This
 * component reads the room's bans when the game opens and puts them where
 * availability.ts looks (setPresidentBans). It renders nothing.
 */

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { loadPresidentBans } from "@/lib/football/fifa";
import { setPresidentBans } from "@/lib/football/availability";

export default function PresidentBans() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const user = data.user;
        if (!user) return;

        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("room_id, selected_league")
          .eq("user_id", user.id)
          .maybeSingle();

        const room = (contract as { room_id?: string | null } | null)?.room_id;
        if (!room) {
          setPresidentBans([]);
          return;
        }

        const { data: seasons } = await supabase
          .from("league_matches")
          .select("season")
          .eq("user_id", user.id)
          .order("season", { ascending: false })
          .limit(1);

        const season = ((seasons ?? []) as { season: string }[])[0]?.season ?? "2026-2027";
        const bans = await loadPresidentBans(supabase, room, season);
        if (!cancelled) setPresidentBans(bans);
      } catch {
        /* a league with no president has no bans: the game plays as it always did */
        if (!cancelled) setPresidentBans([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
