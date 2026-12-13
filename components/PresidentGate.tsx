"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { isPresident } from "@/lib/football/fifa";

/**
 * The president account runs the league, so it never belongs on the club side.
 *
 * The sign-in route already sends it to the president page. This covers every
 * other way in: a bookmark, a back button, an old link, or landing on a game
 * route while the session is already the president's.
 */
export default function PresidentGate() {
  const router = useRouter();

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || off) return;
        if (await isPresident(supabase)) {
          if (!off) router.replace("/president");
        }
      } catch {
        /* the club side stays usable if the check cannot be made */
      }
    })();
    return () => { off = true; };
  }, [router]);

  return null;
}
