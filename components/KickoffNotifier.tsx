"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { activeSeason } from "@/lib/football/season";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { CUP_ROUNDS } from "@/lib/football/cup";
import Icon from "./Icon";
import { alertAt, alertNow } from "@/lib/notify";
import { sfx } from "@/lib/sound";
import { nextRefresh } from "@/lib/football/market";
import "./kickoff.css";


import { nowMs } from "@/lib/serverTime";
import { getContractRow } from "@/lib/football/contractCache";
import { nextScheduledRow } from "@/lib/football/matchCache";
type NextMatch = {
  id: string;
  kind: "league" | "cup";
  title: string;
  matchday: number;
  home_club: string;
  away_club: string;
  kickoff_at: string | null;
};

/**
 * Sits in the game layout, so it follows the manager through every screen.
 * When the kickoff time of the next match arrives it shows a banner (and a
 * browser notification if the manager turned them on in the match centre).
 */
export default function KickoffNotifier() {
  const router = useRouter();
  const pathname = usePathname();

  const [next, setNext] = useState<NextMatch | null>(null);
  const [now, setNow] = useState(0); // set after mount: nowMs() during the first render breaks static prerendering
  const [dismissed, setDismissed] = useState<string | null>(null);

  // find the manager's next scheduled match (again after every page change)
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const { data: contract } = await getContractRow(supabase, user.id);

        if (!contract?.selected_club || !contract?.selected_league) return;

        const season = await activeSeason(supabase, user.id, contract.selected_league);

        const { data } = await nextScheduledRow(
          supabase,
          user.id,
          contract.selected_league,
          season,
          contract.selected_club
        );

        const league = data?.[0]
          ? ({
              ...data[0],
              id: `league-${data[0].id}`,
              kind: "league",
              title: `Matchday ${data[0].matchday} is ready`,
            } as NextMatch)
          : null;

        // the cup (the table may not exist yet, which is fine)
        let cup: NextMatch | null = null;
        try {
          const { data: ties } = await supabase
            .from("cup_matches")
            .select("id, round_no, home_club, away_club, kickoff_at")
            .eq("user_id", user.id)
            .eq("season", season)
            .eq("status", "scheduled")
            .or(
              `home_club.eq.${contract.selected_club},away_club.eq.${contract.selected_club}`
            )
            .order("round_no", { ascending: true })
            .limit(1);
          if (ties?.[0]) {
            cup = {
              id: `cup-${ties[0].id}`,
              kind: "cup",
              title: `Cup: ${CUP_ROUNDS[ties[0].round_no]?.label ?? "tie"} is ready`,
              matchday: 100 + ties[0].round_no,
              home_club: ties[0].home_club,
              away_club: ties[0].away_club,
              kickoff_at: ties[0].kickoff_at,
            };
          }
        } catch {
          cup = null;
        }

        // show whichever is ready first
        const pick =
          league && cup
            ? new Date(cup.kickoff_at ?? 0).getTime() <= new Date(league.kickoff_at ?? 0).getTime()
              ? cup
              : league
            : (cup ?? league);

        if (!cancelled) setNext(pick);
      } catch {
        if (!cancelled) setNext(null);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  // one tick a second: sleeping tabs and long waits both stay correct
  useEffect(() => {
    setNow(nowMs());
    const timer = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(timer);
  }, []);

  const ready =
    !!next?.kickoff_at && new Date(next.kickoff_at).getTime() <= now;

  // when the kickoff time is reached while the game is open: chime + phone alert, once per matchday
  useEffect(() => {
    if (!ready || !next) return;
    sfx("ping");
    const home = clubs.find((c) => c.id === next.home_club)?.name;
    const away = clubs.find((c) => c.id === next.away_club)?.name;
    void alertNow(next.title, `${home} v ${away}. Open GSM and start your match.`, `gsm-${next.id}`);
  }, [ready, next]);

  // alerts that reach the phone even when the game is closed
  useEffect(() => {
    if (next?.kickoff_at) {
      const home = clubs.find((c) => c.id === next.home_club)?.name;
      const away = clubs.find((c) => c.id === next.away_club)?.name;
      void alertAt(1, new Date(next.kickoff_at).getTime(), next.title, `${home} v ${away}. Your players are waiting.`);
    }
    void alertAt(2, nextRefresh(), "New faces on the transfer market", "The market just refreshed. Come and see who is available.");
    void alertAt(3, nowMs() + 22 * 3600 * 1000, "Your club needs you, Manager", "Check your squad and the table before the next match.");
  }, [next]);

  // the banner is fixed to the bottom edge of the screen: the page keeps room for it, measured,
  // so the last row of a list is never sitting under the "Start match" button
  const banner = useRef<HTMLDivElement | null>(null);
  const shown = !!next && ready && dismissed !== next.id;
  useEffect(() => {
    const root = document.documentElement;
    if (!shown || !banner.current) {
      root.style.removeProperty("--ko-h");
      return;
    }
    const el = banner.current;
    const set = () => root.style.setProperty("--ko-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const watch = typeof ResizeObserver !== "undefined" ? new ResizeObserver(set) : null;
    watch?.observe(el);
    window.addEventListener("resize", set);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", set);
      root.style.removeProperty("--ko-h");
    };
  }, [shown, pathname]);

  if (!shown) return null;
  if (pathname?.startsWith("/game/fixtures") || pathname?.startsWith("/game/cup")) return null;

  const home = clubs.find((c) => c.id === next.home_club);
  const away = clubs.find((c) => c.id === next.away_club);

  return (
    <div className="ko-banner gx-cut" role="alert" ref={banner}>
      <div className="ko-crests" aria-hidden="true">
        {home && <img src={home.logo} alt="" />}
        <span>v</span>
        {away && <img src={away.logo} alt="" />}
      </div>

      <div className="ko-text">
        <strong>{next.title}</strong>
        <span>
          {home?.name} v {away?.name}
        </span>
      </div>

      <button
        type="button"
        className="gx-btn ko-go"
        onClick={() => router.push(next.kind === "cup" ? "/game/cup" : "/game/fixtures")}
      >
        Start match
      </button>

      <button
        type="button"
        className="ko-close"
        onClick={() => setDismissed(next.id)}
        aria-label="Dismiss"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
