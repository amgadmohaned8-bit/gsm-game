"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import {
  OPTIONS,
  STYLES,
  aiStyle,
  coherence,
  defaultTactic,
  fitOf,
  matchup,
  readTactic,
  saveTactic,
  styleOf,
  formationEdge,
  type StyleId,
  type Tactic,
} from "@/lib/football/tactics";
import { currentLineup, matchEffect, teamStrength } from "@/lib/football/strength";
import { squadOf } from "@/lib/football/squads";
import { planFor } from "@/lib/football/analyst";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import { CUP_ROUNDS } from "@/lib/football/cup";
import { cupTitle } from "@/lib/football/competitionNames";
import { useTransfers } from "@/lib/football/useTransfers";
import Link from "next/link";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "./tactics.css";
import "@/app/game/scale.css";

/** Arrows on the board for each style, drawn on a 100 x 140 pitch. */
const PLAYS: Record<StyleId, { zone?: [number, number]; paths: string[] }> = {
  balanced: { paths: ["M50 112 L50 84", "M30 84 L70 84", "M50 84 L50 50"] },
  possession: { paths: ["M32 84 L50 70 L68 84 L50 96 Z", "M50 70 L50 46", "M32 84 L26 60", "M68 84 L74 60"] },
  longball: { paths: ["M50 126 C50 90 52 60 50 26", "M26 108 C28 80 38 54 44 28", "M74 108 C72 80 62 54 56 28"] },
  counter: { zone: [84, 56], paths: ["M20 104 C20 70 28 50 38 24", "M80 104 C80 70 72 50 62 24", "M50 100 C50 70 50 50 50 28"] },
  wings: { paths: ["M10 104 L10 40 Q10 22 38 18", "M90 104 L90 40 Q90 22 62 18", "M24 96 L12 60"] },
  press: { zone: [8, 62], paths: ["M20 24 L36 46", "M80 24 L64 46", "M50 22 L50 44", "M30 60 L40 50", "M70 60 L60 50"] },
  bus: { zone: [78, 56], paths: ["M20 98 L80 98", "M24 112 L76 112", "M50 98 L50 126"] },
};

const LABELS = {
  tempo: ["Slow build-up", "Steady", "Fast tempo"],
  width: ["Narrow", "Normal", "Wide"],
  press: ["Stand off", "Mid-block", "Press high"],
  line: ["Deep line", "Normal line", "High line"],
} as const;

const label = (k: keyof typeof LABELS, v: number) => LABELS[k][v < 34 ? 0 : v < 67 ? 1 : 2];

