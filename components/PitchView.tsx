"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/football/commentary";
import type { FormationName } from "@/lib/football/squads";
import type { Role } from "@/lib/football/roles";

export type PitchEvent = {
  id: number;
  kind: "goal" | "chance" | "save" | "foul";
  team: "home" | "away";
  stage: "build" | "result";
  pen?: boolean;
  card?: "yellow" | "red";
  /** the VAR took the goal away */
  cancel?: boolean;
  /** the man on the ball: the shooter, the fouled player, the man who is about to shoot */
  pid?: string;
};

/** the VAR is looking at a goal or a red card */
export type VarCheck = { kind: "goal" | "card"; pen?: boolean; cancel?: boolean };

export type PitchPlayer = { id: string; name: string; number: number | null; role: Role; rating: number };
export type PitchSide = { color: string; formation: FormationName; players: PitchPlayer[] };

type Props = {
  /** the two elevens, when the caller knows them */
  home?: PitchSide;
  away?: PitchSide;
  /** shirt colours only, for a caller with no squads (the shoot-out) */
  homeColor?: string;
  awayColor?: string;
  ev: PitchEvent | null;
  seed: string;
  check?: VarCheck | null;
};

/** eleven bare shirts, for a caller that has colours but no squad */
const BARE: PitchPlayer[] = Array.from({ length: 11 }, (_, i) => ({
  id: `slot-${i}`,
  name: "",
  number: i + 1,
  role: (i === 0 ? "GK" : i < 5 ? "DF" : i < 8 ? "MF" : "FW") as Role,
  rating: 0,
}));

/**
 * Where each slot of a formation stands, in the order the roles come in
 * (goalkeeper, defenders, midfielders, forwards), for a side attacking right:
 * x runs goal to goal (0-105), y across the pitch (0-68).
 */
const SLOTS: Record<FormationName, [number, number][]> = {
  "4-3-3": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [34, 47], [30, 34], [34, 21], [44, 53], [46, 34], [44, 15]],
  "4-4-2": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [35, 55], [32, 43], [32, 25], [35, 13], [46, 42], [46, 26]],
  "4-2-3-1": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [37, 53], [30, 41], [41, 34], [30, 27], [37, 15], [47, 34]],
  "3-5-2": [[6, 34], [17, 46], [15, 34], [17, 22], [33, 55], [32, 43], [38, 34], [32, 25], [33, 13], [46, 42], [46, 26]],
  "5-3-2": [[6, 34], [20, 56], [17, 45], [15, 34], [17, 23], [20, 12], [33, 43], [30, 34], [33, 25], [46, 42], [46, 26]],
  "3-4-3": [[6, 34], [17, 46], [15, 34], [17, 22], [33, 55], [32, 42], [32, 26], [33, 13], [45, 51], [47, 34], [45, 17]],
};

const mirror = (p: [number, number]): [number, number] => [105 - p[0], p[1]];

function parts(color: string) {
  const hex = (color || "").replace("#", "").trim();
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  if (full.length < 6) return [255, 255, 255];
  const at = (i: number) => parseInt(full.slice(i, i + 2), 16) || 0;
  return [at(0), at(2), at(4)];
}

