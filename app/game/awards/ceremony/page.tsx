"use client";

/**
 * The awards ceremony, as a film.
 *
 * The stage that used to run here is still in components/awards3d, but the screen he opens is the
 * broadcast cut: one frame, one play disc, nothing sitting on the film. The file is served from
 * /film with an immutable cache header and is not fetched until he presses play, so opening the
 * screen costs a poster, not twenty megabytes.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import "./film.css";

const SRC = "/film/gsm-awards-ceremony.mp4";
const POSTER = "/film/gsm-awards-ceremony.jpg";
const NAME = "The Ceremony";
const LENGTH = 54;

const clock = (s: number) => {
  const t = Math.max(0, Math.min(LENGTH, Math.floor(s)));
  return `0:${String(t).padStart(2, "0")}`;
};

export default function CeremonyFilmPage() {
  const video = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [started, setStarted] = useState(false);

  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      setStarted(true);
      void el.play();
    } else {
      el.pause();
    }
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onTime = () => setAt(el.currentTime);
    const onEnd = () => {
      setPlaying(false);
      setAt(0);
    };
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("ended", onEnd);
    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("ended", onEnd);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "Enter") {
        const el = video.current;
        if (!el) return;
        const tag = (e.target as HTMLElement | null)?.tagName ?? "";
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return (
    <main className="film-page">
      <div className="film-wrap">
        <header className="film-head">
          <Link className="film-back" href="/game/awards" aria-label="Back to the awards">
            ‹
          </Link>
          <p className="film-mark">GSM</p>
          <h1 className="film-title">AWARDS</h1>
        </header>

        <section className="film-frame" data-playing={playing ? "1" : "0"}>
          <video
            ref={video}
            className="film-video"
            src={started ? SRC : undefined}
            poster={POSTER}
            preload="none"
            playsInline
            onClick={toggle}
          />
          {!playing && (
            <button type="button" className="film-veil" onClick={toggle} aria-label="Play the ceremony">
              <span className="film-disc film-disc-lg" aria-hidden="true" />
            </button>
          )}
        </section>

        <div className="film-bar">
          <button
            type="button"
            className="film-disc film-disc-bar"
            data-playing={playing ? "1" : "0"}
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play the ceremony"}
          />
          <div className="film-meta">
            <strong>{NAME}</strong>
            <span>{playing ? `${clock(at)} / ${clock(LENGTH)}` : clock(LENGTH)}</span>
          </div>
        </div>
      </div>
    </main>
  );
}
