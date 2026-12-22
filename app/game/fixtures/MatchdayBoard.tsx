"use client";

/**
 * The matchday board: the whole league for one round, in the order a manager reads it.
 *
 * Above the list is the season's shape: one chip per league matchday, filled when the
 * round is played and carrying a bar in his own result's colour, lit brass on the round
 * he is standing in, hollow for the rounds still to come. Below it, one row per fixture:
 * both crests, both clubs, both managers where the game knows one, the score or the
 * kick-off, and the ground. His own fixture is lifted out of the list and drawn in brass,
 * so it is the row the eye lands on whatever order the fixtures came back in.
 *
 * Cup and continental ties are not league rounds and never sit in the strip: they have
 * their own lane, marked with the trophy, and the strip marks the matchday each of them
 * opens after.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import Icon from "@/components/Icon";
import { allClubs } from "@/lib/football/leagueClubs";
import { LEAGUES } from "@/lib/football/leaguesCatalog";
import type { StoredMatch } from "@/lib/football/matchday";
import { formatKickoffClock, formatKickoffDay } from "@/lib/football/schedule";
import "./matchday-board.css";

const clubOf = (id: string) => allClubs.find((c) => c.id === id);
const nameOf = (id: string) => clubOf(id)?.name ?? id;

type Verdict = "win" | "draw" | "loss";

function verdictOf(m: { home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string }, myClub: string): Verdict | null {
  if (m.status !== "completed" || m.home_score === null || m.away_score === null) return null;
  const atHome = m.home_club === myClub;
  const mine = atHome ? m.home_score : m.away_score;
  const theirs = atHome ? m.away_score : m.home_score;
  return mine > theirs ? "win" : mine < theirs ? "loss" : "draw";
}

/** a cup or continental tie of his, in the shape the lane draws it */
export type BoardTie = {
  id: string;
  /** CUP, CAF, UCL, UEL: the competition's own short name */
  code: string;
  label: string;
  href: string;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  pens_home: number | null;
  pens_away: number | null;
  status: "scheduled" | "completed";
  /** when it was played or is due, for the lane's date */
  at: number | null;
  /** the league matchday this round opens after; 0 when it waits for nothing */
  gate: number;
  /** the competition's own cup, as the trophy room draws it */
  trophy: string;
};

type Props = {
  /** the league the board is showing, for its name and its 38 rounds */
  league: string;
  /** a label such as 2026/27 */
  season: string;
  myClub: string;
  /** every fixture of this league and season, all clubs */
  fixtures: StoredMatch[];
  /** club id to manager name, for the managers this game actually knows */
  managers?: Record<string, string>;
  /** the matchday on show */
  day: number;
  onPick: (day: number) => void;
  /** the fixture he can play, when its kick-off has come */
  nextId?: string;
  ready?: boolean;
  busy?: boolean;
  onPlay: () => void;
  onOpenReport: (m: StoredMatch) => void;
  ties?: BoardTie[];
  onPlayTie: (t: BoardTie) => void;
  onOpenTie: (t: BoardTie) => void;
};

