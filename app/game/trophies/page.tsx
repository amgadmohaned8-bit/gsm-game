"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { LEAGUES, leagueOf } from "@/lib/football/leaguesCatalog";
import { buildCabinet, type Win } from "@/lib/football/trophyCatalog";
import { syncCareers, type Career } from "@/lib/football/careers";
import { seasonLabel } from "@/lib/football/season";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "../manager/manager.css";
import "../manager/trophy-skin.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** The trophy cabinet on its own page: every cup and title of every club this manager has run. */
export default function TrophiesPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [league, setLeague] = useState("premier-league");
  const [careers, setCareers] = useState<Career[]>([]);
  const [wins, setWins] = useState<Win[]>([]);
  const [cabTab, setCabTab] = useState("all");
  const [clubTab, setClubTab] = useState("all");
  const [pick, setPick] = useState<{ league: string; kind: string } | null>(null);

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

  if (!ready) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{failed || "Opening your trophy cabinet..."}</p>
      </main>
    );
  }

  const lg = leagueOf(league);
  const shown = cabTab === "all" ? cabinet : cabTab === "cups" ? cabinet.filter((c) => c.cup) : cabinet.filter((c) => c.leagueId === cabTab);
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
  const picked = pick ? cabinet.find((c) => c.leagueId === pick.league)?.slots.find((s) => s.kind === pick.kind) : null;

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
          <div className="mgr-tabs" role="tablist" aria-label="Leagues">
            <button type="button" role="tab" aria-selected={cabTab === "all"} onClick={() => setCabTab("all")}>All</button>
            {cabinet.filter((c) => !c.cup).map((c) => (
              <button key={c.leagueId} type="button" role="tab" aria-selected={cabTab === c.leagueId} onClick={() => setCabTab(c.leagueId)}>
                {leagueOf(c.leagueId).logo && <img src={leagueOf(c.leagueId).logo} alt="" />}{leagueOf(c.leagueId).name}
              </button>
            ))}
            <button type="button" role="tab" aria-selected={cabTab === "cups"} onClick={() => setCabTab("cups")}>Cups</button>
          </div>
          {cabClubs.length > 1 && (
            <div className="mgr-tabs mgr-clubtabs" role="tablist" aria-label="Clubs">
              <button type="button" role="tab" aria-selected={clubTab === "all"} onClick={() => setClubTab("all")}>All clubs</button>
              {cabClubs.map((id) => (
                <button key={id} type="button" role="tab" aria-selected={clubTab === id} onClick={() => setClubTab(id)}>
                  <img src={clubOf(id)!.logo} alt="" />{clubOf(id)!.name}
                </button>
              ))}
            </div>
          )}

          {shown.map((c) => {
            const l = leagueOf(c.leagueId);
            const big = c.slots.filter((s) => !s.small);
            const small = c.slots.filter((s) => s.small);
            const won = c.slots.reduce((n, s) => n + s.wins.length, 0);
            return (
              <article key={c.leagueId} className="mgr-cab" style={{ "--c1": l.color, "--c2": l.color2 } as CSSProperties}>
                <header>
                  {l.logo && <img src={l.logo} alt="" />}
                  <div><strong>{l.name}</strong><small>{won ? `${won} won here` : c.cup && !l.available ? "Coming soon" : l.available ? "Nothing won yet" : "Coming soon"}</small></div>
                </header>
                <div className="mgr-glass">
                  <div className="mgr-row">
                    {big.map((s) => (
                      <button key={s.kind} type="button" className={`mgr-trophy ${s.wins.length ? "is-won" : "is-locked"} ${pick?.league === c.leagueId && pick.kind === s.kind ? "is-on" : ""}`} onClick={() => setPick(pick?.league === c.leagueId && pick.kind === s.kind ? null : { league: c.leagueId, kind: s.kind })} aria-pressed={pick?.league === c.leagueId && pick.kind === s.kind}>
                        <span className="mgr-lamp" aria-hidden="true" />
                        <img src={s.image} alt="" loading="lazy" />
                        <em>{s.wins.length > 1 ? `x${s.wins.length}` : "\u00a0"}</em>
                        <span className="mgr-plate">
                          <strong>{s.title}</strong>
                          <small>{s.wins.length ? plate(s.wins).seasons : s.soon ? "Coming soon" : "Not won yet"}</small>
                          {s.wins.length > 0 && <small>{plate(s.wins).clubs}</small>}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="mgr-plank" aria-hidden="true" />
                  {small.length > 0 && (
                    <div className="mgr-row is-small">
                      {small.map((s) => (
                        <button key={s.kind} type="button" className={`mgr-trophy ${s.wins.length ? "is-won" : "is-locked"} ${pick?.league === c.leagueId && pick.kind === s.kind ? "is-on" : ""}`} onClick={() => setPick(pick?.league === c.leagueId && pick.kind === s.kind ? null : { league: c.leagueId, kind: s.kind })} aria-pressed={pick?.league === c.leagueId && pick.kind === s.kind}>
                          <img src={s.image} alt="" loading="lazy" />
                          <em>{s.wins.length > 1 ? `x${s.wins.length}` : "\u00a0"}</em>
                          <span className="mgr-plate">
                            <strong>{s.title}</strong>
                            <small>{s.wins.length ? plate(s.wins).seasons : s.soon ? "Coming soon" : "Not won yet"}</small>
                            {s.wins.length > 0 && <small>{plate(s.wins).clubs}</small>}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {small.length > 0 && <div className="mgr-plank" aria-hidden="true" />}
                </div>
                {picked && pick?.league === c.leagueId && (
                  <div className="mgr-detail">
                    <h3>{picked.title}</h3>
                    <p>{picked.note}</p>
                    {picked.wins.length ? (
                      <ul>
                        {picked.wins.map((w) => (
                          <li key={w.season}>{clubOf(w.club_id ?? "") && <img src={clubOf(w.club_id ?? "")!.logo} alt="" />}<b>{seasonLabel(w.season)}</b><span>{clubOf(w.club_id ?? "")?.name ?? ""}</span></li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mgr-empty">Not won yet. It goes on the shelf as soon as you lift it.</p>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {cabTab === "all" && LEAGUES.some((l) => !l.available && !cabinet.some((c) => c.leagueId === l.id)) && (
            <p className="mgr-soon">More cabinets are on the way: {LEAGUES.filter((l) => !l.available && !cabinet.some((c) => c.leagueId === l.id)).map((l) => l.name).join(", ")}.</p>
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
