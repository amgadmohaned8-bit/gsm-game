"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { finishesAt, gainsAt, MAX_RATING, progressOf, seasonCap, sessionGain, SLOTS, TRAIN_HOURS, TRAIN_MS } from "@/lib/football/development";
import type { TrainingRow } from "@/lib/football/development";
import { capBoost, trainingBoost } from "@/lib/football/badges";
import type { Player, Position } from "@/lib/football/squads";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import TrainingFace from "@/components/TrainingFace";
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

type PosFilter = "ALL" | Position;
const POS_FILTERS: PosFilter[] = ["ALL", "GK", "DF", "MF", "FW"];

type CardProps = { player: Player; crest?: string; done: number; add: number; foot: ReactNode };

/** one player's card: the same face on a station and in the picker */
function Card({ player, crest, done, add, foot }: CardProps) {
  const from = Math.round(done * 100);
  const to = Math.round(Math.min(1, done + add) * 100);
  const up = done + add >= 0.995;
  return (
    <span className="tcg-card">
      <span className="tcg-card-in">
        <span className="tcg-mark">{player.rating}</span>
        <TrainingFace player={player} />
        <span className="tcg-badge">
          <b>{player.rating}</b>
          <i>{player.position}</i>
          {crest ? <img src={crest} alt="" /> : null}
        </span>
        <span className="tcg-body">
          <span className={`tcg-name ${player.name.length > 11 ? "is-long" : ""}`}>{player.name}</span>
          <span className="tcg-facts">
            <span><b>{player.age}</b><small>Age</small></span>
            <span><b className="is-gold">{player.rating >= MAX_RATING ? "—" : player.rating + 1}</b><small>Next</small></span>
            <span><b className="is-up">{up ? "UP" : `+${to - from}`}</b><small>{up ? "Rating" : "Boost %"}</small></span>
          </span>
          <span className="tcg-line" role="img" aria-label={`${from} percent, rising to ${to}`}>
            <em className="is-done" style={{ width: `${from}%` }} />
            <em className="is-wait" style={{ width: `${to - from}%` }} />
          </span>
          {foot}
        </span>
      </span>
    </span>
  );
}

function Crest({ src }: { src?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="tcg-crest" src={src} alt="" />;
}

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
    const spent = seasonGain[p.id] ?? 0;
    const gain = Math.max(0, Math.min(sessionGain(p.age, p.rating) * boost, cap(p.age) - spent));
    setSel(null);
    onTrain(p, Math.round(gain * 100) / 100);
  }

  const openStation = sel === null ? null : sel + 1;

  return (
    <main className="tcg">
      <div className="tcg-floor" aria-hidden="true" />

      <header className="tcg-top">
        <button type="button" className="tcg-back" onClick={onBack} aria-label="Go back">
          <Icon name="arrow-left" size={20} />
        </button>
        <Crest src={crest} />
        <div className="tcg-id">
          <h1>Training</h1>
          <span>{[clubName, matchday === null ? "Season over" : `Matchday ${matchday}`, seasonText].filter(Boolean).join(" · ")}</span>
        </div>
        <dl className="tcg-stats">
          <div><dt>Busy</dt><dd>{running.length}/{SLOTS}</dd></div>
          <div><dt>Coach lv {level}</dt><dd>+{Math.round((boost - 1) * 100)}%</dd></div>
        </dl>
        <GameMenu />
      </header>

      <section className="tcg-board" aria-label="Training stations">
        {stations.map((run, i) => {
          const p = run ? byId.get(run.player_id) : undefined;
          const end = run ? finishesAt(run) : null;
          if (p) {
            const prog = progressOf(finished[p.id] ?? 0);
            const wait = Math.min(1 - prog, pendingGain[p.id] ?? 0);
            return (
              <div key={i} className="tcg-cell">
                <article className="tcg-slot is-run" aria-label={`Station ${i + 1}: ${p.name} is training`}>
                  <Card player={p} crest={crest} done={prog} add={wait} foot={
                    <span className="tcg-time">
                      <b role="timer">{end ? clock(end - now) : clock(TRAIN_MS)}</b>
                      <small>{end ? `ends ${new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</small>
                    </span>
                  } />
                </article>
              </div>
            );
          }
          return (
            <div key={i} className="tcg-cell">
              <button
                type="button"
                className="tcg-slot is-free"
                disabled={!!run || matchday === null}
                onClick={() => { onClearProblem(); setFilter("ALL"); setPosFilter("ALL"); setSel(i); }}
                aria-label={`Station ${i + 1}, free: choose any player`}
              >
                <span className="tcg-card">
                  <span className="tcg-card-in">
                    <span className="tcg-no">Station {i + 1}</span>
                    <span className="tcg-free">
                      <i className="tcg-plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></i>
                      <b>Open slot</b>
                      <small>{TRAIN_HOURS} hour session</small>
                    </span>
                    <span className="tcg-cta">Assign</span>
                  </span>
                </span>
              </button>
            </div>
          );
        })}
      </section>

      {(problem || result) && (
        <button type="button" className={`tcg-msg ${problem ? "is-bad" : ""}`} role="status" onClick={onClearProblem}>
          {problem || `${result?.name} started training · +${result?.gain.toFixed(2)}`}
        </button>
      )}

      {openStation !== null && (
        <div className="tcg-scrim" onClick={() => setSel(null)}>
          <section className="tcg-sheet" role="dialog" aria-label={`Choose a player for station ${openStation}`} onClick={(e) => e.stopPropagation()}>
            <header>
              <div className="tcg-sheet-id">
                <h2>Select player</h2>
                <span>Station {openStation} · {TRAIN_HOURS} hour session</span>
              </div>
              <div className="tcg-filters" role="group" aria-label="Filter players">
                {POS_FILTERS.map((k) => (
                  <button key={k} type="button" aria-pressed={posFilter === k} onClick={() => setPosFilter(k)}>{k === "ALL" ? "All" : k}</button>
                ))}
                <button type="button" aria-pressed={filter === "YOUNG"} onClick={() => setFilter(filter === "YOUNG" ? "ALL" : "YOUNG")}>U23</button>
              </div>
              <button type="button" className="tcg-x" onClick={() => setSel(null)} aria-label="Close">×</button>
            </header>
            <ul className="tcg-list">
              {rows.map((p) => {
                const spent = seasonGain[p.id] ?? 0;
                const atCap = p.rating >= MAX_RATING || spent >= cap(p.age) - 0.005;
                const prog = progressOf(finished[p.id] ?? 0);
                const add = atCap ? 0 : Math.max(0, Math.min(sessionGain(p.age, p.rating) * boost, cap(p.age) - spent));
                return (
                  <li key={p.id}>
                    <button type="button" className="tcg-pick" onClick={() => pick(p)} disabled={busy || atCap}>
                      <Card player={p} crest={crest} done={prog} add={Math.min(1 - prog, add)} foot={
                        <span className="tcg-cta">{atCap ? "Maxed" : "Train"}</span>
                      } />
                    </button>
                  </li>
                );
              })}
              {rows.length === 0 && <li className="tcg-none">No players match this filter.</li>}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}
