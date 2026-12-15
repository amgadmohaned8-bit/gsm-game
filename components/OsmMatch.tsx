"use client";

/**
 * The OSM-style match screen.
 *
 * The timeline is the screen: a minute bubble down the middle, the man involved on
 * his own club's side with his photo and rating, a ribbon for a goal or a missed
 * chance, and the commentator along the bottom. The pitch is not a panel of its
 * own: it opens only for the moment of a shot, and then the goal fills it.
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
  return Math.abs(h % 1000) / 1000;
}

const arabicName = (id: string, fallback: string) => egyptNamesAr[id] ?? fallback;

export default function OsmMatch({ homeClub, awayClub, homeScore, awayScore, events, myClub, label, managers, onClose }: Props) {
  const home = useMemo(() => clubs.find((c) => c.id === homeClub), [homeClub]);
  const away = useMemo(() => clubs.find((c) => c.id === awayClub), [awayClub]);
  const homeName = arabicName(homeClub, home?.name ?? homeClub);
  const awayName = arabicName(awayClub, away?.name ?? awayClub);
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

  const frameRef = useRef<HTMLDivElement | null>(null);
  const netRef = useRef<HTMLImageElement | null>(null);
  const hitRef = useRef<HTMLImageElement | null>(null);
  const ballRef = useRef<HTMLImageElement | null>(null);
  const glowRef = useRef<HTMLSpanElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<Row[]>([]);
  const [minute, setMinute] = useState(0);
  const [score, setScore] = useState({ h: 0, a: 0 });
  const [line, setLine] = useState("");
  const [shotOpen, setShotOpen] = useState(false);
  const [banner, setBanner] = useState<{ kind: "goal" | "miss" | "info"; text: string } | null>(null);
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

    const openShot = () => setShotOpen(true);

    // The goal is a real photograph and the ball is a real ball sprite; code only
    // moves them. The ball comes at the camera from the pitch, into the net.
    const shootNow = (shot: Shot, slow = false, onLand?: () => void) =>
      new Promise<void>((resolve) => {
        const started = Date.now();
        const ready = () => {
          const frame = frameRef.current;
          const net = netRef.current;
          const ball = ballRef.current;
          const glow = glowRef.current;
          if (!frame || !net || !ball || !glow || frame.getBoundingClientRect().height < 40) {
            if (Date.now() - started > 1200) return resolve();
            requestAnimationFrame(ready);
            return;
          }
          const W = frame.clientWidth || 344;
          const H = frame.clientHeight || 300;
          const k = slow ? 1.7 : 1;
          const aim = Math.max(-1, Math.min(1, shot.aim));
          // his goal is a three-quarter view from behind-left, so the mouth opens to
          // the right: the ball comes in low from the pitch on the left of frame
          // 0.58 lands the ball past the near post and clearly inside the mouth
          const hitX = W * (0.58 + aim * 0.11);
          const hitY = H * (0.54 - Math.min(1, shot.height) * 0.16);
          const outX = W * (0.06 + aim * 0.16);
          const outY = shot.miss === "over" ? -H * 0.12 : H * (0.3 + Math.abs(aim) * 0.2);
          const startX = W * 0.1;
          const startY = H * 1.04;
          const at = (x: number, y: number, s: number) =>
            `translate(-50%, -50%) translate(${(x - W / 2).toFixed(1)}px, ${(y - H / 2).toFixed(1)}px) scale(${s})`;
          ball.getAnimations().forEach((a) => a.cancel());
          net.getAnimations().forEach((a) => a.cancel());
          glow.getAnimations().forEach((a) => a.cancel());
          glow.style.opacity = "0";
          const flight = ball.animate(
            shot.goal
              ? [
                  { transform: at(startX, startY, 0.34), opacity: 0 },
                  { transform: at(startX + (hitX - startX) * 0.5, startY - (startY - hitY) * 0.55, 0.6), opacity: 1, offset: 0.5 },
                  { transform: at(hitX, hitY, 0.94), opacity: 1, offset: 0.94 },
                  { transform: at(hitX, hitY + 4, 1), opacity: 1 },
                ]
              : [
                  { transform: at(startX, startY, 0.34), opacity: 0 },
                  { transform: at((startX + outX) / 2, startY - (startY - outY) * 0.55, 0.62), opacity: 1, offset: 0.55 },
                  { transform: at(outX, outY, 0.9), opacity: 0.85, offset: 0.94 },
                  { transform: at(outX, outY - 8, 0.88), opacity: 0 },
                ],
            { duration: 900 * k, easing: "cubic-bezier(.3,.62,.34,1)", fill: "forwards" },
          );
          flight.finished
            .then(() => {
              // the score changes when the ball is in the net, not before
              if (shot.goal) onLand?.();
              if (!shot.goal) return resolve();
              // the ball is in the net: the mesh takes it and springs back
              const px = ((hitX / W) * 100).toFixed(1);
              const py = ((hitY / H) * 100).toFixed(1);
              glow.style.left = `${px}%`;
              glow.style.top = `${py}%`;
              glow.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.22 }, { opacity: 0 }], {
                duration: 560 * k,
                easing: "ease-out",
              });
              // the mesh only moves where the ball went in: the same goal pixels,
              // clipped to a circle at the impact and pulled back with it
              const hit = hitRef.current;
              if (hit) {
                hit.style.clipPath = `circle(62px at ${px}% ${py}%)`;
                hit.style.transformOrigin = `${px}% ${py}%`;
                hit.animate(
                  [
                    { transform: "scale(1)", opacity: 1 },
                    { transform: "scale(1.075)", opacity: 1, offset: 0.26 },
                    { transform: "scale(0.99)", opacity: 1, offset: 0.6 },
                    { transform: "scale(1)", opacity: 1 },
                  ],
                  { duration: 700 * k, easing: "cubic-bezier(.3,.7,.45,1)" },
                );
              }
              net.animate(
                [
                  { transform: "translate(0px, 0px)" },
                  { transform: "translate(-2px, 3px)", offset: 0.3 },
                  { transform: "translate(1px, -1px)", offset: 0.64 },
                  { transform: "translate(0px, 0px)" },
                ],
                { duration: 620 * k, easing: "cubic-bezier(.32,.7,.42,1)" },
              );
              setTimeout(resolve, 540 * k);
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

        // a shot: the pitch opens for this moment only
        const shot = shotFor(row, i);
        setLine(voice.build(teamName(row.team), row.minute, `${seed}|${row.id}|b`));
        openShot();
        await wait(120);
        sfx("kick");
        await shootNow(shot, false, () => {
          if (row.kind !== "goal") return;
          if (row.team === "home") h += 1;
          else a += 1;
          setScore({ h, a });
        });
        if (stop) return;

        if (row.kind === "goal" || row.kind === "void") {
          sfx(row.kind === "void" ? "groan" : "goal");
          setBanner({ kind: "goal", text: row.kind === "void" ? "هدف ملغي" : "جوووووول!" });
          setLine(
            row.kind === "void"
              ? `الفار بيلغي الهدف! مفيش جون لـ${teamName(row.team)}.`
              : row.pen
                ? voice.penGoal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, `${seed}|${row.id}|g`, { player: row.player })
                : voice.goal(teamName(row.team), h, a, row.team === "home" ? myIsHome : !myIsHome, row.minute, `${seed}|${row.id}|g`, { player: row.player, assist: row.assist })
          );
          await wait(1500);
          if (stop) return;
          setBanner({ kind: "info", text: "إعادة الهدف" });
          await shootNow(shot, true);
          if (stop) return;
          setBanner(null);
          await wait(700);
        } else {
          sfx("chance");
          setTimeout(() => sfx("groan"), 320);
          setBanner({ kind: "miss", text: row.kind === "save" ? "تصدي الحارس" : "فرصة ضائعة" });
          setLine(row.pen ? voice.penMiss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`) : voice.miss(teamName(row.team), row.kind === "save", `${seed}|${row.id}`));
          await wait(1200);
          if (stop) return;
          setBanner(null);
        }
        // the shot is over: the pitch folds away and the timeline is the screen again
        setShotOpen(false);
        await wait(200);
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

      {shotOpen && (
        <div className="osm-shot" ref={frameRef}>
          <span className="osm-sky" aria-hidden="true" />
          <span className="osm-grass" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={netRef} className="osm-goal" src="/match/goal-hero.png" alt="" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={hitRef} className="osm-goal is-hit" src="/match/goal-hero.png" alt="" aria-hidden="true" />
          <span className="osm-glow" ref={glowRef} aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={ballRef} className="osm-ball" src="/match/ball-efa.png" alt="" aria-hidden="true" />
          {banner && <div className={`osm-banner is-${banner.kind}`} key={banner.text + shown.length}>{banner.text}</div>}
        </div>
      )}

      <div className="osm-feed" ref={listRef}>
        {shown.length < 3 && !done && (
          <div className="osm-wait">
            <i aria-hidden="true" />
            <span>المباراة شغالة</span>
            <i aria-hidden="true" />
          </div>
        )}
        <ul>
          {[...shown].reverse().map((row) => {
            const centre = row.kind === "kick" || row.kind === "half" || row.kind === "end";
            return (
              <li key={row.id} className={`osm-row is-${row.kind}`}>
                {centre ? (
                  <div className="osm-wide">
                    <span className="osm-bub">{row.minute === 0 ? "0'" : `${row.minute}'`}</span>
                    <span className="osm-tag">{titleFor(row)}</span>
                  </div>
                ) : (
                  <>
                    {card(row, "home")}
                    <span className={`osm-bub is-${row.kind}`}>{row.minute}'</span>
                    {card(row, "away")}
                  </>
                )}
                {!centre && (row.kind === "goal" || row.kind === "void" || row.kind === "miss" || row.kind === "save" || row.kind === "card") && (
                  <div className={`osm-ribbon is-${row.kind}`}>
                    <span>{titleFor(row)}</span>
                    {row.kind === "goal" && <i>{`${homeGoalsAt(shown, row, "home")} - ${homeGoalsAt(shown, row, "away")}`}</i>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <footer className="osm-com">
        <span className="osm-av">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={commentator.face} alt="" />
        </span>
        <span className="osm-say">
          <b>{commentator.name}</b>
          <p>{bidi(line)}</p>
        </span>
      </footer>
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