export default function TacticsPage() {
  const router = useRouter();
  const { ctx, loading, error, reload } = useTransfers();
  const [tactic, setTactic] = useState<Tactic>(defaultTactic());
  const [saved, setSaved] = useState<Tactic | null>(null);
  const [opponent, setOpponent] = useState<string | null>(null);
  /** which match that opponent is in, when it is not the league: "League Cup · Qualifying round" */
  const [oppComp, setOppComp] = useState<string | null>(null);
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
        // the next match, whichever competition it is in: league, the cup, or a continental tie
        const best = await resolveNextMatch(supabase, { userId: uid, clubId, leagueId: ctx?.leagueId });
        if (best) {
          setOpponent(best.club);
          setOppComp(best.comp);
        }
      } catch {
        /* scouting is optional */
      }
    })();
  }, [uid, clubId]);

  const squad = ctx?.state.squads[ctx.clubId] ?? [];
  const day = ctx && ctx.matchday !== null ? { key: ctx.roomId ?? ctx.userId, season: ctx.season, matchday: ctx.matchday } : undefined;
  const lineup = useMemo(() => (ctx ? currentLineup(ctx.userId, ctx.clubId, squad, day) : null), [ctx, squad, day]);
  const eleven = useMemo(() => lineup?.starters ?? [], [lineup]);
  const formation = lineup?.formation;

  if (loading || !ctx) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{error || "Loading the tactics board..."}</p>
      </main>
    );
  }

  const def = styleOf(tactic.style);
  const fit = fitOf(tactic.style, eleven);
  const coh = coherence(tactic);
  // the headline is the whole match effect, the same figure the lineups page shows: this XI plus this tactic
  const effect = matchEffect(ctx.userId, ctx.clubId, eleven, formation, undefined, tactic);
  const bonus = effect.total;
  // the strength is the one number every screen shows, read from the same place the lineups page reads it
  const strength = teamStrength(ctx.userId, ctx.clubId, squad);
  const shape = formation ? formationEdge(tactic.style, formation) : 0;
  const theirStyle = opponent ? aiStyle(opponent) : null;
  const theirPlan = opponent ? planFor(squadOf(opponent), aiStyle(opponent)) : null;
  const edge = theirStyle ? matchup(tactic.style, theirStyle) : 0;
  const oppClub = clubs.find((c) => c.id === opponent);
  const dirty = JSON.stringify(saved ?? defaultTactic()) !== JSON.stringify(tactic);

  function pickStyle(id: StyleId) {
    const ideal = styleOf(id).ideal;
    setTactic((t) => ({ ...t, style: id, ...ideal, opts: {} }));
  }
  const slide = (k: "tempo" | "width" | "press" | "line", v: number) => setTactic((t) => ({ ...t, [k]: v }));
  const toggle = (id: (typeof OPTIONS)[number]["id"]) => setTactic((t) => ({ ...t, opts: { ...t.opts, [id]: !t.opts[id] } }));

  function save() {
    saveTactic(ctx!.userId, ctx!.clubId, tactic);
    setSaved(tactic);
    setFlash(true);
    setTimeout(() => setFlash(false), 1800);
  }

  // dots on the board from today's eleven
  const dots = (["GK", "DF", "MF", "FW"] as const).flatMap((g) => {
    const list = eleven.filter((p) => p.position === g);
    const y = { GK: 128, DF: 104, MF: 76, FW: 40 }[g];
    // a wide setup spreads the line, a narrow one squeezes it
    const spread = 34 + (tactic.width / 100) * 40;
    const lift = ((tactic.line - 50) / 50) * -8;
    return list.map((p, i) => ({
      id: p.id,
      name: p.name.split(" ").slice(-1)[0],
      x: list.length === 1 ? 50 : 50 - spread / 2 + (spread / (list.length - 1)) * i,
      y: g === "GK" ? y : y + lift,
      // neighbouring names sit on two levels, so a line of three stays readable at phone width
      dy: i % 2 === 0 ? 8.6 : 14.6,
    }));
  });
  const play = PLAYS[tactic.style];

  const sliders = [
    { k: "press" as const, name: "Pressing" },
    { k: "line" as const, name: "Defensive line" },
    { k: "tempo" as const, name: "Tempo" },
    { k: "width" as const, name: "Width" },
  ];

  return (
    <main className="tk">
      <div className="tk-bg" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/squad")} />

      <div className="tk-wrap">
        <header className="tk-head">
          <small>GSM tactics</small>
          <h1>{formation ?? "Tactics"}</h1>
        </header>

        <div className="tk-grid">
          {/* left: the style and the board */}
          <div className="tk-col">
            {/* the match this screen sets up comes first: below 1100px wide the right column is
                pushed into a second grid row, which put the opponent off the first screen */}
            {opponent && (
              <section className="tk-card tk-next" aria-label="Next match">
                <small>{oppComp ?? "League"}</small>
                <strong>{oppClub?.name ?? opponent}</strong>
                <em className="tk-tie">{oppComp ? "Your eleven and this tactic are what play in this tie." : "Your eleven and this tactic are what play in this match."}</em>
              </section>
            )}

            <section className="tk-card tk-stylecard" aria-label="Style of play">
              <header><small>Style of play</small><strong>{def.name}</strong><em>{def.desc}</em></header>
              <svg className="tk-board" viewBox="0 0 100 140" role="img" aria-label={`${def.name} on the pitch`} key={tactic.style}>
                <defs>
                  <marker id="tc-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0 0L10 5L0 10z" fill="#e7d6ab" />
                  </marker>
                </defs>
                <rect x="1" y="1" width="98" height="138" className="tc-line" />
                <path d="M1 70H99" className="tc-line" />
                <circle cx="50" cy="70" r="11" className="tc-line" />
                <rect x="26" y="1" width="48" height="18" className="tc-line" />
                <rect x="26" y="121" width="48" height="18" className="tc-line" />
                {play.zone && <rect x="1" y={play.zone[0]} width="98" height={play.zone[1]} className="tc-zone" />}
                {play.paths.map((d, i) => (
                  <path key={i} d={d} className="tc-arrow" markerEnd="url(#tc-head)" style={{ animationDelay: `${i * 0.25}s` }} />
                ))}
                {dots.map((d) => (
                  <g key={d.id} className="tc-dot" style={{ transform: `translate(${d.x}px, ${d.y}px)` }}>
                    <circle r="4.2" />
                    <text y={d.dy} textAnchor="middle">{d.name}</text>
                  </g>
                ))}
              </svg>
              <span className="tk-needs">Needs: {def.needs}</span>
            </section>
          </div>

          {/* middle: the styles and the sliders */}
          <div className="tk-col">
            <nav className="tk-styles" aria-label="Playing style">
              {STYLES.map((st) => {
                const f = fitOf(st.id, eleven).score;
                return (
                  <button key={st.id} type="button" className={`tk-chip ${tactic.style === st.id ? "is-on" : ""}`} onClick={() => pickStyle(st.id)} aria-pressed={tactic.style === st.id}>
                    <strong>{st.name}</strong>
                    <b>{f}</b>
                  </button>
                );
              })}
            </nav>
            {sliders.map(({ k, name }) => (
              <label key={k} className="tk-card tk-slider">
                <small>{name}</small>
                <strong>{label(k, tactic[k])}</strong>
                <span className="tk-range">
                  <input type="range" min={0} max={100} value={tactic[k]} style={{ "--v": `${tactic[k]}%` } as CSSProperties} onChange={(e) => slide(k, Number(e.target.value))} aria-label={name} />
                  <i style={{ left: `${def.ideal[k]}%` }} aria-hidden="true" title="What this style wants" />
                </span>
                <output>{tactic[k]}</output>
              </label>
            ))}
          </div>

          {/* right: the effect, the opponent and the instructions */}
          <div className="tk-col">
            <section className="tk-card tk-effect" aria-label="Match effect">
              <small>Match effect</small>
              <strong className={bonus >= 0 ? "is-up" : "is-down"}>{bonus > 0 ? "+" : ""}{bonus.toFixed(1)}</strong>
              <em>strength {strength}; on top of that your tactics add {effect.tactics > 0 ? "+" : ""}{effect.tactics.toFixed(1)}{effect.captain ? ` and the armband +${effect.captain.toFixed(1)}` : ""}</em>
              <dl className="tk-meters">
                <div><dt>Suits your players</dt><dd><span><i style={{ width: `${fit.score}%` }} /></span>{fit.score}</dd></div>
                <div><dt>Plan is coherent</dt><dd><span><i style={{ width: `${coh}%` }} /></span>{coh}</dd></div>
              </dl>
              {formation && <p className="tk-note">{formation}: {shape > 0 ? `suits ${def.name.toLowerCase()} (+${shape})` : shape < 0 ? `works against ${def.name.toLowerCase()} (${shape})` : "a neutral shape for this style"}</p>}
            </section>

            {oppClub && theirStyle && (
              <section className="tk-card tk-scout" aria-label="Next opponent">
                <img src={oppClub.logo} alt="" />
                <div>
                  <small>{oppComp ?? "Next opponent"}</small>
                  <strong>{oppClub.name}</strong>
                  <p className={edge > 0 ? "is-up" : edge < 0 ? "is-down" : ""}>
                    {edge > 0 ? `Your ${def.name.toLowerCase()} beats their ${styleOf(theirStyle).name.toLowerCase()} (+${edge})` : edge < 0 ? `Their ${styleOf(theirStyle).name.toLowerCase()} is strong against your ${def.name.toLowerCase()} (${edge})` : `They play ${styleOf(theirStyle).name.toLowerCase()}: an even match-up.`}
                  </p>
                  {theirPlan && (
                    <p className="tk-note">Their plan: {styleOf(theirPlan.style).name}, {theirPlan.formation} · tempo {theirPlan.tactic.tempo}, width {theirPlan.tactic.width}, press {theirPlan.tactic.press}, line {theirPlan.tactic.line}</p>
                  )}
                </div>
              </section>
            )}

            {oppClub && (
              <Link href="/game/analyst" className="tk-card tk-analyst-link">
                <small>Performance analyst</small>
                <strong>Scout {oppClub.name}</strong>
                <em>Open the analyst for the report and the best plan</em>
              </Link>
            )}

            <ul className="tk-opts" aria-label="Team instructions">
              {OPTIONS.map((o) => {
                const on = !!tactic.opts[o.id];
                const fits = def.synergy.includes(o.id);
                return (
                  <li key={o.id}>
                    <button type="button" role="switch" aria-checked={on} className={`tk-card ${on ? "is-on" : ""}`} onClick={() => toggle(o.id)} title={o.note}>
                      <small>{fits ? "Fits your style" : "Instruction"}</small>
                      <strong>{o.name}</strong>
                      <b>{on ? "On" : "Off"}</b>
                    </button>
                  </li>
                );
              })}
            </ul>

            <button type="button" className="tk-save" onClick={save} disabled={!dirty && !flash}>
              {flash ? "Tactics saved" : dirty ? "Save tactics" : "Saved"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
