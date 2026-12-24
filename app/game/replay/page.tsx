"use client";

/**
 * Watching a round that has already been played.
 *
 * The match screen used to open in one place only: the moments right after a manager played his own
 * fixture. A manager whose round the room played without him - the room keeps one shared result and
 * the first client to reach kickoff plays the whole round - never saw a ball of it.
 *
 * Every played match keeps its own account in the database: the events column of the fixture, or the
 * room's copy of them when the match belongs to another club. So this screen only plays that account
 * back. It simulates nothing, and it writes nothing: the score and the events on the screen are the
 * ones already saved, and the press conference and the half-time choice - the two parts of the match
 * screen that save anything - are left out. A replay can therefore never move a result.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getContractRow } from "@/lib/football/contractCache";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { seasonMatchRows, type MatchRow } from "@/lib/football/matchCache";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { markRoundSeen } from "@/lib/football/replaySeen";
import MatchOverlay from "@/components/MatchOverlay";
import GameHud from "@/components/GameHud";
import GsmMark from "@/components/GsmMark";
import "@/app/game/fixtures/fixtures.css";
import "./replay.css";
import "@/app/game/scale.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** the events a saved fixture carries, when it carries them */
const eventsOf = (row: MatchRow): unknown[] => (Array.isArray(row?.events) ? row.events : []);

