"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { buildCabinet, type Win } from "@/lib/football/trophyCatalog";
import { syncCareers, type Career } from "@/lib/football/careers";
import { seasonLabel } from "@/lib/football/season";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "../manager/manager.css";
import "./cabinet.css";
import "@/app/game/scale.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** The trophy cabinet on its own page: every cup and title of every club this manager has run. */
export default function TrophiesPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [league, setLeague] = useState("premier-league");
  const [careers, setCareers] = useState<Career[]>([]);
  const [wins, setWins] = useState<Win[]>([]);
  const [clubTab, setClubTab] = useState("all");
  const [pickId, setPickId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace("/");
      const { data: m } = await supabase
        .from("manager_contracts")
        .select("manager_name, avatar, selected_league, selected_club, room_id, club_appointed_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!m?.selected_club) return router.replace("/game/leagues");
      const careerRows = await syncCareers(supabase, user.id, m as Parameters<typeof syncCareers>[2]);
      const { data: won } = await supabase.from("trophies").select("kind, season, club_id, league_id").eq("user_id", user.id);
      const list = (won ?? []) as { kind: string; season: string; club_id: string | null; league_id?: string | null }[];
      setLeague(m.selected_league || "premier-league");
      setCareers(careerRows.length ? careerRows : [{ league_id: m.selected_league || "premier-league", club_id: m.selected_club, room_id: m.room_id ?? null, appointed_at: m.club_appointed_at ?? null }]);
      setWins(list.map((t) => ({ kind: t.kind, season: t.season, club_id: t.club_id, league_id: t.league_id || "premier-league" })));
      setReady(true);
    } catch (err) {
      console.error("Trophies page error:", err);
      setFailed("The trophy room could not load. Please try again.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  /* The stuck-loading bar offers Try again; this is the page answering it, so the
     offer runs this page's own load instead of doing nothing. */
  useEffect(() => {
    const retry = () => {
      setFailed("");
      void load();
    };
    window.addEventListener("gsm:retry", retry);
    return () => window.removeEventListener("gsm:retry", retry);
  }, [load]);

  /** the cabinet of one club, or of every club the manager has run */
  const cabWins = useMemo(() => (clubTab === "all" ? wins : wins.filter((w) => w.club_id === clubTab)), [wins, clubTab]);
  const cabinet = useMemo(() => buildCabinet(cabWins, careers.map((c) => c.league_id)), [cabWins, careers]);
  /** every slot of every league, put on four shelves: titles, domestic cups, continental cups, board objectives */
  const shelves = useMemo(() => {
    const all = cabinet.flatMap((c) => c.slots);
    // the board objective is one medal for the whole cabinet, however many leagues have it
    const medals = all.filter((s) => s.kind === "objective");
    const medal = medals.length ? [{ ...medals[0], leagueId: "all", title: "Board objective", wins: medals.flatMap((m) => m.wins) }] : [];
    const rest = all.filter((s) => !["league", "league_cup", "continental_cup", "objective"].includes(s.kind));
    return [
      { id: "league", title: "League titles", items: all.filter((s) => s.kind === "league") },
      { id: "cup", title: "Domestic cups", items: all.filter((s) => s.kind === "league_cup") },
      { id: "cont", title: "Continental cups", items: all.filter((s) => s.kind === "continental_cup") },
      { id: "more", title: "Board and more", items: [...medal, ...rest] },
    ].filter((sh) => sh.items.length);
  }, [cabinet]);

  if (!ready) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{failed || "Opening your trophy cabinet..."}</p>
        {failed && (
          <button type="button" onClick={() => { setFailed(""); void load(); }}>
            Try again
          </button>
        )}
      </main>
    );
  }

  const lg = leagueOf(league);
  const totalTrophies = cabWins.filter((w) => w.kind !== "objective").length;
  const kindsWon = new Set(cabWins.filter((w) => w.kind !== "objective").map((w) => `${w.league_id}|${w.kind}`)).size;
  const clubsWon = new Set(wins.filter((w) => w.kind !== "objective" && w.club_id).map((w) => w.club_id)).size;
  const cabClubs = [...new Set([...careers.map((c) => c.club_id), ...wins.map((w) => w.club_id ?? "")])].filter((id) => id && clubOf(id));
  const picked = pickId ? shelves.flatMap((sh) => sh.items).find((s) => `${s.leagueId}|${s.kind}` === pickId) ?? null : null;

  return (
    <main className="mgr" style={{ "--lc": lg.color, "--lc2": lg.color2 } as CSSProperties}>
      <div className="mgr-bg gx-kb" aria-hidden="true" />
      <div className="mgr-shade" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/myteams")} />
      <div className="mgr-wrap">
        {/* trophy room */}
        <section id="mgr-trophies" className="mgr-sec">
          {/* one line: the title, the totals and the club filter, so the cabinet starts higher up */}
          <header className="tc-head">
            <h2>Trophy room</h2>
            <p><b>{totalTrophies}</b> trophies<em>·</em>{kindsWon} types<em>·</em>{clubsWon} clubs</p>
            {cabClubs.length > 1 && (
              <div className="tc-clubs" role="tablist" aria-label="Clubs">
                <button type="button" role="tab" aria-selected={clubTab === "all"} onClick={() => setClubTab("all")}>All clubs</button>
                {cabClubs.map((id) => (
                  <button key={id} type="button" role="tab" aria-selected={clubTab === id} onClick={() => setClubTab(id)}>
                    <img src={clubOf(id)!.logo} alt="" />{clubOf(id)!.name}
                  </button>
                ))}
              </div>
            )}
          </header>

          {/* one cabinet, four glass shelves: every trophy in the game, lit when won */}
          <div className="tc-frame">
            <div className="tc-crown"><strong>Trophy cabinet</strong></div>
            <div className="tc-glass">
              {shelves.map((sh) => (
                <section key={sh.id} className="tc-shelf" aria-label={sh.title}>
                  <h3>{sh.title}</h3>
                  <div className="tc-row">
                    {sh.items.map((s) => {
                      const id = `${s.leagueId}|${s.kind}`;
                      return (
                        <button key={id} type="button" className={`tc-item ${s.wins.length ? "is-won" : "is-locked"} ${pickId === id ? "is-on" : ""}`}
                          onClick={() => setPickId(pickId === id ? null : id)} aria-pressed={pickId === id}
                          aria-label={`${s.title}${s.wins.length ? `, won ${s.wins.length} time${s.wins.length === 1 ? "" : "s"}` : ", not won yet"}`}>
                          <span className="tc-lamp" aria-hidden="true" />
                          {s.wins.length > 1 && <em className="tc-count">x{s.wins.length}</em>}
                          <img className="tc-img" src={s.image} alt="" loading="lazy" />
                          <span className="tc-plate">{s.title}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="tc-board" aria-hidden="true" />
                </section>
              ))}
            </div>
            <div className="tc-feet" aria-hidden="true"><i /><i /></div>
          </div>

          {/* the detail is a sheet, so opening a trophy never moves the page under the player */}
          {picked && (
            <>
              <div className="tc-scrim" onClick={() => setPickId(null)} aria-hidden="true" />
              <aside className="tc-sheet" role="dialog" aria-modal="true" aria-label={picked.title}>
                <header>
                  <h3>{picked.title}</h3>
                  <button type="button" aria-label="Close" onClick={() => setPickId(null)}>×</button>
                </header>
                <p>{picked.note}</p>
                {picked.wins.length ? (
                  <ul>
                    {picked.wins.map((w) => (
                      <li key={`${w.season}|${w.club_id}|${w.league_id}`}>{clubOf(w.club_id ?? "") && <img src={clubOf(w.club_id ?? "")!.logo} alt="" />}<b>{seasonLabel(w.season)}</b><span>{clubOf(w.club_id ?? "")?.name ?? ""}</span></li>
                    ))}
                  </ul>
                ) : (
                  <p className="mgr-empty">Not won yet. It goes on the shelf as soon as you lift it.</p>
                )}
              </aside>
            </>
          )}
        </section>

      </div>
    </main>
  );
}
