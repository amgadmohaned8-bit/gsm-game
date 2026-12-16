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
import { egyptNamesAr } from "@/lib/football/egyptAr";
import { commentatorFor, voiceOf } from "@/lib/football/commentators";
import { clubBlockColor } from "@/lib/football/crestColors";
import { photoOf } from "@/lib/football/playerPhotos";
import { squadOf, type Player } from "@/lib/football/squads";
import { sfx, startCrowd, stopCrowd } from "@/lib/sound";
import "./osmmatch.css";

type Side = "home" | "away";

type Shot = {
  goal: boolean;
  side: Side;
  aim: number;
  height: number;
  power: number;
  miss: "over" | "wide";
};

type Row = {
  id: string;
  minute: number;
  kind: "kick" | "goal" | "void" | "miss" | "save" | "card" | "half" | "end" | "sub";
  team: Side;
  player?: string;
  assist?: string;
  card?: "yellow" | "red";
  pen?: boolean;
};

type Props = {
  homeClub: string;
  awayClub: string;
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  myClub: string;
  label?: string;
  managers?: { home?: string; away?: string };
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

type Stage = { stage: HTMLDivElement; net: HTMLImageElement; hit: HTMLImageElement; ball: HTMLImageElement; spark: HTMLSpanElement };

export default function OsmMatch({ homeClub, awayClub, homeScore, awayScore, events, myClub, label, managers, onClose }: Props) {
  const home = clubs.find((c) => c.id === homeClub);
  const away = clubs.find((c) => c.id === awayClub);
  const homeName = egyptNamesAr[homeClub] ?? home?.name ?? homeClub;
  const awayName = egyptNamesAr[awayClub] ?? away?.name ?? awayClub;
  const seed = `${homeClub}-${awayClub}-${homeScore}-${awayScore}`;
  const commentator = useMemo(() => commentatorFor(homeClub, awayClub, seed), [homeClub, awayClub, seed]);
  const voice = useMemo(() => voiceOf(commentator.id), [commentator.id]);
  const myIsHome = myClub === homeClub;

  const squads = useMemo(() => ({ home: squadOf(homeClub) ?? [], away: squadOf(awayClub) ?? [] }), [homeClub, awayClub]);
  const playerOf = useCallback(
    (side: Side, name?: string): Player | undefined => (name ? squads[side].find((p) => p.name === name) : undefined),
    [squads]
  );

  const rows = useMemo<Row[]>(() => {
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
    });
    list.push({ id: "half", minute: 45, kind: "half", team: "home" });
    list.push({ id: "end", minute: 90, kind: "end", team: "home" });
    return list.sort((a, b) => a.minute - b.minute || (a.kind === "kick" ? -1 : 0));
  }, [events]);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const stages = useRef(new Map<string, Stage>());
  const listRef = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<Row[]>([]);
  const [minute, setMinute] = useState(0);
  const [score, setScore] = useState({ h: 0, a: 0 });
  const [line, setLine] = useState("");
  const [banner, setBanner] = useState<{ kind: "goal" | "miss" | "info"; text: string } | null>(null);
  const [moment, setMoment] = useState(false);
  const [figure, setFigure] = useState(false);
  const [landed, setLanded] = useState<Set<string>>(new Set());
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const mark = (set: typeof setLanded, id: string) => set((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const [done, setDone] = useState(false);

  const teamName = useCallback((team: Side) => (team === "home" ? homeName : awayName), [homeName, awayName]);

  useEffect(() => {
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let stop = false;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduced ? Math.min(240, ms / 4) : ms));

    let clock = 0;
    const clockTo = (target: number) =>
      new Promise<void>((resolve) => {
        const step = () => {
          if (stop) return resolve();
          clock = Math.min(target, clock + (reduced ? 4 : 0.7));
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
      const goal = row.kind === "goal";
      return {
        goal,
        side: row.team,
        aim: goal ? (r * 1.5 - 0.75) : (r > 0.5 ? 1 : -1) * (1.08 + r2 * 0.45),
        height: goal ? 0.18 + r2 * 0.62 : r2 > 0.45 ? 1.12 : 0.2 + r2 * 0.45,
        power: 0.85 + r * 0.4,
        miss: !goal && r2 > 0.45 ? "over" : "wide",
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
          const hitY = goalTop + (gr.height || H * 0.7) * (0.5 - Math.min(1, shot.height) * 0.2);
          const startX = home ? W * 1.06 : -W * 0.06;
          const startY = hitY + H * 0.1;
          const outX = home ? W * (0.98 + Math.abs(aim) * 0.1) : -W * (0.98 + Math.abs(aim) * 0.1);
          const outY = shot.miss === "over" ? -H * 0.25 : H * (0.34 + Math.abs(aim) * 0.24);
          const at = (x: number, y: number, sc: number) => `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc})`;

          s.ball.getAnimations().forEach((a) => a.cancel());
          s.net.getAnimations().forEach((a) => a.cancel());
          s.spark.getAnimations().forEach((a) => a.cancel());
          s.spark.style.opacity = "0";

          const dur = (slow ? 2600 : 1300) * (reduced ? 0.35 : 1);
          const midX = startX + (hitX - startX) * 0.52;
          const midY = startY - (startY - hitY) * 0.62;
          const flight = s.ball.animate(
            shot.goal
              ? [
                  { transform: at(startX, startY, 0.55), opacity: 0 },
                  { transform: at(startX + (hitX - startX) * 0.18, startY - (startY - hitY) * 0.12, 0.66), opacity: 1, offset: 0.16 },
                  { transform: at(midX, midY, 0.82), opacity: 1, offset: 0.52 },
                  { transform: at(hitX, hitY, 1), opacity: 1, offset: 0.96 },
                  { transform: at(hitX, hitY + 3, 1), opacity: 1 },
                ]
              : [
                  { transform: at(startX, startY, 0.55), opacity: 0 },
                  { transform: at(startX + (outX - startX) * 0.2, startY - (startY - outY) * 0.2, 0.66), opacity: 1, offset: 0.2 },
                  { transform: at((startX + outX) / 2, (startY + outY) / 2 - H * 0.12, 0.82), opacity: 1, offset: 0.6 },
                  { transform: at(outX, outY, 0.92), opacity: 0.9, offset: 0.95 },
                  { transform: at(outX, outY - 6, 0.9), opacity: 0 },
                ],
            { duration: dur, easing: "cubic-bezier(.36,.05,.28,1)", fill: "forwards" },
          );

          flight.finished
            .then(() => {
              // the score changes when the ball is in the net, not before
              if (shot.goal) onLand?.();
              if (!shot.goal) return resolve();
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

        if (row.kind === "half") {
          sfx("whistle");
          setLine(voice.half(h, a, `${seed}|h`));
          await wait(1100);
          if (stop) return;
          setLine("بداية الشوط الثاني.. يلا بينا!");
          await wait(700);
          continue;
        }

        if (row.kind === "end") {
          sfx("whistleEnd");
          stopCrowd();
          const my: "win" | "lose" | "draw" | null = !myClub ? null : h === a ? "draw" : (h > a) === myIsHome ? "win" : "lose";
          setLine(voice.full(my, h, a, `${seed}|f`));
          setDone(true);
          setScore({ h: homeScore, a: awayScore });
          await wait(1600);
          if (stop) return;
          continue;
        }

        if (row.kind === "card") {
          sfx("foul");
          setTimeout(() => sfx("card"), 240);
          setLine(voice.foul(teamName(row.team), row.card, row.player, `${seed}|${row.id}`));
          await wait(1100);
          if (stop) return;
          continue;
        }

        if (row.kind === "sub") {
          setLine(`تبديل في صفوف ${teamName(row.team)}${row.player ? `: ${row.player} خارج الملعب` : ""}.`);
          await wait(800);
          if (stop) return;
          continue;
        }

        const shot = shotFor(row, i);

        if (row.kind === "goal" || row.kind === "void") {
          // the match stops for a goal: the commentator calls the attack first,
          // then the scoring plays out slowly inside the timeline
          setMoment(true);
          setFigure(true);
          setLine(voice.build(teamName(row.team), row.minute, `${seed}|${row.id}|b`));
          await wait(1500);
          if (stop) return;
          sfx("kick");
          await shootNow(row, shot, true, () => {
            mark(setLanded, row.id);
            if (row.kind !== "goal") return;
            if (row.team === "home") h += 1;
            else a += 1;
            setScore({ h, a });
          });
          if (stop) return;
          // the goal has done its job: the row becomes a card and a recorded minute
          mark(setSettled, row.id);
          sfx(row.kind === "void" ? "groan" : "goal");
          setBanner({ kind: "goal", text: row.kind === "void" ? "هدف ملغي" : "جوووووول!" });
          setLine(
            row.kind === "void"
              ? `الفار بيلغي الهدف! مفيش جون لـ${teamName(row.team)}.`
              : row.pen
                ? voice.penGoal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, `${seed}|${row.id}|g`, { player: row.player })
                : voice.goal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, row.minute, `${seed}|${row.id}|g`, { player: row.player, assist: row.assist })
          );
          await wait(1900);
          if (stop) return;
          setBanner(null);
          setMoment(false);
          await wait(900);
          if (stop) return;
          setFigure(false);
          await wait(420);
        } else {
          setFigure(true);
          setLine(voice.build(teamName(row.team), row.minute, `${seed}|${row.id}|b`));
          await wait(700);
          if (stop) return;
          sfx("kick");
          await shootNow(row, shot, false);
          if (stop) return;
          mark(setLanded, row.id);
          mark(setSettled, row.id);
          sfx("chance");
          setTimeout(() => sfx("groan"), 320);
          setBanner({ kind: "miss", text: row.kind === "save" ? "تصدي الحارس" : "فرصة ضائعة" });
          setLine(row.pen ? voice.penMiss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`) : voice.miss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`));
          await wait(1400);
          if (stop) return;
          setBanner(null);
          setFigure(false);
        }
        await wait(240);
      }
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

  const register = (id: string, key: keyof Stage) => (el: HTMLElement | null) => {
    const cur = stages.current.get(id);
    if (!el) {
      if (cur) stages.current.delete(id);
      return;
    }
    const next = { ...(cur ?? ({} as Stage)), [key]: el } as Stage;
    stages.current.set(id, next);
  };

  /** the man's photo and rating, on his own club's side */
  const card = (row: Row, side: Side) => {
    if (row.team !== side) return <div className="osm-slot" />;
    const p = playerOf(side, row.player);
    const photo = p ? photoOf(p) : null;
    return (
      <div className={`osm-card is-${side}`}>
        <span className="osm-face" style={{ borderColor: clubBlockColor(side === "home" ? homeClub : awayClub) }}>
          {photo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={photo} alt="" />
          ) : (
            <b>{(row.player ?? teamName(side)).slice(0, 1)}</b>
          )}
        </span>
        <span className="osm-who">
          <b>{bidi(row.player ?? teamName(side))}</b>
          <small>{p ? `${p.position} · ${p.rating}` : teamName(side)}</small>
        </span>
      </div>
    );
  };

  return (
    <div className={`osm${moment ? " is-moment" : ""}${figure ? " is-figure" : ""}`} role="dialog" aria-modal="true" aria-label="مباراة">
      <div className="osm-night" aria-hidden="true" />

      <header className="osm-top">
        <button type="button" className="osm-x" onClick={onClose} aria-label="رجوع">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <span className="osm-comp">{label ?? "مباراة"}</span>
        <span className={`osm-state${done ? " is-ft" : ""}`}>{done ? "انتهت" : "مباشر"}</span>
      </header>

      <div className="osm-score">
        <div className="osm-side">
          <span className="osm-crest">{home ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={home.logo} alt="" /> : <b>{homeName.slice(0, 2)}</b>}</span>
          <strong>{bidi(homeName)}</strong>
          <small>{managers?.home ?? "المدرب"}</small>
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
        </div>
        <div className="osm-side is-away">
          <span className="osm-crest">{away ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={away.logo} alt="" /> : <b>{awayName.slice(0, 2)}</b>}</span>
          <strong>{bidi(awayName)}</strong>
          <small>{managers?.away ?? "المدرب"}</small>
        </div>
      </div>

      {/* the commentator: small, in the corner, and his line comes out of his mouth */}
      <div className={`osm-figure${figure ? " is-talking" : ""}`}>
        <div className={`osm-bubble${line ? " is-on" : ""}`}>
          <b>{commentator.name}</b>
          <p>{bidi(line)}</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={commentator.photo} alt="" />
      </div>

      <div className="osm-feed" ref={listRef}>
        {shown.length < 3 && !done && (
          <div className="osm-wait">
            <i aria-hidden="true" />
            <span>المباراة شغالة</span>
            <i aria-hidden="true" />
          </div>
        )}

        <ul>
          {shown.map((row) => {
            const centre = row.kind === "kick" || row.kind === "half" || row.kind === "end";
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
              const home = row.team === "home";
              return (
                <li key={row.id} className={`osm-row is-${row.kind} is-shot is-${row.team}`}>
                  <div className="osm-strip">
                    <div className={`osm-goalbox is-${row.team}`} ref={register(row.id, "stage") as (el: HTMLDivElement | null) => void}>
                      <span className="osm-netwrap">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img className="osm-net" ref={register(row.id, "net") as (el: HTMLImageElement | null) => void} src="/match/goal-hero.png" alt="" aria-hidden="true" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img className="osm-net is-hit" ref={register(row.id, "hit") as (el: HTMLImageElement | null) => void} src="/match/goal-hero.png" alt="" aria-hidden="true" />
                      </span>
                      <span className="osm-spark" ref={register(row.id, "spark") as (el: HTMLSpanElement | null) => void} aria-hidden="true" />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="osm-ball" ref={register(row.id, "ball") as (el: HTMLImageElement | null) => void} src="/match/ball-efa.png" alt="" aria-hidden="true" />
                    </div>
                    <span className={`osm-bub is-${row.kind}`}>{row.minute}'</span>
                    <span className={`osm-chip is-${row.team}`}>
                      {(() => {
                        const p = playerOf(row.team, row.player);
                        const photo = p ? photoOf(p) : null;
                        return (
                          <>
                            <span className="osm-face is-sm" style={{ borderColor: clubBlockColor(home ? homeClub : awayClub) }}>
                              {photo ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img src={photo} alt="" />
                              ) : (
                                <b>{(row.player ?? teamName(row.team)).slice(0, 1)}</b>
                              )}
                            </span>
                            <span className="osm-who">
                              <b>{bidi(row.player ?? teamName(row.team))}</b>
                              <small>{p ? `${p.position} · ${p.rating}` : teamName(row.team)}</small>
                            </span>
                          </>
                        );
                      })()}
                    </span>
                  </div>
                  {landed.has(row.id) && (
                    <div className={`osm-ribbon is-${row.kind}`}>
                      <span>{titleFor(row)}</span>
                      {row.kind === "goal" && <i>{`${homeGoalsAt(shown, row, "home")} - ${homeGoalsAt(shown, row, "away")}`}</i>}
                      {row.kind === "goal" && row.assist && <em>صناعة {bidi(row.assist)}</em>}
                    </div>
                  )}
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
                {shotRow && settled.has(row.id) && landed.has(row.id) && (
                  <div className={`osm-ribbon is-${row.kind}`}>
                    <span>{titleFor(row)}</span>
                    {row.kind === "goal" && <i>{`${homeGoalsAt(shown, row, "home")} - ${homeGoalsAt(shown, row, "away")}`}</i>}
                    {row.kind === "goal" && row.assist && <em>صناعة {bidi(row.assist)}</em>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {banner && <div className={`osm-banner is-${banner.kind}`} key={banner.text + shown.length}>{banner.text}</div>}
    </div>
  );
}

/** the score as it stood when this goal went in, so a ribbon carries its own number */
function homeGoalsAt(list: Row[], row: Row, side: Side) {
  const upTo = list.slice(0, list.findIndex((r) => r.id === row.id) + 1);
  return upTo.filter((r) => r.kind === "goal" && r.team === side).length;
}

function titleFor(row: Row) {
  switch (row.kind) {
    case "kick":
      return "بداية المباراة";
    case "goal":
      return row.pen ? "هدف من ضربة جزاء" : "هدف";
    case "void":
      return "هدف ملغي";
    case "miss":
      return row.pen ? "ضربة جزاء ضائعة" : "فرصة ضائعة";
    case "save":
      return "تصدي الحارس";
    case "card":
      return row.card === "red" ? "بطاقة حمراء" : "بطاقة صفراء";
    case "half":
      return "نهاية الشوط الأول";
    case "end":
      return "نهاية المباراة";
    case "sub":
      return "تبديل";
    default:
      return "";
  }
}
