"use client";

import PlayerPhoto from "@/components/PlayerPhoto";
import { photoOf } from "@/lib/football/playerPhotos";
import type { Player } from "@/lib/football/squads";
import { useEffect, useState } from "react";

/** one trim per picture for the whole visit */
const trimmed = new Map<string, Promise<string>>();

/** The photographs are cut-outs floating in a wide empty square: trim to the man so he fills the card. */
function trim(src: string) {
  let job = trimmed.get(src);
  if (!job) {
    job = new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          const w = (c.width = img.naturalWidth);
          const h = (c.height = img.naturalHeight);
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0);
          const a = g.getImageData(0, 0, w, h).data;
          let l = w, t = h, r = -1, b = -1;
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++)
              if (a[(y * w + x) * 4 + 3] > 20) {
                if (x < l) l = x;
                if (x > r) r = x;
                if (y < t) t = y;
                if (y > b) b = y;
              }
          if (r < 0) return resolve(src);
          const out = document.createElement("canvas");
          out.width = r - l + 1;
          out.height = b - t + 1;
          out.getContext("2d")!.drawImage(c, l, t, out.width, out.height, 0, 0, out.width, out.height);
          resolve(out.toDataURL("image/png"));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });
    trimmed.set(src, job);
  }
  return job;
}

/** A player's picture standing on the bottom edge of its box. No photograph: the drawn portrait. */
export default function PlayerCutout({ player }: { player: Pick<Player, "id" | "name"> }) {
  const src = photoOf(player);
  const [cut, setCut] = useState<{ from: string; url: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    void trim(src).then((url) => live && setCut({ from: src, url }));
    return () => {
      live = false;
    };
  }, [src]);
  if (!src) return <PlayerPhoto player={player} />;
  if (!cut || cut.from !== src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pf is-cut" src={cut.url} alt="" draggable={false} />;
}
