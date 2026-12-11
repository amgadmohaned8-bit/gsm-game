"use client";

import { useEffect, useState, type ReactNode } from "react";

// The game is designed as a 720-tall stage. On a phone it must fill the screen exactly,
// so the stage takes the device's own aspect ratio in landscape (720 tall, width = 720 x vw/vh)
// and is scaled by vh/720. In portrait, where a wide layout cannot fill sensibly, it fits
// 1280x720 across the width instead. Either way the frame's viewport is at least 1280x720,
// so every media query still evaluates as desktop and every device shows one composition.
const STAGE_H = 720;
const STAGE_MIN_W = 1280;

type Frame = { w: number; h: number; scale: number };

export default function StageFrame({ children }: { children: ReactNode }) {
  const [inFrame, setInFrame] = useState(false);
  const [active, setActive] = useState(false);
  const [frame, setFrame] = useState<Frame>({ w: STAGE_MIN_W, h: STAGE_H, scale: 1 });
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (window.self !== window.top) {
      setInFrame(true);
      return;
    }
    setSrc(window.location.pathname + window.location.search);
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (!vw || !vh) return;
      const wide = vw >= vh;
      const w = wide ? Math.max(STAGE_MIN_W, (STAGE_H * vw) / vh) : STAGE_MIN_W;
      setFrame({ w, h: STAGE_H, scale: Math.min(vw / w, vh / STAGE_H) });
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
