import * as THREE from "three";
import { mulberry32, shadeColor, rgba } from "./geometry";

export type Ctx = CanvasRenderingContext2D;

export interface TexOptions {
  repeat?: boolean;
  srgb?: boolean;
  anisotropy?: number;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return { canvas, ctx };
}

export function toTex(canvas: HTMLCanvasElement, opts: TexOptions = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = opts.anisotropy ?? 8;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Noise helpers                                                      */
/* ------------------------------------------------------------------ */

function grain(ctx: Ctx, w: number, h: number, count: number, rng: () => number, light = 0.5) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.5 + rng() * 2.4;
    const a = 0.02 + rng() * 0.06;
    ctx.fillStyle = rng() > light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/*  Grass & pitch                                                      */
/* ------------------------------------------------------------------ */

export function grassTile(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(11);
  ctx.fillStyle = "#3f7a2c";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.strokeStyle = rng() > 0.5 ? rgba("#7fb757", 0.16) : rgba("#234d1c", 0.2);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 3, y + 2 + rng() * 3);
    ctx.stroke();
  }
  grain(ctx, size, size, 2200, rng);
  return toTex(canvas);
}

/** Full pitch face texture: mowing stripes, wear, and FIFA markings. Pitch = 68 x 105 m. */
export function pitchTexture(): THREE.CanvasTexture {
  const PW = 68;
  const PL = 105;
  const w = 1352;
  const h = 2088;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(2006);
  const sx = w / PW;
  const sy = h / PL;

  // mowing stripes across the length
  const bands = 20;
  for (let i = 0; i < bands; i++) {
    const y0 = (i * h) / bands;
    const y1 = ((i + 1) * h) / bands;
    ctx.fillStyle = i % 2 === 0 ? "#4d8c35" : "#427c2e";
    ctx.fillRect(0, y0, w, y1 - y0 + 1);
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(255,255,255,0.045)");
    g.addColorStop(0.5, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.06)");
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, w, y1 - y0);
  }
  // fine grass texture: tiny blades + clumps
  for (let i = 0; i < 46000; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const light = rng() > 0.5;
    ctx.fillStyle = light ? `rgba(160,200,110,${0.025 + rng() * 0.07})` : `rgba(20,50,18,${0.03 + rng() * 0.08})`;
    ctx.fillRect(x, y, 1 + rng() * 2.4, 1 + rng() * 3.6);
  }
  // broad soft patches of wear
  for (let i = 0; i < 46; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 40 + rng() * 140;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = rng() > 0.55;
    g.addColorStop(0, warm ? "rgba(150,150,80,0.07)" : "rgba(20,60,20,0.09)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // subtle full-pitch diagonal mowing sheen
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, "rgba(255,255,255,0.05)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.05)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  /* ---------------- markings ---------------- */
  const lw = Math.max(2.6, 0.14 * sx);
  ctx.strokeStyle = "rgba(248,250,246,0.94)";
  ctx.fillStyle = "rgba(248,250,246,0.94)";
  ctx.lineWidth = lw;
  ctx.lineJoin = "miter";

  // touchlines (boundary drawn just inside the plane so it isn't clipped)
  ctx.strokeRect(lw / 2, lw / 2, w - lw, h - lw);
  // halfway line
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
  // centre circle + spot
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 9.15 * sx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 0.3 * sx, 0, Math.PI * 2);
  ctx.fill();

  const penalty = (goalTop: boolean) => {
    const sign = goalTop ? 1 : -1;
    const baseY = goalTop ? 0 : h;
    const boxDepth = 16.5 * sy;
    const boxHalf = 20.16 * sx;
    // penalty area
    ctx.beginPath();
    ctx.moveTo(w / 2 - boxHalf, baseY);
    ctx.lineTo(w / 2 - boxHalf, baseY + sign * boxDepth);
    ctx.lineTo(w / 2 + boxHalf, baseY + sign * boxDepth);
    ctx.lineTo(w / 2 + boxHalf, baseY);
    ctx.stroke();
    // goal area
    const gaDepth = 5.5 * sy;
    const gaHalf = 9.16 * sx;
    ctx.beginPath();
    ctx.moveTo(w / 2 - gaHalf, baseY);
    ctx.lineTo(w / 2 - gaHalf, baseY + sign * gaDepth);
    ctx.lineTo(w / 2 + gaHalf, baseY + sign * gaDepth);
    ctx.lineTo(w / 2 + gaHalf, baseY);
    ctx.stroke();
    // penalty spot
    const spotY = baseY + sign * 11 * sy;
    ctx.beginPath();
    ctx.arc(w / 2, spotY, 0.3 * sx, 0, Math.PI * 2);
    ctx.fill();
    // penalty arc (radius 9.15 from the spot, only outside the box)
    const a = Math.acos((16.5 - 11) / 9.15);
    ctx.beginPath();
    if (goalTop) {
      ctx.arc(w / 2, spotY, 9.15 * sx, Math.PI / 2 - a, Math.PI / 2 + a, false);
      ctx.stroke();
    } else {
      ctx.arc(w / 2, spotY, 9.15 * sx, -Math.PI / 2 - a, -Math.PI / 2 + a, false);
      ctx.stroke();
    }
  };
  penalty(true);
  penalty(false);

  // corner arcs
  const r = 1.0 * sx;
  const corners: [number, number, number][] = [
    [0, 0, 0],
    [w, 0, Math.PI / 2],
    [w, h, Math.PI],
    [0, h, -Math.PI / 2],
  ];
  for (const [cx, cy, start] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + Math.PI / 2);
    ctx.stroke();
  }

  // softening so the lines look painted into the turf
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = "#3f7a2c";
  ctx.lineWidth = lw * 2.6;
  ctx.strokeRect(lw / 2, lw * 0.8, w - lw, h - lw);
  ctx.globalAlpha = 1;
  void shadeColor;

  return toTex(canvas, { repeat: false, anisotropy: 16 });
}

