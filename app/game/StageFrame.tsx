"use client";

import { useEffect, useState, type ReactNode } from "react";

// The game is designed at exactly 1280x720. On anything smaller than that, render it
// in a 1280x720 frame and scale the frame to fit, centred, so every device shows the
// same composition instead of a separate phone layout.
const STAGE_W = 1280;
const STAGE_H = 720;

export default function StageFrame({ children }: { children: ReactNode }) {
  const [inFrame, setInFrame] = useState(false);
  const [active, setActive] = useState(false);
  const [scale, setScale] = useState(1);
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (window.self !== window.top) {
      setInFrame(true);
      return;
    }
    setSrc(window.location.pathname + window.location.search);
    const measure = () =>
      setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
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
      <iframe
        title="GSM"
        src={src}
        style={{
          flex: "0 0 auto",
          width: STAGE_W,
          height: STAGE_H,
          border: "none",
          display: "block",
          background: "#09060f",
          transform: `scale(${scale})`,
          transformOrigin: "center center",
        }}
      />
    </div>
  );
}
