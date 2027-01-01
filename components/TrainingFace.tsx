"use client";

import { useState } from "react";
import type { CSSProperties, SyntheticEvent } from "react";
import { photoOf } from "@/lib/football/playerPhotos";
import type { Player } from "@/lib/football/squads";

/** width / height of the picture area on a training card */
const FRAME = 170 / 214;

/**
 * The picture files are not framed alike: some are a small head in the middle of a wide clear
 * canvas, others fill it. The painted part is measured once the file is in, and the picture is
 * sized so that part fills the card's frame and stands on its lower edge.
 */
function fit(img: HTMLImageElement): CSSProperties | null {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g || !img.naturalWidth || !img.naturalHeight) return null;
  g.drawImage(img, 0, 0, size, size);
  const a = g.getImageData(0, 0, size, size).data;
  let x0 = size, y0 = size, x1 = 0, y1 = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (a[(y * size + x) * 4 + 3] <= 20) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (x1 <= x0 || y1 <= y0) return null;
  const ratio = img.naturalWidth / img.naturalHeight;
  /* the picture's height in frame heights: as tall as the painted part allows, never wider than the frame */
  const tall = Math.min(size / (y1 - y0), (FRAME * size) / ((x1 - x0) * ratio));
  const wide = (tall * ratio) / FRAME;
  return {
    width: `${wide * 100}%`,
    height: `${tall * 100}%`,
    left: `${50 - ((x0 + x1) / 2 / size) * wide * 100}%`,
    top: `${100 - (y1 / size) * tall * 100}%`,
    objectFit: "fill",
  };
}

const initialsOf = (name: string) => name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default function TrainingFace({ player }: { player: Pick<Player, "id" | "name"> }) {
  const src = photoOf(player);
  const [bad, setBad] = useState(false);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const measure = (e: SyntheticEvent<HTMLImageElement>) => {
    try { setPlace(fit(e.currentTarget)); } catch { /* a picture that cannot be read keeps the plain fit */ }
  };
  if (!src || bad) return <span className="tcg-face"><b className="tcg-ini">{initialsOf(player.name)}</b></span>;
  return (
    <span className="tcg-face">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={(el) => { if (el && el.complete && el.naturalWidth && !place) { try { const p = fit(el); if (p) setPlace(p); } catch { /* plain fit */ } } }} src={src} alt="" style={place ?? undefined} loading="lazy" decoding="async" draggable={false} onLoad={measure} onError={() => setBad(true)} />
    </span>
  );
}
