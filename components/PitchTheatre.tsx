"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { beatAt, type Beat } from "@/lib/football/highlights";
import { type PitchPlayer, type PitchSide } from "@/components/PitchView";
import { SLOTS } from "@/lib/football/pitchSlots";
import "./pitchtheatre.css";

/**
 * The theatre: the saved moment, played out on the pitch.
 *
 * It draws the same pitch the match has always drawn, but the men and the ball are
 * elements with a transform each, moved once per animation frame from the choreography in
 * lib/football/highlights.ts. Writing one transform per element is the cheap path on a
 * phone: no React render per frame, no layout, no SVG repaint of the whole pitch.
 *
 * The play is a function of time, so it can be interrupted at any instant and nothing is
 * left half-drawn: skipping unmounts it and the result on the screen was never touched.
 */

type Props = {
  beat: Beat;
  home: PitchSide;
  away: PitchSide;
  /** kept for callers that pass the crests; the badges are drawn by the scoreboard */
  homeCrest?: string;
  awayCrest?: string;
  /** the VAR took this goal away */
  cancel?: boolean;
  /** called once the play has run its length */
  onDone?: () => void;
  /** the phone draws the names bigger and gives up the camera move */
  compact?: boolean;
  /** the slice of the play this pass covers, in ms: the screen plays the move, then the shot */
  from?: number;
  to?: number;
  /** the word over the pitch is only true once the ball is dead */
  slate?: boolean;
};

/** the word over the pitch when the ball is dead */
function slateOf(beat: Beat, cancel?: boolean) {
  if (beat.kind === "kickoff" || beat.kind === "half" || beat.kind === "full") return null;
  if (cancel) return { text: "NO GOAL", tone: "miss" as const };
  if (beat.kind === "goal") return { text: beat.pen ? "PENALTY GOAL" : "GOAL", tone: "goal" as const };
  if (beat.kind === "save") return { text: "SAVED", tone: "save" as const };
  if (beat.kind === "foul") return { text: beat.card === "red" ? "RED CARD" : beat.card ? "YELLOW CARD" : "FOUL", tone: "foul" as const };
  if (beat.outcome === "post") return { text: "OFF THE POST", tone: "miss" as const };
  if (beat.outcome === "over") return { text: "OVER THE BAR", tone: "miss" as const };
  return { text: "OFF TARGET", tone: "miss" as const };
}

