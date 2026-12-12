"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import GsmMark from "@/components/GsmMark";
import "@/app/game/scale.css";

/**
 * "Squad" in the game menu: your own players, with Sell, are on your club page.
 *
 * This page only has to find out which club that is, so it reads the one column it needs.
 * Loading the whole transfer state here and then again on the club page cost two full
 * rounds of reads before the squad appeared: 42 requests to Supabase and 5.6 seconds on
 * the preview, against 22 requests and 3.3 seconds for the club page on its own.
 */
export default function PlayersPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/");
          return;
        }
        const { data, error: readError } = await supabase
          .from("manager_contracts")
          .select("selected_club")
          .eq("user_id", user.id)
          .maybeSingle();
        if (readError) throw readError;
        if (!data?.selected_club) {
          router.replace("/game/leagues");
          return;
        }
        router.replace(`/game/club/${data.selected_club}`);
      } catch {
        if (alive) setError("Could not open your squad. Check your connection and try again.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);
  return (
    <main className="fx-loading">
      <GsmMark size={60} />
      <p role={error ? "alert" : undefined}>{error || "Opening your squad..."}</p>
    </main>
  );
}
