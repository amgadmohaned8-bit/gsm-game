"use client";

/**
 * The Egyptian Super Cup, shown under the league cup.
 *
 * It is played on this screen rather than a route of its own, so the game menu keeps its shape. It only
 * appears for an Egyptian league, and its bracket is drawn when the league reaches matchday 19. The CAF
 * Super Cup lives on the continental screen instead.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { calculateStandings } from "@/lib/football/table";
import { allClubs } from "@/lib/football/leagueClubs";
import {
  EGY_HALFWAY,
  EGY_SUPER_CUP,
  SEMI_ROUND,
  drawEgyptianSuper,
  fetchSuper,
  playEgyptianSuper,
  type SuperMatch,
  type EgyptEntrant,
} from "@/lib/football/superCups";


type Props = {
  userId: string;
  season: string;
  leagueId: string;
  myClub: string;
};

const clubName = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;

function scoreline(m: SuperMatch) {
  const pens = m.pens_home !== null && m.pens_away !== null ? ` (${m.pens_home}-${m.pens_away} pens)` : "";
  return `${m.home_score}-${m.away_score}${pens}`;
}

export default function EgyptianSuperCup({ userId, season, leagueId, myClub }: Props) {
  const [egyRows, setEgyRows] = useState<SuperMatch[]>([]);
  const [four, setFour] = useState<EgyptEntrant[]>([]);
  const [matchday, setMatchday] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const isEgypt = leagueId === "egyptian-premier-league";

  const load = useCallback(async () => {
    try {
      setEgyRows(isEgypt ? await fetchSuper(supabase, userId, EGY_SUPER_CUP, season) : []);
      if (!isEgypt) return;
      const { data: matches } = await supabase
        .from("league_matches")
        .select("home_club, away_club, home_score, away_score, status, matchday")
        .eq("user_id", userId)
        .eq("league_id", leagueId)
        .eq("season", season);
      const rows = (matches ?? []) as {
        home_club: string;
        away_club: string;
        home_score: number | null;
        away_score: number | null;
        status: string;
        matchday: number;
      }[];
      const played = rows.filter((m) => m.status === "completed");
      const day = played.length ? Math.max(...played.map((m) => m.matchday)) : 0;
      setMatchday(day);
      const table = calculateStandings(
        played.map((m) => ({
          id: `${m.home_club}-${m.away_club}-${m.matchday}`,
          home_club: m.home_club,
          away_club: m.away_club,
          home_score: m.home_score,
          away_score: m.away_score,
          status: m.status,
        })),
        leagueId
      );
      setFour(table.slice(0, 4).map((r, i) => ({ clubId: r.clubId, place: i + 1, points: r.points })));
    } catch (e) {
      console.error("Super cup load failed:", e);
      setError(`Could not load the super cups: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [userId, season, leagueId, isEgypt]);

  useEffect(() => {
    load();
  }, [load]);

  async function play() {
    setBusy("egy");
    setError("");
    try {
      await playEgyptianSuper(supabase, userId, season, myClub);
      await load();
    } catch (e) {
      console.error("Super cup play failed:", e);
      setError(`That match could not be played: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy("");
    }
  }

  if (!isEgypt) return null;

  return (
    <div className="sc-wrap">
      <article className="fx-next gx-cut" aria-label="Egyptian Super Cup">
          <h2>Egyptian Super Cup</h2>
          {egyRows.length ? (
            <>
              <p>
                The top four when the league reached matchday {EGY_HALFWAY}: first against fourth, second
                against third, then the final.
              </p>
              <ul className="sc-bracket">
                {egyRows.map((m) => (
                  <li key={m.id}>
                    <span>{m.round_no === SEMI_ROUND ? "Semi-final" : "Final"}</span>
                    <b>{clubName(m.home_club)}</b>
                    <em>{m.status === "completed" ? scoreline(m) : "v"}</em>
                    <b>{clubName(m.away_club)}</b>
                  </li>
                ))}
              </ul>
              {egyRows.some((m) => m.status === "scheduled") ? (
                <button type="button" className="fx-cta" onClick={play} disabled={busy === "egy"}>
                  {busy === "egy" ? "Playing..." : "Play the bracket"}
                </button>
              ) : (
                <p className="sc-line">
                  {egyRows.find((m) => m.round_no !== SEMI_ROUND && m.winner)?.winner === myClub
                    ? "You won it. It is in the cabinet."
                    : `Won by ${clubName(egyRows.find((m) => m.round_no !== SEMI_ROUND && m.winner)?.winner ?? "")}.`}
                </p>
              )}
            </>
          ) : matchday >= EGY_HALFWAY && four.length === 4 ? (
            <>
              <p>The league is past halfway, so the four are set.</p>
              <ul className="sc-bracket">
                {four.map((f) => (
                  <li key={f.clubId}>
                    <span>{f.place}</span>
                    <b>{clubName(f.clubId)}</b>
                    <em>{f.points} pts</em>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="fx-cta"
                disabled={busy === "draw"}
                onClick={async () => {
                  setBusy("draw");
                  try {
                    await drawEgyptianSuper(supabase, userId, season, four, myClub);
                    await load();
                  } catch {
                    setError("The bracket could not be drawn.");
                  } finally {
                    setBusy("");
                  }
                }}
              >
                {busy === "draw" ? "Drawing..." : "Draw the bracket"}
              </button>
            </>
          ) : (
            <p className="sc-line">
              The four are decided when the league reaches matchday {EGY_HALFWAY}. Right now the top four
              are {four.map((f) => clubName(f.clubId)).join(", ") || "not yet known"}.
            </p>
          )}
      </article>

      {error && <p className="fx-error" role="alert">{error}</p>}
    </div>
  );
}
