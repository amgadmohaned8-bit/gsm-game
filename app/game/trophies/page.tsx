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

  /** the cabinet of one club, or of every club the manager has run */
  const cabWins = useMemo(() => (clubTab === "all" ? wins : wins.filter((w) => w.club_id === clubTab)), [wins, clubTab]);
  const cabinet = useMemo(() => buildCabinet(cabWins, careers.map((c) => c.league_id)), [cabWins, careers]);
  /** every won slot of every league, put on four shelves: titles, domestic cups, continental cups, board objectives */
  const shelves = useMemo(() => {
    // the cabinet shows what he has lifted, not what is still out there: an unwon trophy is left off the shelf
    const all = cabinet.flatMap((c) => c.slots).filter((s) => s.wins.length > 0);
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
      </main>
    );
  }

  const lg = leagueOf(league);
  const totalTrophies = cabWins.filter((w) => w.kind !== "objective").length;
  const kindsWon = new Set(cabWins.filter((w) => w.kind !== "objective").map((w) => `${w.league_id}|${w.kind}`)).size;
  const clubsWon = new Set(wins.filter((w) => w.kind !== "objective" && w.club_id).map((w) => w.club_id)).size;
  const cups = wins.filter((w) => w.kind !== "league" && w.kind !== "objective").length;
  const cabClubs = [...new Set([...careers.map((c) => c.club_id), ...wins.map((w) => w.club_id ?? "")])].filter((id) => id && clubOf(id));
  /** the brass plate under a trophy: the seasons and the clubs it was won with */
  const plate = (list: Win[]) => ({
    seasons: list.map((w) => seasonLabel(w.season)).join(", "),
    clubs: [...new Set(list.map((w) => clubOf(w.club_id ?? "")?.name ?? ""))].filter(Boolean).join(" / "),
  });
  const picked = pickId ? shelves.flatMap((sh) => sh.items).find((s) => `${s.leagueId}|${s.kind}` === pickId) ?? null : null;

  return (
    <main className="mgr" style={{ "--lc": lg.color, "--lc2": lg.color2 } as CSSProperties}>
      <div className="mgr-bg gx-kb" aria-hidden="true" />
      <div className="mgr-shade" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/myteams")} />
      <div className="mgr-wrap">
        {/* trophy room */}
        <section id="mgr-trophies" className="mgr-sec">
          <header className="mgr-sh">
            <div><p>Your cabinet</p><h2>Trophy room</h2></div>
            <span className="mgr-total"><b>{totalTrophies}</b> trophies</span>
          </header>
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

          {/* one cabinet, four glass shelves: the trophies he has won, and nothing else */}
          {shelves.length === 0 ? (
            <p className="mgr-empty">Nothing on the shelf yet. The first trophy you lift goes here.</p>
          ) : (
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
                          <small className="tc-sub">{s.wins.length ? plate(s.wins).seasons : s.soon ? "Coming soon" : "Not won yet"}</small>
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
          )}

          {picked && (
            <div className="mgr-detail tc-detail">
              <h3>{picked.title}</h3>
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
            </div>
          )}

          <footer className="mgr-legacy" aria-label="Cabinet totals">
            <span><b>{totalTrophies}</b>Trophies</span>
            <span><b>{kindsWon}</b>Different types</span>
            <span><b>{clubsWon}</b>Clubs</span>
            <strong>Legacy<small>Trophy cabinet</small></strong>
          </footer>
          {cups > 0 && <p className="mgr-soon">{cups} cup {cups === 1 ? "win" : "wins"} so far. Every new cup you add to the game gets its own place on the shelf.</p>}
        </section>

      </div>
    </main>
  );
}
