"use client";

import { useEffect, useRef } from "react";
import { speechSeconds, visemeTrack, type Mood } from "@/lib/football/president";
import { createPhotoScene, type OfficeScene } from "./photoScene";
import PhotoDecor from "./PhotoDecor";
import "./president.css";

type Props = {
  mood: Mood;
  /** the line he is saying right now. Changing it makes his mouth move for as long as the line takes. */
  say?: string;
  sayKey?: number | string;
  onClick?: () => void;
  className?: string;
  label?: string;
};

/** The whole screen is the office. Tapping the president can open the conversation. */
export default function PresidentBackdrop({ mood, say, sayKey, onClick, className = "", label = "Talk to the president" }: Props) {
  const stage = useRef<HTMLButtonElement>(null);
  const scene = useRef<OfficeScene | null>(null);
  const first = useRef(mood);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const s = createPhotoScene(el, { quality: /Android|iPhone|Mobile/i.test(navigator.userAgent) ? "low" : "high", mood: first.current });
    scene.current = s;
    const io = new IntersectionObserver(([e]) => s.setPaused(!e.isIntersecting || document.hidden), { threshold: 0.01 });
    io.observe(el);
    const vis = () => s.setPaused(document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); s.dispose(); scene.current = null; };
  }, []);

  useEffect(() => { scene.current?.setMood(mood); }, [mood]);

  useEffect(() => {
    const s = scene.current;
    if (!s || !say) return;
    s.speak(visemeTrack(say));
    const t = window.setTimeout(() => s.stop(), (speechSeconds(say) + 0.3) * 1000);
    return () => { window.clearTimeout(t); s.stop(); };
  }, [say, sayKey]);

  return (
    <button type="button" ref={stage} className={`ph-stage ${className}`} data-mood={mood} onClick={onClick} aria-label={label}>
      <PhotoDecor />
    </button>
  );
}
