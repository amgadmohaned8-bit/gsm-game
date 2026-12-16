"use client";

/**
 * The OSM-style match screen.
 *
 * The timeline is the screen. Behind it sits a blurred night stadium, never a
 * pitch panel. A shot lives inside the timeline itself: his goal, cut out of its
 * black, small and inline on the attacking club's side, with the ball coming from
 * the other side of the row. The commentator's own photo stands in the timeline.
 *
 * It is fed the same SimulationResult the rest of the game plays, so the score and
 * the events are the engine's. The old match screen stays exactly where it was.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MatchEvent } from "@/lib/football/matchSim";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { commentatorFor, voiceOf } from "@/lib/football/commentators";
import { egyptNamesAr } from "@/lib/football/egyptAr";
import { clubBlockColor } from "@/lib/football/crestColors";
import { photoOf } from "@/lib/football/playerPhotos";
import { squadOf, type Player } from "@/lib/football/squads";
import { sfx, startCrowd, stopCrowd } from "@/lib/sound";
import { readSettings } from "@/lib/settings";
import HalftimePanel, { type HalftimeChange } from "@/components/HalftimePanel";
import { buildKicks } from "@/components/Shootout";
import MatchStats from "@/components/MatchStats";
import type { Revised } from "@/lib/football/halftime";
import "./osmmatch.css";

type Side = "home" | "away";

type Shot = {
  goal: boolean;
  side: Side;
  aim: number;
  height: number;
  power: number;
};

type Row = {
  id: string;
  minute: number;
  kind: "kick" | "goal" | "void" | "miss" | "save" | "card" | "half" | "end" | "sub" | "note";
  team: Side;
  player?: string;
  assist?: string;
  card?: "yellow" | "red";
  pen?: boolean;
  /** a note in the timeline: possession, a corner, an offside, a knock */
  text?: string;
};

type Other = { id: string; home_club: string; away_club: string; home_score: number | null; away_score: number | null; pens?: string };

type Props = {
  homeClub: string;
  awayClub: string;
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  myClub: string;
  label?: string;
  managers?: { home?: string; away?: string };
  /** the shoot-out score after a draw, as [home, away] */
  penalties?: [number, number] | null;
  /** the manager picks how the second half is played */
  halftime?: { clubId: string; apply: (change: HalftimeChange, now: Revised) => Revised | Promise<Revised> };
  othersTitle?: string;
  others?: Other[];
  closeLabel?: string;
  onClose: () => void;
};

/** an Arabic line with a Latin name or a number inside it needs isolates */
function bidi(text: string) {
  return text.replace(/[A-Za-z][A-Za-z0-9'’.&-]*(?:\s+[A-Za-z0-9][A-Za-z0-9'’.&-]*)*|\d+(?:[-–]\d+)?/g, (m) => `\u2066${m}\u2069`);
}

function hash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

const SHOT_KINDS = new Set<Row["kind"]>(["goal", "void", "miss", "save"]);

