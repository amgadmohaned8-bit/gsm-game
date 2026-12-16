"use client";

/**
 * Loads the FIFA president's club registration bans once, for the whole game shell.
 *
 * A registration ban is not a page: it decides whether the club may sign a player,
 * so the transfer market, the club screens and the panels that open a signing all
 * have to know it at once. This component reads the room's register when the game
 * opens and puts the bans where lib/football/registration.ts looks (setClubBans).
 * It renders nothing.
 *
 * It is a ban on the club, not on a player: nobody is left out of a matchday squad
 * because of it (that is the old player-level form, and it is no longer loaded).
 */

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { loadClubBans, setClubBans } from "@/lib/football/registration";

export default function RegistrationBans() {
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

        const room = (contract as { room_id?: string | null } | null)?.room_id;
        if (!room) {
          setClubBans([]);
          return;
        }

        const bans = await loadClubBans(supabase, room);
        if (!cancelled) setClubBans(bans);
      } catch {
        /* a league with no president has no bans: the game plays as it always did */
        if (!cancelled) setClubBans([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