/* ------------------------------------------------------------------ */
/*  Seats                                                              */
/* ------------------------------------------------------------------ */

export const SEAT_PITCH = 0.52; // metres per seat in a row
const SEAT_TILE = SEAT_PITCH * 8; // eight seats per tile (u)

/** Row-of-seats texture, tinted per stand section. Tiles horizontally (8 seats). */
export function seatTile(base: string): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(31);
  // concrete step + shadow under the seats
  ctx.fillStyle = "#6d6a66";
  ctx.fillRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "rgba(0,0,0,0.42)");
  bg.addColorStop(0.35, "rgba(0,0,0,0.05)");
  bg.addColorStop(0.75, "rgba(255,255,255,0.05)");
  bg.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const seatW = w / 8;
  for (let i = 0; i < 8; i++) {
    const cx = i * seatW + seatW / 2;
    const jitter = (rng() - 0.5) * 0.08;
    // gap shadow between seats
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(i * seatW + 1, 0, 5, h);
    // backrest
    const bw = seatW * 0.68;
    const bh = h * 0.62;
    const bx = cx - bw / 2;
    const by = h * 0.12;
    const rr = bw * 0.22;
    const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    g.addColorStop(0, shadeColor(base, 0.18 + jitter));
    g.addColorStop(0.55, shadeColor(base, 0.02 + jitter));
    g.addColorStop(1, shadeColor(base, -0.2 + jitter));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx + rr, by);
    ctx.quadraticCurveTo(cx, by - bh * 0.12, bx + bw - rr, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rr);
    ctx.lineTo(bx + bw, by + bh - rr * 0.4);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw * 0.82, by + bh);
    ctx.lineTo(bx + bw * 0.18, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - rr * 0.4);
    ctx.lineTo(bx, by + rr);
    ctx.quadraticCurveTo(bx, by, bx + rr, by);
    ctx.fill();
    // moulded ribs
    ctx.strokeStyle = "rgba(0,0,0,0.22)";
    ctx.lineWidth = 1.5;
    for (let k = 1; k <= 2; k++) {
      const rx = bx + (bw * k) / 3;
      ctx.beginPath();
      ctx.moveTo(rx, by + bh * 0.16);
      ctx.lineTo(rx, by + bh * 0.9);
      ctx.stroke();
    }
    // top highlight
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + rr, by + 2);
    ctx.quadraticCurveTo(cx, by - bh * 0.1 + 2, bx + bw - rr, by + 2);
    ctx.stroke();
    // seat pan / cushion bottom
    const py = by + bh + h * 0.015;
    const pg = ctx.createLinearGradient(0, py, 0, py + h * 0.2);
    pg.addColorStop(0, shadeColor(base, 0.2));
    pg.addColorStop(1, shadeColor(base, -0.24));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(cx, py, bw * 0.5, h * 0.095, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTex(canvas, { anisotropy: 8 });
}

export const seatTileWidth = SEAT_TILE;

/* ------------------------------------------------------------------ */
/*  Hard surfaces                                                      */
/* ------------------------------------------------------------------ */

export function concreteTile(color = "#bdb3a2", seed = 7, lines = true): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(seed);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.08)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  if (lines) {
    ctx.strokeStyle = "rgba(0,0,0,0.13)";
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(size, y + 0.5);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.09)";
      ctx.beginPath();
      ctx.moveTo(0, y + 2.5);
      ctx.lineTo(size, y + 2.5);
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,0.13)";
    }
  }
  grain(ctx, size, size, 2600, rng);
  return toTex(canvas);
}

export function pavementTile(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(17);
  const tones = ["#b8ac97", "#c1b6a1", "#aaa08c", "#c7bca8"];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
      ctx.fillRect(x * 64, y * 64, 64, 64);
    }
  }
  ctx.strokeStyle = "rgba(60,50,40,0.28)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 64, 0);
    ctx.lineTo(i * 64, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * 64);
    ctx.lineTo(size, i * 64);
    ctx.stroke();
  }
  grain(ctx, size, size, 2600, rng);
  return toTex(canvas);
}

