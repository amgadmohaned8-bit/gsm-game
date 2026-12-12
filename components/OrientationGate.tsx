"use client";

import { useEffect, useState } from "react";
import "./orientation.css";

function isPhone() {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.screen.width, window.screen.height) <= 600;
  return coarse && small;
}

/**
 * Phones play GSM sideways, so an upright phone gets a small "turn your phone"
 * card. It only ever asks: the game never locks the screen orientation, because
 * a lock stops the layout following the phone when the player turns it back.
 */
export default function OrientationGate() {
  const [phone, setPhone] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const p = isPhone();
    setPhone(p);
    if (!p) return;
    document.documentElement.dataset.device = "phone";
    try {
      if (sessionStorage.getItem("gsm-portrait-ok") === "1") setHidden(true);
    } catch {}
    const mq = window.matchMedia("(orientation: portrait)");
    const sync = () => setPortrait(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  function stay() {
    setHidden(true);
    try {
      sessionStorage.setItem("gsm-portrait-ok", "1");
    } catch {}
  }

  if (!phone || !portrait || hidden) return null;

  return (
    <div className="og" role="dialog" aria-label="Turn your phone">
      <div className="og-card">
        <svg className="og-phone" viewBox="0 0 64 64" aria-hidden="true">
          <rect x="22" y="6" width="20" height="36" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
          <path d="M12 52c8 8 24 8 32-2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M44 44l2 8-8-1" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2>Turn your phone</h2>
        <p>GSM plays best sideways, so every screen fits without scrolling.</p>
        <button type="button" className="og-stay" onClick={stay}>Continue in portrait</button>
      </div>
    </div>
  );
}
