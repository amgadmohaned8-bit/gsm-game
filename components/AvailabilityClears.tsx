"use client";

/**
 * Loads the injuries lifted by hand once, for the whole game shell.
 *
 * A lifted injury is not a page: it decides who is in the squad, who is in the eleven and how
 * strong the club is, so every screen has to know it at once. This reads the league's register
 * when the game opens and puts it where lib/football/availability.ts looks (setPlayerClears).
 * It renders nothing, and a league with nothing lifted plays exactly as it always did.
 */

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { loadPlayerClears, setPlayerClears } from "@/lib/football/availabilityClears";

export default function AvailabilityClears() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const user = data.user;
        if (!user) return;

        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("room_id")
          .eq("user_id", user.id)
          .maybeSingle();

        // the key the injury hash uses: the room in a shared league, the manager alone otherwise
        const room = (contract as { room_id?: string | null } | null)?.room_id;
        const list = await loadPlayerClears(supabase, room ?? user.id);
        // null: the register could not be read, so what is already loaded stands
        if (!cancelled && list) setPlayerClears(list);
      } catch {
        /* nothing lifted: the game plays as it always did */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
