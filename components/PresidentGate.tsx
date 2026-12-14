"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { isPresident } from "@/lib/football/fifa";
import { rememberPresident } from "@/lib/presidentCookie";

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
        const president = await isPresident(supabase);
        // Keep the marker the game routes read in step with the answer, so the
        // proxy can redirect on the next navigation without asking the database.
        rememberPresident(president);
        if (president) {
          // A route change is enough now that the president page's own class
          // names are prefixed: the shell's global stylesheet has nothing left
          // to land on, so a full document load is no longer needed here.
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
