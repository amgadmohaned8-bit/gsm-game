"use client";

import { useEffect, useMemo, useState } from "react";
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
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import TacticPitch from "./TacticPitch";
import { clubBlockStyle } from "@/lib/football/crestColors";
import "./tactics-night.css";
import "@/app/game/scale.css";

const LABELS = {
  tempo: ["Slow", "Steady", "Fast"],
  width: ["Narrow", "Normal", "Wide"],
  press: ["Stand off", "Mid-block", "High"],
  line: ["Deep", "Normal", "High"],
} as const;

const label = (k: keyof typeof LABELS, v: number) => LABELS[k][v < 34 ? 0 : v < 67 ? 1 : 2];

/** the picture on each style card */
const STYLE_ICON: Record<StyleId, string> = {
  balanced: "M12 4v16M5 20h14M4 8h16M4 8l-2 6h5zM20 8l-3 6h5z",
  possession: "M17 3l3 3-3 3M20 6H9a5 5 0 0 0-5 5M7 21l-3-3 3-3M4 18h11a5 5 0 0 0 5-5",
  longball: "M3 19C7 3 17 3 21 17M16 16l5 2 1-6",
  counter: "M13 2L4 14h7l-1 8 10-13h-7z",
  wings: "M6 21V7M3 10l3-4 3 4M18 21V7M15 10l3-4 3 4",
  press: "M5 17l7-7 7 7M5 11l7-7 7 7",
  bus: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
};

