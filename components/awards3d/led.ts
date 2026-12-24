/**
 * What the giant screen shows.
 *
 * The screen is a texture drawn on a 2D canvas, so it can carry the game's own display
 * font, the club crests and the players' pictures without shipping a font or an atlas.
 * Every frame of the ceremony is one `LedView`; the drawing below is the only place
 * that knows what a view looks like.
 */

import * as THREE from "three";
import type { CeremonyAward, CeremonyNominee } from "@/lib/football/awardsCeremony";

export type LedMode = "logo" | "award" | "nominees" | "winner" | "empty" | "xi";

export type LedView = {
  mode: LedMode;
  award?: CeremonyAward | null;
  index?: number;
  total?: number;
  leagueName?: string;
  seasonLabel?: string;
  /** the line under the title when the screen is asked for one */
  note?: string;
};

const GOLD = "#E9C77A";
const GOLD_HI = "#F7E3B0";
const GOLD_LO = "#A47A2C";
const INK = "#07060A";
const DISPLAY = '"Big Shoulders Display", "Barlow Condensed", Impact, sans-serif';
const TEXT = '"Manrope", system-ui, sans-serif';

/* pictures are loaded once and kept: the ceremony shows the same crests nine times */
const images = new Map<string, HTMLImageElement>();

function picture(src: string, onLoad: () => void): HTMLImageElement | null {
  if (!src) return null;
  const had = images.get(src);
  if (had) return had.complete && had.naturalWidth ? had : null;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = onLoad;
  img.onerror = () => images.delete(src);
  img.src = src;
  images.set(src, img);
  return null;
}

function fit(g: CanvasRenderingContext2D, text: string, max: number, size: number, family = DISPLAY, weight = 900) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= max || s <= 18) break;
    s -= Math.max(1, Math.round(s * 0.04));
  }
  return s;
}

function ledBackdrop(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = INK;
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.5, w * 0.7);
  glow.addColorStop(0, "rgba(233, 199, 122, 0.18)");
  glow.addColorStop(0.45, "rgba(120, 90, 30, 0.08)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  /* the wall's own pixels: small dark dots, so a lit screen still reads as an LED wall */
  g.fillStyle = "rgba(255, 255, 255, 0.045)";
  for (let y = 3; y < h; y += 6) for (let x = 3; x < w; x += 6) g.fillRect(x, y, 2, 2);
  g.strokeStyle = "rgba(233, 199, 122, 0.35)";
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, w - 3, h - 3);
}

function crest(g: CanvasRenderingContext2D, n: CeremonyNominee, x: number, y: number, size: number, bump: () => void) {
  const img = picture(n.clubLogo, bump);
  if (img) {
    g.drawImage(img, x, y, size, size);
    return;
  }
  g.fillStyle = "rgba(233, 199, 122, 0.18)";
  g.beginPath();
  g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  g.fill();
}

function brand(g: CanvasRenderingContext2D, w: number, h: number, view: LedView) {
  g.textAlign = "left";
  g.fillStyle = GOLD;
  g.font = `800 26px ${TEXT}`;
  g.letterSpacing = "6px";
  g.fillText("GSM AWARDS", 44, 62);
  g.letterSpacing = "0px";
  if (view.seasonLabel) {
    g.textAlign = "right";
    g.fillStyle = "rgba(247, 240, 255, 0.72)";
    g.font = `700 24px ${TEXT}`;
    g.fillText(`${view.leagueName ?? ""}  ${view.seasonLabel}`.trim(), w - 44, 62);
  }
  g.textAlign = "left";
  g.strokeStyle = "rgba(233, 199, 122, 0.4)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(44, 82);
  g.lineTo(w - 44, 82);
  g.stroke();
}

function drawLogo(g: CanvasRenderingContext2D, w: number, h: number) {
  g.textAlign = "center";
  const gd = g.createLinearGradient(0, h * 0.2, 0, h * 0.7);
  gd.addColorStop(0, GOLD_HI);
  gd.addColorStop(0.55, GOLD);
  gd.addColorStop(1, GOLD_LO);
  g.fillStyle = gd;
  g.font = `900 ${fit(g, "GSM", w * 0.86, 300)}px ${DISPLAY}`;
  g.fillText("GSM", w / 2, h * 0.56);
  g.fillStyle = "rgba(247, 240, 255, 0.9)";
  g.font = `700 46px ${TEXT}`;
  g.letterSpacing = "26px";
  g.fillText("AWARDS", w / 2 + 13, h * 0.7);
  g.letterSpacing = "0px";
  g.fillStyle = "rgba(233, 199, 122, 0.75)";
  g.font = `600 26px ${TEXT}`;
  g.letterSpacing = "8px";
  g.fillText("GLOBAL SOCCER MANAGER", w / 2 + 4, h * 0.8);
  g.letterSpacing = "0px";
  g.textAlign = "left";
}

