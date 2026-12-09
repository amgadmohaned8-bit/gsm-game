"use client";

import { useMemo } from "react";
import { pick } from "@/lib/football/commentary";

export type PitchEvent = {
  id: number;
  kind: "goal" | "chance" | "save" | "foul";
  team: "home" | "away";
  stage: "build" | "result";
  pen?: boolean;
  card?: "yellow" | "red";
  /** the VAR took the goal away */
  cancel?: boolean;
};

/** the VAR is looking at a goal or a red card */
export type VarCheck = { kind: "goal" | "card"; pen?: boolean; cancel?: boolean };
type Props = { homeColor: string; awayColor: string; ev: PitchEvent | null; seed: string; check?: VarCheck | null };

/** a 4-3-3 with shirt numbers, attacking to the right: x 0-105, y 0-68 */
const HOME: [number, number, number][] = [
  [4.6, 34, 1],
  [22, 10, 2], [22, 24, 3], [22, 44, 4], [22, 58, 5],
  [44, 16, 6], [44, 34, 8], [44, 52, 10],
  [66, 12, 7], [70, 34, 9], [66, 56, 11],
];

const mirror = (p: [number, number, number]): [number, number, number] => [105 - p[0], p[1], p[2]];

/** dark ink or white, whichever stays readable on the shirt */
function inkOn(color: string) {
  const hex = (color || "").replace("#", "").trim();
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  if (full.length < 6) return "#ffffff";
  const part = (i: number) => parseInt(full.slice(i, i + 2), 16) || 0;
  const l = (0.2126 * part(0) + 0.7152 * part(2) + 0.0722 * part(4)) / 255;
  return l > 0.58 ? "#0a0f14" : "#ffffff";
}

