"use client";

/**
 * The CAF Super Cup, as a competition you pick and play.
 *
 * One match, once a season: last season's CAF Champions League winners against the Confederation Cup
 * winners, at the home of the Champions League winners. You reach it from the competition picker, next
 * to the other cups. It is not a league career, so it takes no career slot: it is the one match.
 *
 * The result is written by the server, like every other competition, and the cup goes into the cabinet
 * when your club wins it.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs } from "@/lib/football/leagueClubs";
import { seasonLabel } from "@/lib/football/season";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { ownPrefs, playRoundOnServer } from "@/lib/football/serverPlay";
import { playContRound, type PlayedContRound } from "@/lib/football/continental";
import {
  CAF_SUPER_CUP,
  SEMI_ROUND,
  cafSuperDue,
  fetchSuper,
  openCafSuper,
  recordCafSuperWin,
  type SuperMatch,
} from "@/lib/football/superCups";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import MatchOverlay from "@/components/MatchOverlay";
import "../fixtures/fixtures.css";
import "../cup/cup.css";
import "./super-cup.css";
import "@/app/game/scale.css";

const clubOf = (id: string) => allClubs.find((c) => c.id === id);

export default function SuperCupPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const [leagueId, setLeagueId] = useState("");
  const [season, setSeason] = useState("");
  const [myClub, setMyClub] = useState("");
  const [match, setMatch] = useState<SuperMatch | null>(null);
  const [playing, setPlaying] = useState<PlayedContRound | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (uid: string, s: string) => {
    const rows = await fetchSuper(supabase, uid, CAF_SUPER_CUP, s);
    setMatch(rows[0] ?? null);
    return rows;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace("/"); return; }
        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("selected_club, selected_league")
          .eq("user_id", user.id)
          .maybeSingle();
        const club = (contract as { selected_club?: string; selected_league?: string } | null)?.selected_club;
        if (!club) { router.replace("/game/leagues"); return; }

        const due = await cafSuperDue(supabase, user.id);
        if (cancelled) return;
        setUserId(user.id);
        setMyClub(club);
        setLeagueId((contract as { selected_league?: string }).selected_league ?? "caf-champions-league");
        if (!due) {
          setError("The CAF Super Cup needs last season's two African cup winners on record.");
          return;
        }
        setSeason(due.season);
        setMatch(due.match);
      } catch (e) {
        console.error("CAF Super Cup load failed:", e);
        if (!cancelled) setError("Could not open the CAF Super Cup. Try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  async function startMatch() {
    if (busy || !season || !myClub) return;
    setBusy(true);
    setError("");
    try {
      const rows = await openCafSuper(supabase, userId, season, myClub);
      if (!rows.length) {
        setError("Last season's two African cup winners are not on record yet.");
        return;
      }
      const next = rows.find((r) => r.status === "scheduled");
      if (!next) {
        setMatch(rows[0] ?? null);
        return;
      }
      const sim = await loadSim(supabase, { userId, clubId: myClub, roomId: null, season, matchday: null, leagueId });
      const served = await withTimeout(
        playRoundOnServer(supabase, "cont", season, SEMI_ROUND, CAF_SUPER_CUP, ownPrefs(userId)),
        25000
      );
      const res = await playContRound(supabase, rows, SEMI_ROUND, myClub, userId, sim, served ?? undefined);
      setPlaying(res);
    } catch (e) {
      console.error("CAF Super Cup match failed:", e);
      setError("The match could not start. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function closeMatch() {
    setPlaying(null);
    try {
      const rows = await refresh(userId, season);
      if (rows.some((r) => r.status === "completed" && r.winner === myClub)) {
        await recordCafSuperWin(supabase, userId, season, myClub);
      }
    } catch {
      /* the result is already saved */
    }
  }

  const back = () => router.push("/game/leagues");

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Opening the Super Cup...</p>
      </main>
    );
  }

  const home = match ? clubOf(match.home_club) : null;
  const away = match ? clubOf(match.away_club) : null;
  const done = match?.status === "completed";
  const pens =
    match && match.pens_home !== null && match.pens_away !== null
      ? `${match.pens_home}-${match.pens_away} on penalties`
      : "";

  return (
    <main className="fx scp gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud season={season ? seasonLabel(season) : undefined} onBack={back} />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <img className="scp-emblem" src="/trophies/caf-super-cup.png" alt="" />
            <h1>
              <span className="gx-slant">CAF</span>
              <span className="gx-slant">Super Cup</span>
            </h1>
            <p>
              One match, once a season: last season&apos;s CAF Champions League winners against the CAF
              Confederation Cup winners, at the home of the Champions League winners.
            </p>
          </div>

          {match && home && away ? (
            <article className="fx-next gx-cut scp-card" aria-label="The match">
              <header>
                <span>{done ? "Played" : "Ready"}</span>
                <time>{seasonLabel(season)}</time>
              </header>
              <div className="fx-versus">
                <div className="fx-team">
                  <img src={home.logo} alt="" />
                  <strong>{home.name}</strong>
                  <small>{match.home_club === myClub ? "Your club" : "Champions League winners"}</small>
                </div>
                <i>{done ? `${match.home_score}-${match.away_score}` : "V"}</i>
                <div className="fx-team">
                  <img src={away.logo} alt="" />
                  <strong>{away.name}</strong>
                  <small>{match.away_club === myClub ? "Your club" : "Confederation Cup winners"}</small>
                </div>
              </div>
              {done ? (
                <p className="scp-result">
                  {match.winner === myClub
                    ? "You won it. It is in the cabinet."
                    : `${clubOf(match.winner ?? "")?.name ?? match.winner} lifted it${pens ? `, ${pens}` : ""}.`}
                </p>
              ) : (
                <button
                  type="button"
                  className="gx-btn fx-start is-ready"
                  onClick={startMatch}
                  disabled={busy || (match.home_club !== myClub && match.away_club !== myClub)}
                >
                  {busy ? "Starting..." : "Start match"}
                </button>
              )}
              {error && <p className="fx-error" role="alert">{error}</p>}
            </article>
          ) : (
            <article className="fx-next gx-cut scp-card" aria-label="Waiting">
              <header>
                <span>Waiting</span>
                <time>{season ? seasonLabel(season) : ""}</time>
              </header>
              <p className="scp-wait">
                {error || "The two clubs appear once last season's African cups have their winners."}
              </p>
              <button type="button" className="gx-btn fx-start" onClick={back}>
                Back to the competitions
              </button>
            </article>
          )}
        </section>
      </div>

      {playing?.mine && (
        <MatchOverlay
          homeClub={playing.mine.match.home_club}
          awayClub={playing.mine.match.away_club}
          homeXi={playing.mine.result.homeXi}
          awayXi={playing.mine.result.awayXi}
          homeScore={playing.mine.result.home_score}
          awayScore={playing.mine.result.away_score}
          events={playing.mine.result.events}
          penalties={
            playing.mine.result.pens_home !== null
              ? [playing.mine.result.pens_home, playing.mine.result.pens_away ?? 0]
              : null
          }
          myClub={myClub}
          label="CAF Super Cup"
          othersTitle=""
          others={[]}
          closeLabel="Back to the Super Cup"
          onClose={closeMatch}
        />
      )}
    </main>
  );
}
