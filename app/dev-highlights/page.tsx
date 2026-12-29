"use client";

/**
 * The preview reel for the highlight theatre - a page for looking at the animation
 * without playing a match, and the page the recording is taken from.
 *
 * ?view=reel   (default) a reel of four plays: a goal, a chance, a save, a card.
 * ?view=match  the whole match screen, live, exactly as it plays in the game.
 * ?t=1200      with view=reel: hold one frame, at that many milliseconds into the reel.
 *
 * It reads the same choreography the match reads (lib/football/highlights.ts) and draws
 * the same component, so what this page shows is what the game plays.
 */

import { useEffect, useMemo, useState } from "react";
import PitchTheatre from "@/components/PitchTheatre";
import { Match } from "@/components/MatchOverlay";
import { buildBeat, type Beat } from "@/lib/football/highlights";
import { bestEleven, squadOf, type FormationName, type Player } from "@/lib/football/squads";
import { roleOf } from "@/lib/football/roles";
import { matchKits } from "@/lib/football/kits";
import { allClubs } from "@/lib/football/leagueClubs";
import type { MatchEvent } from "@/lib/football/matchSim";
import type { PitchPlayer } from "@/components/PitchView";

const HOME = "zed";
const AWAY = "al-ahly";
const SEED = "zed|al-ahly|preview";

const homeClub = allClubs.find((c) => c.id === HOME);
const awayClub = allClubs.find((c) => c.id === AWAY);

function eleven(club: string) {
  const formation: FormationName = "4-3-3";
  const players: PitchPlayer[] = bestEleven(squadOf(club), formation).map((p: Player) => ({
    id: p.id,
    name: p.name,
    number: p.number,
    role: roleOf(p),
    rating: p.rating,
  }));
  return { formation, players };
}

/** the four plays the reel runs, back to back */
const REEL: Beat[] = [
  buildBeat({ index: 1, kind: "goal", team: "home", actor: { name: "Mbekezeli Mbokazi" }, seed: SEED }),
  buildBeat({ index: 2, kind: "chance", team: "away", seed: SEED }),
  buildBeat({ index: 3, kind: "save", team: "home", seed: SEED }),
  buildBeat({ index: 4, kind: "foul", team: "away", card: "yellow", actor: { name: "Hazem Emam" }, seed: SEED }),
];

/** a saved match with events, for the whole-screen view */
const MATCH_EVENTS: MatchEvent[] = [
  { minute: 0, text: "Kick-off", type: "whistle" },
  { minute: 12, text: "Chance", type: "chance", team: "home" },
  { minute: 23, text: "Goal", type: "goal", team: "home", player: "Mbekezeli Mbokazi" },
  { minute: 34, text: "Yellow card", type: "foul", team: "away", card: "yellow", player: "Hazem Emam" },
  { minute: 45, text: "Half time", type: "whistle" },
  { minute: 58, text: "Goal", type: "goal", team: "away", player: "Wessam Abou Ali" },
  { minute: 71, text: "Save", type: "save", team: "home" },
  { minute: 84, text: "Goal", type: "goal", team: "home", player: "Shikabala" },
  { minute: 90, text: "Full time", type: "whistle" },
];

export default function Page() {
  const [view, setView] = useState<"reel" | "match">("reel");
  const [t, setT] = useState(0);

  const kits = useMemo(() => matchKits(HOME, AWAY), []);
  const home = useMemo(() => ({ color: kits.home, formation: eleven(HOME).formation, players: eleven(HOME).players }), [kits.home]);
  const away = useMemo(() => ({ color: kits.away, formation: eleven(AWAY).formation, players: eleven(AWAY).players }), [kits.away]);

  // where each play starts in the reel's clock
  const starts = useMemo(() => {
    const out: number[] = [];
    let at = 0;
    for (const b of REEL) {
      out.push(at);
      at += b.duration + 350;
    }
    return out;
  }, []);
  const total = useMemo(() => starts[starts.length - 1] + REEL[REEL.length - 1].duration + 350, [starts]);

  const at = Math.max(0, Math.min(total, t));
  const index = useMemo(() => {
    let i = 0;
    for (let n = 0; n < starts.length; n++) if (at >= starts[n]) i = n;
    return i;
  }, [at, starts]);
  const local = at - starts[index];
  const beat = REEL[index];

  // the score as the reel reaches each goal
  const goals = useMemo(() => {
    let h = 0;
    let a = 0;
    for (let i = 0; i < index; i++) if (REEL[i].kind === "goal") REEL[i].team === "home" ? h++ : a++;
    if (local > beat.shotAt + 260 && beat.kind === "goal") beat.team === "home" ? h++ : a++;
    return { h, a };
  }, [index, local, beat]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setView(q.get("view") === "match" ? "match" : "reel");
    const first = Number(q.get("t") ?? "0");
    if (first) setT(first);
    (window as unknown as { __seek?: (ms: number) => void }).__seek = (ms: number) => setT(ms);
    (window as unknown as { __reel?: { total: number } }).__reel = { total };
  }, [total]);

  if (view === "match") {
    return (
      <Match
        homeClub={HOME}
        awayClub={AWAY}
        homeScore={2}
        awayScore={1}
        events={MATCH_EVENTS}
        myClub={HOME}
        othersTitle="Other results"
        others={[]}
        closeLabel="Close"
        onClose={() => undefined}
        label="Matchday 5"
      />
    );
  }

  return (
    <div className="pv-stage">
      <header className="pv-score">
        <span className="pv-side">
          {homeClub?.logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={homeClub.logo} alt="" />}
          <b>{homeClub?.name ?? HOME}</b>
        </span>
        <span className="pv-nums">
          {goals.h} - {goals.a}
        </span>
        <span className="pv-side is-away">
          <b>{awayClub?.name ?? AWAY}</b>
          {awayClub?.logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={awayClub.logo} alt="" />}
        </span>
      </header>
      <PitchTheatre
        beat={beat}
        from={local}
        to={local}
        home={home}
        away={away}
        homeCrest={homeClub?.logo}
        awayCrest={awayClub?.logo}
        slate={local > beat.shotAt + 260}
      />
      <p className="pv-note">
        {beat.kind === "goal" ? "Goal" : beat.kind === "save" ? "Save" : beat.kind === "foul" ? "Card" : "Chance"} ·{" "}
        {(at / 1000).toFixed(2)}s of {(total / 1000).toFixed(1)}s
      </p>
    </div>
  );
}
