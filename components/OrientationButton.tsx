"use client";

import { useEffect, useState } from "react";
import { readViewMode, shownOrientation, writeViewMode } from "./viewMode";

/** A phone drawn on its side: the glyph for the orientation the button switches to. */
function TurnIcon({ to }: { to: "landscape" | "portrait" }) {
  const landscape = to === "landscape";
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x={landscape ? 2 : 7}
        y={landscape ? 7 : 2}
        width={landscape ? 20 : 10}
        height={landscape ? 10 : 20}
        rx="2.4"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M12 20.5a8.5 8.5 0 0 0 8.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

type Props = {
  /** just the glyph, for a game header that has no room for a word */
  compact?: boolean;
};

/**
 * The orientation control: it switches the whole stage to the other shape, and it says
 * which shape the game is showing right now.
 *
 * It exists for the phone that will not turn: with rotation lock on, turning the device
 * changes nothing, so the stage has to turn itself. Inside the stage the button asks the
 * frame to re-lay itself out, which resizes the same page, so a match keeps running.
 * Choosing the shape the phone already has hands control back to the phone.
 */
export default function OrientationButton({ compact = false }: Props) {
  const [now, setNow] = useState<"landscape" | "portrait">("landscape");
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const sync = () => {
      setNow(shownOrientation());
      setLocked(readViewMode() !== "auto");
    };
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  const target = now === "landscape" ? "portrait" : "landscape";

  const swap = () => {
    // the phone's own shape, not the stage's: the stage may already be turned
    const phone = window.self !== window.top ? window.parent : window;
    const phoneUpright = phone.innerHeight > phone.innerWidth;
    const sameAsPhone = (target === "portrait") === phoneUpright;
    writeViewMode(sameAsPhone ? "auto" : target);
    setLocked(!sameAsPhone);
    setNow(target);
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "gsm-view" }, window.location.origin);
      return;
    }
    window.location.reload();
  };

  const name = target === "landscape" ? "Landscape" : "Portrait";

  return (
    <button
      type="button"
      onClick={swap}
      aria-label={`Switch the game to ${name}`}
      aria-pressed={locked}
      title={`The game is ${now}${locked ? ", held there" : ", following the phone"}. Switch to ${name}.`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? 0 : 8,
        width: compact ? 40 : undefined,
        height: compact ? 40 : undefined,
        minHeight: compact ? undefined : 40,
        padding: compact ? 0 : "0 14px",
        borderRadius: 999,
        border: `1px solid rgba(201, 161, 92, ${locked ? ".62" : ".34"})`,
        background: locked ? "rgba(201, 161, 92, .16)" : "rgba(12, 18, 24, .72)",
        color: "inherit",
        font: "inherit",
        fontWeight: 700,
        fontSize: 14,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      <TurnIcon to={target} />
      {compact ? null : <span>{name}</span>}
    </button>
  );
}
