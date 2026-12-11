"use client";

import { useEffect, useState } from "react";

/**
 * A loading screen must never be a dead end.
 *
 * Several pages sit on "Loading your squad...", "Preparing your club..." and the
 * like while a chain of server calls runs. When one of those calls is slow, or
 * throws into an alert() that blocks the page, the screen spins forever and the
 * only way out is a manual reload. This watches for that: if a loading screen is
 * still the only thing on the page after a while, it offers a way out and says
 * so plainly instead of leaving a spinner running.
 */

const LOADING = /^(Loading|Preparing|Opening|Creating|Saving|Signing|Building|Setting up)\b[^\n]{0,60}$/i;

/** how long a loading screen may stay the only thing on the page */
const GRACE_MS = 12000;

function looksLikeLoadingScreen() {
  const text = (document.body?.innerText ?? "").trim();
  if (!text) return false;
  // a loading screen is a short line of text and nothing else to use
  if (text.length > 120) return false;
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 3) return false;
  return lines.some((line) => LOADING.test(line));
}

export default function LoadWatchdog() {
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    let timer = 0;
    let tries = 0;
    const check = () => {
      tries += 1;
      const loading = looksLikeLoadingScreen();
      // keep the notice tied to the screen it describes: the moment the real
      // page paints, the notice goes away on its own
      setStuck(loading);
      if (loading && tries < 240) timer = window.setTimeout(check, 1000);
    };
    timer = window.setTimeout(check, GRACE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!stuck) return null;

  return (
    <div className="load-stuck" role="status">
      <b>Still loading</b>
      <span>This is taking longer than it should.</span>
      <button type="button" onClick={() => window.location.reload()}>
        Try again
      </button>
      <button type="button" className="is-quiet" onClick={() => setStuck(false)}>
        Hide
      </button>
    </div>
  );
}
