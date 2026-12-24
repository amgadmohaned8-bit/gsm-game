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
/** the row the bottom of the head sits on: a little below the collar line, so no seam shows */
export const NECK_Y = 452;
/** how wide the head is drawn before the neck is found, in canvas pixels */
export const HEAD_WIDTH = 330;

const INK = "#14161c";

const clean = (value: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

/** a darker version of a colour, for the shadow side of the shirt */
function shade(hex: string, amount = 0.24): string {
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

  /* The shoulders rise from the bottom corners to the neck, which is the only geometry the head
     placement depends on. */
  const torso = "M150 1024 C150 690 210 520 336 468 C404 440 448 420 460 352 L564 352 C576 420 620 440 688 468 C814 520 874 690 874 1024 Z";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">
  <g>
    <path d="M456 300 H568 V470 H456 Z" fill="${neck}"/>
    <path d="${torso}" fill="${primary}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
    <path d="M150 1024 C150 690 210 520 336 468 C404 440 448 420 460 352 L472 352 C462 424 420 452 356 482 C240 534 196 700 196 1024 Z" fill="${dark}" opacity="0.55"/>
    <path d="M460 352 L512 470 L564 352 L540 342 L512 430 L484 342 Z" fill="${secondary}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
    <path d="M452 336 C472 366 552 366 572 336" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <path d="M340 476 C400 500 440 528 452 560" fill="none" stroke="${INK}" stroke-width="4" opacity="0.45"/>
    <path d="M684 476 C624 500 584 528 572 560" fill="none" stroke="${INK}" stroke-width="4" opacity="0.45"/>
  </g>
</svg>`;
}
