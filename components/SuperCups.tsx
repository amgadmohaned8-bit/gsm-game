"use client";

/**
 * The two super cups, shown under the league cup.
 *
 * Both are played on this screen rather than a route of their own, so the game menu keeps its shape.
 * The African one only appears once last season's two African cups have a winner. The Egyptian one only
 * appears for an Egyptian league, and its bracket is drawn when the league reaches matchday 19.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { calculateStandings } from "@/lib/football/table";
import { allClubs } from "@/lib/football/leagueClubs";
import {
  CAF_SUPER_CUP,
  EGY_HALFWAY,
  EGY_SUPER_CUP,
  SEMI_ROUND,
  cafSuperPair,
  drawEgyptianSuper,
  fetchSuper,
  playCafSuper,
  playEgyptianSuper,
  type CafSuperPair,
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

export default function SuperCups({ userId, season, leagueId, myClub }: Props) {
  const [cafRows, setCafRows] = useState<SuperMatch[]>([]);
  const [cafPair, setCafPair] = useState<CafSuperPair | null>(null);
  const [egyRows, setEgyRows] = useState<SuperMatch[]>([]);
  const [four, setFour] = useState<EgyptEntrant[]>([]);
  const [matchday, setMatchday] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const isEgypt = leagueId === "egyptian-premier-league";

  const load = useCallback(async () => {
    try {
      const [caf, egy] = await Promise.all([
        fetchSuper(supabase, userId, CAF_SUPER_CUP, season),
        isEgypt ? fetchSuper(supabase, userId, EGY_SUPER_CUP, season) : Promise.resolve([] as SuperMatch[]),
      ]);
      setCafRows(caf);
      setEgyRows(egy);
      setCafPair(caf.length ? null : await cafSuperPair(supabase, userId, season));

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

  async function play(which: "caf" | "egy") {
    setBusy(which);
    setError("");
    try {
      if (which === "caf") await playCafSuper(supabase, userId, season, myClub);
      else await playEgyptianSuper(supabase, userId, season, myClub);
      await load();
    } catch (e) {
      console.error("Super cup play failed:", e);
      setError(`That match could not be played: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy("");
    }
  }

  const cafMatch = cafRows[0] ?? null;
  const cafOpen = !cafMatch && !!cafPair;
  if (!cafMatch && !cafOpen && !isEgypt) return null;

  return (
    <div className="sc-wrap">
      {(cafMatch || cafOpen) && (
        <article className="fx-next fx-done gx-cut" aria-label="CAF Super Cup">
          <h2>CAF Super Cup</h2>
          <p>
            One match, once a season: last season&apos;s CAF Champions League winners against the CAF
            Confederation Cup winners, at the home of the Champions League winners.
          </p>
          {cafMatch ? (
            <p className="sc-line">
              <b>{clubName(cafMatch.home_club)}</b> {cafMatch.status === "completed" ? scoreline(cafMatch) : "v"}{" "}
              <b>{clubName(cafMatch.away_club)}</b>
              {cafMatch.status === "completed" && cafMatch.winner ? ` — ${clubName(cafMatch.winner)} lifted it` : ""}
            </p>
          ) : (
            <p className="sc-line">
              <b>{clubName(cafPair!.champions)}</b> v <b>{clubName(cafPair!.confederation)}</b>
            </p>
          )}
          {(!cafMatch || cafMatch.status === "scheduled") && (cafMatch || cafOpen) && (
            <button type="button" className="fx-cta" onClick={() => play("caf")} disabled={busy === "caf"}>
              {busy === "caf" ? "Playing..." : cafMatch ? "Play the Super Cup" : "Play the Super Cup"}
            </button>
          )}
        </article>
      )}

      {isEgypt && (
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
                <button type="button" className="fx-cta" onClick={() => play("egy")} disabled={busy === "egy"}>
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
      )}

      {error && <p className="fx-error" role="alert">{error}</p>}
    </div>
  );
}
