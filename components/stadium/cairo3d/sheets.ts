/* What makes a stand of hand-held sheets look like the real thing: a handful of plastic
   colours instead of a photograph's thousands, and a surface that creases and catches the
   floodlights. Plain canvas work, no 3D. */

export type RGB = [number, number, number];

/** Crinkle variants in the atlas, per side. */
export const VARIANTS = 4;

const dist = (a: RGB, b: RGB) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

export function nearest(palette: RGB[], c: RGB): RGB {
  let best = palette[0];
  for (const p of palette) if (dist(p, c) < dist(best, c)) best = p;
  return best;
}

/** The sheet colours a crew would buy for this picture: at most `k`, and always the same ones. */
export function sheetPalette(colours: RGB[], k = 12): RGB[] {
  if (!colours.length) return [[255, 255, 255]];
  const step = Math.max(1, Math.floor(colours.length / 1200));
  const pool = colours.filter((_, i) => i % step === 0);
  const centres: RGB[] = [pool[0]];
  /* each next colour is the one the palette so far serves worst, so a small gold crown keeps its gold */
  const far = pool.map((c) => dist(c, pool[0]));
  while (centres.length < k) {
    let at = 0;
    for (let i = 1; i < pool.length; i++) if (far[i] > far[at]) at = i;
    if (far[at] < 900) break;
    centres.push(pool[at]);
    for (let i = 0; i < pool.length; i++) far[i] = Math.min(far[i], dist(pool[i], pool[at]));
  }
  for (let pass = 0; pass < 6; pass++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (const c of pool) {
      const s = sum[centres.indexOf(nearest(centres, c))];
      s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3] += 1;
    }
    sum.forEach((s, i) => { if (s[3]) centres[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return centres;
}

const W = 64;
const H = 88;

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 48271) >>> 0) % 2147483647;
    return (s % 10000) / 10000;
  };
}

function atlas(paint: (ctx: CanvasRenderingContext2D, rnd: () => number) => void): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W * VARIANTS;
  cv.height = H * VARIANTS;
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  for (let v = 0; v < VARIANTS * VARIANTS; v++) {
    ctx.save();
    ctx.translate((v % VARIANTS) * W, Math.floor(v / VARIANTS) * H);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    paint(ctx, seeded(977 * (v + 1)));
    ctx.restore();
  }
  return cv;
}

function band(ctx: CanvasRenderingContext2D, x: number, lean: number, width: number, colour: string) {
  const g = ctx.createLinearGradient(x - width, 0, x + width, width * lean);
  g.addColorStop(0, `rgba(${colour},0)`);
  g.addColorStop(0.5, `rgba(${colour},1)`);
  g.addColorStop(1, `rgba(${colour},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** Multiplied with the card's colour: the folds and the shade of a thin, bent sheet. */
export function creaseAtlas(): HTMLCanvasElement {
  return atlas((ctx, rnd) => {
    const g = ctx.createLinearGradient(0, 0, rnd() * W, H);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.55, "#f2f2f2");
    g.addColorStop(1, "#d8d8d8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.12 + rnd() * 0.16;
      band(ctx, rnd() * W, (rnd() - 0.5) * 1.6, 4 + rnd() * 9, "40,40,40");
    }
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = "#555555";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, W, H);
  });
}

/** Added on top: the streaks of light on glossy plastic. Black adds nothing. */
export function glintAtlas(): HTMLCanvasElement {
  return atlas((ctx, rnd) => {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
    const streaks = rnd() < 0.25 ? 2 : 1;
    for (let i = 0; i < streaks; i++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.75;
      band(ctx, rnd() * W, 0.5 + rnd() * 0.9, 3 + rnd() * 10, "255,255,255");
    }
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(3, 1, W - 6, 1.5);
  });
}
