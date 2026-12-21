"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { finishesAt, gainsAt, MAX_RATING, phase, progressOf, seasonCap, sessionGain, SLOTS, TRAIN_HOURS, TRAIN_MS } from "@/lib/football/development";
import type { TrainingRow } from "@/lib/football/development";
import { capBoost, trainingBoost } from "@/lib/football/badges";
import { ceilingOf, potentialOf, roomToGrow } from "@/lib/football/development";
import type { Player, Position } from "@/lib/football/squads";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import PlayerFace from "@/components/PlayerFace";
import { photoOf } from "@/lib/football/playerPhotos";
import "./training.css";

type Filter = "ALL" | "YOUNG";

type Props = {
  squad: Player[];
  training: TrainingRow[];
  season: string;
  matchday: number | null;
  level: number;
  now: number;
  busy: boolean;
  problem: string;
  result: { name: string; gain: number } | null;
  seasonText?: string;
  clubName?: string;
  crest?: string;
  onBack: () => void;
  onTrain: (player: Player, gain: number) => void;
  onProblem: (message: string) => void;
  onClearProblem: () => void;
};

const TYPES: { pos: Position; title: string }[] = [
  { pos: "GK", title: "Goalkeeper" },
  { pos: "DF", title: "Defender" },
  { pos: "MF", title: "Midfielder" },
  { pos: "FW", title: "Forward" },
];

/** a station holds any player, so a position is a label on the player, never a rule on the place */
const POS_LABEL = Object.fromEntries(TYPES.map((t) => [t.pos, t.title])) as Record<Position, string>;
type PosFilter = "ALL" | Position;
const POS_FILTERS: PosFilter[] = ["ALL", ...TYPES.map((t) => t.pos)];

const posIcon = (k: Position) =>
  k === "GK" ? <path d="M8 21v-7l-2-4 2-1 1 2V5l2 0v6l1-7 2 0v7l1-5 2 1-1 7 2 4v8z" fill="currentColor" /> :
  k === "DF" ? <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="currentColor" /> :
  k === "MF" ? <g fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7l4 3-1.5 5h-5L8 10z" /></g> :
  <g fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v5M12 18v5M1 12h5M18 12h5" /></g>;

