"use client";

import { useEffect, useMemo, useRef } from "react";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { buildStats } from "@/lib/football/matchStats";
import { matchRatings, type RatedPlayer } from "@/lib/football/ratings";
import type { MatchEvent } from "@/lib/football/matchSim";
import "./matchstats.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** The full statistics of a match: score, goals, and the numbers side by side. */
export default function MatchStats({ homeClub, awayClub, homeScore, awayScore, events, label, onClose }: {
  homeClub: string; awayClub: string; homeScore: number; awayScore: number; events: MatchEvent[]; label?: string; onClose: () => void;
}) {
  const home = clubOf(homeClub);
  const away = clubOf(awayClub);
  const lines = useMemo(() => buildStats(events, homeScore, awayScore, `${homeClub}|${awayClub}`), [events, homeScore, awayScore, homeClub, awayClub]);
  const goals = useMemo(() => events.filter((e) => e.type === "goal" && e.team).sort((a, b) => a.minute - b.minute), [events]);
  const rated = useMemo(() => matchRatings(events, homeScore, awayScore, `${homeClub}|${awayClub}`), [events, homeScore, awayScore, homeClub, awayClub]);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="ms-veil" onClick={onClose}>
      <section className="ms" role="dialog" aria-modal="true" aria-label="Match statistics" onClick={(e) => e.stopPropagation()}>
        <header className="ms-head">
          <div className="ms-team">{home && <img src={home.logo} alt="" />}<strong>{home?.name ?? homeClub}</strong></div>
          <div className="ms-score"><b>{homeScore} - {awayScore}</b>{label && <small>{label}</small>}</div>
          <div className="ms-team is-away">{away && <img src={away.logo} alt="" />}<strong>{away?.name ?? awayClub}</strong></div>
        </header>

        {rated && (
          <p className="ms-forms" aria-label="Formations">
            <b>{rated.formation.home}</b><span>Formation</span><b>{rated.formation.away}</b>
          </p>
        )}

        {goals.length > 0 && (
          <ul className="ms-goals" aria-label="Goals">
            {goals.map((g, i) => (
              <li key={i} className={g.team === "away" ? "is-away" : ""}>
                <span>{Math.floor(g.minute)}&apos;</span>
                <b>{g.player ?? "Goal"}{g.pen ? " (pen)" : ""}</b>
                {g.assist && <small>{g.assist}</small>}
              </li>
            ))}
          </ul>
        )}

        <div className="ms-lines">
          {lines.map((l) => {
            const total = l.home + l.away;
            const hp = total ? (l.home / total) * 100 : 50;
            return (
              <div key={l.key} className="ms-line">
                <b className={l.home > l.away ? "is-lead" : ""}>{l.home}{l.percent ? "%" : ""}</b>
                <span>
                  <em>{l.label}</em>
                  <i aria-hidden="true"><s style={{ width: `${hp}%` }} /><s className="is-away" style={{ width: `${100 - hp}%` }} /></i>
                </span>
                <b className={l.away > l.home ? "is-lead" : ""}>{l.away}{l.percent ? "%" : ""}</b>
              </div>
            );
          })}
        </div>

        {rated && (
          <div className="ms-rate" aria-label="Player ratings">
            {rated.best && <p className="ms-best">Man of the match <b>{rated.best.name}</b> <i>{rated.best.rating.toFixed(1)}</i></p>}
            <div className="ms-rate-cols">
              {([["home", rated.home], ["away", rated.away]] as const).map(([side, list]) => (
                <ol key={side} className={side === "away" ? "is-away" : ""}>
                  {list.map((p: RatedPlayer) => (
                    <li key={p.id} className={rated.best?.id === p.id ? "is-best" : ""}>
                      <em>{p.position}</em>
                      <span>{p.name}{p.goals > 0 && <small> {"\u26BD".repeat(Math.min(p.goals, 4))}</small>}{p.assists > 0 && <small> A{p.assists > 1 ? p.assists : ""}</small>}{p.card && <small className={`is-${p.card}`}> {"\u25A0"}</small>}</span>
                      <b className={p.rating >= 7.5 ? "is-high" : p.rating < 5.5 ? "is-low" : ""}>{p.rating.toFixed(1)}</b>
                    </li>
                  ))}
                </ol>
              ))}
            </div>
          </div>
        )}

        {/* the two elevens are only shown when the match saved them: a match played by another
            manager of the room arrives as a score with no events, and a made-up eleven is worse
            than none - it named players the club no longer has. */}
        {!rated && <p className="ms-best">The two elevens were not saved for this match, so there are no player ratings.</p>}

        <button type="button" ref={close} className="ms-close" onClick={onClose}>Close</button>
      </section>
    </div>
  );
}
