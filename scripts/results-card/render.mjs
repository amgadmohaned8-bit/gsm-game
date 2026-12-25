#!/usr/bin/env node
/**
 * Round results card.
 *
 * Draws the shareable "نتائج الجولة" card in two sizes - 1080x1350 for the feed
 * and 1080x1920 for a story - from a JSON file of results. Everything is vector
 * or club art from this repo: no browser, no screenshot step, only `sharp`.
 *
 *   node scripts/results-card/render.mjs scripts/results-card/data/round-27.json
 *
 * Options:
 *   --out DIR        where to write the PNGs (default: shots/)
 *   --only square    render one size
 *
 * The Arabic names come from lib/football/egyptAr.ts and the crests from
 * public/club-logos, so a club is never called two things on two screens.
 * The Cairo faces live in scripts/results-card/fonts and are loaded through a
 * private fontconfig file, so the output does not depend on what is installed
 * on the machine.
 *
 * Two rules this file exists to keep:
 *   1. Each club owns its own score element. A score is never one string like
 *      "4 - 0", because bidi reorders it and the number lands on the wrong club.
 *   2. Nothing on a row is numbered. The list is not sorted by a position, so it
 *      must not show one.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

/* ---------------------------------------------------------------- fonts --- */

function fontConfig() {
  const dir = path.join(HERE, 'fonts');
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'results-card-fc-'));
  const conf = path.join(cache, 'fonts.conf');
  fs.writeFileSync(conf, `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>${dir}</dir>
  <cachedir>${cache}</cachedir>
  <match target="pattern"><edit name="family" mode="append" binding="weak"><string>sans-serif</string></edit></match>
</fontconfig>`);
  return conf;
}

// sharp reads fontconfig when it is first loaded, so set this before importing it.
process.env.FONTCONFIG_FILE = fontConfig();
const sharp = (await import('sharp')).default;

/* --------------------------------------------------------------- palette -- */

const DISPLAY = 'Noto Kufi Arabic';
const GOLD = '#f7db96';
const GOLD_DEEP = '#a78237';
const GOLD_LIGHT = '#f8dfa0';
const CREAM = '#ede7d6';
const DIM = '#8d8267';
const SUBTITLE = '#b6ab90';
const FOOTER_INK = '#c0b598';

/* ---------------------------------------------------------------- layout -- */

const FORMATS = {
  square: {
    w: 1080,
    h: 1350,
    frame: { inset: 26, arm: 44 },
    ora: { cy: 65, scale: 1 },
    divider: { y: 157, halfWidth: 152 },
    badgeTextDy: 3.5,
    badge: { cy: 235.5, h: 44, padX: 18, size: 15.9, tracking: 0.25 },
    title: { cy: 372, size: 51, tracking: 2.4 },
    subtitle: { cy: 476, size: 19.6, tracking: 0 },
    rows: { first: 588, pitch: 66, x0: 53, x1: 1027 },
    row: {
      nameSize: 20.6, scoreSize: 24, nameGap: 12, crest: 21,
      awayNameRight: 488, homeNameLeft: 589,
      awayScore: 512.5, dash: 539.5, homeScore: 566.5,
    },
    footer: { cy: 1300, size: 17, tracking: 0.2, oraSize: 17 },
    bg: { glow: { cx: 540, cy: -20, rx: 900, ry: 520 }, sides: { cy: 520, rx: 140, ry: 90, xs: [300, 780] }, haze: { cy: 600, rx: 320, ry: 210, xs: [150, 930] } },
  },
  story: {
    w: 1080,
    h: 1920,
    frame: { inset: 26, arm: 49 },
    ora: { cy: 71.5, scale: 1.11 },
    divider: { y: 245, halfWidth: 167 },
    badgeTextDy: 4,
    badge: { cy: 405.5, h: 49, padX: 21, size: 17.6, tracking: 0.3 },
    title: { cy: 629.5, size: 56.6, tracking: 2.7 },
    subtitle: { cy: 818.5, size: 21.7, tracking: 0 },
    rows: { first: 1014, pitch: 72, x0: 53, x1: 1027 },
    row: {
      nameSize: 23, scoreSize: 26, nameGap: 12, crest: 23,
      awayNameRight: 485, homeNameLeft: 592,
      awayScore: 511, dash: 539.5, homeScore: 568.5,
    },
    footer: { cy: 1876, size: 18, tracking: 0.2, oraSize: 19 },
    bg: { glow: { cx: 540, cy: 10, rx: 950, ry: 700 }, sides: { cy: 760, rx: 130, ry: 95, xs: [150, 930] }, haze: { cy: 700, rx: 300, ry: 220, xs: [300, 780] } },
  },
};

