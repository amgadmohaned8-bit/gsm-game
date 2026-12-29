"use client";

import { leaveCurrentRoom } from "@/lib/football/careers";
import { boardStart } from "@/lib/football/careers";
import { resetCareerData } from "@/lib/football/careerReset";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { readResults } from "@/lib/football/results";
import { evaluateBoard, jobOffers, strengthRank, type BoardMatch, type BoardReport, type Offer } from "@/lib/football/board";
import { calculateStandings } from "@/lib/football/table";
import { nextSeasonPlan } from "@/lib/football/divisions";
import { getTier } from "@/lib/football/finance";
import GsmMark from "@/components/GsmMark";
import "./sacked.css";
import "@/app/game/scale.css";

export default function SackedPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [league, setLeague] = useState("premier-league");
  const [club, setClub] = useState("");
  const [season, setSeason] = useState("");
  const [report, setReport] = useState<BoardReport | null>(null);
  /* the jobs on offer: worked out with the season's own rows, so a club that has just gone down is
     not on the list (lib/football/divisions) */
  const [offerList, setOfferList] = useState<Offer[]>([]);
  const [step, setStep] = useState<"news" | "offers">("news");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) return router.replace("/");
        const { data: c } = await supabase
          .from("manager_contracts")
          .select("selected_club, selected_league, club_appointed_at")
          .eq("user_id", auth.user.id)
          .maybeSingle();
        if (!c?.selected_club) return router.replace("/game/leagues");
        const lg = c.selected_league || "premier-league";
        const s = await activeSeason(supabase, auth.user.id, lg);
        /* the same read the dashboard makes: the room's shared score laid over his own rows. Reading
           the raw table here is what made the two screens disagree - the dashboard sent him here as
           sacked, this page found no results of his and sent him back, and he bounced between them. */
        const { data: rows, error: rowsError } = await readResults(supabase, { userId: auth.user.id, leagueId: lg, season: s });
        if (rowsError) throw rowsError;
        const start = await boardStart(supabase, auth.user.id, c.club_appointed_at);
        const r = evaluateBoard((rows ?? []) as BoardMatch[], c.selected_club, start);
        if (cancelled) return;
        if (!r.sacked) return router.replace("/game/dashboard");
        setUserId(auth.user.id);
        setLeague(lg);
        setClub(c.selected_club);
        setSeason(s);
        setReport(r);
        /* the season is over: the next season's league is known, and an offer has to be a job in it */
        const plan = r.seasonOver ? nextSeasonPlan(lg, calculateStandings((rows ?? []) as never, lg), s) : null;
        setOfferList(jobOffers(c.selected_club, `${auth.user.id}|${s}|${c.selected_club}`, plan?.clubs));
        setLoading(false);
      } catch {
        // a read that fails gets a way out instead of "Calling the board..." for ever
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const offers = offerList;

  async function accept(clubId: string) {
    setBusy(clubId);
    setError("");
    try {
      await leaveCurrentRoom(supabase, userId);
      const { data: saved, error: e } = await supabase
        .from("manager_contracts")
        .update({ selected_league: league, selected_club: clubId, club_appointed_at: new Date().toISOString(), room_id: null })
        .eq("user_id", userId)
        .select("selected_club");
      if (e) throw e;
      if (!saved?.length || saved[0].selected_club !== clubId) throw new Error("not saved");
      router.replace("/game/dashboard");
    } catch (err) {
      console.error("Offer error:", err);
      setError("Could not sign that contract. Try again.");
      setBusy("");
    }
  }

  async function leave() {
    setBusy("leave");
    try {
      await leaveCurrentRoom(supabase, userId);
      await resetCareerData(supabase, userId, league, club);
      await supabase.from("manager_contracts").update({ selected_league: null, selected_club: null, club_appointed_at: null, room_id: null }).eq("user_id", userId);
      router.replace("/game/leagues");
    } catch {
      setError("Could not leave the club. Try again.");
      setBusy("");
    }
  }

  if (failed) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>The board could not be reached.</p>
        <button type="button" className="gx-btn" onClick={() => window.location.reload()}>Try again</button>
      </main>
    );
  }

  if (loading || !report) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Calling the board...</p>
      </main>
    );
  }

  const old = clubs.find((c) => c.id === club);

  return (
    <main className="sk">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="sk-bg gx-kb" aria-hidden="true" />
      <div className="sk-shade" aria-hidden="true" />

      {step === "news" ? (
        <section className="sk-news" aria-label="You have been sacked">
          <span className="sk-tag">Breaking news</span>
          {old && <img src={old.logo} alt="" />}
          <h1>Sacked</h1>
          <p className="sk-line">{old?.name} have parted company with their manager.</p>
          <p className="sk-reason">{report.reason}</p>
          <dl className="sk-facts">
            <div><dt>Season</dt><dd>{seasonLabel(season)}</dd></div>
            <div><dt>Played</dt><dd>{report.played}</dd></div>
            <div><dt>Wins</dt><dd>{report.wins}</dd></div>
            <div><dt>Position</dt><dd>{report.position}</dd></div>
          </dl>
          <button type="button" className="gx-btn" onClick={() => setStep("offers")}>See your offers</button>
        </section>
      ) : (
        <section className="sk-offers" aria-label="Job offers">
          <header>
            <span className="sk-tag">New chapter</span>
            <h1>Job offers</h1>
            <p>Clubs are interested, but nobody at your old level is calling. These clubs are weaker than {old?.name}.</p>
          </header>
          <ul>
            {offers.map((o, i) => {
              const c = clubs.find((x) => x.id === o.clubId)!;
              return (
                <li key={o.clubId} className="gx-cut" style={{ animationDelay: `${i * 110}ms` }}>
                  <img src={c.logo} alt="" />
                  <div>
                    <strong>{c.name}</strong>
                    <small>{getTier(c.id) === "mid" ? "Mid-table" : getTier(c.id) === "elite" ? "Big club" : "Smaller club"} · strength rank {o.rank} of {clubs.length}</small>
                    <p>{o.note}</p>
                    <em>Objective: {o.objective}</em>
                  </div>
                  <button type="button" className="gx-btn" disabled={!!busy} onClick={() => accept(c.id)}>
                    {busy === c.id ? "Signing..." : "Accept"}
                  </button>
                </li>
              );
            })}
          </ul>
          {error && <p className="sk-error" role="alert">{error}</p>}
          <button type="button" className="sk-leave" disabled={!!busy} onClick={leave}>Turn them all down and pick any club</button>
          <small className="sk-foot">Your old club was ranked {strengthRank(club)} by strength.</small>
        </section>
      )}
    </main>
  );
}
