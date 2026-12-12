"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";


// The game is designed as a 720-tall stage. A phone held sideways gets that stage at the
// device's own aspect ratio (720 tall, width = 720 x vw/vh), scaled to fit, so it fills the
// screen with the desktop composition. A phone held upright gets the real page, laid out in
// one column for its own width, so nothing is a postage stamp in the middle of two black bars.
// The player can also pick either shape from the header, whatever way the device is held:
// portrait on a wide screen is drawn as a phone-shaped page, and landscape on an upright
// screen is turned a quarter so it still fills the screen.
/* The stage is the screen. It is drawn 576 tall (720 / 1.25) and scaled up to
   fill the device, so every screen gets the larger type by laying itself out in
   a smaller box rather than by being zoomed on top of a fitted frame. Nothing
   is ever drawn outside the stage, so nothing is sliced at an edge. */
const STAGE_MAX_H = 576;
const STAGE_MIN_H = 400;

type Insets = { t: number; r: number; b: number; l: number };

type Layout =
  | { kind: "native" }
  | { kind: "frame"; w: number; h: number; scale: number; rotate: boolean };

/** The notch and the status bar: the stage is scaled into what is left of the screen. */
function safeInsets(): Insets {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const read = (v: string) => Math.round(parseFloat(v) || 0);
  const out = { t: read(cs.paddingTop), r: read(cs.paddingRight), b: read(cs.paddingBottom), l: read(cs.paddingLeft) };
  probe.remove();
  return out;
}

function pickLayout(): Layout {
  const pad = safeInsets();
  const vw = Math.max(1, window.innerWidth - pad.l - pad.r);
  const vh = Math.max(1, window.innerHeight - pad.t - pad.b);

  // an upright screen: the page lays itself out for its own width and the gate
  // asks the player to turn the phone, which is how the game used to behave
  if (vw < vh) return { kind: "native" };

  // a short viewport (a small phone in landscape) gets a shorter design box, so
  // the type is never scaled down below the size it was drawn at
  const h = Math.max(STAGE_MIN_H, Math.min(STAGE_MAX_H, Math.round(vh / 1.25)));
  const w = (h * vw) / vh;
  return { kind: "frame", w, h, scale: Math.min(vw / w, vh / h), rotate: false };
}

export default function StageFrame({ children }: { children: ReactNode }) {
  const [inFrame, setInFrame] = useState(false);
  const [active, setActive] = useState(false);
  const [layout, setLayout] = useState<Layout>({ kind: "native" });
  // the page the stage shows is the page the player is on, not the one he arrived on:
  // rotating mid-game must never drop him back where he started
  const router = useRouter();
  const [src, setSrc] = useState("");
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (window.self !== window.top) {
      setInFrame(true);
      return;
    }
    // never let a measurement problem cost the player the screen
    const measure = () => {
      try {
        setLayout(pickLayout());
      } catch {
        setLayout({ kind: "native" });
      }
      // the stage always opens the page the player is on right now
      const here = window.location.pathname + window.location.search;
      setSrc((prev) => (prev === here ? prev : here));
    };
    measure();
    setActive(true);
    // a rotation reports its new size a moment after the event on some phones, so
    // measure again once the browser has settled: the layout follows the phone
    const settle = () => {
      measure();
      window.setTimeout(measure, 120);
      window.setTimeout(measure, 400);
    };
    window.addEventListener("resize", settle);
    window.addEventListener("orientationchange", settle);
    window.visualViewport?.addEventListener("resize", settle);
    return () => {
      window.removeEventListener("resize", settle);
      window.removeEventListener("orientationchange", settle);
      window.visualViewport?.removeEventListener("resize", settle);
    };
  }, []);

  // inside the stage: report the page so the outer frame can follow it
  useEffect(() => {
    if (window.self === window.top) return;
    const report = () => {
      try {
        window.parent.postMessage({ type: "gsm-route", route: window.location.pathname + window.location.search }, window.location.origin);
      } catch {}
    };
    report();
    window.addEventListener("popstate", report);
    const t = window.setInterval(report, 500);
    return () => {
      window.removeEventListener("popstate", report);
      window.clearInterval(t);
    };
  }, []);

  // outside the stage: follow the page the player is actually on inside it, so turning
  // the phone back to upright shows that page and the address bar stays honest
  useEffect(() => {
    if (window.self !== window.top) return;
    if (layout.kind !== "frame") return;
    const tick = () => {
      const win = frameRef.current?.contentWindow;
      if (!win) return;
      let here = "";
      try {
        here = win.location.pathname + win.location.search;
      } catch {
        return;
      }
      if (!here || here === window.location.pathname + window.location.search) return;
      router.replace(here);
    };
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [layout.kind, router]);

  if (inFrame || !active || layout.kind === "native") return <>{children}</>;

  const pad = safeInsets();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        background: "#09060f",
        paddingTop: pad.t,
        paddingRight: pad.r,
        paddingBottom: pad.b,
        paddingLeft: pad.l,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          flex: "0 0 auto",
          width: layout.w,
          height: layout.h,
          transform: `rotate(${layout.rotate ? 90 : 0}deg) scale(${layout.scale})`,
          transformOrigin: "center center",
        }}
      >
        <iframe
          ref={frameRef}
          title="GSM"
          src={src}
          style={{ display: "block", width: "100%", height: "100%", border: "none", background: "#09060f" }}
        />
      </div>
    </div>
  );
}
