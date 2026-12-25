"use client";

/**
 * The FIFA president's decisions, as they reach a manager.
 *
 * A president act that touches a club writes one row in president_notices. This
 * banner shows the unseen ones for the signed-in manager, the same way a friend's
 * friendly notice appears: what was decided, on which club, and why. Reading it
 * marks it seen, so it never shows twice.
 */

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import "./friendnotice.css";

type PresidentNotice = { id: string; title: string; body: string; kind: string; matchday: number | null };

/* when the last look at the president's notices was made, so a screen change does not look again */
let lastCheck = 0;

export default function PresidentNoticeBanner() {
  const pathname = usePathname();
  const [list, setList] = useState<PresidentNotice[]>([]);

  useEffect(() => {
    let off = false;
    async function check() {
      try {
        /* mounted by the shell on every screen: a look taken a moment ago on the last screen is
           good enough, and the sixty second poll still catches anything new */
        const now = Date.now();
        if (now - lastCheck < 20_000) return;
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || off) return;
        lastCheck = now;
        const { data, error } = await supabase
          .from("president_notices")
          .select("id, title, body, kind, matchday")
          .eq("to_user", user.id)
          .eq("seen", false)
          .order("created_at", { ascending: false })
          .limit(3);
        if (error || !data?.length || off) return;
        const fresh = data as PresidentNotice[];

        /* Mark them read before showing them, and wait for the write to land.
           The previous version fired the president_mark_seen RPC without waiting
           and the request never left the page, so every page load showed the same
           decision again. The update goes straight at the row the manager owns,
           which the table's own policy already allows. */
        const { error: markError } = await supabase
          .from("president_notices")
          .update({ seen: true })
          .in("id", fresh.map((n) => n.id));
        if (markError || off) return;

        setList((cur) => [...cur, ...fresh.filter((n) => !cur.some((c) => c.id === n.id))]);
        window.setTimeout(
          () => setList((cur) => cur.filter((n) => !fresh.some((f) => f.id === n.id))),
          14_000
        );
      } catch {
        /* a league with no president has no decisions */
      }
    }
    void check();
    const t = setInterval(check, 60_000);
    const back = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", back);
    return () => { off = true; clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [pathname]);

  if (!list.length) return null;
  return (
    <div className="fnotice" role="status" aria-live="polite">
      {list.map((n) => (
        <button
          key={n.id}
          type="button"
          className="fnotice-card"
          onClick={() => setList((cur) => cur.filter((x) => x.id !== n.id))}
        >
          <b>قرار الاتحاد · {n.title}</b>
          <span>{n.body || "قرار من مكتب رئيس الاتحاد"}</span>
        </button>
      ))}
    </div>
  );
}
