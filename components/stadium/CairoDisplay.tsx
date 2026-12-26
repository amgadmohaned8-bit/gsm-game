"use client";

/**
 * The Cairo stadium on the Stadium Display screen, in the test build.
 *
 * The bar is the real one: the same stands, the same Cloth and Cut-out choices,
 * the same five sizes. The only addition is the third choice, Sheets, which
 * paints the print seat by seat. There is no upload here yet: the screen shows
 * the artwork that ships with the test build so all three can be compared.
 */

import { useEffect, useRef, useState } from "react";
import type { mountCairoDisplay } from "./cairoDisplayScene";
import { SECTIONS, SECTION_NAMES, TIFO_SIZES, tifoSizeLabel, clampTifoSize, type StadiumSection, type StadiumTifos, type TifoStyle } from "@/lib/stadiumTifo";

type Scene = NonNullable<ReturnType<typeof mountCairoDisplay>>;

const ART = "/cairo-tifo.jpg";

export default function CairoDisplay() {
  const mount = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  /* the test build takes its opening state from the address, so each mode can be
     captured and compared without clicking through the bar */
  const initial = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
  const [section, setSection] = useState<StadiumSection>(
    (SECTIONS as readonly string[]).includes(initial?.get("stand") ?? "") ? (initial!.get("stand") as StadiumSection) : "goal_end"
  );
  const [style, setStyle] = useState<TifoStyle | "sheets">(
    ["cloth", "cutout", "sheets"].includes(initial?.get("style") ?? "") ? (initial!.get("style") as TifoStyle | "sheets") : "sheets"
  );
  const [size, setSize] = useState(Number(initial?.get("size") ?? 1) || 1);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    let active = true;
    void import("./cairoDisplayScene").then(({ mountCairoDisplay }) => {
      if (!active) return;
      const s = mountCairoDisplay(el, {
        ready: () => active && setReady(true),
        unavailable: () => active && setUnavailable(true),
      });
      scene.current = s;
    });
    return () => {
      active = false;
      scene.current?.destroy();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    const tifos: StadiumTifos = {
      [section]: {
        section,
        version: "test-1",
        imageUrl: (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tifo")) || ART,
        updatedAt: new Date().toISOString(),
        style: style === "sheets" ? "cloth" : style,
        size,
      },
    };
    scene.current?.update({ colors: ["#178958", "#ffffff"], tifos, focus: section, sheets: style === "sheets" });
  }, [section, style, size, ready]);

  return (
    <main className="stadium-display" data-stadium-render={ready ? "3d" : "still"}>
      <div className="stadium-display-still" aria-hidden="true" />
      <div ref={mount} className={`stadium-display-view${ready ? " is-rendered" : ""}`} role="region" aria-label="Cairo stadium camera" tabIndex={ready ? 0 : -1} />
      <div role="banner" className="stadium-display-header">
        <a className="stadium-display-back" href="/game/dashboard" aria-label="Back to club">←</a>
        <div className="stadium-display-heading"><span>Club stadium · test build</span><h1>Stadium Display</h1></div>
        <div className="stadium-display-club"><div><strong>Cairo International Stadium</strong><span>ZED FC · room career</span></div></div>
      </div>
      {ready && <button type="button" className="stadium-display-orbit">↔ <span>Drag to orbit</span></button>}
      <section className="stadium-display-bar" aria-label="Club tifos">
        {(unavailable || !ready) && (
          <div className="stadium-display-notice" aria-live="polite">
            <span>{unavailable ? "The interactive view is unavailable in this browser." : "Loading the stadium…"}</span>
          </div>
        )}
        <div className="stadium-display-meta">
          <strong>Club tifos</strong>
          <span>{style === "sheets" ? "Sheets · new" : style === "cloth" ? "Cloth" : "Cut-out"} · {tifoSizeLabel(size)} of the tier</span>
        </div>
        <div className="stadium-display-stands" role="group" aria-label="Club stands">
          {SECTIONS.map((stand) => (
            <button type="button" key={stand} aria-pressed={section === stand} data-filled="true" onClick={() => setSection(stand)}>
              <span className="stadium-display-thumb" />
              <span className="stadium-display-name">{SECTION_NAMES[stand]}</span>
            </button>
          ))}
        </div>
        <div className="stadium-display-style" role="group" aria-label="How the tifo is shown">
          <button type="button" aria-pressed={style === "cloth"} onClick={() => setStyle("cloth")}>Cloth</button>
          <button type="button" aria-pressed={style === "cutout"} onClick={() => setStyle("cutout")}>Cut-out</button>
          <button type="button" aria-pressed={style === "sheets"} onClick={() => setStyle("sheets")}>Sheets</button>
        </div>
        <div className="stadium-display-size" role="group" aria-label="How much of the tier the tifo covers">
          <span className="stadium-display-size-label">Size</span>
          {TIFO_SIZES.map((stop) => (
            <button
              type="button"
              key={stop}
              aria-pressed={Math.abs(clampTifoSize(style === "cutout" ? "cutout" : "cloth", size) - stop) < 1e-9}
              onClick={() => setSize(stop)}
            >
              {tifoSizeLabel(stop)}
            </button>
          ))}
        </div>
        <div className="stadium-display-actions">
          <button type="button" className="stadium-display-primary" disabled>Add tifo</button>
        </div>
      </section>
    </main>
  );
}
