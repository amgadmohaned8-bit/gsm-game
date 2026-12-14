"use client";

/**
 * The Egyptian Super Cup: the top four at the halfway point play 1v4 and 2v3,
 * then the final, as two matches back to back when the league season is done.
 * The entry appears once the halfway point is played; until the season ends it
 * says it has not opened yet.
 */

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DxBar from "@/components/DxBar";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { clubBlockStyle } from "@/lib/football/crestColors";
import { leagueProgress, EGYPT_LEAGUE } from "@/lib/football/continental";
import { leagueSeasonOver } from "@/lib/football/leagueGate";
import "./supercup.css";

type Tie = { home: string; away: string; label: string; mine: boolean; kickoff?: string };
type View = { open: boolean; ties: Tie[]; myClub: string | null; season: string | null };

const DEMO_TIES: Tie[] = [
  { home: "zamalek", away: "zed", label: "Semi-final", mine: true, kickoff: "20:00" },
  { home: "al-ahly", away: "pyramids", label: "Semi-final", mine: false, kickoff: "22:00" },
];

export default function SuperCupPage() {
  const router = useRouter();
  const params = useSearchParams();
  // the design preview is opt-in through an env var that production never sets
  const demo = process.env.NEXT_PUBLIC_SUPER_CUP_DEMO === "1" ? params.get("demo") : null;
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (demo) {
      setView({ open: demo === "open", ties: DEMO_TIES, myClub: "zed", season: "2026/27" });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        const user = auth?.user;
        if (!user) { router.replace("/"); return; }
        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("selected_club, selected_league, room_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!contract?.selected_club) { router.replace("/game/leagues"); return; }
        const { data: setup } = await supabase
          .from("continental_seasons")
          .select("season, club_id, egypt")
          .eq("user_id", user.id)
          .eq("comp_id", "egypt-super-cup")
          .order("season", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!setup) { router.replace("/game/dashboard"); return; }
        const egypt = (setup.egypt ?? []) as string[];
        const mine = contract.selected_club as string;
        const played = await leagueProgress(supabase, user.id, setup.season as string, mine);
        const open = leagueSeasonOver(played, EGYPT_LEAGUE);
        const ties: Tie[] = egypt.length >= 4
          ? [
              { home: egypt[0], away: egypt[3], label: "Semi-final", mine: egypt[0] === mine || egypt[3] === mine },
              { home: egypt[1], away: egypt[2], label: "Semi-final", mine: egypt[1] === mine || egypt[2] === mine },
            ]
          : [];
        if (!cancelled) setView({ open, ties, myClub: mine, season: (setup.season as string) ?? null });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [demo, router]);

  const byId = useMemo(() => new Map(clubs.map((c) => [c.id, c])), []);

  if (failed) {
    return (
      <main className="sc-wrap">
        <p className="sc-sub">The Super Cup could not be loaded. Try again from the dashboard.</p>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="sc-wrap">
        <p className="sc-sub">Opening the Super Cup…</p>
      </main>
    );
  }

  return (
    <main className="sc-wrap">
      <DxBar title="Super Cup" onBack={() => router.push("/game/dashboard")} season={view.season ?? undefined} />
      <section className="sc-hero">
        <span className="sc-eyebrow">Egyptian Super Cup</span>
        <div className="sc-trophy-box">
          {/* the real trophy, not a drawn stand-in */}
          <img className="sc-trophy" src="/trophies/egypt-super-cup.png" alt="The Egyptian Super Cup trophy" />
        </div>
        <div className="sc-floor" aria-hidden="true" />
        <h1 className="sc-title">Super Cup</h1>
        <p className="sc-sub">
          The top four at the halfway point play 1v4 and 2v3, then the final. Two matches, back to back,
          when the league season is done.
        </p>
        {view.open ? null : (
          <p className="sc-lock" role="status">
            Not opened yet. The two matches are played when the league season ends.
          </p>
        )}
      </section>

      {view.ties.length > 0 && (
        <div className="sc-ties">
          {view.ties.map((t) => (
            <div key={`${t.home}-${t.away}`} className={`sc-fixture ${t.mine ? "is-mine" : ""}`}>
              <div className="sc-fixture-band">
                <span>{t.label}</span>
                <span>{view.season ?? ""}</span>
              </div>
              <div className="sc-board">
                <div className={`sc-team${clubBlockStyle(t.home).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.home).color, "--accent": clubBlockStyle(t.home).accent ?? "transparent" } as CSSProperties}>
                  {byId.get(t.home)?.logo ? <img className="sc-crest" src={byId.get(t.home)!.logo} alt="" /> : null}
                  <span className="sc-team-name">{byId.get(t.home)?.name ?? t.home}</span>
                </div>
                <div className="sc-centre">
                  <span className="sc-cup" aria-hidden="true">
                    <img src="/trophies/egypt-super-cup.png" alt="" />
                  </span>
                  <span className="sc-kick-label">Kick-off</span>
                  <span className="sc-kick">{t.kickoff ?? "TBD"}</span>
                </div>
                <div className={`sc-team is-away${clubBlockStyle(t.away).accent ? " is-light" : ""}`} style={{ "--club": clubBlockStyle(t.away).color, "--accent": clubBlockStyle(t.away).accent ?? "transparent" } as CSSProperties}>
                  {byId.get(t.away)?.logo ? <img className="sc-crest" src={byId.get(t.away)!.logo} alt="" /> : null}
                  <span className="sc-team-name">{byId.get(t.away)?.name ?? t.away}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="sc-acts">
        <button
          type="button"
          className="sc-btn is-primary"
          disabled={!view.open}
          onClick={() => router.push("/game/tactics")}
        >
          Tactics
        </button>
        <button
          type="button"
          className="sc-btn"
          disabled={!view.open}
          onClick={() => router.push("/game/squad")}
        >
          Lineup
        </button>
      </div>
    </main>
  );
}