export default function PitchTheatre({ beat, home, away, homeCrest, awayCrest, cancel, onDone, compact, from = 0, to, slate: slateOn = true }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  // a phone keeps the whole pitch: the camera move costs the very thing it is for
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 820px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const small = compact ?? narrow;
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  const sides = useMemo(() => {
    const slots = (side: PitchSide) => SLOTS[side.formation] ?? SLOTS["4-3-3"];
    return [
      { key: "home" as const, data: home, slots: slots(home) },
      { key: "away" as const, data: away, slots: slots(away).map(([x, y]): [number, number] => [105 - x, y]) },
    ];
  }, [home, away]);

  // the ball is one element and the twenty-two are another: both are addressed by ref,
  // never by state, so a frame costs a handful of style writes and nothing else
  const shirts = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const hostEl = host.current;
    const layerEl = layer.current;
    const ballEl = ball.current;
    const shadeEl = shade.current;
    if (!hostEl || !layerEl || !ballEl) return;

    let raf = 0;
    let started = 0;
    let width = 0;
    let height = 0;

    const measure = () => {
      const box = hostEl.getBoundingClientRect();
      width = box.width || 1;
      height = box.height || 1;
      // one pitch unit in pixels, for the shirts, the names and the ball
      hostEl.style.setProperty("--u", `${(width / 110.6).toFixed(3)}px`);
      hostEl.style.setProperty("--v", `${(height / 71.2).toFixed(3)}px`);
      // a full-back stands on the touchline: his name is pulled back inside it
      const u = width / 110.6;
      let slot = 0;
      for (const side of sides) {
        for (let i = 0; i < Math.min(11, side.data.players.length); i++) {
          const el = shirts.current[slot++];
          const x = (side.slots[i] ?? [30, 34])[0];
          const nx = x < 11 ? (11 - x) * u * 0.55 : x > 94 ? -(x - 94) * u * 0.55 : 0;
          el?.style.setProperty("--nx", `${nx.toFixed(1)}px`);
        }
      }
    };
    measure();

    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = Math.max(0, Math.min(beat.duration, from));
    const end = Math.max(start, Math.min(beat.duration, to ?? beat.duration));
    const total = end - start;
    const u = () => width / 105;
    const v = () => height / 68;

    const draw = (t: number) => {
      const frame = beatAt(beat, t);
      const su = u();
      const sv = v();
      // the pitch starts inside the frame, and the goals stand in the margin
      const ox = 2.8 * su;
      const oy = 1.6 * sv;

      // the men: their slot, plus the run the choreography gives them at this instant
      let n = 0;
      for (const side of sides) {
        for (let i = 0; i < Math.min(11, side.data.players.length); i++) {
          const el = shirts.current[n++];
          if (!el) continue;
          const [sx, sy] = side.slots[i] ?? [30, 34];
          const run = frame.runs.find((r) => r.side === side.key && r.index === i);
          const x = ox + (sx + (run?.x ?? 0)) * su;
          const y = oy + (sy + (run?.y ?? 0)) * sv;
          el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
        }
      }

      // the keeper is one of the twenty-two: his dive is written over his slot
      if (frame.keeper) {
        const keeperSide = beat.team === "home" ? "away" : "home";
        const side = sides.find((s) => s.key === keeperSide);
        if (side) {
          const base = keeperSide === "home" ? 0 : 11;
          const el = shirts.current[base];
          if (el) {
            const [sx, sy] = side.slots[0] ?? [6, 34];
            el.style.transform = `translate3d(${(ox + (sx + frame.keeper.x) * su).toFixed(2)}px, ${(oy + (sy + frame.keeper.y) * sv).toFixed(2)}px, 0)`;
          }
        }
      }

      // the ball, with its shadow shrinking as it rises
      const bx = ox + frame.ball.x * su;
      const by = oy + frame.ball.y * sv;
      const lift = Math.min(3, frame.ball.z) * su * 0.55;
      ballEl.style.transform = `translate3d(${bx.toFixed(2)}px, ${(by - lift).toFixed(2)}px, 0)`;
      if (shadeEl) {
        shadeEl.style.transform = `translate3d(${bx.toFixed(2)}px, ${by.toFixed(2)}px, 0) scale(${Math.max(0.45, 1 - frame.ball.z * 0.12).toFixed(3)})`;
        shadeEl.style.opacity = `${Math.max(0.12, 0.42 - frame.ball.z * 0.05).toFixed(3)}`;
      }

      // a foul: the card comes up over the spot, the way it does on the screen
      const cardEl = card.current;
      if (cardEl) {
        const up = beat.kind === "foul" && t >= beat.shotAt;
        cardEl.style.transform = `translate3d(${bx.toFixed(2)}px, ${(by - 2 * sv).toFixed(2)}px, 0)`;
        cardEl.classList.toggle("is-on", up);
        cardEl.dataset.tone = beat.card === "red" ? "red" : "yellow";
      }

      // the camera: a phone keeps the whole pitch, a desktop leans into the box
      const z = small ? 1 : frame.camera.z;
      const cx = ox + frame.camera.x * su;
      const cy = oy + frame.camera.y * sv;
      layerEl.style.transform = `translate3d(${(width / 2 - z * cx).toFixed(2)}px, ${(height / 2 - z * cy).toFixed(2)}px, 0) scale(${z.toFixed(3)})`;
    };

    if (reduced) {
      draw(end);
      done.current?.();
      return;
    }

    draw(start);
    const step = (now: number) => {
      if (!started) started = now;
      const t = now - started;
      draw(start + Math.min(total, t));
      if (t >= total) {
        done.current?.();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);

    return () => cancelAnimationFrame(raf);
  }, [beat, sides, small, from, to]);

  const slate = slateOf(beat, cancel);
  const shown = slateOn && !!slate && (beat.kind === "foul" || beat.outcome !== "none");

  return (
    <div className={`pt${small ? " is-compact" : ""}${shown && slate?.tone === "goal" ? " is-goal" : ""}`} ref={host}>
      <div className="pt-cam">
        <div className="pt-layer" ref={layer}>
      <svg className="pt-turf" viewBox="-2.8 -1.6 110.6 71.2" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`turf${uid}`} x1="0.1" y1="0" x2="0.35" y2="1">
            <stop offset="0%" stopColor="#3a8a54" />
            <stop offset="45%" stopColor="#2b7646" />
            <stop offset="100%" stopColor="#1b5330" />
          </linearGradient>
          <radialGradient id={`light${uid}`} cx="50%" cy="-8%" r="92%">
            <stop offset="0%" stopColor="rgba(255,246,214,.22)" />
            <stop offset="42%" stopColor="rgba(255,246,214,.04)" />
            <stop offset="72%" stopColor="rgba(0,0,0,.06)" />
            <stop offset="100%" stopColor="rgba(0,0,0,.42)" />
          </radialGradient>
          <pattern id={`mow${uid}`} width="8.75" height="68" patternUnits="userSpaceOnUse">
            <rect x="4.375" width="4.375" height="68" fill="rgba(255,255,255,.06)" />
            <rect x="4.375" width=".07" height="68" fill="rgba(0,0,0,.08)" />
          </pattern>
          <pattern id={`mesh${uid}`} width="1.7" height="1.7" patternUnits="userSpaceOnUse">
            <path d="M1.7 0H0V1.7" fill="none" stroke="rgba(255,255,255,.34)" strokeWidth=".16" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="105" height="68" fill={`url(#turf${uid})`} />
        <rect x="0" y="0" width="105" height="68" fill={`url(#mow${uid})`} />
        <rect x="0" y="0" width="105" height="68" fill={`url(#light${uid})`} />
        <g fill="none" stroke="rgba(255,255,255,.72)" strokeWidth=".3" strokeLinejoin="round">
          <rect x=".6" y=".6" width="103.8" height="66.8" />
          <line x1="52.5" y1=".6" x2="52.5" y2="67.4" />
          <circle cx="52.5" cy="34" r="9.15" />
          <rect x=".6" y="13.84" width="16.5" height="40.32" />
          <rect x="87.9" y="13.84" width="16.5" height="40.32" />
          <rect x=".6" y="24.84" width="5.5" height="18.32" />
          <rect x="98.9" y="24.84" width="5.5" height="18.32" />
          <path d="M17.1 26.69A9.15 9.15 0 0 1 17.1 41.31" />
          <path d="M87.9 26.69A9.15 9.15 0 0 0 87.9 41.31" />
        </g>
        <g fill="rgba(255,255,255,.8)">
          <circle cx="52.5" cy="34" r=".5" />
          <circle cx="11" cy="34" r=".4" />
          <circle cx="94" cy="34" r=".4" />
        </g>
        {/* the two goals, with nets: the ball has somewhere to go */}
        <g className="pt-goal">
          <rect x="-2.4" y="30.34" width="2.4" height="7.32" fill={`url(#mesh${uid})`} className={`pt-net${beat.outcome === "goal" && beat.team === "away" ? " is-on" : ""}`} />
          <rect x="105" y="30.34" width="2.4" height="7.32" fill={`url(#mesh${uid})`} className={`pt-net${beat.outcome === "goal" && beat.team === "home" ? " is-on" : ""}`} />
          <path d="M0 30.34h-2.4v7.32H0M105 30.34h2.4v7.32H105" fill="none" stroke="rgba(255,255,255,.85)" strokeWidth=".32" />
        </g>
      </svg>

          {sides.map((side) => (
            <div key={side.key} className="pt-side">
              {side.data.players.slice(0, 11).map((p: PitchPlayer, i) => {
                const hot = !!beat.actor?.id && beat.actor.id === p.id;
                return (
                  <div
                    key={`${side.key}-${p.id || i}`}
                    className={`pt-p${hot ? " is-hot" : ""}${p.role === "GK" ? " is-gk" : ""}`}
                    style={{ ["--c" as string]: side.data.color }}
                    ref={(el) => {
                      const base = side.key === "home" ? 0 : 11;
                      shirts.current[base + i] = el;
                    }}
                  >
                    <span className="pt-shirt">
                      <b>{p.number ?? ""}</b>
                    </span>
                    <span className="pt-name">{p.name}</span>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="pt-shade" ref={shade} />
          <div className="pt-ball" ref={ball}>
            <i />
          </div>
          <span className="pt-card" ref={card} aria-hidden="true" />
        </div>
      </div>

      {shown && slate && (
        <span className={`pt-slate is-${slate.tone}`} key={`${beat.id}-${slate.text}`}>
          {slate.text}
        </span>
      )}
    </div>
  );
}
