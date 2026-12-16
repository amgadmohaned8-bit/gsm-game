"use client";

import { useEffect, useState } from "react";

/**
 * A loading screen must never be a dead end.
 *
 * Several pages sit on "Loading your squad...", "Preparing your club..." and the
 * like while a chain of server calls runs. When one of those calls is slow, the
 * screen spins and the only way out is a manual reload. This watches for that: if
 * a loading screen is still the only thing on the page after a while, it offers a
 * way out and says so plainly.
 *
 * It stays out of the way of anything the manager is doing: a dialog on top of the
 * page is never covered by this bar, and Try again re-runs the page's own loader
 * instead of reloading the document.
 */

const LOADING = /^(Loading|Preparing|Opening|Creating|Saving|Signing|Building|Setting up)\b[^\n]{0,60}$/i;

/** how long a loading screen may stay the only thing on the page */
const GRACE_MS = 20000;

/** the page is showing something to the manager, not just a spinner */
function somethingToUse() {
  const dialogs = document.querySelectorAll('[aria-modal="true"], [role="dialog"]');
  for (const el of Array.from(dialogs)) {
    const box = el.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return true;
  }
  return false;
}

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
      if (looksLikeLoadingScreen()) {
        // never over a dialog: the manager is in the middle of something
        setStuck(!somethingToUse());
      } else {
        // the page has something to use now: the bar has no business staying up,
        // and it must not sit over a match that is already running
        setStuck(false);
      }
      if (tries < 400) timer = window.setTimeout(check, 500);
    };
    timer = window.setTimeout(check, GRACE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!stuck) return null;

  return (
    <div className="load-stuck" role="status">
      <b>Still loading</b>
      <span>This is taking longer than it should.</span>
      <button
        type="button"
        onClick={() => {
          setStuck(false);
          // the pages and the transfer hook listen for this and run their own load again
          window.dispatchEvent(new Event("gsm:retry"));
          // a page that does not listen would leave the button doing nothing, so if the
          // loading screen is still the only thing here, start this document again: there
          // is nothing on it to lose
          window.setTimeout(() => {
            if (looksLikeLoadingScreen()) window.location.reload();
          }, 2500);
        }}
      >
        Try again
      </button>
      <button type="button" className="is-quiet" onClick={() => setStuck(false)}>
        Hide
      </button>
    </div>
  );
}
