"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { GAME_BACK, gameBackFallback } from "@/lib/gameBack";
import { readViewMode } from "@/components/viewMode";
import { giveUpStageSession } from "@/lib/supabase";


// The game is designed as a 720-tall stage. A phone held sideways gets that stage at the
// device's own aspect ratio (720 tall, width = 720 x vw/vh), scaled to fit, so it fills the
// screen with the desktop composition. A phone held upright gets the real page, laid out in
// one column for its own width, so nothing is a postage stamp in the middle of two black bars.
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

/** the design box for a viewport of this shape: a short one gets a shorter box, so the
    type is never scaled down below the size it was drawn at */
function stageBox(vw: number, vh: number) {
  const h = Math.max(STAGE_MIN_H, Math.min(STAGE_MAX_H, Math.round(vh / 1.25)));
  const w = (h * vw) / vh;
  return { w, h, scale: Math.min(vw / w, vh / h) };
}

function pickLayout(): Layout {
  const pad = safeInsets();
  const vw = Math.max(1, window.innerWidth - pad.l - pad.r);
  const vh = Math.max(1, window.innerHeight - pad.t - pad.b);
  const upright = vw < vh;

  // what he asked for from the header; "auto" follows the phone. A locked phone never
  // turns, so the stage turns itself instead.
  const mode = readViewMode();
  const wantLandscape = mode === "landscape" ? true : mode === "portrait" ? false : !upright;

  // the page is never moved between the frame and the window: that swap reloads it, and a
  // reload in the middle of a match throws the player out of the match.
  if (wantLandscape === !upright) {
    // the phone is already the shape he wants: draw it straight
    if (!wantLandscape) return { kind: "frame", w: vw, h: vh, scale: 1, rotate: false };
    return { kind: "frame", ...stageBox(vw, vh), rotate: false };
  }

  // the phone is the other way round: draw the shape he wants, turned to fit this screen
  const lw = vh;
  const lh = vw;
  const box = wantLandscape ? stageBox(lw, lh) : { w: lw, h: lh, scale: 1 };
  return { kind: "frame", w: box.w, h: box.h, scale: Math.min(vw / box.h, vh / box.w), rotate: true };
}

/** "boot" until this document knows which half of the stage it is. It starts
    undecided so the server and the first client render agree, and neither
    document draws the game until it knows. */
type Mode = "boot" | "inside" | "stage";

export default function StageFrame({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("boot");
  const [layout, setLayout] = useState<Layout>({ kind: "native" });
  // the page the stage shows is the page the player is on, not the one he arrived on:
  // rotating mid-game must never drop him back where he started
  const router = useRouter();
  const path = usePathname();
  const resizeCurrent = useRef<() => void>(() => {});
  const frameHistory = useRef<string[]>([]);
  const [src, setSrc] = useState("");
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const currentKind = useRef<Layout["kind"]>("native");
  function frameRoute() {
    try {
      const loc = frameRef.current?.contentWindow?.location;
      if (loc?.origin === window.location.origin && loc.pathname.startsWith("/game/")) return loc.pathname + loc.search + loc.hash;
    } catch { /* an unavailable frame does not change the active route */ }
    return null;
  }

  useEffect(() => {
    if (window.self !== window.top) {
      setMode("inside");
      return;
    }
    // never let a measurement problem cost the player the screen
    const measure = () => {
      let next: Layout;
      try { next = pickLayout(); } catch {
        // a measurement problem must not boot a second copy of the game here:
        // draw the stage at the window's own size instead
        next = { kind: "frame", w: window.innerWidth || 1024, h: window.innerHeight || 576, scale: 1, rotate: false };
      }
      const here = window.location.pathname + window.location.search + window.location.hash;
      if (next.kind === "frame") {
        // this document is only the stage: it gives up the session before the
        // frame loads, so the page inside is the only one refreshing it
        giveUpStageSession();
      }
      if (currentKind.current !== next.kind) {
        if (next.kind === "frame") {
          if (frameHistory.current.at(-1) !== here) frameHistory.current.push(here);
          setSrc(here);
        }
        else {
          const route = frameRoute();
          if (route && route !== here) router.replace(route, { scroll: false });
        }
      }
      currentKind.current = next.kind;
      setLayout(next);
      setMode(next.kind === "frame" ? "stage" : "inside");
    };
    measure();
    // a rotation reports its new size a moment after the event on some phones, so
    // measure again once the browser has settled: the layout follows the phone
    let timers: number[] = [];
    const settle = () => {
      timers.forEach(window.clearTimeout);
      measure();
      timers = [window.setTimeout(measure, 120), window.setTimeout(measure, 400)];
    };
    resizeCurrent.current = settle;
    window.addEventListener("resize", settle);
    window.addEventListener("pageshow", settle);
    window.addEventListener("popstate", settle);
    window.addEventListener("orientationchange", settle);
    window.visualViewport?.addEventListener("resize", settle);
    // the header's orientation control asks the stage for the other shape
    const onView = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string } | null;
      if (data?.type !== "gsm-view") return;
      settle();
    };
    window.addEventListener("message", onView);
    return () => {
      timers.forEach(window.clearTimeout);
      resizeCurrent.current = () => {};
      window.removeEventListener("resize", settle);
      window.removeEventListener("pageshow", settle);
      window.removeEventListener("popstate", settle);
      window.removeEventListener("orientationchange", settle);
      window.visualViewport?.removeEventListener("resize", settle);
      window.removeEventListener("message", onView);
    };
  }, []);

  // Next client routing does not remount the stage. Refresh the viewport on re-entry too.
  useEffect(() => { resizeCurrent.current(); }, [path]);

  useEffect(() => {
    if (mode !== "stage") return;
    function onBack(event: Event) {
      const inner = frameRef.current?.contentWindow;
      if (!inner || !frameRoute()) return;
      const fallback = gameBackFallback(inner.location.pathname);
      if (!fallback) return;
      event.preventDefault();
      // Traversing the joint browser history may go through iframe initialization
      // or URL mirrors. Go directly to the previous actual game route instead.
      const history = frameHistory.current;
      const current = frameRoute();
      if (current && history.at(-1) !== current) history.push(current);
      history.pop();
      inner.location.replace(history.at(-1) ?? fallback);
    }
    window.addEventListener(GAME_BACK, onBack);
    return () => window.removeEventListener(GAME_BACK, onBack);
  }, [mode]);

  // Keep the address current, but do not change the iframe src while it is mounted.
  // At rotation the measurement reads the inner route synchronously as well.
  useEffect(() => {
    if (window.self !== window.top || layout.kind !== "frame") return;
    const tick = () => {
      const route = frameRoute();
      const here = window.location.pathname + window.location.search + window.location.hash;
      if (route) {
        const entries = frameHistory.current;
        if (entries.at(-1) !== route) {
          const existing = entries.lastIndexOf(route);
          if (existing === entries.length - 2 && existing >= 0) entries.length -= 1;
          else entries.push(route);
        }
      }
      if (route && route !== here) router.replace(route, { scroll: false });
    };
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [layout.kind, router]);

  // this document is the page inside the frame: it draws the game
  if (mode === "inside") return <>{children}</>;

  // undecided: the stage's own background, so nothing flashes white
  if (mode === "boot") return <div className="gsm-boot" aria-hidden="true" />;

  // nothing to measure with: still never boot a second copy of the game here
  if (layout.kind !== "frame") return <div className="gsm-boot" aria-hidden="true" />;

  // the stage. The game itself is drawn inside the frame, never here.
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