export default function ReplayPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [clubId, setClubId] = useState("");
  const [userId, setUserId] = useState("");
  const [season, setSeason] = useState("");
  const [round, setRound] = useState<number | null>(null);
  const [watching, setWatching] = useState<MatchRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return router.replace("/");
        const { data: contract } = await getContractRow(supabase, user.id);
        if (!contract?.selected_club) return router.replace("/game/leagues");
        const leagueId = (contract.selected_league as string) || "premier-league";
        const theSeason = await activeSeason(supabase, user.id, leagueId);
        const { data, error: readError } = await seasonMatchRows(supabase, user.id, leagueId, theSeason);
        if (cancelled) return;
        if (readError) throw readError;
        setClubId(contract.selected_club as string);
        setUserId(user.id);
        setSeason(theSeason);
        setRows((data ?? []) as MatchRow[]);
        // the banner on the dashboard links here for one round: open on it
        const asked = Number(new URLSearchParams(window.location.search).get("matchday"));
        if (Number.isInteger(asked) && asked > 0) setRound(asked);
      } catch {
        if (!cancelled) setError("Could not load your matches. Try again in a moment.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  /** the rounds that have been played, newest first */
  const rounds = useMemo(() => {
    const played = new Map<number, number>();
    for (const row of rows) {
      if (row.status !== "completed" || row.home_score === null || row.away_score === null) continue;
      played.set(row.matchday, (played.get(row.matchday) ?? 0) + 1);
    }
    return [...played.entries()].sort((a, b) => b[0] - a[0]).map(([matchday, count]) => ({ matchday, count }));
  }, [rows]);

  // open on the round just played: the one he is most likely to have missed
  useEffect(() => {
    if (round === null && rounds.length) setRound(rounds[0].matchday);
  }, [round, rounds]);

  const roundMatches = useMemo(() => {
    if (round === null) return [];
    return rows
      .filter((row) => row.matchday === round && row.status === "completed" && row.home_score !== null && row.away_score !== null)
      .sort((a, b) => a.home_club.localeCompare(b.home_club));
  }, [rows, round]);

  const others = useMemo(
    () =>
      roundMatches
        .filter((row) => row.id !== watching?.id)
        .map((row) => ({ id: String(row.id), home_club: row.home_club, away_club: row.away_club, home_score: row.home_score, away_score: row.away_score })),
    [roundMatches, watching],
  );

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Opening the replay...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="fx-loading">
        <p>{error}</p>
        <button type="button" onClick={() => router.push("/game/fixtures")}>
          Back to the match centre
        </button>
      </main>
    );
  }

  const index = round === null ? -1 : rounds.findIndex((r) => r.matchday === round);

  /** watch one match; the round stops asking to be watched once he opens it */
  const openMatch = (row: MatchRow) => {
    if (userId && season) markRoundSeen(userId, season, Number(row.matchday));
    setWatching(row);
  };

  return (
    <main className="fx gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud season={season ? seasonLabel(season) : undefined} onBack={() => router.push("/game/fixtures")} />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <h1>
              <span className="gx-slant">Match</span>
              <span className="gx-slant">replay</span>
            </h1>
            <p>
              Every match of a round that has been played, as it finished. The score and the events are the ones already
              saved: watching changes nothing, and any club&apos;s match can be watched, not only your own.
            </p>
          </div>
        </section>

        <section className="fx-calendar gx-cut" aria-label="Replays">
          <div className="fx-cal-head">
            <h2>Round to watch</h2>
            <Link className="fx-ghost" href="/game/fixtures">
              Match centre
            </Link>
          </div>

          {rounds.length === 0 ? (
            <p className="fx-empty">No round has been played yet. Once a matchday is played, its matches can be watched here.</p>
          ) : (
            <div className="fx-round">
              <div className="fx-round-nav">
                <button
                  type="button"
                  aria-label="Previous round"
                  disabled={index < 0 || index >= rounds.length - 1}
                  onClick={() => index >= 0 && index < rounds.length - 1 && setRound(rounds[index + 1].matchday)}
                >
                  &#8249;
                </button>
                <div>
                  <strong>Matchday {round}</strong>
                  <small>
                    {roundMatches.length} matches played
                    {round === rounds[0].matchday ? " · the round just played" : ""}
                  </small>
                </div>
                <button
                  type="button"
                  aria-label="Next round"
                  disabled={index <= 0}
                  onClick={() => index > 0 && setRound(rounds[index - 1].matchday)}
                >
                  &#8250;
                </button>
              </div>

              <p className="fx-r-hint">Tap a match to watch it from the first minute.</p>
              <ul className="fx-round-list">
                {roundMatches.map((m) => {
                  const h = clubOf(m.home_club);
                  const a = clubOf(m.away_club);
                  const mine = m.home_club === clubId || m.away_club === clubId;
                  const watchable = eventsOf(m).length > 0;
                  return (
                    <li
                      key={String(m.id)}
                      className={`${mine ? "is-mine" : ""} ${watchable ? "is-open" : ""}`.trim() || undefined}
                      {...(watchable
                        ? {
                            role: "button",
                            tabIndex: 0,
                            "aria-label": `Watch: ${h?.name ?? m.home_club} ${m.home_score} - ${m.away_score} ${a?.name ?? m.away_club}`,
                            onClick: () => openMatch(m),
                            onKeyDown: (e: React.KeyboardEvent) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openMatch(m);
                              }
                            },
                          }
                        : {})}
                    >
                      <span className="fx-r-home">
                        {h?.name ?? m.home_club}
                        {h && <img src={h.logo} alt="" />}
                      </span>
                      <span className="rp-mid">
                        <b className="fx-r-score">{`${m.home_score} - ${m.away_score}`}</b>
                        <small>{watchable ? "WATCH" : "NO DETAIL"}</small>
                      </span>
                      <span className="fx-r-away">
                        {a && <img src={a.logo} alt="" />}
                        {a?.name ?? m.away_club}
                      </span>
                    </li>
                  );
                })}
                {roundMatches.length === 0 && <li className="fx-empty">No matches in this round.</li>}
              </ul>
            </div>
          )}
        </section>
      </div>

      {watching && (
        <MatchOverlay
          homeClub={watching.home_club}
          awayClub={watching.away_club}
          homeScore={Number(watching.home_score ?? 0)}
          awayScore={Number(watching.away_score ?? 0)}
          events={eventsOf(watching) as never}
          myClub={clubId}
          label={`Matchday ${watching.matchday}`}
          othersTitle={`Other results, الجولة ${watching.matchday}`}
          others={others}
          closeLabel="Back to the replay"
          onClose={() => setWatching(null)}
        />
      )}
    </main>
  );
}
