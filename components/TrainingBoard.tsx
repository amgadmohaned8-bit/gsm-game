"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { finishesAt, gainsAt, MAX_RATING, phase, progressOf, seasonCap, sessionGain, SLOTS, TRAIN_HOURS, TRAIN_MS } from "@/lib/football/development";
import type { TrainingRow } from "@/lib/football/development";
import { capBoost, trainingBoost } from "@/lib/football/badges";
import type { Player, Position } from "@/lib/football/squads";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import PlayerFace from "@/components/PlayerFace";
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
  { pos: "GK", title: "Goalkeepers" },
  { pos: "DF", title: "Defenders" },
  { pos: "MF", title: "Midfielders" },
  { pos: "FW", title: "Forwards" },
];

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
  const [sel, setSel] = useState<Position | null>(null);

  const boost = trainingBoost(level);
  const cap = (age: number) => seasonCap(age) * capBoost(level);
  const byId = new Map(squad.map((p) => [p.id, p]));
  const posOf = (id: string) => byId.get(id)?.position;

  /** the sessions in progress: their players and when each one ends */
  const running = useMemo(
    () => (now ? training.filter((t) => { if (t.matchday < 0) return false; /* match practice from a friendly is not a session the manager started */ const end = finishesAt(t); return end !== null && end > now; }) : [])
      .sort((a, b) => (finishesAt(a) ?? 0) - (finishesAt(b) ?? 0)),
    [now, training]
  );
  const runningBy = (k: Position) => running.filter((t) => posOf(t.player_id) === k).length;
  const trainingIds = new Set(running.map((t) => t.player_id));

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
    const list = squad.filter((p) => p.position === sel && (filter === "ALL" || p.age <= 23));
    return list.slice().sort((a, b) => a.age - b.age || b.rating - a.rating);
  }, [squad, filter, sel]);

  /** four sessions at a time, and every position keeps a place: nobody can fill the board with one position */
  function slotProblem(k: Position): string {
    if (matchday === null) return "The season is over.";
    if (runningBy(k) > 0) return "This place is busy. Wait for the player to finish.";
    const others = TYPES.filter((t) => t.pos !== k && runningBy(t.pos) === 0).length;
    if (running.length + others >= SLOTS) {
      return running.length >= SLOTS ? "All four training places are busy. Wait for a player to finish." : "Keep a place free for the other positions: train a goalkeeper, defender, midfielder and forward first.";
    }
    return "";
  }

  /** one tap starts that player's own 8 hour countdown */
  function pick(p: Player) {
    if (matchday === null || busy || trainingIds.has(p.id) || p.rating >= MAX_RATING) return;
    const why = slotProblem(p.position);
    if (why) { setSel(null); onProblem(why); return; }
    const spent = seasonGain[p.id] ?? 0;
    const gain = Math.max(0, Math.min(sessionGain(p.age) * boost, cap(p.age) - spent));
    setSel(null);
    onTrain(p, Math.round(gain * 100) / 100);
  }

  const open = TYPES.find((t) => t.pos === sel);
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

      <section className="tcg-board" aria-label="Training places">
        {TYPES.map((t) => {
          const run = running.find((r) => posOf(r.player_id) === t.pos);
          const p = run ? byId.get(run.player_id) : undefined;
          const end = run ? finishesAt(run) : null;
          const share = end && now ? Math.min(1, Math.max(0, 1 - (end - now) / TRAIN_MS)) : 0;
          const n = squad.filter((x) => x.position === t.pos).length;
          const prog = p ? progressOf(finished[p.id] ?? 0) : 0;
          const wait = p ? Math.min(1 - prog, pendingGain[p.id] ?? 0) : 0;
          return (
            <button
              key={t.pos}
              type="button"
              className={`tcg-slot is-${t.pos.toLowerCase()} ${p ? "is-run" : "is-free"}`}
              disabled={!!p || matchday === null}
              onClick={() => { onClearProblem(); setFilter("ALL"); setSel(t.pos); }}
              aria-label={p ? `${t.title}: ${p.name} is training` : `Choose a ${t.title.toLowerCase().replace(/s$/, "")}`}
            >
              <span className="tcg-slot-head">
                <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">{posIcon(t.pos)}</svg>
                <b className="tcg-code">{t.pos}</b>
                <strong>{t.title}</strong>
                <em>{n}</em>
              </span>
              {p ? (
                <>
                  <span className="tcg-run">
                    <span className="tcg-face" style={{ "--p": share } as CSSProperties}>
                      <span className="tcg-photo">
                        <b className="tcg-ini" aria-hidden="true">{initialsOf(p.name)}</b>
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
            <span>Tap a place to pick a player</span>
          </>
        )}
      </footer>

      {open && (
        <div className="tcg-sheet-bg" onClick={() => setSel(null)}>
          <section className="tcg-sheet" role="dialog" aria-label={`Choose ${open.title}`} onClick={(e) => e.stopPropagation()}>
            <header>
              <h2>{open.title}</h2>
              <div className="tcg-filters" role="group" aria-label="Filter by age">
                {chips.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
                ))}
              </div>
              <button type="button" className="tcg-x" onClick={() => setSel(null)} aria-label="Close">×</button>
            </header>
            <ul className="tcg-list">
              {rows.map((p) => {
                const spent = seasonGain[p.id] ?? 0;
                const atCap = p.rating >= MAX_RATING || spent >= cap(p.age) - 0.005;
                const prog = progressOf(finished[p.id] ?? 0);
                const add = atCap ? 0 : Math.max(0, Math.min(sessionGain(p.age) * boost, cap(p.age) - spent));
                const done = Math.min(1 - prog, add);
                const full = prog + add >= 0.995;
                const ph = phase(p.age);
                return (
                  <li key={p.id}>
                    <button type="button" className={`tcg-row ph-${ph}`} onClick={() => pick(p)} disabled={busy || atCap}>
                      <span className="tcg-rate-col">{p.rating}</span>
                      <span className="tcg-av">
                        <b className="tcg-ini" aria-hidden="true">{initialsOf(p.name)}</b>
                        <PlayerFace player={p} />
                      </span>
                      <span className="tcg-who">
                        <strong>{p.name}</strong>
                        <small><i className="tcg-phase">{ph === "rising" ? "Rising" : ph === "prime" ? "Prime" : "Declining"}</i>{p.age} years old</small>
                        <span className="tcg-prog" aria-hidden="true">
                          <em className="is-done" style={{ width: `${prog * 100}%` }} />
                          <em className="is-wait" style={{ width: `${done * 100}%` }} />
                        </span>
                      </span>
                      <span className="tcg-end">{atCap ? "Maxed at 99" : full ? "+1 rating" : `${Math.round(prog * 100)}→${Math.round((prog + add) * 100)}%`}</span>
                    </button>
                  </li>
                );
              })}
              {rows.length === 0 && <li className="tcg-none">No players here{filter === "YOUNG" ? " aged 23 or under" : ""}.</li>}
            </ul>
            <p className="tcg-legend"><i className="d" /> his progress now <i className="l" /> what this session adds</p>
          </section>
        </div>
      )}
    </main>
  );
}
