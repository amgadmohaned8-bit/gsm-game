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
export const NECK_Y = 470;
/** how wide the head is drawn before the neck is found, in canvas pixels */
export const HEAD_WIDTH = 340;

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

  /* The shoulders rise from the bottom corners to the neckline, and the collar is a ring drawn
     after the neck so it stays visible on both sides of the head: a collar the head hides
     completely reads as a plain purple blob at phone size, which is exactly how it looked first. */
  const torso = "M186 1024 C186 764 246 606 348 556 C398 532 438 512 450 440 L574 440 C586 512 626 532 676 556 C778 606 838 764 838 1024 Z";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">
  <g>
    <path d="${torso}" fill="${primary}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
    <path d="M186 1024 C186 764 246 606 348 556 C398 532 438 512 450 440 L470 440 C458 520 420 548 366 578 C258 630 232 786 232 1024 Z" fill="${dark}" opacity="0.5"/>
    <path d="M462 330 H562 V540 H462 Z" fill="${neck}"/>
    <path d="M462 430 C486 452 538 452 562 430" fill="none" stroke="${INK}" stroke-width="4" opacity="0.25"/>
    <ellipse cx="512" cy="520" rx="150" ry="46" fill="none" stroke="${secondary}" stroke-width="30"/>
    <ellipse cx="512" cy="520" rx="150" ry="46" fill="none" stroke="${INK}" stroke-width="6"/>
    <path d="M352 560 C404 584 442 606 452 636" fill="none" stroke="${INK}" stroke-width="4" opacity="0.4"/>
    <path d="M672 560 C620 584 582 606 572 636" fill="none" stroke="${INK}" stroke-width="4" opacity="0.4"/>
  </g>
</svg>`;
}
