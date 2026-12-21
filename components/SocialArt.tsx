"use client";

import { useState } from "react";
import { flagBackground } from "@/lib/football/socialPosts";
import "./socialx.css";

/**
 * What a post or a story looks like.
 *
 * A picture is the picture. A post without one is words on a quiet card: it used to wear the
 * loud flag stripes, which read as a broken photo where a caption should be, so the stripes
 * now belong to stories only (a story is a background you pick on purpose). A picture that
 * fails to load falls back to the same card rather than the browser's broken-image box.
 */
export default function SocialArt({ image, bg, text, story = false }: { image: string | null; bg: string | null; text: string; story?: boolean }) {
  const [broken, setBroken] = useState(false);
  const size = text.length < 40 ? "lg" : text.length < 140 ? "md" : "sm";

  if (image && !broken) {
    return (
      <div className={`sx-art is-photo ${story ? "is-story" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" loading="lazy" onError={() => setBroken(true)} />
        {story && text && <p className="sx-over" dir="auto">{text}</p>}
      </div>
    );
  }

  if (!story) {
    return (
      <div className="sx-art is-plain">
        <div className="sx-quiet">
          <p className={`is-${size}`} dir="auto">{text || "Write something..."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`sx-art is-flag is-story`} style={{ background: flagBackground(bg) }}>
      <div className="sx-glass">
        <p className={`is-${size}`} dir="auto">{text || "Write something..."}</p>
      </div>
    </div>
  );
}
