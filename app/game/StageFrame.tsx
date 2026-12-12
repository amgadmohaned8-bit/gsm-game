"use client";

import { useEffect, useState, type ReactNode } from "react";
import { readViewMode, writeViewMode, type ViewMode } from "@/components/viewMode";

// The game is designed as a 720-tall stage. A phone held sideways gets that stage at the
// device's own aspect ratio (720 tall, width = 720 x vw/vh), scaled to fit, so it fills the
// screen with the desktop composition. A phone held upright gets the real page, laid out in
// one column for its own width, so nothing is a postage stamp in the middle of two black bars.
// The player can also pick either shape from the header, whatever way the device is held:
// portrait on a wide screen is drawn as a phone-shaped page, and landscape on an upright
// screen is turned a quarter so it still fills the screen.
const STAGE_H = 720;
const STAGE_MIN_W = 1280;
const PHONE_W = 430;
const PHONE_H = 932;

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

function pickLayout(mode: ViewMode): Layout {
  const pad = safeInsets();
  const vw = Math.max(1, window.innerWidth - pad.l - pad.r);
  const vh = Math.max(1, window.innerHeight - pad.t - pad.b);
  const wide = vw >= vh;
  const want = mode === "auto" ? (wide ? "landscape" : "portrait") : mode;

  if (want === "portrait") {
    // the page already lays itself out for a phone: draw it as it is
    if (!wide) return { kind: "native" };
    const scale = Math.min(vw / PHONE_W, vh / PHONE_H, 1);
    return { kind: "frame", w: PHONE_W, h: PHONE_H, scale, rotate: false };
  }

  if (wide) {
    const w = Math.max(STAGE_MIN_W, (STAGE_H * vw) / vh);
    return { kind: "frame", w, h: STAGE_H, scale: Math.min(vw / w, vh / STAGE_H), rotate: false };
  }

  // an upright screen showing the landscape composition: turn it a quarter and fill the screen
  const w = Math.max(STAGE_MIN_W, (STAGE_H * vh) / vw);
  return { kind: "frame", w, h: STAGE_H, scale: vw / STAGE_H, rotate: true };
}

export default function StageFrame({ children }: { children: ReactNode }) {
  const [inFrame, setInFrame] = useState(false);
  const [active, setActive] = useState(false);
  const [layout, setLayout] = useState<Layout>({ kind: "native" });
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (window.self !== window.top) {
      setInFrame(true);
      return;
    }
    setSrc(window.location.pathname + window.location.search);
    // never let a measurement problem cost the player the screen
    const measure = () => {
      try {
        setLayout(pickLayout(readViewMode()));
      } catch {
        setLayout({ kind: "native" });
      }
    };
    measure();
    setActive(true);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    // the orientation button lives inside the page, which is inside this frame
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === "gsm-view") measure();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("storage", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("storage", measure);
    };
  }, []);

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
          title="GSM"
          src={src}
          style={{ display: "block", width: "100%", height: "100%", border: "none", background: "#09060f" }}
        />
      </div>
    </div>
  );
}

export { writeViewMode };