/** a club colour, darkened for the shaded half of a card */
function shade(hex: string, k: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

const POSITION_AR: Record<Player["position"], string> = { GK: "GK", DF: "DF", MF: "MF", FW: "FW" };

type Stage = { stage: HTMLDivElement; net: HTMLImageElement; hit: HTMLImageElement; ball: HTMLImageElement; spark: HTMLSpanElement };

export default function OsmMatch({ homeClub, awayClub, homeScore, awayScore, events, myClub, label, managers, penalties, halftime, othersTitle, others, closeLabel, onClose }: Props) {
  const home = clubs.find((c) => c.id === homeClub);
  const away = clubs.find((c) => c.id === awayClub);
  const homeName = home?.name ?? homeClub;
  const awayName = away?.name ?? awayClub;
  const seed = `${homeClub}-${awayClub}-${homeScore}-${awayScore}`;
  const commentator = useMemo(() => commentatorFor(homeClub, awayClub, seed), [homeClub, awayClub, seed]);
  // the screen is English; the commentator speaks Arabic, as he always has
  const voice = useMemo(() => voiceOf(commentator.id), [commentator.id]);
  const myIsHome = myClub === homeClub;
  const myInvolved = myClub === homeClub || myClub === awayClub;

  const squads = useMemo(() => ({ home: squadOf(homeClub) ?? [], away: squadOf(awayClub) ?? [] }), [homeClub, awayClub]);
  const playerOf = useCallback(
    (side: Side, name?: string): Player | undefined => (name ? squads[side].find((p) => p.name === name) : undefined),
    [squads]
  );

  const rows = useMemo<Row[]>(() => buildRows(events), [events]);
  /** the list the loop walks: half-time can replace everything after the break */
  const rowsRef = useRef<Row[]>(rows);
  const eventsRef = useRef(events);
  const finalScore = useRef({ h: homeScore, a: awayScore });
  const changed = useRef(false);
  const htPick = useRef<((c: HalftimeChange | null) => void) | null>(null);
  const [ht, setHt] = useState(false);
  /** a tie being settled from the spot: the running tally while the kicks play */
  const [pens, setPens] = useState<{ h: number; a: number; round: number } | null>(null);
  const [over, setOver] = useState(false);
  /** the numbers behind the match, on demand */
  const [stats, setStats] = useState(false);

  const stages = useRef(new Map<string, Stage>());
  const listRef = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<Row[]>([]);
  const [minute, setMinute] = useState(0);
  const [score, setScore] = useState({ h: 0, a: 0 });
  const [line, setLine] = useState("");
  const [banner, setBanner] = useState<{ kind: "goal" | "miss" | "info"; text: string } | null>(null);
  const [moment, setMoment] = useState(false);
  const [figure, setFigure] = useState(false);
  const [liveRow, setLiveRow] = useState<Row | null>(null);
  /** the ball has clearly gone: only then does the goal light go red */
  const [lost, setLost] = useState(false);
  const [landed, setLanded] = useState<Set<string>>(new Set());
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const mark = (set: typeof setLanded, id: string) => set((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const [done, setDone] = useState(false);

  const teamName = useCallback((team: Side) => (team === "home" ? homeName : awayName), [homeName, awayName]);
  /** the club as the Arabic commentator says it */
  const teamAr = useCallback(
    (team: Side) => egyptNamesAr[team === "home" ? homeClub : awayClub] ?? (team === "home" ? homeName : awayName),
    [homeClub, awayClub, homeName, awayName]
  );

  /** the running walk, so the skip button can stop it and show the result at once */
  const cancelRef = useRef<null | (() => void)>(null);

  useEffect(() => {
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // the manager's own speed setting: quick, or straight to the result
    const opts = readSettings();
    const pace = opts.speed === "fast" ? 0.45 : 1;
    let stop = false;
    cancelRef.current = () => { stop = true; };
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduced ? Math.min(240, ms / 4) : Math.round(ms * pace)));

    // "instant": the whole match is already played, so the screen shows its result at once
    if (opts.speed === "instant") {
      const all = rowsRef.current;
      // every shot has already happened: the cards stand, none waits for a ball
      setShown(all);
      setSettled(new Set(all.map((r) => r.id)));
      setLanded(new Set(all.map((r) => r.id)));
      setMinute(90);
      setScore({ h: finalScore.current.h, a: finalScore.current.a });
      setLine(voice.full(myClub === homeClub || myClub === awayClub ? (finalScore.current.h === finalScore.current.a ? "draw" : (finalScore.current.h > finalScore.current.a) === myIsHome ? "win" : "lose") : null, finalScore.current.h, finalScore.current.a, `${seed}|f`));
      setDone(true);
      setOver(true);
      return;
    }

    let clock = 0;
    const clockTo = (target: number) =>
      new Promise<void>((resolve) => {
        const step = () => {
          if (stop) return resolve();
          // a watchable match: the clock takes about two real seconds to a match
          // minute, so the quiet spells between incidents actually pass on screen
          clock = Math.min(target, clock + (reduced ? 4 : 0.075 / pace));
          setMinute(clock);
          if (clock >= target) {
            setTimeout(resolve, reduced ? 0 : 160);
            return;
          }
          setTimeout(step, 40);
        };
        step();
      });

    const shotFor = (row: Row, index: number): Shot => {
      const r = hash(`${seed}|${row.id}|${index}`);
      const r2 = hash(`${seed}|${row.id}|${index}|y`);
      // a miss takes the goal's own line: same aim, same height, same pace
      return {
        goal: row.kind === "goal",
        side: row.team,
        aim: r * 1.5 - 0.75,
        height: 0.18 + r2 * 0.62,
        power: 0.85 + r * 0.4,
      };
    };

    /**
     * One shot, played inside the row's own strip. His goal stands at the
     * attacking club's end, mirrored so its mouth faces the middle; the ball
     * starts at the far side of the row and travels in slowly enough to read.
     */
    const shootNow = (row: Row, shot: Shot, slow: boolean, onLand?: () => void) =>
      new Promise<void>((resolve) => {
        const started = Date.now();
        const ready = () => {
          const s = stages.current.get(row.id);
          if (!s || !s.stage || s.stage.getBoundingClientRect().height < 30) {
            if (Date.now() - started > 1600) return resolve();
            requestAnimationFrame(ready);
            return;
          }
          const W = s.stage.clientWidth || 320;
          const H = s.stage.clientHeight || 88;
          const home = shot.side === "home";
          // measured, so the ball always aims at the goal the CSS actually drew
          const sr = s.stage.getBoundingClientRect();
          const gr = s.net.getBoundingClientRect();
          const gw = gr.width || H * 0.6;
          const goalLeft = gr.left - sr.left;
          const goalTop = gr.top - sr.top;
          const aim = Math.max(-1, Math.min(1, shot.aim));
          // the mouth is the half of the goal that faces the middle of the row
          const hitX = goalLeft + gw * (home ? 0.46 + aim * 0.06 : 0.54 - aim * 0.06);
          const gh = gr.height || H * 0.7;
          const hitY = goalTop + gh * (0.5 - Math.min(1, shot.height) * 0.2);
          // a miss ends on the crossbar: the same line as a goal, until the very last moment
          const barY = goalTop + gh * 0.03;
          const away = home ? 1 : -1;
          // a miss flies the goal's own line: the same start, the same arc, the same pace
          const aimY = hitY;
          const startX = home ? W * 1.06 : -W * 0.06;
          const startY = aimY + H * 0.1;
          const at = (x: number, y: number, sc: number) => `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc})`;

          s.ball.getAnimations().forEach((a) => a.cancel());
          s.net.getAnimations().forEach((a) => a.cancel());
          s.spark.getAnimations().forEach((a) => a.cancel());
          s.spark.style.opacity = "0";

          // the same pace on any width: a wider band means a longer flight, not a faster ball
          const dur = (slow ? 2600 : 1300) * (reduced ? 0.35 : 1) * Math.min(1.25, Math.max(1, W / 430)) * pace;
          const midX = startX + (hitX - startX) * 0.52;
          const midY = startY - (startY - aimY) * 0.62;
          // the goal's path, frame for frame
          const path = [
            { transform: at(startX, startY, 0.55), opacity: 0 },
            { transform: at(startX + (hitX - startX) * 0.18, startY - (startY - aimY) * 0.12, 0.66), opacity: 1, offset: 0.16 },
            { transform: at(midX, midY, 0.82), opacity: 1, offset: 0.52 },
            { transform: at(hitX, aimY, 1), opacity: 1, offset: shot.goal ? 0.96 : 0.85 },
          ];
          const flight = s.ball.animate(
            shot.goal
              ? [...path, { transform: at(hitX, hitY + 3, 1), opacity: 1 }]
              : [
                  ...path,
                  // nothing gives the miss away until here: the deflection happens in the final instant
                  { transform: at(hitX, barY, 1), opacity: 1, offset: 0.97 },
                  { transform: at(hitX, barY, 1), opacity: 1 },
                ],
            { duration: dur, easing: "cubic-bezier(.36,.05,.28,1)", fill: "forwards" },
          );

          flight.finished
            .then(() => {
              // the bar rings when a shot comes off it, and the ball falls away from the bar
              if (!shot.goal) {
                s.net.animate(
                  [
                    { transform: "translate(0px, 0px)" },
                    { transform: "translate(2px, -2px)", offset: 0.28 },
                    { transform: "translate(-1px, 1px)", offset: 0.62 },
                    { transform: "translate(0px, 0px)" },
                  ],
                  { duration: (slow ? 620 : 420) * (reduced ? 0.4 : 1), easing: "cubic-bezier(.32,.7,.42,1)" },
                );
                const bounce = s.ball.animate(
                  [
                    { transform: at(hitX, barY, 1), opacity: 1 },
                    // it comes off the bar towards the near post and out of shot, never into the net
                    { transform: at(hitX - away * gw * 0.38, barY + gh * 0.42, 1.2), opacity: 1, offset: 0.45 },
                    { transform: at(hitX - away * gw * 0.98, barY + gh * 1.2, 1.36), opacity: 0 },
                  ],
                  { duration: (slow ? 300 : 240) * (reduced ? 0.4 : 1), easing: "cubic-bezier(.3,.1,.7,.5)", fill: "forwards" },
                );
                return bounce.finished.then(() => resolve()).catch(() => resolve());
              }
              // the score changes when the ball is in the net, not before
              if (shot.goal) onLand?.();
              const px = `${((hitX / W) * 100).toFixed(1)}%`;
              const py = `${((hitY / H) * 100).toFixed(1)}%`;
              s.spark.style.left = px;
              s.spark.style.top = py;
              s.spark.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.24 }, { opacity: 0 }], {
                duration: (slow ? 900 : 620) * (reduced ? 0.4 : 1),
                easing: "ease-out",
              });
              // the net gives where the ball went in and springs back: the same goal
              // pixels, clipped to a circle at the impact, not a flat overlay
              s.hit.style.clipPath = `circle(${Math.round(H * 0.26)}px at ${px} ${py})`;
              s.hit.style.transformOrigin = `${px} ${py}`;
              s.hit.animate(
                [
                  { transform: "scale(1)", opacity: 1 },
                  { transform: "scale(1.09)", opacity: 1, offset: 0.24 },
                  { transform: "scale(0.99)", opacity: 1, offset: 0.62 },
                  { transform: "scale(1)", opacity: 1 },
                ],
                { duration: (slow ? 1100 : 780) * (reduced ? 0.4 : 1), easing: "cubic-bezier(.3,.7,.45,1)" },
              );
              s.net.animate(
                [
                  { transform: "translate(0px, 0px)" },
                  { transform: "translate(-2px, 3px)", offset: 0.3 },
                  { transform: "translate(1px, -1px)", offset: 0.64 },
                  { transform: "translate(0px, 0px)" },
                ],
                { duration: (slow ? 900 : 640) * (reduced ? 0.4 : 1), easing: "cubic-bezier(.32,.7,.42,1)" },
              );
              setTimeout(resolve, (slow ? 620 : 420) * (reduced ? 0.4 : 1));
            })
            .catch(() => resolve());
        };
        requestAnimationFrame(ready);
      });

    const run = async () => {
      startCrowd();
      sfx("whistle");
      setLine(voice.kickoff(homeName, awayName, `${seed}|k`));
      await wait(1200);
      if (stop) return;

      let h = 0;
      let a = 0;
      for (let i = 0; i < rowsRef.current.length; i++) {
        const row = rowsRef.current[i];
        if (stop) return;
        if (row.minute > 0) await clockTo(row.minute);
        if (stop) return;
        setShown((s) => [...s, row]);

        if (row.kind === "kick") continue;

        // the quiet entries: possession, a corner, an offside, a knock. No shot,
        // no commentary, just the minute and the line.
        if (row.kind === "note") {
          setFigure(false);
          setLine("");
          await wait(900);
          if (stop) return;
          continue;
        }

        if (row.kind === "half") {
          sfx("whistle");
          setLine(voice.half(h, a, `${seed}|h`));
          await wait(1100);
          if (stop) return;
          // the manager's own match: he says how the second half is played
          if (halftime && myInvolved && !changed.current) {
            changed.current = true;
            setHt(true);
            const choice = await new Promise<HalftimeChange | null>((resolve) => { htPick.current = resolve; });
            htPick.current = null;
            if (stop) return;
            setHt(false);
            if (choice) {
              try {
                const revised = await halftime.apply(choice, { events: eventsRef.current, home_score: homeScore, away_score: awayScore });
                const after = buildRows(revised.events).filter((r) => r.minute > 45);
                rowsRef.current = rowsRef.current.slice(0, i + 1).concat(after);
                finalScore.current = { h: revised.home_score, a: revised.away_score };
                setLine("المدرب غيّر الأسلوب للشوط التاني!");
                await wait(1000);
                if (stop) return;
              } catch {
                /* the match goes on as it was */
              }
            }
          }
          setLine("بداية الشوط التاني.. يلا بينا!");
          await wait(700);
          continue;
        }

        if (row.kind === "end") {
          sfx("whistleEnd");
          stopCrowd();
          const fin = finalScore.current;
          const drawn = fin.h === fin.a;
          const decidedOnPens = drawn && !!penalties;
          const minePens = penalties ? (myIsHome ? penalties[0] : penalties[1]) : 0;
          const theirPens = penalties ? (myIsHome ? penalties[1] : penalties[0]) : 0;
          const my: "win" | "lose" | "draw" | null = !myClub
            ? null
            : decidedOnPens
              ? minePens > theirPens ? "win" : "lose"
              : drawn ? "draw" : (fin.h > fin.a) === myIsHome ? "win" : "lose";
          setLine(voice.full(my, fin.h, fin.a, `${seed}|f`) + (decidedOnPens ? " والماتش اتحسم بركلات الترجيح!" : ""));
          setDone(true);
          setScore({ h: fin.h, a: fin.a });
          await wait(1400);
          if (stop) return;
          continue;
        }

        if (row.kind === "card") {
          sfx("foul");
          setTimeout(() => sfx("card"), 240);
          setFigure(true);
          setLine(voice.foul(teamAr(row.team), row.card, row.player, `${seed}|${row.id}`));
          await wait(1600);
          if (stop) return;
          setFigure(false);
          setLine("");
          continue;
        }

        if (row.kind === "sub") {
          setFigure(true);
          setLine(`تبديل في صفوف ${teamAr(row.team)}${row.player ? `: ${row.player} خارج الملعب` : ""}.`);
          await wait(1300);
          if (stop) return;
          setFigure(false);
          setLine("");
          continue;
        }

        const shot = shotFor(row, i);

        if (row.kind === "goal" || row.kind === "void") {
          // the match stops for a goal: the commentator calls the attack first,
          // then the scoring plays out slowly inside the timeline
          setFigure(true);
          setLost(false);
          setLiveRow(row);
          setLine(voice.build(teamAr(row.team), row.minute, `${seed}|${row.id}|b`));
          // he speaks first: the ball does not move until he has called the attack
          await wait(4000);
          if (stop) return;
          // the ball is away: the whole block leaves the screen
          setFigure(false);
          setLine("");
          setMoment(true);
          sfx("kick");
          await shootNow(row, shot, true, () => {
            mark(setLanded, row.id);
            if (row.kind !== "goal") return;
            if (row.team === "home") h += 1;
            else a += 1;
            setScore({ h, a });
          });
          if (stop) return;
          // the goal has done its job: it leaves the screen and the row becomes a card
          mark(setSettled, row.id);
          setLiveRow(null);
          sfx(row.kind === "void" ? "groan" : "goal");
          setBanner(row.kind === "void" ? { kind: "info", text: "GOAL RULED OUT" } : null);
          setFigure(true);
          setLine(
            row.kind === "void"
              ? `الفار بيلغي الهدف! مفيش جون لـ${teamAr(row.team)}.`
              : row.pen
                ? voice.penGoal(teamAr(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, `${seed}|${row.id}|g`, { player: row.player })
                : voice.goal(teamAr(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, row.minute, `${seed}|${row.id}|g`, { player: row.player, assist: row.assist })
          );
          await wait(1900);
          if (stop) return;
          setBanner(null);
          setMoment(false);
          await wait(900);
          if (stop) return;
          setFigure(false);
          setLine("");
          await wait(420);
        } else {
          setFigure(true);
          setLost(false);
          setLiveRow(row);
          setLine(voice.build(teamAr(row.team), row.minute, `${seed}|${row.id}|b`));
          // he speaks first: the ball does not move until he has called the attack
          await wait(4000);
          if (stop) return;
          // the ball is away: the whole block leaves the screen
          setFigure(false);
          setLine("");
          sfx("kick");
          // a miss travels exactly like a goal, at the same pace
          await shootNow(row, shot, true);
          if (stop) return;
          // only now, with the ball gone, does the goal light turn red and the voice drop
          setLost(true);
          mark(setLanded, row.id);
          mark(setSettled, row.id);
          sfx("chance");
          setTimeout(() => sfx("groan"), 320);
          setBanner({ kind: "miss", text: row.kind === "save" ? "SAVED" : "CHANCE WASTED" });
          setFigure(true);
          setLine(row.pen ? voice.penMiss(teamAr(row.team), row.kind === "save", `${seed}|${row.id}`) : voice.miss(teamAr(row.team), row.kind === "save", `${seed}|${row.id}`));
          await wait(1400);
          if (stop) return;
          setBanner(null);
          setFigure(false);
          setLine("");
          setLiveRow(null);
        }
        await wait(240);
      }

      // a tie settled on penalties: the kicks are played one at a time, in the same
      // shot the rest of the match uses, with his goal and his ball
      if (penalties && finalScore.current.h === finalScore.current.a) {
        const kicks = buildKicks({ homeClub, awayClub, seed, penalties, myClub });
        let ph = 0;
        let pa = 0;
        for (let k = 0; k < kicks.length; k++) {
          if (stop) return;
          const kick = kicks[k];
          const round = Math.floor(k / 2) + 1;
          const row: Row = { id: `pk${k}`, minute: 120, kind: kick.scored ? "goal" : "miss", team: kick.team, player: kick.taker };
          setPens({ h: ph, a: pa, round });
          setFigure(true);
          setLine(`${bidi(kick.taker)} … ${voice.build(teamName(kick.team), 120, `${seed}|pk${k}`)}`);
          await wait(1200);
          if (stop) return;
          setLost(false);
          setLiveRow(row);
          setLine("");
          await shootNow(row, shotFor(row, k), false, () => {
            if (!kick.scored) return;
            if (kick.team === "home") ph += 1;
            else pa += 1;
            setPens({ h: ph, a: pa, round });
          });
          if (stop) return;
          if (!kick.scored) setLost(true);
          setBanner({ kind: kick.scored ? "goal" : "miss", text: kick.scored ? "GOAL" : kick.save ? "SAVED" : "WIDE" });
          setLine(
            kick.scored
              ? voice.penGoal(teamAr(kick.team), ph, pa, kick.team === "home" ? myIsHome : !myIsHome, `${seed}|pk${k}`, { player: kick.taker })
              : voice.penMiss(teamAr(kick.team), kick.save, `${seed}|pk${k}`)
          );
          sfx(kick.scored ? "goal" : "chance");
          await wait(1300);
          if (stop) return;
          setBanner(null);
          setFigure(false);
          setLiveRow(null);
          await wait(200);
        }
      }
      if (!stop) setOver(true);
    };

    void run();

    return () => {
      stop = true;
      stopCrowd();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length]);

  const goals = shown.filter((r) => r.kind === "goal");
  const homeGoals = goals.filter((r) => r.team === "home").length;
  const awayGoals = goals.filter((r) => r.team === "away").length;

  /* the result, as the screen states it when the whistle goes */
  const mine = myIsHome ? score.h : score.a;
  const theirs = myIsHome ? score.a : score.h;
  const minePens = penalties ? (myIsHome ? penalties[0] : penalties[1]) : 0;
  const theirPens = penalties ? (myIsHome ? penalties[1] : penalties[0]) : 0;
  const onPens = !!penalties && score.h === score.a;
  const outcome: "win" | "lose" | "draw" = !myInvolved ? "draw" : onPens ? (minePens > theirPens ? "win" : "lose") : mine > theirs ? "win" : mine < theirs ? "lose" : "draw";
  const verdict = onPens
    ? `${minePens > theirPens ? "Won" : "Lost"} ${minePens}-${theirPens} on penalties`
    : outcome === "win" ? `Won ${mine}-${theirs}` : outcome === "lose" ? `Lost ${mine}-${theirs}` : `Drew ${mine}-${theirs}`;

  /** the whistle, now: the walk stops and the result is on screen in the same frame */
  const finishNow = () => {
    cancelRef.current?.();
    const all = rowsRef.current;
    setShown(all);
    setSettled(new Set(all.map((r) => r.id)));
    setLanded(new Set(all.map((r) => r.id)));
    setMinute(90);
    setScore({ h: finalScore.current.h, a: finalScore.current.a });
    setFigure(false);
    setLine("");
    setBanner(null);
    setMoment(false);
    setDone(true);
    setOver(true);
  };

  const register = (id: string, key: keyof Stage) => (el: HTMLElement | null) => {
    const cur = stages.current.get(id);
    if (!el) {
      if (cur) stages.current.delete(id);
      return;
    }
    const next = { ...(cur ?? ({} as Stage)), [key]: el } as Stage;
    stages.current.set(id, next);
  };

  /** his card, on his own club's side: the face in it and the goal inside it */
  const card = (row: Row, side: Side) => {
    if (row.team !== side) return <div className="osm-slot" />;
    const p = playerOf(side, row.player);
    const photo = p ? photoOf(p) : null;
    const club = clubBlockColor(side === "home" ? homeClub : awayClub);
    const outcome =
      row.kind === "goal" ? (row.pen ? "Goal from the spot" : "Goal") :
      row.kind === "void" ? "Goal ruled out" :
      row.kind === "miss" ? (row.pen ? "Penalty missed" : "Chance wasted") :
      row.kind === "save" ? "Save" :
      null;
    return (
      <div
        className={`osm-card is-${side}${outcome ? ` has-${row.kind}` : ""}`}
        style={{ ["--club" as string]: club, ["--club-soft" as string]: shade(club, 0.82), ["--club-dark" as string]: shade(club, 0.34) }}
      >
        <span className="osm-badge" aria-hidden="true">
          {(side === "home" ? home : away)?.logo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={(side === "home" ? home : away)!.logo} alt="" />
          ) : null}
        </span>
        <span className="osm-face">
          {photo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={photo} alt="" />
          ) : (
            <span className="osm-sil" aria-hidden="true" />
          )}
        </span>
        <span className="osm-who">
          <b>{bidi(row.player ?? teamName(side))}</b>
          <span className="osm-pos">
            {p ? `${POSITION_AR[p.position]}${p.number ? ` · ${p.number}` : ""}` : ""}
          </span>
          {outcome && <span className="osm-flag">{outcome}</span>}
          {row.kind === "goal" && row.assist && <span className="osm-assist">Assist {bidi(row.assist)}</span>}
        </span>
        {p && (
          <span className="osm-rate">
            <b>{p.rating}</b>
            <i>Rating</i>
          </span>
        )}
      </div>
    );
  };

  return (
    <div className={`osm${moment ? " is-moment" : ""}${figure ? " is-figure" : ""}${liveRow ? " is-live" : ""}`} role="dialog" aria-modal="true" aria-label="مباراة">
      <div className="osm-night" aria-hidden="true" />

      <header className="osm-top">
        <button type="button" className="osm-x" onClick={onClose} aria-label="Back">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button type="button" className="osm-statsbtn" onClick={() => setStats(true)}>STATISTICS</button>
        <span className="osm-comp">{label ?? "MATCH"}</span>
        <span className={`osm-state${done ? " is-ft" : ""}`}>{done ? "FULL TIME" : "LIVE"}</span>
      </header>

      <div className="osm-score">
        <div className="osm-side">
          <span className="osm-crest">{home ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={home.logo} alt="" /> : <b>{homeName.slice(0, 2)}</b>}</span>
          <strong>{home?.name ?? homeClub}</strong>
          <small>{managers?.home ?? "MANAGER"}</small>
        </div>
        <div className="osm-mid">
          <div className="osm-nums" key={`${score.h}-${score.a}`}>
            <b>{score.h}</b>
            <i aria-hidden="true">-</i>
            <b>{score.a}</b>
          </div>
          <div className="osm-clock">
            <span>{done ? "FT" : `${Math.floor(minute)}'`}</span>
            <i aria-hidden="true"><b style={{ width: `${Math.min(100, (minute / 90) * 100)}%` }} /></i>
          </div>
          {pens && (
            <div className="osm-pk">
              <span>PENS</span>
              <b>{pens.h}</b>
              <i aria-hidden="true">-</i>
              <b>{pens.a}</b>
              <small>ROUND {pens.round}</small>
            </div>
          )}
        </div>
        <div className="osm-side is-away">
          <span className="osm-crest">{away ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={away.logo} alt="" /> : <b>{awayName.slice(0, 2)}</b>}</span>
          <strong>{away?.name ?? awayClub}</strong>
          <small>{managers?.away ?? "MANAGER"}</small>
        </div>
      </div>

      {!done && !over && (
        <button type="button" className="osm-skip" onClick={() => finishNow()}>
          <span aria-hidden="true" className="osm-skip-sheen" />
          SKIP TO FULL TIME
        </button>
      )}

      {/* the commentator: in the corner, and his line comes out of his mouth */}
      {/* the whole block exists only while there is something to say: no line, no photo, no name */}
      {figure && line !== "" && (
        <div className="osm-figure is-talking">
          <div className="osm-bubble is-on">
            <b>{commentator.english}</b>
            <p>{bidi(line)}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={commentator.photo} alt="" />
        </div>
      )}

      {liveRow && (
        <div className={`osm-live is-${liveRow.team} is-${liveRow.kind}${lost ? " is-lost" : ""}`}>
          <div className="osm-strip">
            <div className={`osm-goalbox is-${liveRow.team}`} ref={register(liveRow.id, "stage") as (el: HTMLDivElement | null) => void}>
              <span className="osm-netwrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="osm-net" ref={register(liveRow.id, "net") as (el: HTMLImageElement | null) => void} src="/match/goal-hero.png" alt="" aria-hidden="true" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="osm-net is-hit" ref={register(liveRow.id, "hit") as (el: HTMLImageElement | null) => void} src="/match/goal-hero.png" alt="" aria-hidden="true" />
              </span>
              <span className="osm-spark" ref={register(liveRow.id, "spark") as (el: HTMLSpanElement | null) => void} aria-hidden="true" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="osm-ball" ref={register(liveRow.id, "ball") as (el: HTMLImageElement | null) => void} src="/match/ball-efa.png" alt="" aria-hidden="true" />
            </div>
          </div>
        </div>
      )}

      <div className="osm-feed" ref={listRef}>
        {shown.length < 3 && !done && (
          <div className="osm-wait">
            <i aria-hidden="true" />
            <span>Match in progress</span>
            <i aria-hidden="true" />
          </div>
        )}

        <ul>
          {shown.map((row) => {
            const centre = row.kind === "kick" || row.kind === "half" || row.kind === "end" || row.kind === "note";
            const shotRow = SHOT_KINDS.has(row.kind);
            if (centre) {
              return (
                <li key={row.id} className={`osm-row is-${row.kind}`}>
                  <div className="osm-wide">
                    <span className="osm-bub">{row.minute === 0 ? "0'" : `${row.minute}'`}</span>
                    <span className="osm-tag">{titleFor(row)}</span>
                  </div>
                </li>
              );
            }
            if (shotRow && !settled.has(row.id)) {
              return (
                <li key={row.id} className="osm-row is-pending">
                  <span className={`osm-bub is-${row.kind}`}>{row.minute}'</span>
                </li>
              );
            }
            return (
              <li key={row.id} className={`osm-row is-${row.kind}`}>
                {card(row, "home")}
                <span className={`osm-bub is-${row.kind}`}>{row.minute}'</span>
                {card(row, "away")}
                {row.kind === "card" && (
                  <div className={`osm-ribbon is-${row.kind}`}>
                    <span>{titleFor(row)}</span>
                  </div>
                )}

              </li>
            );
          })}
        </ul>
      </div>

      {banner && <div className={`osm-banner is-${banner.kind}`} key={banner.text + shown.length}>{banner.text}</div>}

      {stats && (
        <div className="osm-statshost">
        <MatchStats
          homeClub={homeClub}
          awayClub={awayClub}
          homeScore={score.h}
          awayScore={score.a}
          events={events}
          onClose={() => setStats(false)}
        />
        </div>
      )}

      {ht && halftime && (
        <HalftimePanel
          score={`${homeName} ${score.h}-${score.a} ${awayName}`}
          onApply={(c) => htPick.current?.(c)}
          onSkip={() => htPick.current?.(null)}
        />
      )}

      {over && (
        <div className="osm-end">
          <div className="osm-endcard">
            <span className="osm-endtag">FULL TIME</span>
            <strong className={`osm-verdict is-${outcome}`}>{bidi(verdict)}</strong>
            {others && others.length > 0 && (
              <div className="osm-others">
                <span className="osm-others-t">{othersTitle ?? "OTHER RESULTS"}</span>
                <ul>
                  {others.slice(0, 9).map((o) => (
                    <li key={o.id}>
                      <span>{bidi(clubName(o.home_club))}</span>
                      <b>{o.home_score ?? "-"} - {o.away_score ?? "-"}</b>
                      <span>{bidi(clubName(o.away_club))}</span>
                      {o.pens && <i>{bidi(o.pens)}</i>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {goals.length > 0 && (
              <div className="osm-scorers">
                <span className="osm-others-t">Goals</span>
                <ul>
                  {goals.map((g) => (
                    <li key={g.id}>
                      <b>{g.minute}'</b>
                      <span>{bidi(g.player ?? clubName(g.team === "home" ? homeClub : awayClub))}</span>
                      <i>{bidi(g.team === "home" ? homeName : awayName)}</i>
                    </li>
                  ))}
                </ul>
              </div>
            )}

          </div>

          {/* after the whistle the buttons sit where SKIP TO FULL TIME sits, in the same glass */}
          <div className="osm-endbar">
            <button type="button" className="osm-skip" onClick={() => setStats(true)}>STATISTICS</button>
            <button type="button" className="osm-skip" onClick={onClose}>{closeLabel ?? "Back"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** the events as the timeline rows the screen walks through */
function buildRows(events: MatchEvent[]): Row[] {
  const list: Row[] = [{ id: "kick", minute: 0, kind: "kick", team: "home" }];
  const sorted = [...events].sort((a, b) => a.minute - b.minute);
  sorted.forEach((e, n) => {
    const team: Side = e.team ?? "home";
    const id = `${n}-${e.minute}`;
    if (e.type === "goal") list.push({ id, minute: e.minute, kind: "goal", team, player: e.player, assist: e.assist, pen: e.pen });
    else if (e.type === "disallowed") list.push({ id, minute: e.minute, kind: "void", team, player: e.player, pen: e.pen });
    else if (e.type === "chance") list.push({ id, minute: e.minute, kind: "miss", team, player: e.player, pen: e.pen });
    else if (e.type === "pen_miss") list.push({ id, minute: e.minute, kind: "miss", team, player: e.player, pen: true });
    else if (e.type === "save") list.push({ id, minute: e.minute, kind: "save", team, player: e.player });
    else if (e.type === "foul" && e.card) list.push({ id, minute: e.minute, kind: "card", team, player: e.out ?? e.player, card: e.card });
    else if (e.type === "sub") list.push({ id, minute: e.minute, kind: "sub", team, player: e.out });
    else if (e.type === "possession" || e.type === "pass" || e.type === "corner" || e.type === "offside" || e.type === "injury" || (e.type === "foul" && !e.card))
      list.push({ id, minute: e.minute, kind: "note", team, text: e.text });
  });
  list.push({ id: "half", minute: 45, kind: "half", team: "home" });
  list.push({ id: "end", minute: 90, kind: "end", team: "home" });
  return list.sort((a, b) => a.minute - b.minute || (a.kind === "kick" ? -1 : 0));
}

/** a club's Arabic name, for the other results */
function clubName(id: string) {
  return clubs.find((c) => c.id === id)?.name ?? id;
}

/** the score as it stood when this goal went in, so a ribbon carries its own number */
function homeGoalsAt(list: Row[], row: Row, side: Side) {
  const upTo = list.slice(0, list.findIndex((r) => r.id === row.id) + 1);
  return upTo.filter((r) => r.kind === "goal" && r.team === side).length;
}

function titleFor(row: Row) {
  switch (row.kind) {
    case "kick":
      return "Kick-off";
    case "goal":
      return row.pen ? "Goal from the spot" : "Goal";
    case "void":
      return "Goal ruled out";
    case "miss":
      return row.pen ? "Penalty missed" : "Chance wasted";
    case "save":
      return "Save";
    case "card":
      return row.card === "red" ? "Red card" : "Yellow card";
    case "note":
      return row.text ?? "";
    case "half":
      return "Half time";
    case "end":
      return "Full time";
    case "sub":
      return "Substitution";
    default:
      return "";
  }
}