/* ------------------------------------------------------------------ data -- */

const clubNames = (() => {
  const src = fs.readFileSync(path.join(REPO, 'lib/football/egyptAr.ts'), 'utf8');
  const map = {};
  for (const m of src.matchAll(/"?([a-z0-9-]+)"?\s*:\s*"([^"]+)"/g)) map[m[1]] = m[2];
  return map;
})();

function clubName(id) {
  const name = clubNames[id];
  if (!name) throw new Error(`no Arabic name for club "${id}" in lib/football/egyptAr.ts`);
  return name;
}

async function crestDataUri(id) {
  const file = path.join(REPO, 'public/club-logos', `${id}.webp`);
  if (!fs.existsSync(file)) throw new Error(`no crest for club "${id}" at ${file}`);
  const png = await sharp(file).resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/* ------------------------------------------------------------------ text -- */

/**
 * Draw one run of text on its own transparent canvas and crop it to the ink.
 * Returns the PNG plus its size, so the caller can place the *ink* rather than
 * guess at font metrics.
 */
async function textRun(text, { size, weight = 600, color = '#fff', tracking = 0, gradient = null, font = 'Cairo' }) {
  const w = 1600;
  const h = Math.ceil(size * 3);
  const fill = gradient
    ? 'url(#tg)'
    : color;
  const defs = gradient
    ? `<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1">
         <stop offset="0" stop-color="${gradient[0]}"/><stop offset="1" stop-color="${gradient[1]}"/>
       </linearGradient></defs>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    ${defs}
    <text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central"
      font-family="${font}" font-weight="${weight}" font-size="${size}"
      letter-spacing="${tracking}" fill="${fill}" direction="rtl">${escapeXml(text)}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > 150) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error(`text produced no ink: ${text}`);
  const png = await sharp(buf)
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .png().toBuffer();
  return { png, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ------------------------------------------------------------------ card -- */

function frameSvg({ w, h, frame }) {
  const i = frame.inset;
  const a = frame.arm;
  const x2 = w - i - 1, y2 = h - i - 1;
  const line = 'rgba(247,219,150,0.30)';
  // One-pixel rules drawn as rects: a stroked rect straddles two rows and reads grey.
  const edge = `
    <rect x="${i}" y="${i}" width="${x2 - i + 1}" height="1" fill="${line}"/>
    <rect x="${i}" y="${y2}" width="${x2 - i + 1}" height="1" fill="${line}"/>
    <rect x="${i}" y="${i}" width="1" height="${y2 - i + 1}" fill="${line}"/>
    <rect x="${x2}" y="${i}" width="1" height="${y2 - i + 1}" fill="${line}"/>`;
  const corner = (cx, cy, dx, dy) => `
    <rect x="${dx > 0 ? cx : cx - a}" y="${cy}" width="${a}" height="2" fill="${GOLD}"/>
    <rect x="${cx}" y="${dy > 0 ? cy : cy - a}" width="2" height="${a}" fill="${GOLD}"/>`;
  return edge
    + corner(i, i, 1, 1)
    + corner(x2, i, -1, 1)
    + corner(i, y2, 1, -1)
    + corner(x2, y2, -1, -1);
}

/** The ORA mark: an O, a gamma and a delta, drawn in the 118x43 box it was approved at. */
function oraSvg({ w, cy, scale }) {
  const s = scale * 0.983;
  const bw = 118 * s;
  const x = (w - bw) / 2;
  const y = cy - (43 * s) / 2;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <circle cx="21.5" cy="21.5" r="16.6" fill="none" stroke="url(#oraGrad)" stroke-width="8.9"/>
    <path d="M51 39.5 L51 6.5 L77 6.5" fill="none" stroke="url(#oraGrad)" stroke-width="8.3" stroke-linejoin="miter"/>
    <path d="M94.5 13 L113.5 39.5 L75.5 39.5 Z" fill="none" stroke="url(#oraGrad)" stroke-width="7.7" stroke-linejoin="miter"/>
  </g>`;
}

function dividerSvg({ w, divider }) {
  const { y, halfWidth } = divider;
  return `
    <rect x="${w / 2 - halfWidth}" y="${y}" width="${halfWidth * 2}" height="1" fill="url(#divGrad)"/>
    <path d="M${w / 2} ${y - 4} L${w / 2 + 4} ${y} L${w / 2} ${y + 4} L${w / 2 - 4} ${y} Z" fill="${GOLD}"/>`;
}

/* -------------------------------------------------------------- assemble -- */

async function renderCard(data, format) {
  const L = FORMATS[format];
  const { w, h } = L;
  /* A fixtures card is the same card with nothing played yet: the round's matches and the
     crests, no score and no dash in the middle - a dash between two clubs reads as a result
     that is missing, and the kickoff is printed once under the title instead of ten times. */
  const fixtures = data.kind === 'fixtures';
  const rows = data.matches.map((m) => ({
    home: { id: m.home, name: clubName(m.home), score: m.homeScore },
    away: { id: m.away, name: clubName(m.away), score: m.awayScore },
  }));

  // Text runs first: their widths decide where the crests sit.
  const badgeText = `${data.league} ${data.season} · الجولة ${data.matchday} من ${data.matchdays}`;
  const subtitle = `${data.matches.length} ماتشات · ${data.dateLabel}${data.timeLabel ? ` · ${data.timeLabel}` : ''}`;
  const badge = await textRun(badgeText, { size: L.badge.size, weight: 600, color: GOLD, tracking: L.badge.tracking, font: DISPLAY });
  const title = await textRun(data.title ?? (fixtures ? 'ماتشات الجولة' : 'نتائج الجولة'), {
    size: L.title.size, weight: 800, tracking: L.title.tracking, gradient: [GOLD_LIGHT, GOLD_DEEP], font: DISPLAY,
  });
  const sub = await textRun(subtitle, { size: L.subtitle.size, weight: 600, color: SUBTITLE, tracking: L.subtitle.tracking });
  const foot = await textRun(data.footerLabel, { size: L.footer.size, weight: 600, color: FOOTER_INK, tracking: L.footer.tracking });
  const footOra = await textRun('ORA', { size: L.footer.oraSize, weight: 600, color: FOOTER_INK, tracking: 1.4 });

  const rowTexts = [];
  for (const r of rows) {
    const hi = r.home.id === data.highlightClub || r.away.id === data.highlightClub;
    const homeHi = r.home.id === data.highlightClub;
    const awayHi = r.away.id === data.highlightClub;
    rowTexts.push({
      home: await textRun(r.home.name, {
        size: homeHi ? L.row.nameSize * 1.14 : L.row.nameSize,
        weight: homeHi ? 700 : 600,
        color: hi ? '#ffffff' : fixtures ? CREAM : (r.home.score > r.away.score ? CREAM : r.home.score < r.away.score ? DIM : CREAM),
        tracking: homeHi ? 1.2 : 0,
      }),
      away: await textRun(r.away.name, {
        size: awayHi ? L.row.nameSize * 1.14 : L.row.nameSize,
        weight: awayHi ? 700 : 600,
        color: hi ? '#ffffff' : fixtures ? CREAM : (r.away.score > r.home.score ? CREAM : r.away.score < r.home.score ? DIM : CREAM),
        tracking: awayHi ? 1.2 : 0,
      }),
      homeScore: fixtures ? null : await textRun(String(r.home.score), { size: L.row.scoreSize, weight: 800, color: GOLD }),
      awayScore: fixtures ? null : await textRun(String(r.away.score), { size: L.row.scoreSize, weight: 800, color: GOLD }),
    });
  }

  const crests = [];
  for (const r of rows) {
    crests.push({ id: r.home.id, uri: await crestDataUri(r.home.id) });
    crests.push({ id: r.away.id, uri: await crestDataUri(r.away.id) });
  }

  // ---- base layer: ground, frame, mark, divider, badge box, rows
  const sepRows = [];
  const highlightRow = rows.findIndex((r) => r.home.id === data.highlightClub || r.away.id === data.highlightClub);
  const rowTop = (i) => L.rows.first + L.rows.pitch * i - L.rows.pitch / 2;
  for (let i = 0; i <= rows.length; i++) {
    const y = L.rows.first + L.rows.pitch * i - L.rows.pitch / 2;
    sepRows.push(`<rect x="${L.rows.x0}" y="${y}" width="${L.rows.x1 - L.rows.x0}" height="1" fill="rgba(247,219,150,0.10)"/>`);
  }

  let highlight = '';
  if (highlightRow >= 0) {
    const top = rowTop(highlightRow);
    const bh = L.rows.pitch;
    highlight = `
      <rect x="${L.rows.x0}" y="${top + 1}" width="${L.rows.x1 - L.rows.x0}" height="${bh - 1}" fill="url(#hlGrad)"/>
      <rect x="${L.rows.x0}" y="${top}" width="${L.rows.x1 - L.rows.x0}" height="1" fill="rgba(247,219,150,0.10)"/>
      <rect x="${L.rows.x0}" y="${top + bh}" width="${L.rows.x1 - L.rows.x0}" height="1" fill="rgba(247,219,150,0.12)"/>
      <rect x="${L.rows.x1 - 2}" y="${top}" width="2" height="${bh}" fill="${GOLD}"/>`;
  }

  const badgeW = badge.w + L.badge.padX * 2;
  const badgeX = (w - badgeW) / 2;
  const badgeY = L.badge.cy - L.badge.h / 2;

  const base = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#182840" stop-opacity="0.92"/>
      <stop offset="0.35" stop-color="#182840" stop-opacity="0.55"/>
      <stop offset="0.6" stop-color="#1a2c48" stop-opacity="0.36"/>
      <stop offset="0.8" stop-color="#1a2c48" stop-opacity="0.19"/>
      <stop offset="1" stop-color="#182840" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="smoke" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#3a3c3a" stop-opacity="0.36"/>
      <stop offset="1" stop-color="#3a3c3a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="haze" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#262c34" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#262c34" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="oraGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7e0a6"/>
      <stop offset="0.45" stop-color="#e8c884"/>
      <stop offset="1" stop-color="#a8813f"/>
    </linearGradient>
    <linearGradient id="divGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#f7db96" stop-opacity="0.12"/>
      <stop offset="0.03" stop-color="#f7db96" stop-opacity="0.30"/>
      <stop offset="0.5" stop-color="#f7db96" stop-opacity="0.60"/>
      <stop offset="0.97" stop-color="#f7db96" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#f7db96" stop-opacity="0.12"/>
    </linearGradient>
    <linearGradient id="hlGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#f7db96" stop-opacity="0.03"/>
      <stop offset="1" stop-color="#f7db96" stop-opacity="0.10"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="#05070d"/>
  <ellipse cx="${L.bg.glow.cx}" cy="${L.bg.glow.cy}" rx="${L.bg.glow.rx}" ry="${L.bg.glow.ry}" fill="url(#glow)"/>
  ${L.bg.haze.xs.map((x) => `<ellipse cx="${x}" cy="${L.bg.haze.cy}" rx="${L.bg.haze.rx}" ry="${L.bg.haze.ry}" fill="url(#haze)"/>`).join('\n  ')}
  ${L.bg.sides.xs.map((x) => `<ellipse cx="${x}" cy="${L.bg.sides.cy}" rx="${L.bg.sides.rx}" ry="${L.bg.sides.ry}" fill="url(#smoke)"/>`).join('\n  ')}
  ${frameSvg({ w, h, frame: L.frame })}
  ${oraSvg({ w, cy: L.ora.cy, scale: L.ora.scale })}
  ${dividerSvg({ w, divider: L.divider })}
  <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${L.badge.h}" fill="rgba(9,14,22,0.55)" stroke="rgba(247,219,150,0.48)" stroke-width="1"/>
  ${highlight}
  ${sepRows.join('\n  ')}
  ${fixtures ? '' : rows.map((r, i) => {
    const cy = L.rows.first + L.rows.pitch * i;
    return `<rect x="${L.row.dash - 4}" y="${cy - 1}" width="8" height="2" fill="${DIM}"/>`;
  }).join('\n  ')}
  </svg>`;

  const composites = [];
  const place = (img, x, y) => composites.push({ input: img.png, left: Math.round(x), top: Math.round(y) });

  place(badge, (w - badge.w) / 2, L.badge.cy - badge.h / 2 + L.badgeTextDy);
  place(title, (w - title.w) / 2, L.title.cy - title.h / 2);
  place(sub, (w - sub.w) / 2, L.subtitle.cy - sub.h / 2);
  place(foot, w - L.frame.inset - 27 - foot.w, L.footer.cy - foot.h / 2);
  place(footOra, L.frame.inset + 27, L.footer.cy - footOra.h / 2);

  // rows: name, then the crest on the name's outer side, then the scores
  const crestBuffers = new Map();
  for (const c of crests) {
    if (!crestBuffers.has(c.uri)) {
      crestBuffers.set(c.uri, await sharp(Buffer.from(c.uri.split(',')[1], 'base64'))
        .resize(L.row.crest, L.row.crest, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
    }
  }
  rows.forEach((r, i) => {
    const cy = L.rows.first + L.rows.pitch * i;
    const t = rowTexts[i];
    // away side (left): name right edge fixed, crest further left
    place(t.away, L.row.awayNameRight - t.away.w, cy - t.away.h / 2);
    const awayCrestLeft = L.row.awayNameRight - t.away.w - L.row.nameGap - L.row.crest;
    composites.push({ input: crestBuffers.get(crests[i * 2 + 1].uri), left: Math.round(awayCrestLeft), top: Math.round(cy - L.row.crest / 2) });
    // home side (right): name left edge fixed, crest further right
    place(t.home, L.row.homeNameLeft, cy - t.home.h / 2);
    const homeCrestLeft = L.row.homeNameLeft + t.home.w + L.row.nameGap;
    composites.push({ input: crestBuffers.get(crests[i * 2].uri), left: Math.round(homeCrestLeft), top: Math.round(cy - L.row.crest / 2) });
    // scores: a fixtures card has none to place
    if (!fixtures) {
      place(t.awayScore, L.row.awayScore - t.awayScore.w / 2, cy - t.awayScore.h / 2);
      place(t.homeScore, L.row.homeScore - t.homeScore.w / 2, cy - t.homeScore.h / 2);
    }
  });

  return sharp(Buffer.from(base)).composite(composites).png().toBuffer();
}

/* ------------------------------------------------------------------ main -- */

const args = process.argv.slice(2);
const dataPath = args.find((a) => !a.startsWith('--'));
if (!dataPath) {
  console.error('usage: node scripts/results-card/render.mjs <data.json> [--out DIR] [--only square|story]');
  process.exit(1);
}
const outIdx = args.indexOf('--out');
const outDir = outIdx >= 0 ? args[outIdx + 1] : path.join(REPO, 'shots');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

for (const format of ['square', 'story']) {
  if (only && only !== format) continue;
  const png = await renderCard(data, format);
  const file = path.join(outDir, `round-${data.matchday}-${data.kind === 'fixtures' ? 'fixtures' : 'results'}-${format}.png`);
  fs.writeFileSync(file, png);
  console.log(file);
}
