"use client";

/**
 * The OSM-style match screen: one score strip, a green pitch with a real goal in
 * front of the camera, a ball that is animated along a computed path, and a
 * vertical timeline of minute bubbles down the side.
 *
 * It is not a demo: it is fed the same SimulationResult the rest of the game
 * plays, so the score and the events are the engine's. The old match screen stays
 * exactly where it was, and this one is opened from it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MatchEvent } from "@/lib/football/matchSim";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { egyptNamesAr } from "@/lib/football/egyptAr";
import { commentatorFor, voiceOf } from "@/lib/football/commentators";
import { matchKits } from "@/lib/football/kits";
import { clubBlockColor } from "@/lib/football/crestColors";
import { sfx, startCrowd, stopCrowd } from "@/lib/sound";
import { GoalScene, type Shot } from "./osmgoal";
import "./osmmatch.css";

type Side = "home" | "away";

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
  return Math.abs(h % 1000) / 1000;
}

const arabicName = (id: string, fallback: string) => egyptNamesAr[id] ?? fallback;

export default function OsmMatch({ homeClub, awayClub, homeScore, awayScore, events, myClub, label, managers, onClose }: Props) {
  const home = useMemo(() => clubs.find((c) => c.id === homeClub), [homeClub]);
  const away = useMemo(() => clubs.find((c) => c.id === awayClub), [awayClub]);
  const homeName = arabicName(homeClub, home?.name ?? homeClub);
  const awayName = arabicName(awayClub, away?.name ?? awayClub);
  const kits = useMemo(() => matchKits(homeClub, awayClub), [homeClub, awayClub]);
  const seed = `${homeClub}-${awayClub}-${homeScore}-${awayScore}`;
  const commentator = useMemo(() => commentatorFor(homeClub, awayClub, seed), [homeClub, awayClub, seed]);
  const voice = useMemo(() => voiceOf(commentator.id), [commentator.id]);
  const myIsHome = myClub === homeClub;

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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<Row[]>([]);
  const [minute, setMinute] = useState(0);
  const [score, setScore] = useState({ h: 0, a: 0 });
  const [line, setLine] = useState("");
  const [banner, setBanner] = useState<{ kind: "goal" | "miss" | "info"; text: string } | null>(null);
  const [done, setDone] = useState(false);

  const teamName = useCallback((team: Side) => (team === "home" ? homeName : awayName), [homeName, awayName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = new GoalScene(canvas);
    const onResize = () => scene.resize();
    window.addEventListener("resize", onResize);
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let stop = false;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduced ? Math.min(260, ms / 4) : ms));

    let clock = 0;
    const clockTo = (target: number) =>
      new Promise<void>((resolve) => {
        const step = () => {
          if (stop) return resolve();
          clock = Math.min(target, clock + (reduced ? 4 : 0.7));
          setMinute(clock);
          if (clock >= target) {
            setTimeout(resolve, reduced ? 0 : 200);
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
      const side: Side = row.team;
      return {
        goal,
        side,
        aim: goal ? (r * 1.6 - 0.8) : (r > 0.5 ? 1 : -1) * (1.05 + r2 * 0.5),
        height: goal ? 0.15 + r2 * 0.7 : r2 > 0.45 ? 1.1 : 0.2 + r2 * 0.5,
        power: 0.8 + r * 0.5,
        miss: !goal && r2 > 0.45 ? "over" : "wide",
      };
    };

    const run = async () => {
      startCrowd();
      sfx("whistle");
      setLine(voice.kickoff(homeName, awayName, `${seed}|k`));
      await wait(1500);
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
          setBanner({ kind: "info", text: "نهاية الشوط الأول" });
          await wait(1500);
          if (stop) return;
          setBanner(null);
          setLine("بداية الشوط الثاني.. يلا بينا!");
          await wait(900);
          continue;
        }

        if (row.kind === "end") {
          sfx("whistleEnd");
          stopCrowd();
          const my: "win" | "lose" | "draw" | null = !myClub ? null : h === a ? "draw" : (h > a) === myIsHome ? "win" : "lose";
          setLine(voice.full(my, h, a, `${seed}|f`));
          setBanner({ kind: "info", text: "نهاية المباراة" });
          setDone(true);
          // the engine's own score is the truth: if an event was ever missing, the
          // final number still matches what the result says
          setScore({ h: homeScore, a: awayScore });
          await wait(2200);
          if (stop) return;
          setBanner(null);
          continue;
        }

        if (row.kind === "card") {
          sfx("foul");
          setTimeout(() => sfx("card"), 260);
          setBanner({ kind: "miss", text: row.card === "red" ? "بطاقة حمراء" : "بطاقة صفراء" });
          setLine(voice.foul(teamName(row.team), row.card, row.player, `${seed}|${row.id}`));
          await wait(1400);
          if (stop) return;
          setBanner(null);
          continue;
        }

        if (row.kind === "sub") {
          setLine(`تبديل في صفوف ${teamName(row.team)}${row.player ? `: ${row.player} خارج الملعب` : ""}.`);
          await wait(900);
          if (stop) return;
          continue;
        }

        // a shot: goal, or a ball that leaves the frame
        const shot = shotFor(row, i);
        setLine(voice.build(teamName(row.team), row.minute, `${seed}|${row.id}|b`));
        sfx("kick");
        await scene.shoot(shot);
        if (stop) return;

        if (row.kind === "goal" || row.kind === "void") {
          if (row.kind === "goal") {
            if (row.team === "home") h += 1;
            else a += 1;
            setScore({ h, a });
          }
          sfx(row.kind === "void" ? "groan" : "goal");
          setBanner({ kind: "goal", text: "جوووووول!" });
          setLine(
            row.kind === "void"
              ? `الفار بيلغي الهدف! مفيش جون لـ${teamName(row.team)}.`
              : row.pen
                ? voice.penGoal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, `${seed}|${row.id}|g`, { player: row.player })
                : voice.goal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, row.minute, `${seed}|${row.id}|g`, { player: row.player, assist: row.assist })
          );
          await wait(1600);
          if (stop) return;
          // the replay: the same shot, slower, then the new score settles
          setBanner({ kind: "info", text: "إعادة الهدف" });
          await scene.shoot(shot, true);
          if (stop) return;
          setBanner(null);
          await wait(1000);
        } else {
          sfx("chance");
          setTimeout(() => sfx("groan"), 340);
          setBanner({ kind: "miss", text: row.kind === "save" ? "تصدي الحارس" : "فرصة ضائعة" });
          setLine(row.pen ? voice.penMiss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`) : voice.miss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`));
          await wait(1500);
          if (stop) return;
          setBanner(null);
        }
      }
    };

    void run();

    return () => {
      stop = true;
      window.removeEventListener("resize", onResize);
      scene.dispose();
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

  return (
    <div className="osm" role="dialog" aria-modal="true" aria-label="مباراة">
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

      <div className="osm-stage">
        <div className="osm-turf" aria-hidden="true" />
        <canvas ref={canvasRef} className="osm-canvas" aria-hidden="true" />
        {banner && <div className={`osm-banner is-${banner.kind}`} key={banner.text + shown.length}>{banner.text}</div>}
        <div className="osm-line">
          <span className="osm-line-who">{commentator.name}</span>
          <p>{bidi(line)}</p>
        </div>
      </div>

      <div className="osm-feed" ref={listRef}>
        <div className="osm-feed-head">
          <span>أحداث المباراة</span>
          <span className="osm-feed-score">{homeGoals} - {awayGoals}</span>
        </div>
        <ul>
          {[...shown].reverse().map((row) => (
            <li key={row.id} className={`osm-row is-${row.kind} is-${row.team}`}>
              <span className="osm-min">{row.minute === 0 ? "0'" : `${row.minute}'`}</span>
              <span className={`osm-ico is-${row.kind}`} aria-hidden="true">{iconFor(row)}</span>
              <span className="osm-txt">
                <b>{titleFor(row, teamName)}</b>
                <small>{detailFor(row, teamName)}</small>
              </span>
              <span className="osm-kit" style={{ background: row.team === "home" ? clubBlockColor(homeClub) : clubBlockColor(awayClub) }} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function iconFor(row: Row) {
  switch (row.kind) {
    case "goal":
      return "⚽";
    case "void":
      return "✕";
    case "miss":
    case "save":
      return "➶";
    case "card":
      return "▮";
    case "half":
      return "⏸";
    case "end":
      return "⏹";
    case "sub":
      return "⇄";
    default:
      return "▶";
  }
}

function titleFor(row: Row, teamName: (t: Side) => string) {
  const t = teamName(row.team);
  switch (row.kind) {
    case "kick":
      return "بداية المباراة";
    case "goal":
      return row.pen ? `هدف من ضربة جزاء — ${t}` : `هدف — ${t}`;
    case "void":
      return `هدف ملغي — ${t}`;
    case "miss":
      return row.pen ? `ضربة جزاء ضائعة — ${t}` : `تسديدة خارج المرمى — ${t}`;
    case "save":
      return `تصدي الحارس — ${t}`;
    case "card":
      return `${row.card === "red" ? "بطاقة حمراء" : "بطاقة صفراء"} — ${t}`;
    case "half":
      return "نهاية الشوط الأول";
    case "end":
      return "نهاية المباراة";
    case "sub":
      return `تبديل — ${t}`;
    default:
      return t;
  }
}

function detailFor(row: Row, teamName: (t: Side) => string) {
  if (row.player && (row.kind === "goal" || row.kind === "void")) {
    return row.assist ? `${row.player} — صناعة ${row.assist}` : row.player;
  }
  if (row.player && (row.kind === "card" || row.kind === "sub")) return row.player;
  if (row.kind === "miss" || row.kind === "save") return row.player ?? "الكرة تخرج عن إطار المرمى";
  if (row.kind === "kick") return `${teamName("home")} ضد ${teamName("away")}`;
  return "";
}