export function asphaltTile(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(23);
  ctx.fillStyle = "#34353b";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 20 + rng() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(ctx, size, size, 3200, rng, 0.42);
  return toTex(canvas);
}

/** Terracotta running track: 8 lanes drawn across v. Tile along u. */
export function trackTile(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(41);
  ctx.fillStyle = "#c15a32";
  ctx.fillRect(0, 0, w, h);
  const lanes = 8;
  for (let i = 0; i < lanes; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.045)";
    ctx.fillRect(0, (i * h) / lanes, w, h / lanes);
  }
  grain(ctx, w, h, 9000, rng, 0.45);
  // rubber-granule speckle and sun-bleached patches
  for (let i = 0; i < 120; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 12 + rng() * 48;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,214,165,0.08)" : "rgba(52,22,12,0.11)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // lane lines
  ctx.strokeStyle = "rgba(250,248,240,0.88)";
  ctx.lineWidth = 3;
  for (let i = 0; i <= lanes; i++) {
    const y = (i * h) / lanes;
    ctx.beginPath();
    ctx.moveTo(0, Math.min(h - 2, Math.max(2, y)));
    ctx.lineTo(w, Math.min(h - 2, Math.max(2, y)));
    ctx.stroke();
  }
  // faint transverse marks of the metric track
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo((i * w) / 4, 0);
    ctx.lineTo((i * w) / 4, h);
    ctx.stroke();
  }
  return toTex(canvas);
}

/** Blue competition apron around the track with faded field-event arcs. */
export function apronTile(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(53);
  ctx.fillStyle = "#1d4a95";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 22; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 30 + rng() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(120,170,255,0.07)" : "rgba(0,10,40,0.12)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(ctx, size, size, 3000, rng, 0.5);
  ctx.strokeStyle = "rgba(240,246,255,0.5)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size * 0.3, size * 0.55, size * 0.22, -0.9, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.8, size * 0.22, size * 0.17, 0.4, 2.1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(240,246,255,0.35)";
  ctx.setLineDash([26, 16]);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.86);
  ctx.lineTo(size, size * 0.86);
  ctx.stroke();
  ctx.setLineDash([]);
  return toTex(canvas);
}

