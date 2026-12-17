"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import {
  LINE_ROWS,
  MARKING_CALLS,
  OFFSIDE_CALLS,
  STYLES,
  TACKLING_CALLS,
  coherence,
  defaultTactic,
  fitOf,
  formationEdge,
  readTactic,
  saveTactic,
  styleOf,
  type LineCall,
  type Lines,
  type StyleId,
  type Tactic,
} from "@/lib/football/tactics";
import { currentLineup, matchEffect } from "@/lib/football/strength";
import { squadOf, teamRating } from "@/lib/football/squads";
import { resolveNextMatch, type NextMatch } from "@/lib/football/nextMatch";
import { useTransfers } from "@/lib/football/useTransfers";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "./board.css";
import "@/app/game/scale.css";

/** the seven game plans, each with the drawing he supplied for it */
const PLAN_ART: Record<StyleId, string> = {
  balanced: "balanced",
  possession: "possession",
  longball: "longball",
  counter: "counter",
  wings: "wing",
  press: "press",
  bus: "bus",
};

const SLIDER_WORDS = {
  press: ["Stand off", "Mid-block", "Press high"],
  line: ["Deep", "Neutral", "High"],
  tempo: ["Slow build-up", "Steady", "Fast tempo"],
} as const;

const word = (k: keyof typeof SLIDER_WORDS, v: number) => SLIDER_WORDS[k][v < 34 ? 0 : v < 67 ? 1 : 2];

const CAIRO = "Africa/Cairo";

/** the card is the control: a tap moves to the next alternative */
const advance = <T extends { id: string }>(list: T[], id: string): T["id"] =>
  list[(list.findIndex((x) => x.id === id) + 1) % list.length].id;
function whenLabel(ms: number): string {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: CAIRO }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: CAIRO }).format(d);
  return `${day} · ${time.toLowerCase()}`;
}

