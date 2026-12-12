"use client";

/**
 * The CAF Super Cup, as a competition you pick and play.
 *
 * One match, once a season: the two clubs he chooses out of both African cups, the first one at home.
 * When he does not choose, the pair the game works out (the room's two African winners) is what plays.
 * A result that exists is shown and never replaced: a cup that can be replayed is not a cup.
 *
 * The result is written by the server, like every other competition, and the cup goes into the cabinet
 * when his club wins it.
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
  cafSuperField,
  fetchSuper,
  openCafSuper,
  recordCafSuperWin,
  saveCafSuperPick,
  type SuperCupClub,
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

const CUP_TITLES: Record<string, string> = {
  "caf-champions-league": "CAF Champions League",
  "caf-confederation-cup": "CAF Confederation Cup",
};

export default function SuperCupPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const [leagueId, setLeagueId] = useState("");
  const [season, setSeason] = useState("");
  const [myClub, setMyClub] = useState("");
  const [match, setMatch] = useState<SuperMatch | null>(null);
  const [field, setField] = useState<SuperCupClub[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [playing, setPlaying] = useState<PlayedContRound | null>(null);
  const [busy, setBusy] = useState(false);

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
        const clubs = await cafSuperField(supabase, user.id, club);
        if (cancelled) return;
        setUserId(user.id);
        setMyClub(club);
        setLeagueId((contract as { selected_league?: string }).selected_league ?? "caf-champions-league");
        setField(clubs);
        if (!due) {
          setError("The CAF Super Cup needs a season to play in. Pick the two clubs yourself below.");
          return;
        }
        setSeason(due.season);
        setMatch(due.match);
        if (due.match && due.match.status === "scheduled") setPicked([due.match.home_club, due.match.away_club]);
      } catch (e) {
        console.error("CAF Super Cup load failed:", e);
        if (!cancelled) setError("Could not open the CAF Super Cup. Try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  const choose = (id: string) => {
    setError("");
    setPicked((now) => {
      if (now.includes(id)) return now.filter((x) => x !== id);
      if (now.length >= 2) return [now[1], id];
      return [...now, id];
    });
  };

  const refresh = useCallback(async (uid: string, s: string) => {
    const rows = await fetchSuper(supabase, uid, CAF_SUPER_CUP, s);
    setMatch(rows[0] ?? null);
    return rows;
  }, []);

  async function startMatch() {
    if (busy || !myClub) return;
    setBusy(true);
    setError("");
    try {
      const rows =
        picked.length === 2
          ? await saveCafSuperPick(supabase, userId, season, myClub, picked[0], picked[1])
          : await openCafSuper(supabase, userId, season, myClub);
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

  const done = match?.status === "completed";
  const home = match ? clubOf(match.home_club) : picked[0] ? clubOf(picked[0]) : null;
  const away = match ? clubOf(match.away_club) : picked[1] ? clubOf(picked[1]) : null;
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
              One match, once a season. Pick the two clubs out of both African cups: the first one you
              pick plays at home. If you pick nobody, the game plays the pair it works out itself.
            </p>
          </div>

          <article className="fx-next gx-cut scp-card" aria-label="The CAF Super Cup">
            <header>
              <span>{done ? "Played" : "Pick the two clubs"}</span>
              <time>{season ? seasonLabel(season) : ""}</time>
            </header>

            {done ? (
              <>
                <div className="fx-versus">
                  <div className="fx-team">
                    <img src={home?.logo} alt="" />
                    <strong>{home?.name ?? match!.home_club}</strong>
                    <small>{match!.home_club === myClub ? "Your club" : "Home"}</small>
                  </div>
                  <i>
                    {match!.home_score}-{match!.away_score}
                  </i>
                  <div className="fx-team">
                    <img src={away?.logo} alt="" />
                    <strong>{away?.name ?? match!.away_club}</strong>
                    <small>{match!.away_club === myClub ? "Your club" : "Away"}</small>
                  </div>
                </div>
                <p className="scp-result">
                  {match!.winner === myClub
                    ? "You won it. It is in the cabinet."
                    : `${clubOf(match!.winner ?? "")?.name ?? match!.winner} lifted it${pens ? `, ${pens}` : ""}.`}
                </p>
              </>
            ) : (
              <>
                <div className="scp-slots">
                  <div className={`scp-slot ${home ? "is-set" : ""}`}>
                    {home ? <img src={home.logo} alt="" /> : <span className="scp-dot" aria-hidden="true" />}
                    <span>
                      <small>Home</small>
                      <b>{home?.name ?? "Not chosen"}</b>
                    </span>
                  </div>
                  <i>V</i>
                  <div className={`scp-slot ${away ? "is-set" : ""}`}>
                    {away ? <img src={away.logo} alt="" /> : <span className="scp-dot" aria-hidden="true" />}
                    <span>
                      <small>Away</small>
                      <b>{away?.name ?? "Not chosen"}</b>
                    </span>
                  </div>
                </div>

                <div className="scp-field">
                  {(["caf-champions-league", "caf-confederation-cup"] as const).map((cupId) => (
                    <section key={cupId} aria-label={CUP_TITLES[cupId]}>
                      <h3>{CUP_TITLES[cupId]}</h3>
                      <div className="scp-clubs">
                        {field
                          .filter((c) => c.cup === cupId)
                          .map((club) => {
                            const on = picked.includes(club.id);
                            return (
                              <button
                                key={club.id}
                                type="button"
                                className={`scp-club ${on ? "is-on" : ""}`}
                                aria-pressed={on}
                                onClick={() => choose(club.id)}
                              >
                                <img src={club.logo} alt="" />
                                <b>{club.name}</b>
                                {club.id === myClub && <small>Your club</small>}
                              </button>
                            );
                          })}
                      </div>
                    </section>
                  ))}
                </div>

                <button
                  type="button"
                  className="gx-btn fx-start is-ready"
                  onClick={startMatch}
                  disabled={busy || (picked.length === 1 && !match)}
                >
                  {busy ? "Starting..." : picked.length === 2 ? "Play the match" : "Play the pair the game picks"}
                </button>
                {error && <p className="fx-error" role="alert">{error}</p>}
              </>
            )}
          </article>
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
