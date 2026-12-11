"use client";

import { useEffect, useState } from "react";
import { shownOrientation, writeViewMode } from "./viewMode";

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

/**
 * The orientation control in the game header: it names the orientation the game
 * will switch to and switches the whole layout, not just this page.
 */
export default function OrientationButton() {
  const [to, setTo] = useState<"landscape" | "portrait">("portrait");

  useEffect(() => {
    setTo(shownOrientation() === "landscape" ? "portrait" : "landscape");
  }, []);

  const swap = () => {
    const target = shownOrientation() === "landscape" ? "portrait" : "landscape";
    writeViewMode(target);
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "gsm-view" }, window.location.origin);
      return;
    }
    window.location.reload();
  };

  return (
    <button
      type="button"
      onClick={swap}
      aria-label={`Switch the game to ${to}`}
      title={`Switch the game to ${to}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        minHeight: 40,
        padding: "0 14px",
        borderRadius: 999,
        border: "1px solid rgba(201, 161, 92, .34)",
        background: "rgba(12, 18, 24, .72)",
        color: "inherit",
        font: "inherit",
        fontWeight: 700,
        fontSize: 14,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      <TurnIcon to={to} />
      <span>{to === "landscape" ? "Landscape" : "Portrait"}</span>
    </button>
  );
}