function luminance(color: string) {
  const [r, g, b] = parts(color);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/** lighten a colour towards white */
function lift(color: string, amount: number) {
  const [r, g, b] = parts(color);
  return `#${toHex(r + (255 - r) * amount)}${toHex(g + (255 - g) * amount)}${toHex(b + (255 - b) * amount)}`;
}

/** dark ink or white, whichever stays readable on the shirt */
function inkOn(color: string) {
  return luminance(color) > 0.58 ? "#0a0f14" : "#ffffff";
}

/** a very dark shirt would vanish on grass: lift it until the token reads */
function shirtOn(color: string) {
  const l = luminance(color);
  return l < 0.13 ? lift(color, 0.42) : color;
}

/** the rim around the shirt: dark on a pale kit, light on a dark one */
function rimOn(color: string) {
  const l = luminance(color);
  return l > 0.72 ? "rgba(9,13,17,.55)" : "rgba(255,255,255,.5)";
}

/** the name on the back of the shirt: the surname, particles kept */
const PARTICLES = new Set(["van", "von", "de", "der", "den", "del", "della", "di", "da", "dos", "du", "le", "la", "el", "al", "ben", "bin", "abu"]);
function shirtName(name: string) {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return name.toUpperCase();
  const last = words[words.length - 1];
  const before = words[words.length - 2]?.toLowerCase() ?? "";
  const kept = PARTICLES.has(before) ? `${words[words.length - 2]} ${last}` : last;
  return kept.toUpperCase();
}

export default function PitchView({ home, away, homeColor, awayColor, ev, seed, check }: Props) {
  const homeSide = home ?? { color: homeColor ?? "#9aa3ab", formation: "4-3-3" as FormationName, players: BARE };
  const awaySide = away ?? { color: awayColor ?? "#e8d09b", formation: "4-3-3" as FormationName, players: BARE };
  const atk = ev?.team ?? null;
  const res = ev?.stage === "result";
  const key = `${seed}|${ev?.id ?? 0}`;

  const sides = useMemo(
    () =>
      [
        { side: "home" as const, data: homeSide, slots: SLOTS[homeSide.formation] ?? SLOTS["4-3-3"] },
        { side: "away" as const, data: awaySide, slots: (SLOTS[awaySide.formation] ?? SLOTS["4-3-3"]).map(mirror) },
      ].map((s) => ({
        ...s,
        shirt: shirtOn(s.data.color),
        ink: inkOn(shirtOn(s.data.color)),
        rim: rimOn(shirtOn(s.data.color)),
        accent: lift(s.data.color, 0.5),
      })),
    [homeSide, awaySide]
  );

  // a phone draws the pitch small: the names grow, and the position line gives way
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 820px)");
    const on = () => setCompact(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const nameSize = compact ? 2.1 : 1.8;
  const roleSize = compact ? 0 : 1.28;

  /**
   * Where each name goes: under the token, or over it, or nudged along, whichever
   * lands it clear of every name already placed. A name is never clipped, never laid
   * on top of another, and never further from its own shirt than a glance can carry:
   * a name that drifts onto the next man is worse than two names sharing an edge.
   */
  const labels = useMemo(() => {
    const rows: { key: string; side: "home" | "away"; x: number; y: number; name: string; role: Role; accent: string }[] = [];
    // the two teams are drawn a little apart from where the formation puts them, so a
    // name has to be measured where it is actually drawn, not where its slot is
    const sx = (sd: "home" | "away") => (!ev ? 0 : (sd === ev.team ? 7 : -2.5) * (sd === "home" ? 1 : -1));
    for (const s of sides) {
      s.data.players.slice(0, 11).forEach((p, i) => {
        const [slotX, y] = s.slots[i] ?? [30, 34];
        // the shirt is drawn inside a group the whole side is shifted by, so the name is
        // worked out where the shirt really stands and moved back into that group
        const x = slotX + sx(s.side);
        rows.push({ key: `${s.side}-${p.id || i}`, side: s.side, x, y, name: shirtName(p.name), role: p.role, accent: s.accent });
      });
    }
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const widthOf = (t: string) => Math.max(2.6, t.length * nameSize * 0.62);
    const overlap = (box: { x0: number; x1: number; y0: number; y1: number }) =>
      placed.reduce((sum, q) => {
        const w = Math.min(box.x1, q.x1) - Math.max(box.x0, q.x0);
        const h = Math.min(box.y1, q.y1) - Math.max(box.y0, q.y0);
        return w > 0 && h > 0 ? sum + w * h : sum;
      }, 0);
    const boxAt = (lx: number, ny: number, name: string) => {
      const hw = widthOf(name) / 2;
      return { x0: lx - hw, x1: lx + hw, y0: ny - nameSize * 0.95, y1: ny + nameSize * 0.45 };
    };
    // the near row under the shirt, then the near row over it, then a step further out:
    // every name stays within a few units of its own shirt, because a name that wanders
    // onto the next man reads as the wrong player
    const dy = [4.55, -3.85, 8.2, -7.6];
    const dxs = [0, -2.6, 2.6, -5.2, 5.2];
    return rows.map((r) => {
      const sideOff = sx(r.side);
      const base = Math.min(94, Math.max(11, r.x));
      const order = r.side === "home" ? dy : [...dy].reverse();
      let best: { px: number; ny: number; d: number } | null = null;
      let least = Infinity;
      for (const dx of dxs) {
        const px = Math.min(94, Math.max(11, base + dx));
        // a name is never clipped by the touchline, however far the side has been drawn out
        const hw0 = widthOf(r.name) / 2;
        if (px - hw0 < 1.6 || px + hw0 > 104.4) continue;
        for (const d of order) {
          const ny = r.y + d;
          if (ny < 2 || ny > 69) continue;
          const box = boxAt(px, ny, r.name);
          const area = overlap(box);
          if (area === 0) {
            placed.push(box);
            return { ...r, lx: px - sideOff, ny, ry: d > 0 ? ny + 1.7 : ny - 1.4 };
          }
          if (area < least) { least = area; best = { px, ny, d }; }
        }
      }
      const at = best ?? { px: base, ny: r.y + 4.55, d: 4.55 };
      placed.push(boxAt(at.px, at.ny, r.name));
      return { ...r, lx: at.px - sideOff, ny: at.ny, ry: at.d > 0 ? at.ny + 1.7 : at.ny - 1.4 };
    });
  }, [sides, nameSize, ev]);

  // where the shot goes, always the same for the same moment
  const off = pick([-3, -1.6, 1.6, 3], key + "o");
  const missWay = pick(["wide", "over", "post"], key + "m");
  const wide = pick([-1, 1], key + "w");

  const goalX = atk === "home" ? 105 : 0;
  let bx = 52.5, by = 34, bs = 1, bo = 1;
  let gkDive = 0;
  if (ev && ev.kind !== "foul") {
    const spotX = atk === "home" ? 94 : 11;
    if (!res) { bx = ev.pen ? spotX : goalX === 105 ? 78 : 27; by = ev.pen ? 34 : 34 + off * 3; }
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

  const shift = (side: "home" | "away") => {
    if (!ev) return 0;
    const attacking = side === ev.team;
    return (attacking ? 7 : -2.5) * (side === "home" ? 1 : -1);
  };

  const label = !ev || !res ? null : ev.cancel ? "GOAL DISALLOWED" : ev.kind === "goal" ? (ev.pen ? "PENALTY GOAL" : "GOAL") : ev.kind === "save" ? "SAVED" : ev.kind === "foul" ? "FOUL" : ev.pen ? "PENALTY MISSED" : missWay === "over" ? "OVER THE BAR" : "OFF TARGET";
  const buildLabel = ev && !res ? (ev.kind === "foul" ? "CONTACT" : ev.pen ? "PENALTY" : "ATTACK") : null;
  const color = atk === "home" ? homeSide.color : awaySide.color;
  const scored = res && ev?.kind === "goal" && !ev.cancel;
  const dir = atk === "home" ? 1 : -1;

  return (
    <div className={`pv${scored ? " is-goal" : ""}`} style={{ "--pc": color } as React.CSSProperties} aria-hidden="true">
      <svg viewBox="-1.6 -1.6 108.2 71.2" className="pv-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="pv-frame" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#12181d" />
            <stop offset="100%" stopColor="#070a0c" />
          </linearGradient>
          <linearGradient id="pv-turf" x1="0.1" y1="0" x2="0.35" y2="1">
            <stop offset="0%" stopColor="#3a8a54" />
            <stop offset="45%" stopColor="#2b7646" />
            <stop offset="100%" stopColor="#1b5330" />
          </linearGradient>
          <linearGradient id="pv-rim" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(232,208,155,.55)" />
            <stop offset="55%" stopColor="rgba(201,161,92,.22)" />
            <stop offset="100%" stopColor="rgba(201,161,92,.5)" />
          </linearGradient>
          <radialGradient id="pv-light" cx="50%" cy="-8%" r="92%">
            <stop offset="0%" stopColor="rgba(255,246,214,.24)" />
            <stop offset="42%" stopColor="rgba(255,246,214,.05)" />
            <stop offset="72%" stopColor="rgba(0,0,0,.06)" />
            <stop offset="100%" stopColor="rgba(0,0,0,.42)" />
          </radialGradient>
          <radialGradient id="pv-pool" cx="50%" cy="0%" r="55%">
            <stop offset="0%" stopColor="rgba(255,250,232,.16)" />
            <stop offset="100%" stopColor="rgba(255,250,232,0)" />
          </radialGradient>
          <pattern id="pv-mow" width="8.75" height="68" patternUnits="userSpaceOnUse">
            <rect x="4.375" width="4.375" height="68" fill="rgba(255,255,255,.062)" />
            <rect x="4.375" width=".07" height="68" fill="rgba(0,0,0,.08)" />
          </pattern>
          <pattern id="pv-grain" width="2.4" height="2.4" patternUnits="userSpaceOnUse">
            <circle cx=".5" cy=".7" r=".18" fill="rgba(255,255,255,.05)" />
            <circle cx="1.6" cy="1.5" r=".14" fill="rgba(0,0,0,.07)" />
            <circle cx="1.9" cy=".4" r=".12" fill="rgba(255,255,255,.04)" />
          </pattern>
          <pattern id="pv-mesh" width="1.7" height="1.7" patternUnits="userSpaceOnUse">
            <path d="M1.7 0H0V1.7" fill="none" stroke="rgba(255,255,255,.34)" strokeWidth=".16" />
          </pattern>
          <filter id="pv-line-shadow" x="-4%" y="-4%" width="108%" height="108%">
            <feDropShadow dx="0" dy=".16" stdDeviation=".12" floodColor="#0a1a10" floodOpacity=".75" />
          </filter>
        </defs>

        {/* the frame the pitch sits in */}
        <rect x="-1.6" y="-1.6" width="108.2" height="71.2" fill="url(#pv-frame)" />
        <rect x="-1.6" y="-1.6" width="108.2" height="71.2" fill="none" stroke="url(#pv-rim)" strokeWidth=".22" />

        {/* the surface: turf, mown in stripes, lit from above, grain */}
        <rect x="0" y="0" width="105" height="68" rx="1.1" fill="url(#pv-turf)" />
        <rect x="0" y="0" width="105" height="68" rx="1.1" fill="url(#pv-mow)" />
        <rect x="0" y="0" width="105" height="68" rx="1.1" fill="url(#pv-pool)" />
        <rect x="0" y="0" width="105" height="68" rx="1.1" fill="url(#pv-grain)" />
        <rect x="0" y="0" width="105" height="68" rx="1.1" fill="url(#pv-light)" />

        {/* the markings, on the grass and just off it */}
        <g className="pv-lines" fill="none" stroke="rgba(255,255,255,.78)" strokeWidth=".3" strokeLinejoin="round" filter="url(#pv-line-shadow)">
          <rect x=".6" y=".6" width="103.8" height="66.8" />
          <line x1="52.5" y1=".6" x2="52.5" y2="67.4" />
          <circle cx="52.5" cy="34" r="9.15" />
          <rect x=".6" y="13.84" width="16.5" height="40.32" />
          <rect x="87.9" y="13.84" width="16.5" height="40.32" />
          <rect x=".6" y="24.84" width="5.5" height="18.32" />
          <rect x="98.9" y="24.84" width="5.5" height="18.32" />
          <path d="M17.1 26.69A9.15 9.15 0 0 1 17.1 41.31" />
          <path d="M87.9 26.69A9.15 9.15 0 0 0 87.9 41.31" />
          <path d="M.6 2.4A1.8 1.8 0 0 0 2.4 .6" />
          <path d="M102.6 .6A1.8 1.8 0 0 0 104.4 2.4" />
          <path d="M.6 65.6A1.8 1.8 0 0 1 2.4 67.4" />
          <path d="M104.4 65.6A1.8 1.8 0 0 1 102.6 67.4" />
        </g>
        <g className="pv-spots" fill="rgba(255,255,255,.85)">
          <circle cx="52.5" cy="34" r=".55" />
          <circle cx="11" cy="34" r=".45" />
          <circle cx="94" cy="34" r=".45" />
        </g>

        {/* the goals, with nets */}
        <g className="pv-goal">
          <rect x="-2.4" y="30.34" width="2.4" height="7.32" fill="url(#pv-mesh)" className={`pv-net ${scored && atk === "away" ? "is-on" : ""}`} />
          <rect x="105" y="30.34" width="2.4" height="7.32" fill="url(#pv-mesh)" className={`pv-net ${scored && atk === "home" ? "is-on" : ""}`} />
          <path d="M0 30.34h-2.4v7.32H0M105 30.34h2.4v7.32H105" fill="none" stroke="rgba(255,255,255,.85)" strokeWidth=".32" />
        </g>

        {/* the twenty-two, each with his number */}
        {sides.map(({ side, data, slots, shirt, ink, rim }) => (
          <g key={side} className="pv-team" style={{ transform: `translateX(${shift(side)}px)` }}>
            {data.players.slice(0, 11).map((p, i) => {
              const [x, y] = slots[i] ?? [30, 34];
              const gk = p.role === "GK";
              const hot = !!ev?.pid && ev.pid === p.id;
              // the keeper goes the wrong way while a shot is live
              const dive = gk && gkDive !== 0 && side !== atk ? gkDive : 0;
              return (
                <g
                  key={p.id || `${side}${i}`}
                  className={`pv-p${hot ? " is-hot" : ""}${dive ? " is-dive" : ""}`}
                  style={{ animationDelay: `${i * -0.37}s`, ...(dive ? { transform: `translateY(${dive}px)` } : null) }}
                >
                  <ellipse cx={x} cy={y + 2.35} rx="2.4" ry=".62" fill="rgba(0,0,0,.4)" />
                  {gk && <circle cx={x} cy={y} r="2.95" fill="none" stroke="rgba(232,208,155,.85)" strokeWidth=".26" />}
                  {hot && <circle cx={x} cy={y} r="3.5" fill="none" stroke="#f7db96" strokeWidth=".26" className="pv-hot" />}
                  <circle cx={x} cy={y} r="2.4" fill={shirt} stroke={rim} strokeWidth=".24" />
                  {p.number != null && (
                    <text x={x} y={y + 0.08} className="pv-num" fill={ink}>{p.number}</text>
                  )}
                </g>
              );
            })}
          </g>
        ))}

        {/* the names and the positions, over the shirts so nothing hides them */}
        {(["home", "away"] as const).map((side) => (
          <g key={`labels-${side}`} className="pv-team" style={{ transform: `translateX(${shift(side)}px)` }}>
            {labels.filter((l) => l.side === side).map((l) => (
              <g key={l.key}>
                <text x={l.lx} y={l.ny} className="pv-name" style={{ fontSize: `${nameSize}px` }}>{l.name}</text>
                {roleSize > 0 && <text x={l.lx} y={l.ry} className="pv-role" fill={l.accent} style={{ fontSize: `${roleSize}px` }}>{l.role}</text>}
              </g>
            ))}
          </g>
        ))}

        {/* a foul: the player on the ground, and the card */}
        {ev?.kind === "foul" && (
          <g style={{ transform: `translate(${bx}px, ${by - 3}px)` }} className="pv-foul">
            <ellipse cx="0" cy="0" rx="2.6" ry="1.4" fill={color} stroke="rgba(255,255,255,.85)" strokeWidth=".35" />
            {res && ev.card && <rect x="-1.1" y="-8.6" width="2.2" height="3.2" rx=".28" fill={ev.card === "red" ? "#e11d2e" : "#ffd23f"} stroke="rgba(255,255,255,.9)" strokeWidth=".22" className="pv-card" />}
          </g>
        )}

        {/* the ball */}
        <g key={ev ? `${ev.id}${ev.stage}` : "idle"} className={`pv-ball ${ev ? "" : "is-idle"} ${res ? "is-shot" : ""}`} style={{ transform: `translate(${bx}px, ${by}px) scale(${bs})`, opacity: bo, ["--bc" as string]: color }}>
          <circle r="3.1" className="pv-glow" />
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
              <rect x="46.5" y="25" width="7" height="9" rx="2" fill={atk === "home" ? shirtOn(awaySide.color) : shirtOn(homeSide.color)} stroke="rgba(232,208,155,.9)" strokeWidth=".7" />
              <circle cx="50" cy="23" r="2.4" fill={atk === "home" ? shirtOn(awaySide.color) : shirtOn(homeSide.color)} stroke="rgba(232,208,155,.9)" strokeWidth=".6" />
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
        <span className={`pv-tag ${label ? "is-result" : ""} ${ev?.kind === "goal" && res && !ev.cancel ? "is-goal" : ""}`} key={`${ev?.id}${ev?.stage}`} style={{ [dir > 0 ? "right" : "left"]: 12 } as React.CSSProperties}>{label ?? buildLabel}</span>
      )}
    </div>
  );
        }