function Crest({ src }: { src?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="tcg-crest" src={src} alt="" />;
}

const initialsOf = (name: string) => name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

function clock(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/**
 * The training ground, as it looks. Everything the screen shows is worked out
 * here from the squad and the sessions; the page owns saving a session.
 */
export default function TrainingBoard({ squad, training, season, matchday, level, now, busy, problem, result, seasonText, clubName, crest, onBack, onTrain, onProblem, onClearProblem }: Props) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [posFilter, setPosFilter] = useState<PosFilter>("ALL");
  const [sel, setSel] = useState<number | null>(null);

  const boost = trainingBoost(level);
  const cap = (age: number) => seasonCap(age) * capBoost(level);
  const byId = new Map(squad.map((p) => [p.id, p]));

  /** the sessions in progress: their players and when each one ends */
  const running = useMemo(
    () => (now ? training.filter((t) => { if (t.matchday < 0) return false; /* match practice from a friendly is not a session the manager started */ const end = finishesAt(t); return end !== null && end > now; }) : [])
      .sort((a, b) => (finishesAt(a) ?? 0) - (finishesAt(b) ?? 0)),
    [now, training]
  );
  const trainingIds = new Set(running.map((t) => t.player_id));

  /** the four stations in the order their sessions end; a free station is null */
  const stations = useMemo(() => Array.from({ length: SLOTS }, (_, i) => running[i] ?? null), [running]);

  /** finished training per player (the solid part of the bar) and what the running session adds */
  const finished = useMemo(() => gainsAt(training, season, matchday ?? 99, squad), [training, season, matchday, squad]);
  const pendingGain = useMemo(() => {
    const out: Record<string, number> = {};
    running.forEach((t) => { out[t.player_id] = (out[t.player_id] ?? 0) + Number(t.gain); });
    return out;
  }, [running]);
  const seasonGain = useMemo(() => {
    const out: Record<string, number> = {};
    for (const t of training) if (t.season === season) out[t.player_id] = (out[t.player_id] ?? 0) + Number(t.gain);
    return out;
  }, [training, season]);

  const rows = useMemo(() => {
    const list = squad.filter((p) => (posFilter === "ALL" || p.position === posFilter) && (filter === "ALL" || p.age <= 23));
    return list.slice().sort((a, b) => a.age - b.age || b.rating - a.rating);
  }, [squad, filter, posFilter]);

  /** four sessions at a time; any player may take any of them */
  function stationProblem(): string {
    if (matchday === null) return "The season is over.";
    if (running.length >= SLOTS) return "All four stations are busy. Wait for a player to finish.";
    return "";
  }

  /** one tap starts that player's own 8 hour countdown */
  function pick(p: Player) {
    if (matchday === null || busy || trainingIds.has(p.id) || p.rating >= MAX_RATING) return;
    const why = stationProblem();
    if (why) { setSel(null); onProblem(why); return; }
    /* he stops where his own ceiling is, not at 99: the last session gives him only what is left */
    const room = roomToGrow(p);
    if (room <= 0) { setSel(null); onProblem(`${p.name} is at his ceiling (${ceilingOf(p)}).`); return; }
    const spent = seasonGain[p.id] ?? 0;
    const gain = Math.max(0, Math.min(sessionGain(p.age) * boost, cap(p.age) - spent, room));
    setSel(null);
    onTrain(p, Math.round(gain * 100) / 100);
  }

  const openStation = sel === null ? null : sel + 1;
  const chips: [Filter, string][] = [["ALL", "All ages"], ["YOUNG", "23 and under"]];

  return (
    <main className="tcg">
      <div className="tcg-bg" aria-hidden="true" />

      <header className="tcg-top">
        <button type="button" className="tcg-back" onClick={onBack} aria-label="Go back">
          <Icon name="arrow-left" size={20} />
        </button>
        <Crest src={crest} />
        <div className="tcg-id">
          <span className="tcg-kicker">{seasonText || "Pre-season"}</span>
          <span className="tcg-title">
            <h1>{clubName || "Training"}</h1>
            <span className="tcg-sub">Training ground · {matchday === null ? "Season over" : `Matchday ${matchday}`}</span>
          </span>
        </div>
        <dl className="tcg-stats">
          <div><dt>Places busy</dt><dd>{running.length}<small>/{SLOTS}</small></dd></div>
          <div><dt>Coach lv {level}</dt><dd>+{Math.round((boost - 1) * 100)}<small>%</small></dd></div>
        </dl>
        <GameMenu />
      </header>

      <section className="tcg-board" aria-label="Training stations">
        {stations.map((run, i) => {
          const p = run ? byId.get(run.player_id) : undefined;
          const end = run ? finishesAt(run) : null;
          const share = end && now ? Math.min(1, Math.max(0, 1 - (end - now) / TRAIN_MS)) : 0;
          const prog = p ? progressOf(finished[p.id] ?? 0) : 0;
          const wait = p ? Math.min(1 - prog, pendingGain[p.id] ?? 0) : 0;
          return (
            <button
              key={i}
              type="button"
              className={`tcg-slot ${p ? `is-run is-${p.position.toLowerCase()}` : "is-free"}`}
              disabled={!!p || matchday === null}
              onClick={() => { onClearProblem(); setFilter("ALL"); setPosFilter("ALL"); setSel(i); }}
              aria-label={p ? `Station ${i + 1}: ${p.name} is training` : `Station ${i + 1}, free: choose any player`}
            >
              <span className="tcg-slot-head">
                {p ? <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">{posIcon(p.position)}</svg> : null}
                <b className="tcg-code">{i + 1}</b>
                <strong>{p ? POS_LABEL[p.position] : "Open station"}</strong>
                <em>{p ? `${p.age}y` : ""}</em>
              </span>
              {p ? (
                <>
                  <span className="tcg-run">
                    <span className="tcg-face" style={{ "--p": share } as CSSProperties}>
                      <span className="tcg-photo">
                        {!photoOf(p) && <b className="tcg-ini" aria-hidden="true">{initialsOf(p.name)}</b>}
                        <PlayerFace player={p} />
                      </span>
                      <b className="tcg-rate">{p.rating}</b>
                    </span>
                    <strong className="tcg-pname">{p.name}</strong>
                    <span className="tcg-clock" role="timer">{end ? clock(end - now) : clock(TRAIN_MS)}</span>
                    <small className="tcg-ends">{end ? `Finishes ${new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</small>
                  </span>
                  <span className="tcg-prog" aria-hidden="true">
                    <em className="is-done" style={{ width: `${prog * 100}%` }} />
                    <em className="is-wait" style={{ width: `${wait * 100}%` }} />
                  </span>
                  <small className="tcg-next">{Math.round(prog * 100)}% → {Math.round((prog + wait) * 100)}% <i>to {p.rating + 1}</i></small>
                </>
              ) : (
                <span className="tcg-free">
                  <i className="tcg-plus" aria-hidden="true">+</i>
                  <b>Assign a player</b>
                  <small>{TRAIN_HOURS} hour session</small>
                </span>
              )}
            </button>
          );
        })}
      </section>

      <footer className={`tcg-foot ${problem ? "is-bad" : result ? "is-good" : ""}`}>
        {problem || result ? (
          <span className="tcg-msg" role="status" onClick={onClearProblem}>
            {problem || `${result?.name} started training · +${result?.gain.toFixed(2)}`}
          </span>
        ) : (
          <>
            <span className="tcg-key"><i className="d" /> progress now <i className="l" /> this session adds</span>
            <span>Tap a station, then pick any player</span>
          </>
        )}
      </footer>

      {openStation !== null && (
        <div className="tcg-sheet-bg" onClick={() => setSel(null)}>
          <section className="tcg-sheet" role="dialog" aria-label={`Choose a player for station ${openStation}`} onClick={(e) => e.stopPropagation()}>
            <header>
              <h2>Station {openStation}</h2>
              <div className="tcg-filters" role="group" aria-label="Filter by position">
                {POS_FILTERS.map((k) => (
                  <button key={k} type="button" aria-pressed={posFilter === k} onClick={() => setPosFilter(k)}>{k === "ALL" ? "All" : k}</button>
                ))}
              </div>
              <div className="tcg-filters is-age" role="group" aria-label="Filter by age">
                {chips.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
                ))}
              </div>
              <button type="button" className="tcg-x" onClick={() => setSel(null)} aria-label="Close">×</button>
            </header>
            <ul className="tcg-list">
              {rows.map((p) => {
                const spent = seasonGain[p.id] ?? 0;
                // the ceiling he can reach, never below the rating he has now
                const room = roomToGrow(p);
                const atCap = p.rating >= MAX_RATING || spent >= cap(p.age) - 0.005 || room <= 0;
                const prog = progressOf(finished[p.id] ?? 0);
                const add = atCap ? 0 : Math.max(0, Math.min(sessionGain(p.age) * boost, cap(p.age) - spent, room));
                const done = Math.min(1 - prog, add);
                const full = prog + add >= 0.995;
                const ph = phase(p.age);
                return (
                  <li key={p.id}>
                    <button type="button" className={`tcg-row ph-${ph}`} onClick={() => pick(p)} disabled={busy || atCap}>
                      <span className="tcg-rate-col">{p.rating}</span>
                      <span className="tcg-av">
                        {!photoOf(p) && <b className="tcg-ini" aria-hidden="true">{initialsOf(p.name)}</b>}
                        <PlayerFace player={p} />
                      </span>
                      <span className="tcg-who">
                        <strong>{p.name}</strong>
                        <small><i className={`tcg-pos is-${p.position.toLowerCase()}`}>{p.position}</i><i className="tcg-phase">{ph === "rising" ? "Rising" : ph === "prime" ? "Prime" : "Declining"}</i>{p.age} years old<i className={`tcg-pot${room <= 0 ? " is-full" : ""}`}>POT {ceilingOf(p)}</i></small>
                        <span className="tcg-prog" aria-hidden="true">
                          <em className="is-done" style={{ width: `${prog * 100}%` }} />
                          <em className="is-wait" style={{ width: `${done * 100}%` }} />
                        </span>
                      </span>
                      <span className="tcg-end">{atCap ? (p.rating >= MAX_RATING ? "Maxed at 99" : `At his ceiling ${ceilingOf(p)}`) : full ? "+1 rating" : `${Math.round(prog * 100)}→${Math.round((prog + add) * 100)}%`}</span>
                    </button>
                  </li>
                );
              })}
              {rows.length === 0 && <li className="tcg-none">No players here{posFilter !== "ALL" ? ` at ${POS_LABEL[posFilter]}` : ""}{filter === "YOUNG" ? " aged 23 or under" : ""}.</li>}
            </ul>
            <p className="tcg-legend">Any player can take this station · <i className="d" /> his progress now <i className="l" /> what this session adds</p>
          </section>
        </div>
      )}
    </main>
  );
}
