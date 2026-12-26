"use client";

// Test route: the two paths the game runs outside the Stadium Display screen, exercised the way
// the game runs them. Nothing here is linked from the game.
//   1. the round capture: a hidden 480x320 host, update + grab, exactly as `captureOne` does it
//   2. the match entrance: the director's own frames, driven through `cinematicFrame`

import { useEffect, useRef, useState } from "react";
import { mountStadiumDisplay } from "@/components/stadium/cairoSceneAdapter";
import type { StadiumTifos } from "@/lib/stadiumTifo";
import "../game/stadium/stadium.css";

const HIDE_DEV = [
  "nextjs-portal{display:none !important}",
  ".cp{min-height:100vh;background:#0a1018;color:#e8eef7;font:14px/1.4 system-ui,sans-serif;padding:18px}",
  ".cp h1{font-size:18px;margin:0 0 4px}.cp p{margin:0 0 14px;color:#9fb0c6}",
  ".cp .row{display:flex;gap:12px;flex-wrap:wrap}.cp figure{margin:0}",
  ".cp img,.cp .frame{width:380px;height:260px;object-fit:cover;border:1px solid #22303f;border-radius:8px;background:#000}",
  ".cp figcaption{font-size:12px;color:#9fb0c6;margin-top:6px}",
].join("");

const TIFOS: StadiumTifos = {
  goal_end: {
    section: "goal_end",
    version: "test-1",
    imageUrl: "/cairo-tifo.jpg",
    updatedAt: new Date().toISOString(),
    style: "cutout",
  },
};

export default function DevCairoPaths() {
  const grabHost = useRef<HTMLDivElement>(null);
  const beat1 = useRef<HTMLDivElement>(null);
  const beat2 = useRef<HTMLDivElement>(null);
  const beat3 = useRef<HTMLDivElement>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [note, setNote] = useState("running");

  useEffect(() => {
    const cleanups: (() => void)[] = [];

    /* 1. the round capture path */
    (async () => {
      const host = grabHost.current;
      if (!host) return;
      const view = await new Promise<ReturnType<typeof mountStadiumDisplay> | null>((resolve) => {
        const timer = window.setTimeout(() => resolve(null), 20000);
        const scene = mountStadiumDisplay(host, {
          ready: () => { window.clearTimeout(timer); resolve(scene); },
          unavailable: () => { window.clearTimeout(timer); resolve(null); },
        });
      });
      if (!view) { setNote("capture mount failed"); return; }
      view.update({ colors: ["#178958", "#ffffff"], tifos: TIFOS, focus: "goal_end" });
      await new Promise((settle) => window.setTimeout(settle, 1400));
      const blob = await view.grab("goal_end");
      setShot(blob ? URL.createObjectURL(blob) : null);
      setNote(blob ? `capture ok · ${blob.type || "blob"} · ${Math.round(blob.size / 1024)} KB` : "capture returned no picture");
      view.destroy();
    })();

    /* 2. the entrance path: the game's director frames */
    const beats: [typeof beat1, number][] = [[beat1, 1200], [beat2, 5200], [beat3, 12000]];
    for (const [ref, ms] of beats) {
      const host = ref.current;
      if (!host) continue;
      const scene = mountStadiumDisplay(host, { ready: () => undefined, unavailable: () => undefined }, true);
      scene.update({ colors: ["#178958", "#ffffff"], tifos: TIFOS, focus: null });
      window.setTimeout(() => scene.cinematicFrame(ms), 900);
      cleanups.push(() => scene.destroy());
    }

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return (
    <main className="cp">
      <style>{HIDE_DEV}</style>
      <h1>Cairo stadium · capture and entrance paths</h1>
      <p>{note}</p>
      <div className="row">
        <figure>
          <div ref={grabHost} className="frame" style={{ position: "relative", overflow: "hidden" }} />
          <figcaption>round capture · 480×320 hidden host · update + grab</figcaption>
        </figure>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="capture result" src={shot ?? undefined} />
          <figcaption>the blob the round API would receive</figcaption>
        </figure>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <figure>
          <div ref={beat1} className="frame" style={{ position: "relative", overflow: "hidden" }} />
          <figcaption>entrance beat · cinematicFrame(1200)</figcaption>
        </figure>
        <figure>
          <div ref={beat2} className="frame" style={{ position: "relative", overflow: "hidden" }} />
          <figcaption>entrance beat · cinematicFrame(5200)</figcaption>
        </figure>
        <figure>
          <div ref={beat3} className="frame" style={{ position: "relative", overflow: "hidden" }} />
          <figcaption>entrance beat · cinematicFrame(12000)</figcaption>
        </figure>
      </div>
    </main>
  );
}
