"use client";

import { useEffect, useState, type ReactNode } from "react";

// The game is designed as a 720-tall stage. A phone held sideways gets that stage at the
// device's own aspect ratio (720 tall, width = 720 x vw/vh), scaled to fit, so it fills the
// screen with the desktop composition. A phone held upright is not a wide screen shrunk: it
// gets the real page, laid out in one column for its own width, so nothing is a postage stamp
// in the middle of two black bars.
const STAGE_H = 720;
const STAGE_MIN_W = 1280;

type Insets = { t: number; r: number; b: number; l: number };
type Frame = { w: number; h: number; scale: number; pad: Insets };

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

export default function StageFrame({ children }: { children: ReactNode }) {
  const [inFrame, setInFrame] = useState(false);
  const [active, setActive] = useState(false);
  const [frame, setFrame] = useState<Frame>({ w: STAGE_MIN_W, h: STAGE_H, scale: 1, pad: { t: 0, r: 0, b: 0, l: 0 } });
  const [src, setSrc] = useState("");
  const [portrait, setPortrait] = useState(false);

  useEffect(() => {
    if (window.self !== window.top) {
      setInFrame(true);
      return;
    }
    setSrc(window.location.pathname + window.location.search);
    const measure = () => {
      const pad = safeInsets();
      const vw = window.innerWidth - pad.l - pad.r;
      const vh = window.innerHeight - pad.t - pad.b;
      if (!vw || !vh) return;
      const wide = vw >= vh;
      setPortrait(!wide);
      const w = wide ? Math.max(STAGE_MIN_W, (STAGE_H * vw) / vh) : STAGE_MIN_W;
      setFrame({ w, h: STAGE_H, scale: Math.min(vw / w, vh / STAGE_H), pad });
    };
    measure();
    setActive(true);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, []);

  if (inFrame || !active) return <>{children}</>;
  if (portrait) return <>{children}</>;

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
        paddingTop: frame.pad.t,
        paddingRight: frame.pad.r,
        paddingBottom: frame.pad.b,
        paddingLeft: frame.pad.l,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          flex: "0 0 auto",
          width: frame.w,
          height: frame.h,
          transform: `scale(${frame.scale})`,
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