export default function PitchView({ homeColor, awayColor, ev, seed, check }: Props) {
  const away = useMemo(() => HOME.map(mirror), []);
  const atk = ev?.team ?? null;
  const dir = atk === "home" ? 1 : -1;
  const goalX = atk === "home" ? 105 : 0;
  const res = ev?.stage === "result";
  const key = `${seed}|${ev?.id ?? 0}`;
  const inkHome = inkOn(homeColor);
  const inkAway = inkOn(awayColor);

  // where the shot goes, always the same for the same moment
  const off = pick([-3, -1.6, 1.6, 3], key + "o");
  const missWay = pick(["wide", "over", "post"], key + "m");
  const wide = pick([-1, 1], key + "w");

  let bx = 52.5, by = 34, bs = 1, bo = 1;
  let gkDive = 0;
  if (ev && ev.kind !== "foul") {
    const spotX = atk === "home" ? 94 : 11;
    if (!res) { bx = ev.pen ? spotX : goalX === 105 ? 80 : 25; by = ev.pen ? 34 : 34 + off * 3; }
    else if (ev.kind === "goal") { bx = goalX === 105 ? 104 : 1; by = 34 + off; gkDive = -Math.sign(off) * 4.5; }
    else if (ev.kind === "save") { bx = goalX === 105 ? 99 : 6; by = 34 + off; gkDive = Math.sign(off) * 4.5; }
    else if (missWay === "over") { bx = goalX === 105 ? 104 : 1; by = 34 + off; bs = 2.4; bo = 0; }
    else { bx = goalX === 105 ? (missWay === "post" ? 105 : 109) : missWay === "post" ? 0 : -4; by = missWay === "post" ? 30.3 : 34 + wide * 9; bo = missWay === "post" ? 1 : 0.15; }
  } else if (ev && ev.kind === "foul") {
    bx = atk === "home" ? 76 : 29; by = 40;
  }

  // the shot as the goal sees it: the frame is 100 wide, the posts at 14 and 86, the bar at 8, the grass at 38
  const hi = pick([15, 21, 28], key + "h");
  const shotKind: "goal" | "save" | "over" | "post" | "wide" | null = ev && ev.kind !== "foul" ? (ev.kind === "goal" ? "goal" : ev.kind === "save" ? "save" : (missWay as "over" | "post" | "wide")) : null;
  let tx = 50, ty = 24;
  if (shotKind === "goal") { tx = 50 + off * 9; ty = hi; }
  else if (shotKind === "save") { tx = 50 + off * 7; ty = 24; }
  else if (shotKind === "over") { tx = 50 + off * 8; ty = -6; }
  else if (shotKind === "post") { tx = wide > 0 ? 86 : 14; ty = 22; }
  else if (shotKind === "wide") { tx = wide > 0 ? 97 : 3; ty = 20; }
  const keeperX = shotKind === "save" ? tx : shotKind === "goal" ? 50 - Math.sign(off) * 22 : 50;
  const start = { x: goalX === 105 ? 80 : 25, y: 34 + off * 3 };

  const shift = (side: "home" | "away") => {
    if (!ev) return 0;
    const attacking = side === ev.team;
    return (attacking ? 9 : -3) * (side === "home" ? 1 : -1);
  };

  const label = !ev || !res ? null : ev.cancel ? "GOAL DISALLOWED" : ev.kind === "goal" ? (ev.pen ? "PENALTY GOAL!" : "GOAL!") : ev.kind === "save" ? "SAVED!" : ev.kind === "foul" ? "FOUL" : ev.pen ? "PENALTY MISSED" : missWay === "over" ? "OVER THE BAR" : "OFF TARGET";
  const buildLabel = ev && !res ? (ev.kind === "foul" ? "CONTACT…" : ev.pen ? "PENALTY!" : "ATTACK") : null;
  const color = atk === "home" ? homeColor : awayColor;
  const scored = res && ev?.kind === "goal" && !ev.cancel;

  return (
    <div className={`pv${scored ? " is-goal" : ""}`} style={{ "--pc": color } as React.CSSProperties} aria-hidden="true">
      <svg viewBox="-5 -5 115 78" className="pv-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="pv-turf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22713d" />
            <stop offset="55%" stopColor="#1b6034" />
            <stop offset="100%" stopColor="#154d2a" />
          </linearGradient>
          <radialGradient id="pv-light" cx="50%" cy="12%" r="78%">
            <stop offset="0%" stopColor="rgba(255,255,255,.16)" />
            <stop offset="60%" stopColor="rgba(255,255,255,0)" />
            <stop offset="100%" stopColor="rgba(0,0,0,.32)" />
          </radialGradient>
          <pattern id="pv-mesh" width="1.7" height="1.7" patternUnits="userSpaceOnUse">
            <path d="M1.7 0H0V1.7" fill="none" stroke="rgba(255,255,255,.34)" strokeWidth=".16" />
          </pattern>
        </defs>

        {/* turf, mown in stripes */}
        <rect x="-5" y="-5" width="115" height="78" fill="#0d2a1a" />
        <rect x="0" y="0" width="105" height="68" fill="url(#pv-turf)" />
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={i} x={i * 8.75} y="0" width="8.75" height="68" fill={i % 2 ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.05)"} />
        ))}
        <rect x="0" y="0" width="105" height="68" fill="url(#pv-light)" />

        {/* the markings */}
        <g className="pv-lines" fill="none" stroke="rgba(255,255,255,.82)" strokeWidth=".32" strokeLinejoin="round">
          <rect x=".25" y=".25" width="104.5" height="67.5" />
          <line x1="52.5" y1=".25" x2="52.5" y2="67.75" />
          <circle cx="52.5" cy="34" r="9.15" />
          <rect x=".25" y="13.84" width="16.25" height="40.32" />
          <rect x="88.5" y="13.84" width="16.25" height="40.32" />
          <rect x=".25" y="24.84" width="5.25" height="18.32" />
          <rect x="99.5" y="24.84" width="5.25" height="18.32" />
          <path d="M16.5 26.69A9.15 9.15 0 0 1 16.5 41.31" />
          <path d="M88.5 26.69A9.15 9.15 0 0 0 88.5 41.31" />
          <path d="M.25 1.25A1 1 0 0 0 1.25 .25" />
          <path d="M103.75 .25A1 1 0 0 0 104.75 1.25" />
          <path d="M.25 66.75A1 1 0 0 1 1.25 67.75" />
          <path d="M104.75 66.75A1 1 0 0 1 103.75 67.75" />
        </g>
        <circle cx="52.5" cy="34" r=".5" fill="rgba(255,255,255,.9)" />
        <circle cx="11" cy="34" r=".45" fill="rgba(255,255,255,.9)" />
        <circle cx="94" cy="34" r=".45" fill="rgba(255,255,255,.9)" />

        {/* the goals, with nets */}
        <g className="pv-goal">
          <rect x="-2.2" y="30.34" width="2.2" height="7.32" fill="url(#pv-mesh)" className={`pv-net ${scored && atk === "away" ? "is-on" : ""}`} />
          <rect x="105" y="30.34" width="2.2" height="7.32" fill="url(#pv-mesh)" className={`pv-net ${scored && atk === "home" ? "is-on" : ""}`} />
          <path d="M0 30.34h-2.2v7.32H0M105 30.34h2.2v7.32H105" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth=".34" />
        </g>

        {/* the players */}
        <g className="pv-team" style={{ transform: `translateX(${shift("home")}px)` }}>
          {HOME.map(([x, y, n], i) => (n === 1 && atk === "away" && gkDive !== 0 ? null :
            <g key={`h${n}`} className="pv-p" style={{ animationDelay: `${i * -0.37}s` }}>
              <ellipse cx={x} cy={y + 2.15} rx="1.9" ry=".55" fill="rgba(0,0,0,.35)" />
              {n === 1 && <circle cx={x} cy={y} r="2.75" fill="none" stroke="#f2c14e" strokeWidth=".42" />}
              <circle cx={x} cy={y} r={n === 1 ? 2.15 : 2} fill={homeColor} stroke="rgba(8,12,16,.55)" strokeWidth=".5" />
              <text x={x} y={y + 0.05} className="pv-num" fill={inkHome}>{n}</text>
            </g>
          ))}
        </g>
        <g className="pv-team" style={{ transform: `translateX(${shift("away")}px)` }}>
          {away.map(([x, y, n], i) => (n === 1 && atk === "home" && gkDive !== 0 ? null :
            <g key={`a${n}`} className="pv-p" style={{ animationDelay: `${i * -0.29}s` }}>
              <ellipse cx={x} cy={y + 2.15} rx="1.9" ry=".55" fill="rgba(0,0,0,.35)" />
              {n === 1 && <circle cx={x} cy={y} r="2.75" fill="none" stroke="#f2c14e" strokeWidth=".42" />}
              <circle cx={x} cy={y} r={n === 1 ? 2.15 : 2} fill={awayColor} stroke="rgba(8,12,16,.55)" strokeWidth=".5" />
              <text x={x} y={y + 0.05} className="pv-num" fill={inkAway}>{n}</text>
            </g>
          ))}
        </g>

        {/* the keeper going the wrong way, only while a shot is live */}
        {gkDive !== 0 && (
          <circle
            cx={atk === "home" ? 100.4 : 4.6}
            cy={34}
            r="2.15"
            fill={atk === "home" ? awayColor : homeColor}
            stroke="#f2c14e"
            strokeWidth=".42"
            className="pv-gk-dive"
            style={{ transform: `translateY(${gkDive}px)` }}
          />
        )}

        {/* a foul: the player on the ground, and the card */}
        {ev?.kind === "foul" && (
          <g style={{ transform: `translate(${bx}px, ${by - 3}px)` }} className="pv-foul">
            <ellipse cx="0" cy="0" rx="2.6" ry="1.4" fill={color} stroke="rgba(255,255,255,.85)" strokeWidth=".35" />
            {res && ev.card && <rect x="-1.1" y="-8.6" width="2.2" height="3.2" rx=".28" fill={ev.card === "red" ? "#e11d2e" : "#ffd23f"} stroke="rgba(255,255,255,.9)" strokeWidth=".22" className="pv-card" />}
          </g>
        )}

        {/* the line of the shot: gold into the goal, red when it is lost */}
        {res && shotKind && (
          <line key={`t${ev?.id}`} x1={start.x} y1={start.y} x2={bx} y2={by} className={`pv-trail ${shotKind === "goal" ? "is-goal" : shotKind === "save" ? "is-save" : "is-miss"}`} pathLength={1} />
        )}

        {/* the ball */}
        <g key={ev ? `${ev.id}${ev.stage}` : "idle"} className={`pv-ball ${ev ? "" : "is-idle"} ${res ? "is-shot" : ""}`} style={{ transform: `translate(${bx}px, ${by}px) scale(${bs})`, opacity: bo, ["--bc" as string]: color }}>
          <circle r="2.9" className="pv-glow" />
          <circle r="1.05" fill="#fff" stroke="#0d1218" strokeWidth=".26" />
        </g>
      </svg>

      {ev && ev.kind !== "foul" && (
        <div className={`pv-cam ${res && shotKind ? (shotKind === "goal" ? "is-goal" : shotKind === "save" ? "is-save" : "is-miss") : ""}`}>
          <span className="pv-cam-tag">REPLAY</span>
          <svg viewBox="0 0 100 44">
            <defs>
              <pattern id="pv-cammesh" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><path d="M3.2 0H0V3.2" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth=".3" /></pattern>
              <linearGradient id="pv-camgrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#123a22" /><stop offset="100%" stopColor="#1d5f36" /></linearGradient>
            </defs>
            <rect x="0" y="0" width="100" height="44" fill="url(#pv-camgrass)" />
            <rect x="14" y="6" width="72" height="28" fill="url(#pv-cammesh)" className={scored ? "pv-mesh-hit" : ""} />
            <rect x="0" y="34" width="100" height="10" fill="rgba(255,255,255,.05)" />
            <line x1="0" y1="34" x2="100" y2="34" stroke="rgba(255,255,255,.35)" strokeWidth=".5" />
            <g style={{ transition: "transform .45s cubic-bezier(.2,.8,.2,1)", transform: `translate(${keeperX - 50}px, 0)` }}>
              <rect x="46.5" y="25" width="7" height="9" rx="2" fill={atk === "home" ? awayColor : homeColor} stroke="#f2c14e" strokeWidth=".7" />
              <circle cx="50" cy="23" r="2.4" fill={atk === "home" ? awayColor : homeColor} stroke="#f2c14e" strokeWidth=".6" />
            </g>
            <path d="M14 34V6H86V34" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
            <g key={`${ev.id}${ev.stage}`} className="pv-cam-ball" style={{ transform: res && shotKind ? `translate(${tx}px, ${ty}px) scale(${shotKind === "over" ? 1.4 : 1})` : "translate(50px, 46px) scale(.35)", opacity: res && shotKind === "over" ? 0.2 : 1 }}>
              <circle r="2.4" fill="#fff" stroke="#0d1218" strokeWidth=".4" />
            </g>
          </svg>
        </div>
      )}

      {check && (
        <div className="pv-var" role="status" key={`var${ev?.id ?? 0}`}>
          <i className="pv-var-scan" />
          <b className="pv-var-logo">VAR</b>
          <span className="pv-var-wait">CHECKING<em>.</em><em>.</em><em>.</em></span>
          <span className={`pv-var-ok ${check.cancel ? "is-no" : ""}`}>{check.cancel ? "NO GOAL" : check.kind === "goal" ? (check.pen ? "PENALTY CONFIRMED" : "GOAL CONFIRMED") : "RED CARD CONFIRMED"}</span>
        </div>
      )}

      {(label || buildLabel) && (
        <span className={`pv-tag ${label ? "is-result" : ""} ${ev?.kind === "goal" && res && !ev.cancel ? "is-goal" : ""}`} key={`${ev?.id}${ev?.stage}`} style={{ [dir > 0 ? "right" : "left"]: 10 } as React.CSSProperties}>{label ?? buildLabel}</span>
      )}
    </div>
  );
}