/** the picture and the short name of each team instruction */
const PERK: Record<(typeof OPTIONS)[number]["id"], { icon: string; short: string }> = {
  offside: { icon: "M6 21V4l12 4-12 4", short: "Offside trap" },
  counterpress: { icon: "M20 11a8 8 0 1 0-2 6M20 4v7h-7", short: "Counter-press" },
  playout: { icon: "M12 20V5M6 11l6-6 6 6M5 20h14", short: "Play out" },
  target: { icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8", short: "Target man" },
  overlap: { icon: "M5 21c0-9 14-6 14-17M15 7l4-4 2 5", short: "Overlaps" },
  setpieces: { icon: "M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17l-5.6 3.3 1.2-6.3L3 9.6l6.3-.8z", short: "Set pieces" },
};

function Glyph({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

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

  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const myClub = clubs.find((c) => c.id === ctx.clubId);
  const theirStrength = opponent ? teamStrength(ctx.userId, opponent, ctx.state.squads[opponent] ?? squadOf(opponent)) : null;
  const block = clubBlockStyle(ctx.clubId);
  // a club in white keeps a readable number on its shirt by wearing its second colour
  const shirt = block.accent ?? block.color;
  const sliders = [
    { k: "press" as const, name: "Pressing" },
    { k: "line" as const, name: "Def. line" },
    { k: "tempo" as const, name: "Tempo" },
    { k: "width" as const, name: "Width" },
  ];

  return (
    <main className="tg">
      <header className="tg-top">
        <GameMenu />
        <button type="button" className="tg-ico" onClick={() => router.push("/game/squad")} aria-label="Back">
          <Icon name="chevron-left" size={22} />
        </button>
        <div className="tg-title">
          <h1>Tactics</h1>
          <small>
            {formation ? `${formation} · ` : ""}
            {def.name}
            {shape ? ` (${shape > 0 ? "+" : ""}${shape} shape)` : ""}
          </small>
        </div>

        {oppClub && theirStyle && (
          <Link href="/game/analyst" className="tg-vs" title={theirPlan ? `Their plan: ${styleOf(theirPlan.style).name}, ${theirPlan.formation}. Open the analyst.` : "Open the analyst"}>
            {myClub && <img src={myClub.logo} alt={myClub.name} />}
            <b>{strength}</b>
            <span>
              <em className={edge < 0 ? "is-down" : ""}>
                {edge > 0 ? `Your style beats theirs +${edge}` : edge < 0 ? `Their ${styleOf(theirStyle).name.toLowerCase()} hurts you ${edge}` : "Even match-up"}
              </em>
              <i aria-hidden="true">
                <u style={{ flexGrow: Math.max(1, strength - 55) }} />
                <u style={{ flexGrow: Math.max(1, (theirStrength ?? strength) - 55) }} />
              </i>
              <small>{oppComp ?? "Next match"} · scout them ›</small>
            </span>
            <b>{theirStrength}</b>
            <img src={oppClub.logo} alt={oppClub.name} />
          </Link>
        )}

        <button type="button" className="tg-save" onClick={save} disabled={!dirty && !flash}>
          {flash ? "Tactics saved" : dirty ? "Save tactics" : "Saved"}
        </button>
      </header>

      <section className="tg-pitch" aria-label="Your eleven on the pitch">
        <TacticPitch className="is-wide" w={556} h={370} scale={0.82} eleven={eleven} tactic={tactic} colour={shirt} />
        <TacticPitch className="is-tall" w={366} h={450} scale={0.74} eleven={eleven} tactic={tactic} colour={shirt} />
      </section>

      <section className="tg-panel tg-stats" aria-label="Team settings">
        {sliders.map(({ k, name }) => (
          <div className="tg-stat" key={k}>
            <p>
              <span>{name}</span>
              <b>{label(k, tactic[k])}</b>
            </p>
            <div>
              <button type="button" onClick={() => slide(k, clamp(tactic[k] - 10))} disabled={tactic[k] <= 0} aria-label={`Less ${name}`}>
                −
              </button>
              <span className="tg-cells" role="img" aria-label={`${name} ${tactic[k]} of 100, this style wants ${def.ideal[k]}`}>
                {Array.from({ length: 10 }, (_, i) => (
                  <i key={i} className={`${i < Math.round(tactic[k] / 10) ? "is-on" : ""}${i === Math.max(0, Math.round(def.ideal[k] / 10) - 1) ? " is-want" : ""}`} />
                ))}
              </span>
              <button type="button" onClick={() => slide(k, clamp(tactic[k] + 10))} disabled={tactic[k] >= 100} aria-label={`More ${name}`}>
                +
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="tg-panel tg-side" aria-label="Match effect and instructions">
        <div className="tg-boost" title={`Squad strength ${strength}; tactics ${effect.tactics > 0 ? "+" : ""}${effect.tactics.toFixed(1)}${effect.captain ? `, armband +${effect.captain.toFixed(1)}` : ""}`}>
          <span>
            Team boost
            <small>
              Fit {fit.score} · Plan {coh}
            </small>
          </span>
          <strong className={bonus < 0 ? "is-down" : ""}>
            {bonus > 0 ? "+" : ""}
            {bonus.toFixed(1)}
          </strong>
        </div>
        <div className="tg-perks">
          {OPTIONS.map((o) => {
            const on = !!tactic.opts[o.id];
            return (
              <button key={o.id} type="button" role="switch" aria-checked={on} aria-label={o.name} title={`${o.note}${def.synergy.includes(o.id) ? " Fits your style." : ""}`} className={`${on ? "is-on" : ""}${def.synergy.includes(o.id) ? " is-fit" : ""}`} onClick={() => toggle(o.id)}>
                <i>
                  <Glyph d={PERK[o.id].icon} />
                </i>
                <span>{PERK[o.id].short}</span>
              </button>
            );
          })}
        </div>
      </section>

      <nav className="tg-styles" aria-label="Playing style">
        {STYLES.map((st) => {
          const f = fitOf(st.id, eleven).score;
          const gems = Math.max(1, Math.min(5, Math.round(f / 20)));
          return (
            <button key={st.id} type="button" className={tactic.style === st.id ? "is-on" : ""} onClick={() => pickStyle(st.id)} aria-pressed={tactic.style === st.id} title={`${st.desc} Needs: ${st.needs}.`}>
              <Glyph d={STYLE_ICON[st.id]} />
              <strong>{st.name}</strong>
              <span role="img" aria-label={`Fit ${f} of 100`}>
                {Array.from({ length: 5 }, (_, i) => (
                  <i key={i} className={i < gems ? "is-on" : ""} />
                ))}
              </span>
            </button>
          );
        })}
      </nav>
    </main>
  );
}
