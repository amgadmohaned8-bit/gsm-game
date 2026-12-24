/**
 * The manager's body, drawn here rather than generated.
 *
 * A bust in the club's own shirt, flat colours with one shading tone and an ink outline, in the
 * same idiom as the drawn player portraits: no head, and one clearly defined place where the head
 * goes. Because it is drawn from a colour pair it works for every club in the game, including the
 * ones with no uploaded artwork at all, and drawing a new one when the manager changes clubs costs
 * nothing.
 *
 * The proportions are measured, not picked. In the reference portrait the head is 0.41 of the
 * shoulder width (head 137px, shoulders 334px, measured on the shoulder-up crop), so the shoulders
 * are 2.44 heads wide and run past the frame on both sides, the way a real bust does. The neck is
 * short: the collar starts a tenth of a head below the jaw and the trapezius slopes from the
 * shoulders straight into it, which is what stops it reading as a cylinder.
 *
 * All measurements are in the 1024 square the composite is built in; the head is placed by
 * NECK_X and NECK_Y, so the two files can change independently.
 */

export const CANVAS = 1024;
/** the centre line of the neck, where the head is centred */
export const NECK_X = 512;
/** the row the bottom of the head crop sits on: the collar overlaps it, so no seam shows */
export const NECK_Y = 544;
/** how wide the head is drawn before the neck is found, in canvas pixels */
export const HEAD_WIDTH = 360;
/** head 0.41 of the shoulder width, measured on the reference portrait */
export const SHOULDER_WIDTH = Math.round(HEAD_WIDTH / 0.41);

const INK = "#14161c";

const clean = (value: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

function mix(hex: string, toward: string, amount: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(toward.slice(1), 16);
  const part = (shift: number) => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * amount).toString(16).padStart(2, "0");
  };
  return `#${part(16)}${part(8)}${part(0)}`;
}

/** the ink is the same on every shirt; only the cloth changes */
export function bodySvg(primaryRaw: string, secondaryRaw: string, neckRaw: string): string {
  const primary = clean(primaryRaw, "#1f4d46");
  const secondary = clean(secondaryRaw, "#ffffff");
  const neck = clean(neckRaw, "#d8a684");
  const dark = mix(primary, "#000000", 0.26);
  const light = mix(primary, "#ffffff", 0.16);

  /* Shoulders 2.44 heads wide, running off both edges of the frame; the trapezius rises from each
     shoulder into the neck, so the line from shoulder to neck is a slope rather than a step. */
  const torso =
    "M 26 1024 L 26 706 C 52 660 128 620 250 594 C 352 572 428 552 468 512 L 556 512 C 596 552 672 572 774 594 C 896 620 972 660 998 706 L 998 1024 Z";
  const shadowLeft =
    "M 26 1024 L 26 706 C 52 660 128 620 250 594 C 330 578 396 560 440 528 C 402 590 330 626 250 650 C 140 682 96 800 92 1024 Z";
  const highlightRight =
    "M 998 1024 L 998 706 C 972 660 896 620 774 594 C 700 580 640 566 596 536 C 636 596 700 620 774 640 C 890 670 930 800 934 1024 Z";

  /* The collar: a band that sits right under the jaw, a short V at the front, and a placket with
     two buttons running down from it. */
  const collar = "M 428 500 L 512 598 L 596 500";
  const vNeck = "M 428 500 L 512 598 L 596 500 Z";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">
  <defs><filter id="jaw" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="14"/></filter></defs>
  <g stroke-linejoin="round">
    <path d="${torso}" fill="${primary}" stroke="${INK}" stroke-width="8"/>
    <path d="${shadowLeft}" fill="${dark}" opacity="0.85"/>
    <path d="${highlightRight}" fill="${light}" opacity="0.5"/>
    <path d="M 470 388 L 554 388 L 544 528 L 480 528 Z" fill="${neck}"/>
    <ellipse cx="512" cy="474" rx="50" ry="15" fill="${INK}" opacity="0.15"/>
    <path d="M 214 650 C 176 730 158 860 156 1024" fill="none" stroke="${INK}" stroke-width="5" opacity="0.3"/>
    <path d="M 810 650 C 848 730 866 860 868 1024" fill="none" stroke="${INK}" stroke-width="5" opacity="0.3"/>
    <path d="${vNeck}" fill="${mix(primary, "#000000", 0.55)}" stroke="${INK}" stroke-width="6"/>
    <ellipse cx="512" cy="552" rx="118" ry="30" fill="#000000" opacity="0.34" filter="url(#jaw)"/>
    <path d="${collar}" fill="none" stroke="${INK}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${collar}" fill="none" stroke="${secondary}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="501" y="612" width="22" height="150" fill="${secondary}" stroke="${INK}" stroke-width="6"/>
    <circle cx="512" cy="648" r="6" fill="${INK}"/>
    <circle cx="512" cy="700" r="6" fill="${INK}"/>
  </g>
</svg>`;
}