function drawAward(g: CanvasRenderingContext2D, w: number, h: number, view: LedView) {
  brand(g, w, h, view);
  const award = view.award;
  if (!award) return;
  g.textAlign = "center";
  g.fillStyle = GOLD_HI;
  g.font = `900 ${fit(g, award.title.toUpperCase(), w - 140, 132)}px ${DISPLAY}`;
  g.fillText(award.title.toUpperCase(), w / 2, h * 0.58);
  g.fillStyle = "rgba(247, 240, 255, 0.62)";
  g.font = `500 27px ${TEXT}`;
  const line = award.blurb;
  if (g.measureText(line).width < w - 120) g.fillText(line, w / 2, h * 0.74);
  if (view.index !== undefined && view.total) {
    g.fillStyle = "rgba(233, 199, 122, 0.85)";
    g.font = `700 22px ${TEXT}`;
    g.fillText(`AWARD ${view.index + 1} OF ${view.total}`, w / 2, h * 0.88);
  }
  g.textAlign = "left";
}

function drawNominees(g: CanvasRenderingContext2D, w: number, h: number, view: LedView, bump: () => void) {
  brand(g, w, h, view);
  const award = view.award;
  if (!award) return;
  g.textAlign = "left";
  g.fillStyle = GOLD_HI;
  g.font = `900 ${fit(g, award.title.toUpperCase(), w - 100, 64)}px ${DISPLAY}`;
  g.fillText(award.title.toUpperCase(), 44, 142);

  const list = award.nominees.slice(0, 5);
  if (!list.length) {
    g.fillStyle = "rgba(247, 240, 255, 0.6)";
    g.font = `500 26px ${TEXT}`;
    g.fillText(award.empty, 44, 200);
    return;
  }
  const rowH = Math.min(64, (h - 190) / list.length);
  let y = 172;
  list.forEach((n, i) => {
    const top = y + i * rowH;
    g.fillStyle = i === 0 ? "rgba(233, 199, 122, 0.1)" : "rgba(255,255,255,0.035)";
    g.fillRect(40, top, w - 80, rowH - 8);
    g.fillStyle = i === 0 ? GOLD : "rgba(233, 199, 122, 0.55)";
    g.font = `800 22px ${TEXT}`;
    g.fillText(String(i + 1), 58, top + rowH * 0.62);
    crest(g, n, 88, top + (rowH - 8 - 34) / 2, 34, bump);
    g.fillStyle = "#F7F0FF";
    g.font = `800 26px ${DISPLAY}`;
    g.fillText(n.name.toUpperCase(), 136, top + rowH * 0.52);
    g.fillStyle = "rgba(247, 240, 255, 0.55)";
    g.font = `600 18px ${TEXT}`;
    g.fillText(n.clubName, 136, top + rowH * 0.52 + 22);
    const stat = n.stats[n.stats.length - 1];
    if (stat) {
      g.textAlign = "right";
      g.fillStyle = i === 0 ? GOLD_HI : "rgba(247, 240, 255, 0.85)";
      g.font = `800 24px ${TEXT}`;
      g.fillText(`${stat.value}`, w - 60, top + rowH * 0.55);
      g.fillStyle = "rgba(247, 240, 255, 0.45)";
      g.font = `600 15px ${TEXT}`;
      g.fillText(stat.label.toUpperCase(), w - 60, top + rowH * 0.55 + 20);
      g.textAlign = "left";
    }
  });
}

