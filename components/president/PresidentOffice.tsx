"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MOOD_LABEL, SPEECH_CPS, charsAt, dialogue, presidentMood, presidentName, speechSeconds, visemeTrack, type Mood, type Node, type PresidentCtx } from "@/lib/football/president";
import type { OfficeScene, Quality } from "./scene";
import PhotoDecor from "./PhotoDecor";
import "./president.css";

type Props = { ctx: PresidentCtx; clubId: string; clubColor?: string };

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function pickQuality(): Quality {
  try {
    const q = new URLSearchParams(location.search).get("q") ?? localStorage.getItem("gsm.pres.q");
    if (q === "low" || q === "medium" || q === "high") return q;
  } catch {}
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || window.innerWidth < 700;
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 4;
  if (mem <= 2 || cores <= 4) return "low";
  if (mobile) return "medium";
  return "high";
}

const MOOD_ICON: Record<Mood, string> = { HAPPY: "😄", ANGRY: "😠", NEUTRAL: "🙂", DISAPPOINTED: "😞", SERIOUS: "🧐", SURPRISED: "😮" };

export default function PresidentOffice({ ctx, clubId, clubColor = "#7c3aed" }: Props) {
  const name = useMemo(() => presidentName(clubId), [clubId]);
  const startMood = useMemo(() => presidentMood(ctx.report), [ctx.report]);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<OfficeScene | null>(null);

  const [mode, setMode] = useState<"loading" | "3d" | "photo" | "flat">("loading");
  const [quality, setQuality] = useState<Quality>("medium");
  const [model, setModel] = useState("");
  const [mood, setMood] = useState<Mood>(startMood);
  const [node, setNode] = useState<Node | null>(null);
  const [lineIx, setLineIx] = useState(0);
  const [shown, setShown] = useState(0);
  const [done, setDone] = useState(false);
  const [started, setStarted] = useState(false);
  const clock = useRef(0);
  const reduce = useRef(false);

  // the 3D office is loaded only when this block is near the screen
  useEffect(() => {
    reduce.current = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const q = pickQuality();
    setQuality(q);
    let dead = false;
    let io: IntersectionObserver | null = null;
    let vis: (() => void) | null = null;

    const boot = async () => {
      try {
        // a real 3D avatar is used only when its file exists; otherwise the photo president sits there
        let has3d = false;
        if (webglOk()) {
          try { has3d = (await fetch("/models/president.glb", { method: "HEAD" })).ok; } catch {}
        }
        if (dead) return;
        if (!has3d) {
          const { createPhotoScene } = await import("./photoScene");
          if (dead || !wrap.current) return;
          const s = createPhotoScene(wrap.current, { quality: q, mood: startMood });
          scene.current = s;
          setModel("photo");
          setMode("photo");
          const io2 = new IntersectionObserver(([e]) => s.setPaused(!e.isIntersecting || document.hidden), { threshold: 0.05 });
          io2.observe(wrap.current);
          io = io2;
          vis = () => s.setPaused(document.hidden);
          document.addEventListener("visibilitychange", vis);
          return;
        }
        const { createOfficeScene } = await import("./scene");
        if (dead || !canvas.current) return;
        const s = await createOfficeScene(canvas.current, {
          quality: q,
          clubName: ctx.clubName,
          clubColor,
          trophies: ctx.trophies,
          mood: startMood,
          glbUrl: "/models/president.glb",
          onModel: (k, info) => setModel(k === "glb" ? `GLB · ${info ?? ""}` : "built-in"),
        });
        if (dead) { s.dispose(); return; }
        scene.current = s;
        setMode("3d");
        vis = () => s.setPaused(document.hidden);
        document.addEventListener("visibilitychange", vis);
        io = new IntersectionObserver(([e]) => s.setPaused(!e.isIntersecting || document.hidden), { threshold: 0.05 });
        if (wrap.current) io.observe(wrap.current);
      } catch {
        if (!dead) setMode("flat");
      }
    };

    const el = wrap.current;
    const lazy = new IntersectionObserver(([e]) => { if (e.isIntersecting) { lazy.disconnect(); void boot(); } }, { rootMargin: "200px" });
    if (el) lazy.observe(el); else void boot();

    const onResize = () => scene.current?.resize();
    window.addEventListener("resize", onResize);
    return () => {
      dead = true;
      lazy.disconnect();
      io?.disconnect();
      if (vis) document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("resize", onResize);
      scene.current?.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubId, clubColor]);

  const open = useCallback((id: string) => {
    const n = dialogue(id, ctx);
    setNode(n); setLineIx(0); setShown(0); setDone(false); clock.current = 0;
  }, [ctx]);

  useEffect(() => {
    if (mode === "loading" || started) return;
    setStarted(true);
    open("start");
  }, [mode, started, open]);

  // play one line: face and voice from the scene, text from the same clock
  const line = node?.lines[lineIx];
  useEffect(() => {
    if (!line) return;
    setMood(line.mood);
    scene.current?.setMood(line.mood);
    const track = visemeTrack(line.text);
    scene.current?.speak(track);
    clock.current = 0;
    setShown(reduce.current ? line.text.length : 0);
    const total = speechSeconds(line.text);
    const t = window.setInterval(() => {
      clock.current += 0.05;
      const n = reduce.current ? line.text.length : charsAt(line.text, clock.current, SPEECH_CPS);
      setShown(n);
      if (clock.current >= total + 0.2) {
        window.clearInterval(t);
        scene.current?.stop();
        if (node && lineIx < node.lines.length - 1) window.setTimeout(() => setLineIx((i) => i + 1), 650);
        else setDone(true);
      }
    }, 50);
    return () => { window.clearInterval(t); scene.current?.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node, lineIx]);

  const skip = () => {
    if (!node || !line) return;
    scene.current?.stop();
    if (lineIx < node.lines.length - 1) setLineIx(lineIx + 1);
    else { setShown(line.text.length); setDone(true); }
  };

  const reply = (id: string) => open(id);
  const setQ = (q: Quality) => { try { localStorage.setItem("gsm.pres.q", q); } catch {} location.reload(); };

  return (
    <section className={`pr pr-${mood.toLowerCase()}`} aria-label="Club president">
      <div className="pr-stage" ref={wrap} data-mood={mood}>
        <PhotoDecor />
        <canvas ref={canvas} className="pr-canvas" aria-hidden="true" data-on={mode === "3d"} />
        {mode === "flat" && (
          <div className="pr-flat" aria-hidden="true">
            <div className="pr-face">{MOOD_ICON[mood]}</div>
            <p>Could not open the office</p>
          </div>
        )}
        <div className="pr-vig" aria-hidden="true" />
        <div className="pr-tag">
          <strong>{name}</strong>
          <small>President · {ctx.clubName}</small>
        </div>
        <span className="pr-mood" aria-live="polite"><i aria-hidden="true">{MOOD_ICON[mood]}</i>{MOOD_LABEL[mood]}</span>
      </div>

      <div className="pr-talk" role="group" aria-label={`Conversation with ${name}`}>
        <p className="pr-text" aria-live="polite" aria-atomic="false">
          {line ? <><span>{line.text.slice(0, shown)}</span><span className="pr-ghost">{line.text.slice(shown)}</span></> : "…"}
        </p>
        {node && !done && <button type="button" className="pr-skip" onClick={skip}>Skip</button>}
        {done && node && (
          <div className="pr-replies">
            {node.replies.map((r) => (
              <button key={r.id} type="button" onClick={() => reply(r.id)}>{r.label}</button>
            ))}
          </div>
        )}
      </div>

      <footer className="pr-meta">
        <span>Quality</span>
        {(["low", "medium", "high"] as Quality[]).map((q) => (
          <button key={q} type="button" aria-pressed={quality === q} onClick={() => setQ(q)}>{q}</button>
        ))}
        {model && <em>{model}</em>}
      </footer>
    </section>
  );
}
