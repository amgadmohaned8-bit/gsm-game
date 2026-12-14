"use client";

import { useEffect } from "react";

/**
 * A page error must never become a reload loop.
 *
 * With no boundary here, an uncaught error in a game screen unmounts the screen and the
 * router answers by reloading the document, so a page that throws on every load reloads
 * for ever and the player sees the browser's own "this page couldn't load". This catches
 * it once, says what went wrong, and offers the two ways out. It renders nothing at all
 * while nothing throws.
 */
export default function GameError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // the whole exception, stack included, for whoever is reading the console
    console.error("GSM screen error:", error);
  }, [error]);

  const detail = (error?.message ?? "").trim() || "The screen stopped before it could finish drawing.";
  const box = { padding: "10px 16px", borderRadius: 10, font: "800 13px system-ui, sans-serif", textDecoration: "none" } as const;

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#0d0c09", color: "#f2ede2" }}>
      <div style={{ width: "min(520px, 100%)", display: "grid", gap: 10, padding: "22px 24px", border: "1px solid rgba(217,180,91,.32)", borderRadius: 14, background: "linear-gradient(160deg, #1a1710, #0f0e0b)", boxShadow: "0 6px 0 #000" }}>
        <small style={{ color: "#d9b45b", fontSize: 11, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase" }}>This screen stopped</small>
        <strong style={{ fontSize: 19, fontWeight: 800 }}>The page hit an error while drawing.</strong>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "#b9b19a" }}>{detail}</p>
        {error?.digest ? <p style={{ margin: 0, fontSize: 12, color: "#8d8677" }}>Reference {error.digest}</p> : null}
        <div style={{ display: "flex", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
          <button type="button" onClick={() => reset()} style={{ ...box, border: "1px solid #d9b45b", background: "linear-gradient(180deg, #e8c97a, #d9b45b)", color: "#160922", cursor: "pointer" }}>
            Try again
          </button>
          <a href="/game/dashboard" style={{ ...box, border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.06)", color: "#f2ede2" }}>
            Back to the game
          </a>
        </div>
      </div>
    </main>
  );
}
