"use client";

import { useEffect, useMemo, useState } from "react";
import PitchView, { type PitchPlayer, type PitchSide } from "@/components/PitchView";
import { pick } from "@/lib/football/commentary";
import { squads } from "@/lib/football/squads";
import "./shootout.css";

type Kick = { team: "home" | "away"; scored: boolean; save: boolean; taker: string };

type Props = {
  homeClub: string;
  awayClub: string;
  homeName: string;
  awayName: string;
  homeColor: string;
  awayColor: string;
  seed: string;
  penalties: [number, number];
  fast?: boolean;
  /** the taker the manager picked for his own club */
  myClub?: string;
  myTaker?: string | null;
  /** the men who actually played, in kick order: the shoot-out must never name a
      player from the club's default roster, which still holds everyone who has since
      been sold */
  homeTakers?: string[];
  awayTakers?: string[];
  /** the kicks the engine played, in order: when given, they are the shoot-out */
  kicks?: Kick[];
  lines: {
    build: (team: string, seed: string) => string;
    goal: (team: string, h: number, a: number, mine: boolean | null, seed: string, who: string) => string;
    miss: (team: string, saved: boolean, seed: string) => string;
  };
  say: (text: string, tone?: "plain" | "goal" | "miss") => void;
  onDone: () => void;
};

/** a deterministic list of kicks that always ends on exactly the stored tally */
export function buildKicks(a: Pick<Props, "homeClub" | "awayClub" | "seed" | "penalties" | "myClub" | "myTaker" | "homeTakers" | "awayTakers">): Kick[] {
  const [h, aw] = a.penalties;
  const rounds = Math.max(5, h, aw);
  const order = (club: string, side: string, played?: string[]) => {
    // the eleven that played comes first: the club's default roster still lists players
    // who have since been sold, and a shoot-out must never hand the kicks to them
    const fromPitch = (played ?? []).filter((n) => !!n);
    const names = fromPitch.length
      ? [...fromPitch]
      : (squads[club] ?? []).filter((p) => p.position !== "GK").sort((x, y) => y.rating - x.rating).map((p) => p.name);
    if (a.myClub === club && a.myTaker) {
      const i = names.indexOf(a.myTaker);
      if (i > 0) names.unshift(...names.splice(i, 1));
    }
    return names.length ? names : [side];
  };
  const spread = (scored: number, side: string) => {
    const slots = Array.from({ length: rounds }, (_, i) => i);
    // the misses fall on seeded rounds
    const ranked = [...slots].sort((x, y) => (pick([1, 2, 3, 4, 5, 6, 7, 8, 9], `${a.seed}|${side}|${x}`) * 31 + x) % 17 - ((pick([1, 2, 3, 4, 5, 6, 7, 8, 9], `${a.seed}|${side}|${y}`) * 31 + y) % 17));
    const missed = new Set(ranked.slice(0, rounds - scored));
    return slots.map((i) => !missed.has(i));
  };
  const hs = spread(h, "h");
  const as = spread(aw, "a");
  const hn = order(a.homeClub, "home", a.homeTakers);
  const an = order(a.awayClub, "away", a.awayTakers);
  const out: Kick[] = [];
  for (let i = 0; i < rounds; i++) {
    out.push({ team: "home", scored: hs[i], save: !hs[i] && pick([true, true, false], `${a.seed}|hs${i}`), taker: hn[i % hn.length] });
    out.push({ team: "away", scored: as[i], save: !as[i] && pick([true, true, false], `${a.seed}|as${i}`), taker: an[i % an.length] });
  }
  return out;
}


/** The eleven on the pitch for the shoot-out, by the names that played: without them the pitch
    draws eleven bare shirts with nothing to tell them apart. */
function side(color: string, names: string[] | undefined, tag: string): PitchSide {
  const list = (names ?? []).filter(Boolean).slice(0, 11);
  const players: PitchPlayer[] = list.length
    ? list.map((name, i) => ({
        id: `${tag}-${i}`,
        name,
        number: null,
        role: (i === 0 ? "GK" : i < 5 ? "DF" : i < 8 ? "MF" : "FW") as PitchPlayer["role"],
        rating: 0,
      }))
    : [];
  return { color, formation: "4-3-3", players };
}

export default function Shootout(p: Props) {
  const kicks = useMemo(() => (p.kicks?.length ? p.kicks : buildKicks(p)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<"build" | "result">("build");
  const gap = (ms: number) => (p.fast ? Math.round(ms * 0.45) : ms);

  const shown = kicks.slice(0, i + (phase === "result" ? 1 : 0));
  const tally = (t: "home" | "away") => shown.filter((k) => k.team === t && k.scored).length;
  const k = kicks[i];

  useEffect(() => {
    if (!k) return;
    const name = k.team === "home" ? p.homeName : p.awayName;
    const s = `${p.seed}|pk${i}`;
    const t: ReturnType<typeof setTimeout>[] = [];
    if (phase === "build") {
      p.say(`${k.taker} … ${p.lines.build(name, s)}`);
      t.push(setTimeout(() => setPhase("result"), gap(2200)));
    } else {
      const h = kicks.slice(0, i + 1).filter((x) => x.team === "home" && x.scored).length;
      const a = kicks.slice(0, i + 1).filter((x) => x.team === "away" && x.scored).length;
      p.say(k.scored ? p.lines.goal(name, h, a, null, s, k.taker) : p.lines.miss(name, k.save, s), k.scored ? "goal" : "miss");
      t.push(setTimeout(() => {
        if (i + 1 >= kicks.length) p.onDone();
        else { setI(i + 1); setPhase("build"); }
      }, gap(2600)));
    }
    return () => t.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, phase]);

  const dots = (t: "home" | "away") => {
    const mine = kicks.filter((x) => x.team === t);
    return mine.map((x, n) => {
      const idx = kicks.indexOf(x);
      const state = idx < shown.length ? (x.scored ? "in" : "out") : "wait";
      return <i key={n} className={`so-dot is-${state}`} aria-label={state === "in" ? "scored" : state === "out" ? "missed" : "to come"} />;
    });
  };

  if (!k) return null;
  return (
    <section className="so" aria-label="Penalty shootout">
      <div className="so-head">
        <span className="so-tag">Penalty shootout</span>
        <button type="button" className="so-skip" onClick={p.onDone}>Skip shootout</button>
      </div>
      <div className="so-board">
        <div className="so-row"><strong style={{ borderBottom: `3px solid ${p.homeColor}` }}>{p.homeName}</strong><span className="so-dots">{dots("home")}</span><b>{tally("home")}</b></div>
        <div className="so-row"><strong style={{ borderBottom: `3px solid ${p.awayColor}` }}>{p.awayName}</strong><span className="so-dots">{dots("away")}</span><b>{tally("away")}</b></div>
      </div>
      <p className="so-taker" key={i}>{k.taker}</p>
      <PitchView
        home={side(p.homeColor, p.homeTakers, "home")}
        away={side(p.awayColor, p.awayTakers, "away")}
        seed={p.seed}
        ev={{ id: 9000 + i, kind: k.scored ? "goal" : k.save ? "save" : "chance", team: k.team, stage: phase, pen: true }}
      />
    </section>
  );
}
