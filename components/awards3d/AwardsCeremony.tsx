"use client";

/**
 * The ceremony: the room, the running order and the controls.
 *
 * It takes one `Ceremony` - nine awards for one league and one season - and presents it.
 * The same component serves every league and every season; the data is the only thing
 * that changes. Nothing here writes to the game, so a replay can never move a result.
 */

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Ceremony } from "@/lib/football/awardsCeremony";
import { BEATS, DURATION, INTRO, nextPhase, type Phase } from "./director";
import type { LedView } from "./led";
import "./ceremony.css";

const CeremonyStage = dynamic(() => import("./CeremonyStage"), { ssr: false, loading: () => null });

type Props = { ceremony: Ceremony; preview?: boolean; /** design passes open straight on a beat */ auto?: Phase };

function useWebGL() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      setOk(!!gl);
    } catch {
      setOk(false);
    }
  }, []);
  return ok;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export default function AwardsCeremony({ ceremony, preview = false, auto }: Props) {
  const webgl = useWebGL();
  const reduced = useReducedMotion();
  const [quality, setQuality] = useState<"full" | "lite">("full");
  const [started, setStarted] = useState(!!auto);
  const [phase, setPhase] = useState<Phase>(auto ?? "idle");
  const [index, setIndex] = useState(0);
  const [free, setFree] = useState(false);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const host = useRef<HTMLElement | null>(null);

  const awards = ceremony.awards;
  const award = awards[index] ?? null;

  useEffect(() => {
    const lite = document.documentElement.dataset.perf === "lite";
    const small = Math.min(window.screen.width, window.screen.height) <= 480;
    setQuality(lite || small ? "lite" : "full");
  }, []);

  /* the running order: every timed beat hands over to the next one */
  useEffect(() => {
    if (!started) return;
    const hold = DURATION[phase];
    if (!hold) return;
    const ms = reduced ? Math.min(800, hold) : hold;
    const timer = window.setTimeout(() => {
      const next = nextPhase(phase);
      if (next) setPhase(next);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [started, phase, reduced]);

  const start = useCallback(() => {
    setStarted(true);
    setIndex(0);
    setPhase(reduced ? "screen" : "logo");
  }, [reduced]);

  const skipIntro = useCallback(() => {
    if (INTRO.includes(phase)) setPhase("screen");
  }, [phase]);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(awards.length - 1, to));
      setIndex(next);
      setPhase(started ? "screen" : "screen");
      if (!started) setStarted(true);
    },
    [awards.length, started]
  );

  const replay = useCallback(() => {
    setIndex(0);
    setStarted(true);
    setPhase(reduced ? "screen" : "logo");
  }, [reduced]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) await host.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      /* the browser refused: the button stays as it was */
    }
  }, []);

  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        if (!started) start();
        else skipIntro();
      } else if (e.key.toLowerCase() === "f") toggleFullscreen();
      else if (e.key.toLowerCase() === "r") replay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, started, start, skipIntro, replay, toggleFullscreen]);

  const view: LedView = useMemo(() => {
    const base = {
      award,
      index,
      total: awards.length,
      leagueName: ceremony.leagueName,
      seasonLabel: ceremony.seasonLabel,
    };
    if (!ceremony.ready) {
      return {
        ...base,
        mode: "empty",
        note: ceremony.seasonLabel
          ? `No match has been played in ${ceremony.seasonLabel} yet.`
          : "No finished season to present yet.",
      };
    }
    if (!started || phase === "idle" || phase === "logo" || phase === "enter") return { ...base, mode: "logo" };
    if (phase === "nominees") return { ...base, mode: award?.kind === "xi" ? "xi" : "nominees" };
    if (phase === "winner" || phase === "celebrate") return { ...base, mode: "winner" };
    return { ...base, mode: "award" };
  }, [award, awards.length, ceremony.leagueName, ceremony.ready, ceremony.seasonLabel, index, phase, started]);

  const onFirstAward = index === 0;
  const onLastAward = index === awards.length - 1;

  /* a browser with no WebGL gets the same night as a printed programme, not a blank box */
  if (webgl === false) {
    return (
      <main className="ac ac-fallback">
        <div className="ac-fallback-in">
          <p className="ac-kicker">{ceremony.leagueName} · {ceremony.seasonLabel || "no season"}</p>
          <h1>GSM Awards</h1>
          <p className="ac-fallback-note">
            This device cannot draw the 3D ceremony. The awards of the season are all here.
          </p>
          <ol className="ac-fallback-list">
            {awards.map((a) => (
              <li key={a.key}>
                <span>{a.title}</span>
                <strong>{a.winner ? a.winner.name : "—"}</strong>
                {a.winner && <em>{a.winner.clubName}</em>}
              </li>
            ))}
          </ol>
          <Link className="ac-btn" href="/game/awards">Back to the awards</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="ac" data-phase={phase} data-started={started ? "1" : "0"} ref={(el) => { host.current = el; }}>
      <div className="ac-stage" aria-hidden="true">
        {webgl && <CeremonyStage view={view} phase={phase} quality={quality} reduced={reduced} free={free} onReady={() => setReady(true)} />}
      </div>

      {!ready && (
        <div className="ac-boot">
          <span className="ac-boot-mark">GSM</span>
          <span className="ac-boot-line" />
          <p>Setting the stage</p>
        </div>
      )}

      {!started && (
        <div className="ac-poster">
          <p className="ac-kicker">{ceremony.leagueName}{ceremony.seasonLabel ? ` · ${ceremony.seasonLabel}` : ""}</p>
          <h1>GSM <em>Awards</em></h1>
          <p className="ac-poster-sub">Nine awards. One night. The season&apos;s best on one stage.</p>
          {!ceremony.ready ? (
            <div className="ac-empty">
              <strong>No finished season yet</strong>
              <p>
                The ceremony presents a season that has been played. {ceremony.seasonLabel ? `${ceremony.seasonLabel} is still running.` : "Play a season first."} The awards are named when the last matchday is in.
              </p>
              <div className="ac-empty-actions">
                <Link className="ac-btn ac-btn-ghost" href="/game/fixtures">Open the fixtures</Link>
                <button type="button" className="ac-btn" onClick={start}>See the stage anyway</button>
              </div>
            </div>
          ) : (
            <div className="ac-poster-actions">
              <button type="button" className="ac-btn" onClick={start}>Start the ceremony</button>
              <span className="ac-chip">{ceremony.official ? "Official results" : "Provisional: not saved yet"}</span>
            </div>
          )}
          <Link className="ac-back" href="/game/awards">Back to the awards</Link>
        </div>
      )}

      {started && (
        <>
          <header className="ac-top">
            <span className="ac-mark">GSM <em>AWARDS</em></span>
            <span className="ac-top-mid">
              {ceremony.leagueName}{ceremony.seasonLabel ? ` · ${ceremony.seasonLabel}` : ""}
              {!ceremony.official && ceremony.ready && <i className="ac-flag">provisional</i>}
            </span>
            <span className="ac-top-right">
              <button type="button" className="ac-icon" onClick={toggleFullscreen} aria-label={fullscreen ? "Leave fullscreen" : "Fullscreen"} title="Fullscreen (F)">
                {fullscreen ? "⤡" : "⛶"}
              </button>
            </span>
          </header>

          <div className="ac-now" aria-live="polite">
            <small>{award ? `Award ${index + 1} of ${awards.length}` : ""}</small>
            <strong>{award?.title ?? ""}</strong>
            {(phase === "winner" || phase === "celebrate") && award && (
              <span>{award.winner ? award.winner.name : award.empty}</span>
            )}
          </div>

          <nav className="ac-rail" aria-label="Awards">
            {awards.map((a, i) => (
              <button
                key={a.key}
                type="button"
                className={i === index ? "is-on" : i < index ? "is-past" : ""}
                onClick={() => go(i)}
                aria-label={a.title}
                aria-current={i === index ? "true" : undefined}
                title={a.title}
              />
            ))}
          </nav>

          <footer className="ac-controls">
            <button type="button" className="ac-icon" onClick={() => go(index - 1)} disabled={onFirstAward} aria-label="Previous award">‹</button>
            <div className="ac-controls-mid">
              {INTRO.includes(phase) && <button type="button" className="ac-btn ac-btn-sm" onClick={skipIntro}>Skip intro</button>}
              {!INTRO.includes(phase) && phase !== "celebrate" && (
                <button type="button" className="ac-btn ac-btn-sm" onClick={() => setPhase(nextPhase(phase) ?? "celebrate")}>Skip</button>
              )}
              {phase === "celebrate" && (
                <button type="button" className="ac-btn ac-btn-sm" onClick={() => go(index + 1)} disabled={onLastAward}>
                  {onLastAward ? "The ceremony ends" : "Next award"}
                </button>
              )}
            </div>
            <button type="button" className="ac-icon" onClick={() => go(index + 1)} disabled={onLastAward} aria-label="Next award">›</button>
            <button type="button" className="ac-icon ac-icon-wide" onClick={() => setFree((v) => !v)} aria-pressed={free} title="Camera">
              {free ? "Director" : "Camera"}
            </button>
            <button type="button" className="ac-icon ac-icon-wide" onClick={replay} title="Replay (R)">Replay</button>
          </footer>
        </>
      )}

      {preview && <p className="ac-preview">Preview build: no season data is read on this screen.</p>}
    </main>
  );
}