/** Desert / urban ground texture. */
export function groundTile(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(67);
  ctx.fillStyle = "#a4977f";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 24 + rng() * 150;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const light = rng() > 0.5;
    g.addColorStop(0, light ? "rgba(214,198,170,0.35)" : "rgba(112,104,86,0.3)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(ctx, size, size, 5200, rng, 0.55);
  return toTex(canvas);
}

/* ------------------------------------------------------------------ */
/*  Banners & signage                                                  */
/* ------------------------------------------------------------------ */

const FONT = '"Segoe UI", Tahoma, "Noto Kufi Arabic", Arial, sans-serif';

export function text(ctx: Ctx, str: string, x: number, y: number, size: number, color: string, weight = 800, letter = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  if (letter > 0) {
    try {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${letter}px`;
    } catch {
      /* ignore */
    }
  }
  ctx.fillText(str, x, y);
  ctx.restore();
}

/** Ribbon of advertising hoardings (tileable). */
export function bannerStrip(kind: "perimeter" | "band"): THREE.CanvasTexture {
  const w = 2048;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(kind === "band" ? 77 : 71);
  if (kind === "band") {
    ctx.fillStyle = "#0c2a63";
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0.16)");
    g.addColorStop(0.45, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const items = [
      ["CAIRO STADIUM", "#ffffff"],
      ["ستاد القاهرة الدولي", "#ffb84d"],
      ["AFRICA UNITED", "#ffffff"],
      ["٧٥٠٠٠ مقعد", "#ffb84d"],
    ];
    items.forEach(([label, color], i) => {
      const cx = (i + 0.5) * (w / items.length);
      if (i % 2 === 1) {
        ctx.fillStyle = "rgba(255,255,255,0.07)";
        ctx.fillRect(i * (w / items.length), 0, w / items.length, h);
      }
      text(ctx, label, cx, h * 0.54, label.match(/[\u0600-\u06FF]/) ? 58 : 52, color, 800, 2);
      ctx.fillStyle = "rgba(255,255,255,0.32)";
      ctx.fillRect(cx - 2, 12, 4, h - 24);
    });
  } else {
    const panels = [
      { bg: "#12336e", fg: "#ffffff", label: "CAIRO INTERNATIONAL STADIUM", sub: "" },
      { bg: "#e9edf3", fg: "#12336e", label: "ستاد القاهرة الدولي", sub: "" },
      { bg: "#b3261e", fg: "#ffffff", label: "CAIRO STADIUM", sub: "" },
      { bg: "#12336e", fg: "#ffb84d", label: "AFRICAN FOOTBALL", sub: "" },
      { bg: "#f0f2f5", fg: "#b3261e", label: "مصر", sub: "" },
      { bg: "#0e2a5c", fg: "#ffffff", label: "SINCE 1960", sub: "" },
      { bg: "#c9861f", fg: "#10203f", label: "CAIRO", sub: "" },
      { bg: "#12336e", fg: "#ffffff", label: "NASSER STADIUM", sub: "" },
    ];
    const pw = w / panels.length;
    panels.forEach((p, i) => {
      ctx.fillStyle = p.bg;
      ctx.fillRect(i * pw, 0, pw, h);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(255,255,255,0.2)");
      g.addColorStop(0.5, "rgba(255,255,255,0)");
      g.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = g;
      ctx.fillRect(i * pw, 0, pw, h);
      const isAr = /[\u0600-\u06FF]/.test(p.label);
      text(ctx, p.label, (i + 0.5) * pw, h * 0.53, isAr ? 56 : 34, p.fg, 800, isAr ? 0 : 1);
      if (rng() > 0.45) {
        ctx.fillStyle = rgba(p.fg.startsWith("#") ? p.fg : "#ffffff", 0.5);
        ctx.fillRect(i * pw + pw * 0.08, h - 14, pw * 0.84, 4);
      }
    });
  }
  return toTex(canvas, { anisotropy: 8 });
}

/* ------------------------------------------------------------------ */
/*  LED screen (animated)                                              */
/* ------------------------------------------------------------------ */

export interface ScreenCanvas {
  texture: THREE.CanvasTexture;
  draw: (time: number) => void;
}

export function makeScreenCanvas(): ScreenCanvas {
  const w = 1024;
  const h = 352;
  const { canvas, ctx } = makeCanvas(w, h);
  const texture = toTex(canvas, { repeat: false, anisotropy: 8 });
  let lastPaint = -1;

  const draw = (time: number) => {
    const sec = Math.floor(time);
    if (sec === lastPaint) return;
    lastPaint = sec;
    // deep LED blue backdrop
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#04122e");
    g.addColorStop(0.5, "#0a2d63");
    g.addColorStop(1, "#04122e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // scanline shimmer
    const sy = ((time * 40) % (h + 80)) - 40;
    const sh = ctx.createLinearGradient(0, sy - 40, 0, sy + 40);
    sh.addColorStop(0, "rgba(120,180,255,0)");
    sh.addColorStop(0.5, "rgba(120,180,255,0.10)");
    sh.addColorStop(1, "rgba(120,180,255,0)");
    ctx.fillStyle = sh;
    ctx.fillRect(0, sy - 40, w, 80);

    // header
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, 0, w, 74);
    text(ctx, "CAIRO INTERNATIONAL STADIUM", w / 2, 38, 40, "#eaf2ff", 800, 4);
    // Arabic name
    text(ctx, "ستاد القاهرة الدولي", w / 2, 128, 78, "#ffcb6b", 900, 0);

    // scoreboard strip
    ctx.fillStyle = "rgba(2,10,24,0.75)";
    ctx.fillRect(110, 190, w - 220, 92);
    ctx.strokeStyle = "rgba(255,203,107,0.55)";
    ctx.lineWidth = 3;
    ctx.strokeRect(110, 190, w - 220, 92);
    text(ctx, "EGYPT", 232, 238, 44, "#ffffff", 800, 2);
    text(ctx, "75,000", w - 232, 226, 40, "#ffffff", 800, 1);
    text(ctx, "SEATS", w - 232, 262, 20, "#8fb4e8", 700, 3);
    // ticking minutes
    const clock = 7 + (Math.floor(time / 10) % 90);
    text(ctx, `2 - 1`, w / 2 - 14, 236, 54, "#ffcb6b", 900, 1);
    text(ctx, `${clock}'`, w / 2 + 112, 238, 34, "#ffffff", 700, 0);
    // footer ticker
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fillRect(0, h - 46, w, 46);
    ctx.fillStyle = "#8fb4e8";
    ctx.font = `600 26px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const ticker = "★ CAIRO INTERNATIONAL STADIUM ★ EST. 1960 ★ 75,000 SEATS ★ HOME OF EGYPTIAN FOOTBALL ★ AFRICA CUP OF NATIONS 2006 & 2019 ★ ";
    ctx.save();
    const offset = -((time * 70) % 1300);
    for (let k = 0; k < 3; k++) {
      ctx.fillText(ticker, offset + k * 1300, h - 22);
    }
    ctx.restore();

    // LED pixel grid
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.6);
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1.6, h);

    texture.needsUpdate = true;
  };
  draw(0);
  return { texture, draw };
}

/* ------------------------------------------------------------------ */
/*  Goal net, flags, sprites                                           */
/* ------------------------------------------------------------------ */

export function netTile(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 3;
  for (let i = -size; i < size * 2; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  const texture = toTex(canvas, { anisotropy: 4 });
  // Keep the open diamond grid crisp at every distance: mipmaps would
  // average the transparent gaps into an apparently solid white sheet.
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function flagEgyptTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 340;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = "#ce1126";
  ctx.fillRect(0, 0, w, h / 3);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, h / 3, w, h / 3);
  ctx.fillStyle = "#111111";
  ctx.fillRect(0, (2 * h) / 3, w, h / 3);
  // Eagle of Saladin (simplified gold emblem)
  const cx = w / 2;
  const cy = h / 2;
  ctx.fillStyle = "#c8a02c";
  ctx.beginPath();
  ctx.moveTo(cx, cy - 44);
  ctx.lineTo(cx + 16, cy - 22);
  ctx.lineTo(cx + 62, cy - 30);
  ctx.lineTo(cx + 30, cy + 2);
  ctx.lineTo(cx + 44, cy + 34);
  ctx.lineTo(cx + 12, cy + 22);
  ctx.lineTo(cx, cy + 40);
  ctx.lineTo(cx - 12, cy + 22);
  ctx.lineTo(cx - 44, cy + 34);
  ctx.lineTo(cx - 30, cy + 2);
  ctx.lineTo(cx - 62, cy - 30);
  ctx.lineTo(cx - 16, cy - 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e8d9a0";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 12, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8d6c19";
  ctx.fillRect(cx - 22, cy + 28, 44, 7);
  return toTex(canvas, { repeat: false, anisotropy: 8 });
}

export function glowTexture(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,246,220,0.7)");
  g.addColorStop(0.6, "rgba(255,240,200,0.18)");
  g.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTex(canvas, { repeat: false });
}

export function cloudTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(97);
  for (let i = 0; i < 26; i++) {
    const x = 40 + rng() * (w - 80);
    const y = 44 + rng() * (h - 84);
    const r = 18 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.5)");
    g.addColorStop(0.55, "rgba(255,255,255,0.2)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return toTex(canvas, { repeat: false });
}

export function coneTexture(): THREE.CanvasTexture {
  const size = 64;
  const h = 256;
  const { canvas, ctx } = makeCanvas(size, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(255,246,224,0.85)");
  g.addColorStop(0.25, "rgba(255,244,214,0.38)");
  g.addColorStop(0.7, "rgba(255,240,200,0.08)");
  g.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, h);
  // soft lateral falloff
  const s = ctx.createLinearGradient(0, 0, size, 0);
  s.addColorStop(0, "rgba(0,0,0,1)");
  s.addColorStop(0.5, "rgba(0,0,0,0)");
  s.addColorStop(1, "rgba(0,0,0,1)");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = s;
  ctx.fillRect(0, 0, size, h);
  return toTex(canvas, { repeat: false });
}

export function starTexture(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makeCanvas(size, size);
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTex(canvas, { repeat: false });
}

/* ------------------------------------------------------------------ */
/*  City                                                               */
/* ------------------------------------------------------------------ */

/** Cairo apartment block facade, tileable. */
export function cityFacadeTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(131);
  ctx.fillStyle = "#d3c4ab";
  ctx.fillRect(0, 0, w, h);
  // floors
  const floors = 10;
  const fh = h / floors;
  for (let f = 0; f < floors; f++) {
    ctx.fillStyle = `rgba(${rng() > 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rng() * 0.05})`;
    ctx.fillRect(0, f * fh, w, fh);
    // slab line
    ctx.fillStyle = "rgba(90,76,58,0.22)";
    ctx.fillRect(0, f * fh, w, 2);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(0, f * fh + 2, w, 2);
    for (let c = 0; c < 4; c++) {
      const wx = c * (w / 4) + w * 0.045;
      const ww = w / 4 - w * 0.09;
      const wy = f * fh + fh * 0.22;
      const wh = fh * 0.52;
      // recessed frame
      ctx.fillStyle = "rgba(120,104,84,0.55)";
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      // glass
      const glass = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      glass.addColorStop(0, "#3c4a55");
      glass.addColorStop(0.5, "#55636e");
      glass.addColorStop(1, "#2c3740");
      ctx.fillStyle = glass;
      ctx.fillRect(wx, wy, ww, wh);
      // shutters / curtains
      if (rng() > 0.45) {
        ctx.fillStyle = "rgba(228,216,196,0.75)";
        ctx.fillRect(wx, wy, ww * (0.25 + rng() * 0.4), wh);
      }
      if (rng() > 0.6) {
        ctx.fillStyle = "rgba(40,40,40,0.35)";
        ctx.fillRect(wx + ww * 0.46, wy, 2, wh);
      }
      // balcony rail
      ctx.fillStyle = "rgba(70,62,52,0.45)";
      ctx.fillRect(wx - 6, wy + wh + 4, ww + 12, 3);
    }
  }
  grain(ctx, w, h, 1600, rng, 0.5);
  return toTex(canvas);
}

/** Emissive windows map for the city (linear colour space, mostly black). */
export function cityWindowsTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(137);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);
  const floors = 10;
  const fh = h / floors;
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < 4; c++) {
      if (rng() > 0.36) continue;
      const wx = c * (w / 4) + w * 0.045;
      const ww = w / 4 - w * 0.09;
      const wy = f * fh + fh * 0.22;
      const wh = fh * 0.52;
      ctx.fillStyle = rng() > 0.75 ? "#bfe0ff" : "#ffd08a";
      ctx.globalAlpha = 0.35 + rng() * 0.65;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.globalAlpha = 1;
    }
  }
  return toTex(canvas, { srgb: true });
}

/* ------------------------------------------------------------------ */
/*  Main gate mural facade                                             */
/* ------------------------------------------------------------------ */

/** Wide painted facade of the main gate (mural panels + arcade, signage). */
export function gateFacadeTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 376;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(1960);
  const base = "#e9e2d3";
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // arcade at the bottom (five tall arches)
  const arcH = h * 0.34;
  const arcY = h - arcH;
  for (let i = 0; i < 5; i++) {
    const cw = w / 5;
    const cx = (i + 0.5) * cw;
    const aw = cw * 0.52;
    ctx.fillStyle = "#2a2218";
    ctx.beginPath();
    ctx.moveTo(cx - aw / 2, h);
    ctx.lineTo(cx - aw / 2, arcY + aw * 0.42);
    ctx.quadraticCurveTo(cx - aw / 2, arcY, cx, arcY);
    ctx.quadraticCurveTo(cx + aw / 2, arcY, cx + aw / 2, arcY + aw * 0.42);
    ctx.lineTo(cx + aw / 2, h);
    ctx.closePath();
    ctx.fill();
    // warm interior glow in the arch
    const g = ctx.createLinearGradient(0, arcY, 0, h);
    g.addColorStop(0, "rgba(255,200,120,0.35)");
    g.addColorStop(1, "rgba(255,180,90,0.06)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - aw / 2 + 6, h);
    ctx.lineTo(cx - aw / 2 + 6, arcY + aw * 0.44);
    ctx.quadraticCurveTo(cx - aw / 2 + 6, arcY + 8, cx, arcY + 8);
    ctx.quadraticCurveTo(cx + aw / 2 - 6, arcY + 8, cx + aw / 2 - 6, arcY + aw * 0.44);
    ctx.lineTo(cx + aw / 2 - 6, h);
    ctx.closePath();
    ctx.fill();
    // white pilaster edges
    ctx.fillStyle = "#f4efe4";
    ctx.fillRect(i * cw + 4, arcY - 12, 14, h);
    ctx.fillRect((i + 1) * cw - 18, arcY - 12, 14, h);
  }
  ctx.fillStyle = "#f4efe4";
  ctx.fillRect(0, arcY - 16, w, 16);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, arcY, w, 6);

  // mural band above the arcade
  const panelTop = h * 0.1;
  const panelBottom = arcY - 34;
  const n = 9;
  const pw = w / n;
  const palettes = [
    ["#f6b03a", "#e2571e", "#8e1f1f"],
    ["#f2d16b", "#e88a2c", "#b3341d"],
    ["#d8452a", "#f0a13a", "#5c1b1b"],
    ["#e8742a", "#f4c44f", "#8a2f1f"],
    ["#c2331f", "#f0b243", "#3c1a16"],
    ["#f2a03a", "#fff0c2", "#a12c1e"],
    ["#b02a1c", "#e2732b", "#f6d37a"],
    ["#e9873a", "#f7d06a", "#7e1e1c"],
    ["#d33a22", "#f2b248", "#47161a"],
  ];
  for (let i = 0; i < n; i++) {
    const x0 = i * pw + 12;
    const x1 = (i + 1) * pw - 12;
    const cw = x1 - x0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, panelTop, cw, panelBottom - panelTop);
    ctx.clip();
    const p = palettes[i % palettes.length];
    const g = ctx.createLinearGradient(x0, panelTop, x0 + cw, panelBottom);
    g.addColorStop(0, p[0]);
    g.addColorStop(0.55, p[1]);
    g.addColorStop(1, p[2]);
    ctx.fillStyle = g;
    ctx.fillRect(x0, panelTop, cw, panelBottom - panelTop);
    // sun disc
    ctx.fillStyle = "rgba(255,240,190,0.5)";
    ctx.beginPath();
    ctx.arc(x0 + cw * (0.2 + rng() * 0.6), panelTop + (panelBottom - panelTop) * (0.18 + rng() * 0.2), cw * 0.2, 0, Math.PI * 2);
    ctx.fill();
    // pharaonic / athletic silhouettes
    ctx.fillStyle = "rgba(60,20,10,0.55)";
    const kind = i % 3;
    const bh = panelBottom - panelTop;
    const bx = x0 + cw * 0.5;
    if (kind === 0) {
      // footballer kicking
      ctx.beginPath();
      ctx.arc(bx - cw * 0.04, panelTop + bh * 0.36, cw * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx - cw * 0.14, panelTop + bh * 0.45);
      ctx.lineTo(bx + cw * 0.1, panelTop + bh * 0.42);
      ctx.lineTo(bx + cw * 0.26, panelTop + bh * 0.66);
      ctx.lineTo(bx + cw * 0.15, panelTop + bh * 0.68);
      ctx.lineTo(bx + cw * 0.04, panelTop + bh * 0.56);
      ctx.lineTo(bx - cw * 0.02, panelTop + bh * 0.92);
      ctx.lineTo(bx - cw * 0.14, panelTop + bh * 0.92);
      ctx.lineTo(bx - cw * 0.12, panelTop + bh * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx + cw * 0.3, panelTop + bh * 0.9, cw * 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 1) {
      // running figure
      ctx.beginPath();
      ctx.arc(bx + cw * 0.05, panelTop + bh * 0.3, cw * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = cw * 0.1;
      ctx.strokeStyle = "rgba(60,20,10,0.55)";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx, panelTop + bh * 0.4);
      ctx.lineTo(bx - cw * 0.06, panelTop + bh * 0.62);
      ctx.lineTo(bx - cw * 0.26, panelTop + bh * 0.86);
      ctx.moveTo(bx - cw * 0.06, panelTop + bh * 0.62);
      ctx.lineTo(bx + cw * 0.2, panelTop + bh * 0.7);
      ctx.lineTo(bx + cw * 0.18, panelTop + bh * 0.94);
      ctx.moveTo(bx, panelTop + bh * 0.45);
      ctx.lineTo(bx + cw * 0.24, panelTop + bh * 0.5);
      ctx.moveTo(bx, panelTop + bh * 0.45);
      ctx.lineTo(bx - cw * 0.24, panelTop + bh * 0.54);
      ctx.stroke();
    } else {
      // trophy / obelisk motif
      ctx.beginPath();
      ctx.moveTo(bx - cw * 0.16, panelTop + bh * 0.3);
      ctx.lineTo(bx + cw * 0.16, panelTop + bh * 0.3);
      ctx.lineTo(bx + cw * 0.06, panelTop + bh * 0.64);
      ctx.lineTo(bx + cw * 0.03, panelTop + bh * 0.76);
      ctx.lineTo(bx + cw * 0.13, panelTop + bh * 0.88);
      ctx.lineTo(bx - cw * 0.13, panelTop + bh * 0.88);
      ctx.lineTo(bx - cw * 0.03, panelTop + bh * 0.76);
      ctx.lineTo(bx - cw * 0.06, panelTop + bh * 0.64);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = cw * 0.05;
      ctx.strokeStyle = "rgba(255,235,190,0.5)";
      ctx.beginPath();
      ctx.arc(bx - cw * 0.18, panelTop + bh * 0.42, cw * 0.15, 0.4, 2.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx + cw * 0.18, panelTop + bh * 0.42, cw * 0.15, -2.3, -0.4);
      ctx.stroke();
    }
    // paint streaks
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    for (let k = 0; k < 4; k++) ctx.fillRect(x0, panelTop + rng() * bh, cw, 3 + rng() * 5);
    ctx.restore();
    // white frame between panels
    ctx.fillStyle = "#f4efe4";
    ctx.fillRect((i + 1) * pw - 10, panelTop - 10, 20, panelBottom - panelTop + 20);
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    ctx.fillRect((i + 1) * pw - 3, panelTop - 10, 5, panelBottom - panelTop + 20);
  }
  // top cornice + signage band
  ctx.fillStyle = "#f6f1e6";
  ctx.fillRect(0, 0, w, panelTop);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, panelTop - 8, w, 8);
  text(ctx, "ستاد القاهرة الدولي", w * 0.5, panelTop * 0.58, 26, "#8a2a16", 900, 0);
  // flags on the roofline
  for (let i = 0; i < 12; i++) {
    const fx = 90 + i * ((w - 180) / 11);
    ctx.fillStyle = "#8f8a80";
    ctx.fillRect(fx - 2, 0, 4, 26);
  }
  grain(ctx, w, h, 3000, rng, 0.5);
  return toTex(canvas, { repeat: false, anisotropy: 8 });
}

/* ------------------------------------------------------------------ */
/*  Sky gradient helper (for fog colour sync)                          */
/* ------------------------------------------------------------------ */
export function dummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 1, 1);
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Ring road tile (u along the road, v across the width)              */
/* ------------------------------------------------------------------ */

export function roadTile(): THREE.CanvasTexture {
  const w = 512;
  const h = 288;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(211);
  ctx.fillStyle = "#33353b";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 24 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(ctx, w, h, 4200, rng, 0.4);
  // wheel-track polish
  ctx.fillStyle = "rgba(255,255,255,0.028)";
  for (const lane of [0.125, 0.375, 0.625, 0.875]) {
    ctx.fillRect(0, h * lane - 14, w, 5);
    ctx.fillRect(0, h * lane + 9, w, 5);
  }
  // edge lines
  ctx.fillStyle = "rgba(240,238,228,0.82)";
  ctx.fillRect(0, h * 0.045, w, 5);
  ctx.fillRect(0, h * 0.955 - 5, w, 5);
  // double yellow median
  ctx.fillStyle = "rgba(232,196,86,0.9)";
  ctx.fillRect(0, h * 0.5 - 8, w, 5);
  ctx.fillRect(0, h * 0.5 + 3, w, 5);
  // lane dashes
  ctx.fillStyle = "rgba(238,236,226,0.78)";
  for (const lane of [0.25, 0.75]) {
    for (let x = 0; x < w; x += 96) ctx.fillRect(x, h * lane - 2.5, 56, 5);
  }
  return toTex(canvas, { anisotropy: 8 });
}

/** Vertical louvre band for the facade. */
export function louvreTile(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(77);
  ctx.fillStyle = "#10161f";
  ctx.fillRect(0, 0, w, h);
  const slat = 32;
  for (let x = 0; x < w; x += slat) {
    const g = ctx.createLinearGradient(x, 0, x + slat, 0);
    g.addColorStop(0, "#182230");
    g.addColorStop(0.28, "#4d5d74");
    g.addColorStop(0.52, "#7789a3");
    g.addColorStop(0.72, "#25344a");
    g.addColorStop(1, "#0b111a");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, slat - 4, h);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x + 6, 0, 2, h);
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.12})`;
    ctx.fillRect(x + slat - 4, 0, 4, h);
  }
  // horizontal fixings and grime
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  for (let y = 48; y < h; y += 64) ctx.fillRect(0, y, w, 3);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  for (let y = 52; y < h; y += 64) ctx.fillRect(0, y, w, 2);
  grain(ctx, w, h, 900, rng, 0.5);
  return toTex(canvas);
}

/** Aged board-formed concrete for the tall stadium facade. */
export function weatheredFacadeTile(seed = 21, base = "#b9a68d"): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // broad weather / sun patches
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 30 + rng() * 130;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,250,235,0.12)" : "rgba(76,62,48,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // board-formed panel joints, every 64 px in both directions
  ctx.strokeStyle = "rgba(62,50,38,0.34)";
  ctx.lineWidth = 1.4;
  for (let x = 0; x <= size; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, size);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.moveTo(x + 2.5, 0);
    ctx.lineTo(x + 2.5, size);
    ctx.stroke();
    ctx.strokeStyle = "rgba(62,50,38,0.34)";
  }
  for (let y = 0; y <= size; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(size, y + 0.5);
    ctx.stroke();
  }

  // rain streaks bleeding down from panel joints
  for (let i = 0; i < 34; i++) {
    const x = rng() * size;
    const y0 = rng() * size * 0.35;
    const len = 50 + rng() * 210;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, "rgba(58,46,34,0.20)");
    g.addColorStop(1, "rgba(58,46,34,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, 2 + rng() * 4, len);
  }

  // hairline cracks, chips and exposed aggregate
  ctx.strokeStyle = "rgba(55,44,34,0.22)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rng() - 0.5) * 28;
      y += 12 + rng() * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  grain(ctx, size, size, 5200, rng, 0.5);
  return toTex(canvas);
}