function drawWinner(g: CanvasRenderingContext2D, w: number, h: number, view: LedView, bump: () => void) {
  const award = view.award;
  brand(g, w, h, view);
  if (!award) return;
  const winner = award.winner;
  g.textAlign = "center";
  g.fillStyle = "rgba(233, 199, 122, 0.85)";
  g.font = `800 24px ${TEXT}`;
  g.letterSpacing = "10px";
  g.fillText(award.title.toUpperCase(), w / 2, 132);
  g.letterSpacing = "0px";
  if (!winner) {
    g.fillStyle = "rgba(247, 240, 255, 0.62)";
    g.font = `500 26px ${TEXT}`;
    g.fillText(award.empty, w / 2, h * 0.55);
    g.textAlign = "left";
    return;
  }
  const photo = winner.photo ? picture(winner.photo, bump) : null;
  if (photo) {
    g.save();
    g.beginPath();
    g.arc(w / 2, 236, 74, 0, Math.PI * 2);
    g.clip();
    g.drawImage(photo, w / 2 - 74, 162, 148, 148);
    g.restore();
    g.strokeStyle = GOLD;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(w / 2, 236, 74, 0, Math.PI * 2);
    g.stroke();
  }
  const name = winner.name.toUpperCase();
  const size = fit(g, name, w - 140, 118);
  const gd = g.createLinearGradient(0, 240, 0, 400);
  gd.addColorStop(0, GOLD_HI);
  gd.addColorStop(1, GOLD);
  g.fillStyle = gd;
  g.font = `900 ${size}px ${DISPLAY}`;
  g.fillText(name, w / 2, photo ? 400 : 320);
  const clubY = photo ? 440 : 360;
  crest(g, winner, w / 2 - 130, clubY - 26, 34, bump);
  g.textAlign = "left";
  g.fillStyle = "rgba(247, 240, 255, 0.8)";
  g.font = `700 26px ${TEXT}`;
  g.fillText(winner.clubName, w / 2 - 86, clubY);
  g.textAlign = "center";
  g.fillStyle = GOLD;
  g.font = `800 26px ${TEXT}`;
  g.letterSpacing = "8px";
  g.fillText("WINNER", w / 2, h - 46);
  g.letterSpacing = "0px";
  g.textAlign = "left";
}

function drawXi(g: CanvasRenderingContext2D, w: number, h: number, view: LedView, bump: () => void) {
  brand(g, w, h, view);
  const award = view.award;
  if (!award) return;
  g.textAlign = "left";
  g.fillStyle = GOLD_HI;
  g.font = `900 ${fit(g, award.title.toUpperCase(), w - 100, 56)}px ${DISPLAY}`;
  g.fillText(award.title.toUpperCase(), 44, 132);
  const xi = award.nominees;
  if (!xi.length) {
    g.fillStyle = "rgba(247, 240, 255, 0.6)";
    g.font = `500 26px ${TEXT}`;
    g.fillText(award.empty, 44, 186);
    return;
  }
  const lines: { key: string; label: string }[] = [
    { key: "GK", label: "GOALKEEPER" },
    { key: "DF", label: "DEFENCE" },
    { key: "MF", label: "MIDFIELD" },
    { key: "FW", label: "ATTACK" },
  ];
  let y = 168;
  for (const line of lines) {
    const list = xi.filter((p) => p.position === line.key);
    if (!list.length) continue;
    g.fillStyle = "rgba(233, 199, 122, 0.6)";
    g.font = `800 16px ${TEXT}`;
    g.letterSpacing = "4px";
    g.fillText(line.label, 44, y);
    g.letterSpacing = "0px";
    let x = 44;
    for (const p of list) {
      crest(g, p, x, y + 8, 26, bump);
      g.fillStyle = "#F7F0FF";
      g.font = `700 19px ${TEXT}`;
      g.fillText(p.name, x + 34, y + 28);
      x += 34 + g.measureText(p.name).width + 26;
    }
    y += 74;
  }
}

export function drawLed(g: CanvasRenderingContext2D, w: number, h: number, view: LedView, bump: () => void) {
  ledBackdrop(g, w, h);
  switch (view.mode) {
    case "logo":
      drawLogo(g, w, h);
      break;
    case "award":
      drawAward(g, w, h, view);
      break;
    case "nominees":
      drawNominees(g, w, h, view, bump);
      break;
    case "winner":
      drawWinner(g, w, h, view, bump);
      break;
    case "xi":
      drawXi(g, w, h, view, bump);
      break;
    case "empty":
    default:
      brand(g, w, h, view);
      g.textAlign = "center";
      g.fillStyle = "rgba(247, 240, 255, 0.72)";
      g.font = `500 28px ${TEXT}`;
      g.fillText(view.note ?? "", w / 2, h * 0.55);
      g.textAlign = "left";
      break;
  }
}

/** A canvas texture that redraws itself whenever the view changes or a picture lands. */
export function makeLedTexture(width = 1024, height = 512) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = (view: LedView) => {
    if (!g) return;
    drawLed(g, width, height, view, () => {
      /* a crest or a face arrived after the draw: repaint once with it in place */
      drawLed(g, width, height, view, () => {});
      texture.needsUpdate = true;
    });
    texture.needsUpdate = true;
  };
  return { texture, paint };
}
