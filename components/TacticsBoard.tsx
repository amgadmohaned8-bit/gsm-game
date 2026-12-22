"use client";

/**
 * The tactics board, as a component.
 *
 * It is the same board the tactics screen shows: the style chips with their fit score, the four
 * sliders, the pitch with the arrows of the chosen style and today's eleven on it, the match
 * effect, the scout card and the instructions. The screen (app/game/tactics) and the room's
 * continental tab both render this, so a manager sets the same board in both places.
 *
 * `scope` is what makes a second copy possible: "" reads and saves the league tactic,
 * ":caf" the continental one (lib/football/cafPrefs.ts), which the server lays over the league
 * key before it plays a tie.
 */

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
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
import { currentLineup, matchEffect, teamStrength, type DayCtx } from "@/lib/football/strength";
import { squadOf, type FormationName, type Player } from "@/lib/football/squads";
import { planFor } from "@/lib/football/analyst";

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

export type TacticsBoardProps = {
  userId: string;
  clubId: string;
  squad: Player[];
  /** the day the eleven is read at: the cup reads its own */
  day?: DayCtx;
  formation?: FormationName;
  /** "" for the league tactic, ":caf" for the continental one */
  scope?: string;
  /** the club whose plan this board sets up for, when it is known */
  opponent?: string | null;
  /** what that match is called: "League", or the competition and the round */
  opponentComp?: string | null;
  /** the analyst link belongs to the league screen, not to an embedded board */
  showAnalyst?: boolean;
  /** a line above the board saying what this copy is for */
  note?: string;
};

export default function TacticsBoard({ userId, clubId, squad, day, formation, scope = "", opponent, opponentComp, showAnalyst, note }: TacticsBoardProps) {
  const [tactic, setTactic] = useState<Tactic>(defaultTactic());
  const [saved, setSaved] = useState<Tactic | null>(null);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!userId || !clubId) return;
    const t = readTactic(userId, clubId, scope);
    setSaved(t);
    if (t) setTactic(t);
  }, [userId, clubId, scope]);

  const lineup = useMemo(() => (userId && clubId ? currentLineup(userId, clubId, squad, day, scope) : null), [userId, clubId, squad, day, scope]);
  const eleven = useMemo(() => lineup?.starters ?? [], [lineup]);
  const shape = formation ?? lineup?.formation;

  const def = styleOf(tactic.style);
  const fit = fitOf(tactic.style, eleven);
  const coh = coherence(tactic);
  // the headline is the whole match effect, the same figure the lineups page shows: this XI plus this tactic
  const effect = matchEffect(userId, clubId, eleven, shape, undefined, tactic);
  const bonus = effect.total;
  // the strength is the one number every screen shows, read from the same place the lineups page reads it
  const strength = teamStrength(userId, clubId, squad);
  const shapeEdge = shape ? formationEdge(tactic.style, shape) : 0;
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
    saveTactic(userId, clubId, tactic, scope);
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
    <div className="tk-grid">
      {note && <p className="tk-embed-note">{note}</p>}

      {/* left: the style and the board */}
      <div className="tk-col">
        {/* the match this screen sets up comes first: below 1100px wide the right column is
            pushed into a second grid row, which put the opponent off the first screen */}
        {opponent && (
          <section className="tk-card tk-next" aria-label="Next match">
            <small>{opponentComp ?? "League"}</small>
            <strong>{oppClub?.name ?? opponent}</strong>
            <em className="tk-tie">{opponentComp ? "Your eleven and this tactic are what play in this tie." : "Your eleven and this tactic are what play in this match."}</em>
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
          {shape && <p className="tk-note">{shape}: {shapeEdge > 0 ? `suits ${def.name.toLowerCase()} (+${shapeEdge})` : shapeEdge < 0 ? `works against ${def.name.toLowerCase()} (${shapeEdge})` : "a neutral shape for this style"}</p>}
        </section>

        {oppClub && theirStyle && (
          <section className="tk-card tk-scout" aria-label="Next opponent">
            <img src={oppClub.logo} alt="" />
            <div>
              <small>{opponentComp ?? "Next opponent"}</small>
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

        {showAnalyst && oppClub && (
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
  );
}
