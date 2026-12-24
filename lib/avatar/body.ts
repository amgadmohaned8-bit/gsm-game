/**
 * The manager's body, drawn here rather than generated.
 *
 * A bust in the club's own shirt, flat colours and an ink outline, in the same idiom as the drawn
 * player portraits: no head, and one clearly defined place where the head goes. Because it is
 * drawn from a colour pair it works for every club in the game, including the ones that have no
 * uploaded artwork at all, and it costs nothing to draw a new one when the manager changes clubs.
 *
 * All measurements are in the 1024 square the composite is built in; the head is placed by
 * NECK_X and NECK_Y, so the two files can change independently.
 */

export const CANVAS = 1024;
/** the centre line of the neck, where the head is centred */
export const NECK_X = 512;
/** the row the bottom of the head sits on: just above the collar, so the collar reads under it */
export const NECK_Y = 486;
/** how wide the head is drawn before the neck is found, in canvas pixels */
export const HEAD_WIDTH = 360;

const INK = "#14161c";

const clean = (value: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

/** a darker version of a colour, for the shadow side of the shirt */
function shade(hex: string, amount = 0.22): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.max(0, Math.round(v * (1 - amount)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => mix(v).toString(16).padStart(2, "0")).join("")}`;
}

/** the ink is the same on every shirt; only the cloth changes */
export function bodySvg(primaryRaw: string, secondaryRaw: string, neckRaw: string): string {
  const primary = clean(primaryRaw, "#1f4d46");
  const secondary = clean(secondaryRaw, "#ffffff");
  const neck = clean(neckRaw, "#d8a684");
  const dark = shade(primary);

  /* A bust, not a dome: the shoulders come up to the neckline and the sides fall away almost
     straight, so the silhouette reads as a person at 390px rather than as a coloured shape. */
  const torso = "M 296 1024 L 286 726 C 288 640 330 578 420 550 L 604 550 C 694 578 736 640 738 726 L 728 1024 Z";
  const shadow = "M 296 1024 L 286 726 C 288 640 330 578 420 550 L 446 550 C 372 586 340 650 338 726 L 344 1024 Z";
  /* The collar: one band across the chest, outlined, dipping to the sternum. The head sits above
     it, so the band is what tells the eye where the shirt ends and the neck begins. */
  const collar = "M 414 552 C 452 582 482 618 512 624 C 542 618 572 582 610 552";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">
  <g>
    <path d="${torso}" fill="${primary}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
    <path d="${shadow}" fill="${dark}" opacity="0.45"/>
    <path d="M 458 360 H 566 V 560 H 458 Z" fill="${neck}"/>
    <path d="M 462 452 C 486 470 538 470 562 452" fill="none" stroke="${INK}" stroke-width="4" opacity="0.22"/>
    <path d="${collar}" fill="none" stroke="${INK}" stroke-width="40" stroke-linecap="round"/>
    <path d="${collar}" fill="none" stroke="${secondary}" stroke-width="26" stroke-linecap="round"/>
    <path d="M 420 556 C 402 610 392 680 390 760" fill="none" stroke="${INK}" stroke-width="4" opacity="0.35"/>
    <path d="M 604 556 C 622 610 632 680 634 760" fill="none" stroke="${INK}" stroke-width="4" opacity="0.35"/>
  </g>
</svg>`;
}