export default function MatchdayBoard({
  league,
  season,
  myClub,
  fixtures,
  managers,
  day,
  onPick,
  nextId,
  ready,
  busy,
  onPlay,
  onOpenReport,
  ties = [],
  onPlayTie,
  onOpenTie,
}: Props) {
  const leagueName = LEAGUES.find((l) => l.id === league)?.name ?? "League";

  /* the season's shape, one entry per round */
  const rounds = useMemo(() => {
    const last = fixtures.reduce((n, m) => Math.max(n, m.matchday), 0);
    const out: { day: number; mine: StoredMatch | null; played: number; total: number }[] = [];
    for (let d = 1; d <= last; d += 1) {
      let played = 0;
      let total = 0;
      let mine: StoredMatch | null = null;
      for (const m of fixtures) {
        if (m.matchday !== d) continue;
        total += 1;
        if (m.status === "completed") played += 1;
        if (m.home_club === myClub || m.away_club === myClub) mine = m;
      }
      out.push({ day: d, mine, played, total });
    }
    return out;
  }, [fixtures, myClub]);

  /* the round he is standing in: his next unplayed fixture, or the last round that was played */
  const current = useMemo(() => {
    const next = fixtures.find((m) => m.status === "scheduled" && (m.home_club === myClub || m.away_club === myClub));
    if (next) return next.matchday;
    const played = fixtures.filter((m) => m.status === "completed");
    return played.reduce((n, m) => Math.max(n, m.matchday), 0) || 1;
  }, [fixtures, myClub]);

  const lastRound = rounds.length ? rounds[rounds.length - 1].day : 0;
  const playedRounds = rounds.filter((r) => r.total > 0 && r.played === r.total).length;

  /* a cup round that opens after a matchday is marked on that matchday */
  const cupGates = useMemo(() => {
    const gates: Record<number, string[]> = {};
    for (const t of ties) {
      if (!t.gate) continue;
      gates[t.gate] = [...(gates[t.gate] ?? []), t.code];
    }
    return gates;
  }, [ties]);

  const ofDay = useMemo(
    () =>
      fixtures
        .filter((m) => m.matchday === day)
        .sort((a, b) => {
          const aMine = a.home_club === myClub || a.away_club === myClub;
          const bMine = b.home_club === myClub || b.away_club === myClub;
          if (aMine !== bMine) return aMine ? -1 : 1;
          return nameOf(a.home_club).localeCompare(nameOf(b.home_club));
        }),
    [fixtures, day, myClub]
  );

  const mineToday = ofDay.find((m) => m.home_club === myClub || m.away_club === myClub) ?? null;

  /* the strip follows him: the round on show is scrolled to the middle when it changes */
  const strip = useRef<HTMLDivElement | null>(null);
  const chips = useRef<Record<number, HTMLButtonElement | null>>({});
  const centre = useCallback((target: number) => {
    const box = strip.current;
    const chip = chips.current[target];
    if (!box || !chip) return;
    const left = chip.offsetLeft - box.clientWidth / 2 + chip.offsetWidth / 2;
    box.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, []);
  useEffect(() => {
    centre(day);
  }, [day, centre]);

  const openRow = (m: StoredMatch) => {
    if (m.status === "completed" && m.home_score !== null && m.away_score !== null) onOpenReport(m);
  };

  return (
    <section className="mb gx-cut" aria-label={`${leagueName} fixtures, matchday ${day}`}>
      <header className="mb-head">
        <p className="mb-eyebrow">
          <span>{leagueName}</span>
          <i aria-hidden="true">·</i>
          <span>{season}</span>
          {playedRounds > 0 && (
            <>
              <i aria-hidden="true">·</i>
              <span className="mb-progress">{playedRounds}/{lastRound} played</span>
            </>
          )}
        </p>

        <div className="mb-round">
          <small>Matchday</small>
          <b>{day}</b>
          <small>of {lastRound || 38}</small>
        </div>

        <div className="mb-jump">
          <button type="button" aria-label="Previous matchday" disabled={day <= 1} onClick={() => onPick(Math.max(1, day - 1))}>
            <Icon name="chevron-left" size={18} />
          </button>
          <button type="button" className="mb-now" onClick={() => onPick(current)} aria-label={`Go to your round, matchday ${current}`}>
            Now <b>{current}</b>
          </button>
          <button type="button" aria-label="Next matchday" disabled={day >= lastRound} onClick={() => onPick(Math.min(lastRound, day + 1))}>
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      </header>

      <div className="mb-strip" ref={strip} aria-label="Jump to a matchday">
        {rounds.map((r) => {
          const verdict = r.mine ? verdictOf(r.mine, myClub) : null;
          const state = r.total > 0 && r.played === r.total ? "played" : r.played > 0 ? "part" : "to-come";
          const isNow = r.day === current;
          const isOn = r.day === day;
          const label = r.total === 0
            ? `Matchday ${r.day}, no fixtures`
            : r.mine
              ? `Matchday ${r.day}, ${verdict ? verdict : "not played"}${r.mine.home_club === myClub ? ", home" : ", away"}`
              : `Matchday ${r.day}, ${state === "played" ? "played" : "not played"}`;
          return (
            <button
              key={r.day}
              type="button"
              ref={(el) => { chips.current[r.day] = el; }}
              className="mb-chip"
              data-state={state}
              data-result={verdict ?? undefined}
              data-now={isNow || undefined}
              data-on={isOn || undefined}
              data-cup={cupGates[r.day] ? cupGates[r.day].length : undefined}
              aria-label={label}
              aria-current={isOn ? "true" : undefined}
              onClick={() => onPick(r.day)}
            >
              <span className="mb-chip-n">{r.day}</span>
              {cupGates[r.day] && <Icon name="trophy" size={9} className="mb-chip-cup" />}
            </button>
          );
        })}
      </div>

      {ties.length > 0 && (
        <ul className="mb-ties" aria-label="Your cup and continental ties">
          {ties.map((t) => {
            const home = t.home_club === myClub;
            const opp = home ? t.away_club : t.home_club;
            const verdict = verdictOf(t, myClub);
            const playable = t.status === "scheduled" && ready && t.id === nextId;
            return (
              <li key={t.id} className="mb-tie" data-result={verdict ?? undefined}>
                <img className="mb-tie-cup" src={t.trophy} alt="" loading="lazy" />
                <span className="mb-tie-body">
                  <span className="mb-tie-line">
                    <img src={clubOf(opp)?.logo} alt="" loading="lazy" />
                    <strong>{nameOf(opp)}</strong>
                    <em>{home ? "at home" : "away"}</em>
                  </span>
                  <small>
                    {t.label}
                    {t.at ? ` · ${formatKickoffDay(new Date(t.at).toISOString())}` : t.gate ? ` · after MD ${t.gate}` : ""}
                  </small>
                </span>
                <span className="mb-tie-end">
                  {t.status === "completed" && t.home_score !== null && t.away_score !== null ? (
                    <b className="mb-tie-score" data-result={verdict ?? undefined}>
                      {home ? t.home_score : t.away_score}–{home ? t.away_score : t.home_score}
                      {t.pens_home !== null && t.pens_away !== null ? ` (${t.pens_home}-${t.pens_away} pens)` : ""}
                    </b>
                  ) : playable ? (
                    <button type="button" className="mb-play" onClick={() => onPlayTie(t)}>
                      Play
                    </button>
                  ) : (
                    <button type="button" className="mb-open" onClick={() => onOpenTie(t)}>
                      Open
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {ofDay.length === 0 ? (
        <p className="mb-empty">No fixtures on this matchday.</p>
      ) : (
        <ul className="mb-list">
          {ofDay.map((m) => {
            const home = clubOf(m.home_club);
            const away = clubOf(m.away_club);
            const verdict = verdictOf(m, myClub);
            const mine = m.home_club === myClub || m.away_club === myClub;
            const atHome = m.home_club === myClub;
            const playable = mine && m.id === nextId && ready && m.status === "scheduled";
            const waiting = mine && m.id === nextId && !ready && m.status === "scheduled";
            const reportable = m.status === "completed" && m.home_score !== null && m.away_score !== null;
            const venue = home?.stadium ?? "";
            const managerOf = (id: string) => managers?.[id] ?? "";
            return (
              <li
                key={m.id}
                className="mb-row"
                data-mine={mine || undefined}
                data-playable={playable || undefined}
                data-result={verdict ?? undefined}
                data-open={reportable && !playable ? true : undefined}
                {...(reportable && !playable
                  ? {
                      role: "button",
                      tabIndex: 0,
                      "aria-label": `Match report: ${nameOf(m.home_club)} ${m.home_score}-${m.away_score} ${nameOf(m.away_club)}`,
                      onClick: () => openRow(m),
                      onKeyDown: (e: React.KeyboardEvent<HTMLLIElement>) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openRow(m);
                        }
                      },
                    }
                  : {})}
              >
                <span className="mb-side mb-home">
                  <img className="mb-crest" src={home?.logo} alt="" loading="lazy" />
                  <span className="mb-who">
                    <strong className="mb-name">
                      {nameOf(m.home_club)}
                      {m.home_club === myClub && <em className="mb-you">You</em>}
                    </strong>
                    {managerOf(m.home_club) && <small className="mb-mgr">{managerOf(m.home_club)}</small>}
                  </span>
                </span>

                <span className="mb-mid">
                  {m.status === "completed" && m.home_score !== null && m.away_score !== null ? (
                    <>
                      <b className="mb-score">
                        {m.home_score}
                        <i>–</i>
                        {m.away_score}
                      </b>
                      <small className="mb-mid-note">Full time</small>
                    </>
                  ) : playable ? (
                    <button type="button" className="mb-play" disabled={busy} onClick={onPlay}>
                      {busy ? "…" : "Play"}
                    </button>
                  ) : (
                    <>
                      <b className="mb-time">{m.kickoff_at ? formatKickoffClock(m.kickoff_at) : "TBC"}</b>
                      <small className="mb-mid-note">
                        {waiting && <Icon name="lock" size={10} />}
                        {m.kickoff_at ? (waiting ? "Locked" : "Kick-off") : "No date"}
                      </small>
                    </>
                  )}
                </span>

                <span className="mb-side mb-away">
                  <img className="mb-crest" src={away?.logo} alt="" loading="lazy" />
                  <span className="mb-who">
                    <strong className="mb-name">
                      {m.away_club === myClub && <em className="mb-you">You</em>}
                      {nameOf(m.away_club)}
                    </strong>
                    {managerOf(m.away_club) && <small className="mb-mgr">{managerOf(m.away_club)}</small>}
                  </span>
                </span>

                <span className="mb-foot">
                  {verdict && (
                    <b className="mb-verdict" data-result={verdict}>
                      {atHome ? "Home" : "Away"} · {verdict === "win" ? "Won" : verdict === "loss" ? "Lost" : "Drew"}
                    </b>
                  )}
                  {!verdict && mine && <b className="mb-verdict" data-result="none">{atHome ? "Home" : "Away"}</b>}
                  {venue && (
                    <span className="mb-venue" title={venue}>
                      <Icon name="pin" size={10} />
                      {venue}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {mineToday && mineToday.status === "completed" && mineToday.home_score !== null && mineToday.away_score !== null && (
        <p className="mb-note">
          Your round {day}: {atHomeOf(mineToday, myClub) ? "home to" : "away at"} {nameOf(atHomeOf(mineToday, myClub) ? mineToday.away_club : mineToday.home_club)},{" "}
          {mineToday.home_score}–{mineToday.away_score}.
        </p>
      )}
    </section>
  );
}

const atHomeOf = (m: StoredMatch, myClub: string) => m.home_club === myClub;