/** The line-tactics pitch: navy slab in perspective, one arrow per line for the call it is on. */
function LinePitch({ lines }: { lines: Lines }) {
  const FY = 15;
  const NY = 163;
  const FW = 74;
  const NW = 120;
  const CX = 60;
  const G = 1.22;
  const gg = (t: number) => Math.pow(t, G);
  const PP = (u: number, v: number): [number, number] => {
    const w = FW + (NW - FW) * gg(v);
    return [CX + (u - 0.5) * w, FY + (NY - FY) * gg(v)];
  };
  const path = (pts: [number, number][], close = true) =>
    "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L") + (close ? " Z" : "");
  const box = (u0: number, v0: number, u1: number, v1: number) => path([PP(u0, v0), PP(u1, v0), PP(u1, v1), PP(u0, v1)]);
  const ell = (cu: number, cv: number, ru: number, rv: number, n = 36) =>
    path(Array.from({ length: n + 1 }, (_, i) => PP(cu + ru * Math.cos((2 * Math.PI * i) / n), cv + rv * Math.sin((2 * Math.PI * i) / n))));

  const rows: [keyof Lines, number][] = [
    ["fw", 0.27],
    ["mf", 0.52],
    ["df", 0.78],
  ];
  const us = [0.26, 0.5, 0.74];

  return (
    <svg viewBox="0 0 120 178" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Line tactics">
      <defs>
        <linearGradient id="tb-sv" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3f63" />
          <stop offset="0.55" stopColor="#20304f" />
          <stop offset="1" stopColor="#182642" />
        </linearGradient>
        <linearGradient id="tb-sw" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#101a2e" />
          <stop offset="1" stopColor="#0a1120" />
        </linearGradient>
        <radialGradient id="tb-sh" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <marker id="tb-ag" viewBox="0 0 10 10" refX="4.9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
          <path d="M1,1.4 L8.8,5 L1,8.6 L3.2,5 Z" fill="#e7d6ab" />
        </marker>
        <marker id="tb-ab" viewBox="0 0 10 10" refX="4.9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
          <path d="M1,1.4 L8.8,5 L1,8.6 L3.2,5 Z" fill="#82a0c8" />
        </marker>
      </defs>
      <ellipse cx="60" cy="158" rx="56" ry="12" fill="url(#tb-sh)" />
      <path d={path([PP(0, 1), PP(1, 1), [PP(1, 1)[0], PP(1, 1)[1] + 7], [PP(0, 1)[0], PP(0, 1)[1] + 7]])} fill="url(#tb-sw)" />
      <path d={box(0, 0, 1, 1)} fill="url(#tb-sv)" />
      <g fill="#ffffff" fillOpacity="0.035">
        {[0, 2, 4].map((i) => (
          <path key={i} d={box(0, i / 6, 1, (i + 1) / 6)} />
        ))}
      </g>
      <g fill="none" stroke="#cfdcee" strokeOpacity="0.42" strokeWidth="1.1">
        <path d={box(0.02, 0.015, 0.98, 0.985)} />
        <path d={path([PP(0.02, 0.5), PP(0.98, 0.5)], false)} />
        <path d={ell(0.5, 0.5, 0.21, 0.085)} />
        <path d={box(0.24, 0.015, 0.76, 0.19)} />
        <path d={box(0.38, 0.015, 0.62, 0.075)} />
        <path d={box(0.24, 0.81, 0.76, 0.985)} />
        <path d={box(0.38, 0.925, 0.62, 0.985)} />
      </g>
      {rows.map(([key, v]) => {
        const call = lines[key];
        const colour = call === "up" ? "#e7d6ab" : "#82a0c8";
        const marker = call === "up" ? "url(#tb-ag)" : "url(#tb-ab)";
        return (
          <g key={key}>
            {call !== "hold" &&
              us.map((u) => {
                const a = call === "up" ? PP(u, v - 0.018) : PP(u, v + 0.018);
                const b = call === "up" ? PP(u, v - 0.105) : PP(u, v + 0.105);
                return (
                  <path
                    key={u}
                    d={`M${a[0].toFixed(1)},${a[1].toFixed(1)} L${b[0].toFixed(1)},${b[1].toFixed(1)}`}
                    stroke={colour}
                    strokeWidth="4.4"
                    strokeLinecap="round"
                    fill="none"
                    markerEnd={marker}
                  />
                );
              })}
            {us.map((u) => {
              const p = PP(u, v);
              return (
                <circle
                  key={`d${u}`}
                  cx={p[0].toFixed(1)}
                  cy={p[1].toFixed(1)}
                  r={call === "hold" ? 3.8 : 2.9}
                  fill="#e7d6ab"
                  fillOpacity={call === "hold" ? 1 : 0.6}
                  stroke="#0b1220"
                  strokeWidth="1"
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export default function TacticsPage() {
  const router = useRouter();
  const { ctx, loading, error } = useTransfers();
  const [tactic, setTactic] = useState<Tactic>(defaultTactic());
  const [saved, setSaved] = useState<Tactic | null>(null);
  const [next, setNext] = useState<NextMatch | null>(null);
  const [flash, setFlash] = useState(false);

  const uid = ctx?.userId;
  const clubId = ctx?.clubId;
  useEffect(() => {
    if (!uid || !clubId) return;
    const t = readTactic(uid, clubId);
    setSaved(t);
    if (t) setTactic(t);
    (async () => {
      try {
        const best = await resolveNextMatch(supabase, { userId: uid, clubId, leagueId: ctx?.leagueId });
        if (best) setNext(best);
      } catch {
        /* the header just goes without an opponent */
      }
    })();
  }, [uid, clubId, ctx?.leagueId]);

  const squad = ctx?.state.squads[ctx.clubId] ?? [];
  const day = ctx && ctx.matchday !== null ? { key: ctx.roomId ?? ctx.userId, season: ctx.season, matchday: ctx.matchday } : undefined;
  const lineup = useMemo(() => (ctx ? currentLineup(ctx.userId, ctx.clubId, squad, day) : null), [ctx, squad, day]);
  const eleven = useMemo(() => lineup?.starters ?? [], [lineup]);

  if (loading || !ctx) {
    return (
      <main className="tb">
        <div className="loading">
          <GsmMark size={60} />
          <p>{error || "Loading the tactics board..."}</p>
        </div>
      </main>
    );
  }

  const me = clubs.find((c) => c.id === ctx.clubId);
  const opp = next ? clubs.find((c) => c.id === next.club) : null;
  const def = styleOf(tactic.style);
  const tackling = tactic.tackling ?? "normal";
  const marking = tactic.marking ?? "zonal";
  const lines: Lines = tactic.lines ?? { fw: "hold", mf: "hold", df: "hold" };
  const offside = !!tactic.opts.offside;

  const formation = lineup?.formation;
  const fit = fitOf(tactic.style, eleven);
  const coh = coherence(tactic);
  const effect = matchEffect(ctx.userId, ctx.clubId, eleven, formation, undefined, tactic);
  const bonus = effect.total;
  const shape = formation ? formationEdge(tactic.style, formation) : 0;

  const dirty = JSON.stringify(saved ?? defaultTactic()) !== JSON.stringify(tactic);

  function set<K extends keyof Tactic>(k: K, v: Tactic[K]) {
    setTactic((t) => ({ ...t, [k]: v }));
  }
  function pickStyle(id: StyleId) {
    const ideal = styleOf(id).ideal;
    // the six engine instructions keep their saved values: five of them have no card on this
    // screen, so clearing them here would switch them off with no way to switch them back on
    setTactic((t) => ({ ...t, style: id, ...ideal }));
  }
  function stepLine(key: keyof Lines, dir: 1 | -1) {
    const row = LINE_ROWS.find((r) => r.key === key)!;
    const at = row.calls.findIndex((c) => c.id === lines[key]);
    const nextCall: LineCall = row.calls[(at + dir + row.calls.length) % row.calls.length].id;
    setTactic((t) => ({ ...t, lines: { ...(t.lines ?? lines), [key]: nextCall } }));
  }
  function save() {
    saveTactic(ctx!.userId, ctx!.clubId, tactic);
    setSaved(tactic);
    setFlash(true);
    setTimeout(() => setFlash(false), 1800);
  }

  const sliders = [
    { k: "press" as const, name: "Pressing" },
    { k: "line" as const, name: "Line height" },
    { k: "tempo" as const, name: "Tempo" },
  ];

  return (
    <main className="tb">
      <GameHud onBack={() => router.push("/game/squad")} />
      <div className="wrap">
        <header className="nm">
          <div className="nm-bg" aria-hidden="true" />
          <div className="nm-top">Next match</div>
          <div className="nm-body">
            <div className="cl">
              {me && <img src={me.logo} alt="" />}
              <b>{me?.name ?? "Your club"}</b>
            </div>
            <div className="score">
              <b>{squad.length ? teamRating(squad) : 0}</b>
              <em>VS</em>
              <b>{next ? teamRating(squadOf(next.club)) : "—"}</b>
            </div>
            <div className="cl">
              {opp && <img src={opp.logo} alt="" />}
              <b>{opp?.name ?? "—"}</b>
            </div>
          </div>
          <div className="nm-strip">
            {formation && <span className="fc">{formation}</span>}
            <span>{next ? `${next.comp ? `${next.comp} · ` : ""}Matchday ${next.matchday} · ${whenLabel(next.when)}` : ""}</span>
          </div>
        </header>

        <div className="kick">Set your tactics for the upcoming match</div>

        <div className="main">
          <div className="col">
            <button
              type="button"
              className="card cardbtn"
              onClick={() => pickStyle(advance(STYLES, tactic.style))}
              aria-label={`Game plan ${def.name}. Tap for the next plan.`}
            >
              <div className="lbl">Game plan</div>
              <div className="val">{def.name}</div>
              <div className="art">
                <img src={`/tactics/plans/${PLAN_ART[tactic.style]}.png`} alt="" />
              </div>
              <div className="dots">
                {STYLES.map((st) => (
                  <i key={st.id} className={st.id === tactic.style ? "on" : ""} />
                ))}
              </div>
            </button>

            <div className="row">
              <button
                type="button"
                className="card cardbtn"
                onClick={() => set("tackling", advance(TACKLING_CALLS, tackling))}
                aria-label={`Tackling ${TACKLING_CALLS.find((c) => c.id === tackling)?.name}. Tap for the next one.`}
              >
                <div className="lbl">Tackling</div>
                <div className="val">{TACKLING_CALLS.find((c) => c.id === tackling)?.name}</div>
                <div className="fig">
                  <img src={TACKLING_CALLS.find((c) => c.id === tackling)?.art} alt="" />
                </div>
                <div className="dots">
                  {TACKLING_CALLS.map((c) => (
                    <i key={c.id} className={c.id === tackling ? "on" : ""} />
                  ))}
                </div>
              </button>

              <button
                type="button"
                className="card cardbtn"
                onClick={() => set("marking", advance(MARKING_CALLS, marking))}
                aria-label={`Marking ${MARKING_CALLS.find((c) => c.id === marking)?.name}. Tap for the other one.`}
              >
                <div className="lbl">Marking</div>
                <div className="val">{MARKING_CALLS.find((c) => c.id === marking)?.name}</div>
                <div className="fig small">
                  <img src={MARKING_CALLS.find((c) => c.id === marking)?.art} alt="" />
                </div>
                <div className="dots">
                  {MARKING_CALLS.map((c) => (
                    <i key={c.id} className={c.id === marking ? "on" : ""} />
                  ))}
                </div>
              </button>
            </div>

            <article className="card">
              <div className="lbl">Line tactics</div>
              <div className="lt-grid">
                <div className="lt-pitch">
                  <LinePitch lines={lines} />
                </div>
                <div className="plines">
                  {LINE_ROWS.map((row) => {
                    const at = row.calls.findIndex((c) => c.id === lines[row.key]);
                    return (
                      <div className="pline" key={row.key}>
                        <button type="button" className="arrowbtn" onClick={() => stepLine(row.key, -1)} aria-label={`${row.name} back`}>
                          &#8249;
                        </button>
                        <span className="mid">
                          <u>{row.name}</u>
                          <b>{row.calls[at]?.label ?? row.calls[0].label}</b>
                          <span className="dots">
                            {row.calls.map((c, i) => (
                              <button
                                key={c.id}
                                type="button"
                                className={i === at ? "on" : ""}
                                onClick={() => set("lines", { ...lines, [row.key]: c.id })}
                                aria-label={c.label}
                                aria-pressed={i === at}
                              />
                            ))}
                          </span>
                        </span>
                        <button type="button" className="arrowbtn" onClick={() => stepLine(row.key, 1)} aria-label={`${row.name} forward`}>
                          &#8250;
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </article>
          </div>

          <div className="col">
            {sliders.map(({ k, name }) => (
              <article className="card sl" key={k}>
                <div className="lbl">{name}</div>
                <div className="val">{word(k, tactic[k])}</div>
                <div className="slrow">
                  <input
                    className="rng"
                    type="range"
                    min={0}
                    max={100}
                    value={tactic[k]}
                    style={{ "--v": `${tactic[k]}%` } as CSSProperties}
                    onChange={(e) => set(k, Number(e.target.value))}
                    aria-label={name}
                  />
                  <span className="numbox">{tactic[k]}</span>
                </div>
              </article>
            ))}

            <div className="row">
              <button
                type="button"
                className="card cardbtn"
                onClick={() => setTactic((t) => ({ ...t, opts: { ...t.opts, offside: !offside } }))}
                aria-label={`Offside trap ${offside ? "Yes" : "No"}. Tap to switch.`}
              >
                <div className="lbl">Offside trap</div>
                <div className="val">{offside ? "Yes" : "No"}</div>
                <div className="fig small">
                  <img src={offside ? OFFSIDE_CALLS[1].art : OFFSIDE_CALLS[0].art} alt="" />
                </div>
                <div className="dots">
                  {OFFSIDE_CALLS.map((c) => (
                    <i key={c.id} className={(c.id === "yes") === offside ? "on" : ""} />
                  ))}
                </div>
              </button>

              <article className="card">
                <div className="lbl">Your shape</div>
                <div className="val">{formation ?? "—"}</div>
                <div className="shape">
                  {!formation
                    ? "Set your eleven to see this"
                    : shape > 0
                      ? `Suits ${def.name.toLowerCase()} +${shape}`
                      : shape < 0
                        ? `Works against ${def.name.toLowerCase()} ${shape}`
                        : "A neutral shape for this style"}
                </div>
              </article>
            </div>

            <article className="card">
              <div className="lbl">Match effect</div>
              <div className={`big ${bonus >= 0 ? "is-up" : "is-down"}`}>
                {bonus > 0 ? "+" : ""}
                {bonus.toFixed(1)}
              </div>
              <em>
                rating points in a match: your eleven {effect.xi > 0 ? "+" : ""}
                {effect.xi.toFixed(1)}, your tactics {effect.tactics > 0 ? "+" : ""}
                {effect.tactics.toFixed(1)}
              </em>
              <div className="meter">
                <span>Suits your players</span>
                <span className="bar">
                  <i style={{ width: `${fit.score}%` }} />
                </span>
                <b>{fit.score}</b>
              </div>
              <div className="meter">
                <span>Plan is coherent</span>
                <span className="bar">
                  <i style={{ width: `${coh}%` }} />
                </span>
                <b>{coh}</b>
              </div>
            </article>

            <button type="button" className="save" onClick={save} disabled={!dirty && !flash}>
              {flash ? "Tactics saved" : dirty ? "Save tactics" : "Saved"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