/** Panelled metal roof skin for the cantilevered main-stand canopy. */
export function roofTile(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = mulberry32(91);
  ctx.fillStyle = "#b6bec8";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 24 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? "rgba(255,255,255,0.09)" : "rgba(38,46,56,0.12)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // panel seams: u runs along the stand, v runs radially out from it
  ctx.strokeStyle = "rgba(48,58,70,0.55)";
  ctx.lineWidth = 2;
  for (let x = 0; x <= w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.moveTo(x + 2.5, 0);
    ctx.lineTo(x + 2.5, h);
    ctx.stroke();
    ctx.strokeStyle = "rgba(48,58,70,0.55)";
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  // fasteners along the seams
  ctx.fillStyle = "rgba(38,46,56,0.6)";
  for (let x = 16; x < w; x += 32) {
    for (let y = 12; y < h; y += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  grain(ctx, w, h, 2400, rng, 0.5);
  return toTex(canvas);
}

/* ------------------------------------------------------------------ */
/*  Sky gradient & cloud layer                                         */
/* ------------------------------------------------------------------ */

/** Vertical gradient for the inside of the sky dome (top → horizon → bottom). */
export function skyGradientCanvas(top: string, horizon: string, bottom: string): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(8, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top);
  g.addColorStop(0.34, top);
  g.addColorStop(0.455, horizon);
  g.addColorStop(0.5, horizon);
  g.addColorStop(0.56, bottom);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 512);
  return canvas;
}

/** Tileable high cloud layer seen from below. */
export function cloudLayerTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(311);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const x = 40 + rng() * (size - 80);
    const y = 40 + rng() * (size - 80);
    const r = 26 + rng() * 80;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.1 + rng() * 0.16})`);
    g.addColorStop(0.5, `rgba(255,255,255,${0.04 + rng() * 0.06})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = toTex(canvas, { anisotropy: 2 });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
