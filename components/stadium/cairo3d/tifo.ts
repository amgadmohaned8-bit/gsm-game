import * as THREE from "three";
import { BASE, DIM } from "./constants";
import { capsuleArc, capsulePerimeter, capsulePoint } from "./geometry";
import { VARIANTS, creaseAtlas, glintAtlas, nearest, sheetPalette, type RGB } from "./sheets";

/* The tifo on the new bowl.
   The screen lets the manager put a print on a stand - a cloth over the seats, a cut-out board
   standing on the terrace, or sheets held up seat by seat - and this draws all three on the
   procedural bowl, on the same rows the crowd sits in. The print is the club's own picture; the
   stand it lands on is the one he picked. */

export type TifoSection = "goal_end" | "left_sideline" | "right_sideline";
export type TifoStyle = "cloth" | "cutout" | "sheets";

/* Where each stand sits on the capsule ring: tau runs 0..1 east straight, south arc, west
   straight, north arc (see geometry.ts). The goal end is the south arc behind a goal, the two
   long stands are the straights. */
const STANDS: Record<TifoSection, { mid: number; half: number }> = {
  goal_end: { mid: 0.375, half: 0.078 },
  left_sideline: { mid: 0.125, half: 0.082 },
  right_sideline: { mid: 0.625, half: 0.082 },
};

/* A sheet is what a supporter holds up: A4-ish, and never stretched. The picture keeps its own
   proportions because the grid of sheets is built to the picture's shape, one sheet per seat. */
const SHEET_H = 0.7;


/* A soft shadow that fades away from the board, painted on the terrace under it. */
function shadowTexture(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = 4;
  cv.height = 64;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.65, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 64);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* The manager's picture read as a small grid of colours: what each hand-held card shows.
   A card's colour comes from the part of the picture it covers, so the lettering is built out
   of the cards themselves instead of being printed on one sheet. */
type Card = [number, number, number, number];
type CardGrid = {
  at: (u: number, v: number) => Card | null;
  /* The darkest and the brightest part of the picture that is not transparent. */
  lo: number;
  hi: number;
};
function colourGrid(image: HTMLImageElement, side: number): CardGrid {
  const cv = document.createElement("canvas");
  cv.width = side;
  cv.height = side;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const none: CardGrid = { at: () => null, lo: 0, hi: 255 };
  if (!ctx) return none;
  ctx.clearRect(0, 0, side, side);
  ctx.drawImage(image, 0, 0, side, side);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, side, side).data;
  } catch {
    return none;
  }
  /* A mild edge boost before any card takes its colour, so a stripe stays a stripe; it is kept
     gentle on purpose, because a hard sharpen turns every card into its own speckle. */
  const sharp = new Uint8ClampedArray(data);
  for (let y = 1; y < side - 1; y++) {
    for (let x = 1; x < side - 1; x++) {
      const i = (y * side + x) * 4;
      if (data[i + 3] < 24) continue;
      const l = i - 4;
      const r = i + 4;
      const up = i - side * 4;
      const dn = i + side * 4;
      for (let c = 0; c < 3; c++) {
        const blur = (data[l + c] + data[r + c] + data[up + c] + data[dn + c]) / 4;
        const v = data[i + c] + 1.05 * (data[i + c] - blur);
        sharp[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  /* One card, one colour, taken as the middle value of the patch it covers: the middle keeps an
     edge where there is one and drops the speckle where there is not, which an average blurs and
     a single pixel turns into confetti. */
  const at = (u: number, v: number) => {
    const x = Math.min(side - 1, Math.max(0, Math.round(u * (side - 1))));
    const y = Math.min(side - 1, Math.max(0, Math.round((1 - v) * (side - 1))));
    const i = (y * side + x) * 4;
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = Math.min(side - 1, Math.max(0, x + dx));
        const py = Math.min(side - 1, Math.max(0, y + dy));
        const j = (py * side + px) * 4;
        if (sharp[j + 3] < 128) continue;
        rs.push(sharp[j]);
        gs.push(sharp[j + 1]);
        bs.push(sharp[j + 2]);
      }
    }
    if (!rs.length) return null as Card | null;
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const m = rs.length >> 1;
    return [rs[m], gs[m], bs[m], sharp[i + 3] / 255] as Card;
  };
  /* A dark print read straight into cards turns into a brown smear: the picture sits in a narrow
     band of brightness. The band is measured here, once, so the cards can carry the whole range
     and the figures stay readable from the pitch. */
  const lums: number[] = [];
  for (let i = 0; i < sharp.length; i += 4) {
    if (sharp[i + 3] < 128) continue;
    lums.push(0.2126 * sharp[i] + 0.7152 * sharp[i + 1] + 0.0722 * sharp[i + 2]);
  }
  lums.sort((a, b) => a - b);
  if (!lums.length) return { at, lo: 0, hi: 255 };
  const lo = lums[Math.floor(lums.length * 0.03)];
  const hi = Math.max(lo + 24, lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.97))]);
  return { at, lo, hi };
}

/* A steady per-card wobble, so no two cards in the pattern carry exactly the same shade. */
function cardShade(ri: number, ci: number): number {
  let h = (ri * 73856093) ^ (ci * 19349663);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h >>> 8) % 1000) / 1000;
}

type Row = { d: number; y: number };

/* The lower tier's rows, from the same numbers the bowl and the crowd are built from. */
function lowerRows(): Row[] {
  const rows: Row[] = [];
  let d = 0;
  for (let r = 0; r < DIM.lowerRows; r++) {
    d += DIM.lowerTread;
    rows.push({ d, y: DIM.lowerY + r * DIM.lowerRiser });
    if (DIM.lowerCrossRows.includes(r)) d += DIM.crossAisle;
  }
  return rows;
}

const ROWS = lowerRows();

/* The upper tier, so a print can run from the bottom row of the stand to the top one. */
function upperRows(): Row[] {
  const rows: Row[] = [];
  let d = DIM.upperFrontD;
  for (let r = 0; r < DIM.upperRows; r++) {
    d += DIM.upperTread;
    rows.push({ d, y: DIM.upperY + r * DIM.upperRiser });
    if (r === DIM.upperCrossRow) d += DIM.crossAisle;
  }
  return rows;
}

const ALL_ROWS = [...ROWS, ...upperRows()];

/** Point on the stand at radial offset d and ring parameter tau. */
function onRing(d: number, tau: number): { x: number; z: number; nx: number; nz: number } {
  const p = capsulePoint(BASE.W + d, BASE.L + d, tau);
  return { x: p.x, z: p.z, nx: p.nx, nz: p.nz };
}

/** How wide the print is in metres, and how many rows it climbs, for the size he chose. */
function extent(section: TifoSection, size: number) {
  const stand = STANDS[section];
  const clamp = Math.max(0.5, Math.min(1, size));
  const widthFrac = 0.8 + 0.2 * clamp;
  const rows = Math.round(9 + 9 * clamp);
  const mid = ROWS.length >> 1;
  const r0 = Math.max(2, mid - (rows >> 1));
  return { half: stand.half * widthFrac, mid: stand.mid, r0, rows };
}

/** A quad between four corners, with its own uvs. */
function quad(
  pos: number[], uv: number[], idx: number[],
  a: [number, number, number], b: [number, number, number],
  c: [number, number, number], d: [number, number, number],
  u0: number, v0: number, u1: number, v1: number
) {
  const n = pos.length / 3;
  pos.push(...a, ...b, ...c, ...d);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
}

/* The print is fitted into the panel without stretching it: the panel keeps the picture's own
   proportions, cropping the sides when the stand is wider than the art. */
function fitUV(panelW: number, panelH: number, imgW: number, imgH: number) {
  const panelAspect = panelW / Math.max(0.001, panelH);
  const imgAspect = imgW / Math.max(1, imgH);
  if (imgAspect > panelAspect) {
    const k = panelAspect / imgAspect;
    return { u0: (1 - k) / 2, u1: 1 - (1 - k) / 2, v0: 0, v1: 1 };
  }
  const k = imgAspect / panelAspect;
  return { u0: 0, u1: 1, v0: (1 - k) / 2, v1: 1 - (1 - k) / 2 };
}

/** The colour an artwork is printed on, read from its own border, so the rest of the stand can be
    sheeted in the same colour and the picture sits on its background instead of on a frame. */
function backgroundColour(image: HTMLImageElement): RGB {
  const N = 32;
  const cv = document.createElement("canvas");
  cv.width = N;
  cv.height = N;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [18, 62, 42];
  ctx.drawImage(image, 0, 0, N, N);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, N, N).data;
  } catch {
    return [18, 62, 42];
  }
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (x > 2 && x < N - 3 && y > 2 && y < N - 3) continue; // the border only
      const i = (y * N + x) * 4;
      if (data[i + 3] < 128) continue;
      rs.push(data[i]);
      gs.push(data[i + 1]);
      bs.push(data[i + 2]);
    }
  }
  if (!rs.length) return [18, 62, 42];
  const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  return [med(rs), med(gs), med(bs)];
}

/** Where a print hangs on the ring: the span of the stand it covers and the rows it climbs. */
export function printFootprint(section: TifoSection, size: number): { tau0: number; tau1: number; y0: number; y1: number } {
  const { mid, half } = extent(section, size);
  const firstRow = 1;
  const usedRows = ALL_ROWS.length - 1 - firstRow;
  const y0 = ALL_ROWS[firstRow].y;
  const y1 = ALL_ROWS[firstRow + usedRows - 1].y + SHEET_H;
  return { tau0: mid - half, tau1: mid + half, y0, y1 };
}

export class TifoLayer {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.MeshBasicMaterial>();
  private specs = new Map<TifoSection, { style: TifoStyle; size: number; image: HTMLImageElement }>();
  /* the club's two colours: the primary, and the one the stand is divided with */
  private club = "#178958";
  private second = "#ffffff";
  private boxes = new Map<TifoSection, THREE.Box3>();
  /* where the people stand who hold the sheets up, so the crowd can be drawn under them */
  private spots = new Map<TifoSection, { tau: number; d: number; y: number }[]>();

  constructor() {
    this.group.name = "tifos";
  }

  /** A club colour, as the sheets take it. */
  private hexRGB(hex: string): RGB {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  private clubRGB(): RGB {
    return this.hexRGB(this.club);
  }

  /** The sheets around a print are the club's own colour, so they follow it. */
  setColors(colors: [string, string]) {
    if (colors[0] === this.club && colors[1] === this.second) return;
    this.club = colors[0];
    this.second = colors[1] || "#ffffff";
    for (const [section, spec] of [...this.specs]) this.set(section, spec);
  }

  /** Draws one stand's print, or clears it when there is none. */
  set(section: TifoSection, spec: { style: TifoStyle; size: number; image: HTMLImageElement | null } | null) {
    const old = this.group.getObjectByName(section);
    if (old) {
      this.group.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
    }
    if (!spec?.image) {
      this.specs.delete(section);
      this.boxes.delete(section);
      this.spots.delete(section);
      return;
    }
    this.specs.set(section, { style: spec.style, size: spec.size, image: spec.image });
    const built = this.build(section, spec.style, spec.size, spec.image);
    if (built) this.group.add(built);
  }

  /** The plastic every stand of sheets shares: its creases, and the light sliding off it. */
  private sheetMaterial(kind: "cards" | "glint"): THREE.MeshBasicMaterial {
    const key = `sheets:${kind}`;
    let mat = this.materials.get(key);
    if (!mat) {
      const map = new THREE.CanvasTexture(kind === "cards" ? creaseAtlas() : glintAtlas());
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      mat = kind === "cards"
        ? new THREE.MeshBasicMaterial({ map, vertexColors: true, side: THREE.DoubleSide, toneMapped: false })
        : new THREE.MeshBasicMaterial({
            map, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.3,
            blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
          });
      this.materials.set(key, mat);
    }
    return mat;
  }

  /** Where the supporters holding a stand's sheets stand: one for every column of the mosaic. */
  holderSpots(): { tau: number; d: number; y: number }[] {
    const out: { tau: number; d: number; y: number }[] = [];
    for (const list of this.spots.values()) out.push(...list);
    return out;
  }

  /** The space each hanging print fills, so the crowd standing in it can be cleared. */
  footprints(): THREE.Box3[] {
    const out: THREE.Box3[] = [];
    for (const [section, spec] of this.specs) {
      const box = this.boxes.get(section);
      if (box) out.push(box);
    }
    return out;
  }

  clear() {
    this.specs.clear();
    this.boxes.clear();
    this.spots.clear();
    for (const child of [...this.group.children]) this.group.remove(child);
  }

  /* The stand is never left bare under a print: every seat around it holds a sheet in the club's
     colour, behind the board and in front of it, so a print sits inside a full stand instead of
     among empty seats. The sheets style sheets the stand itself, so it does not need this. */
  private build(section: TifoSection, style: TifoStyle, size: number, image: HTMLImageElement): THREE.Object3D | null {
    const out = this.buildOne(section, style, size, image);
    if (out && style !== "sheets") {
      const dressed = this.dressedStand(section, size);
      if (dressed) out.add(dressed);
    }
    return out;
  }

  /* The stand itself, sheeted in the club's colours: one sheet per seat, no holes and no gaps for
     the radial aisles, so what the crowd is holding covers the stand from the first row of the
     lower tier to the top of the upper one. */
  private dressedStand(section: TifoSection, size: number): THREE.Object3D | null {
    const { mid } = extent(section, size);
    const firstRow = 1;
    const usedRows = ALL_ROWS.length - 1 - firstRow;
    const CARD_W = 0.4;
    const CARD_ROWS = 2;
    const CARD_H = SHEET_H / CARD_ROWS;
    const HOLD = 0.9;
    const GAP_U = 0.006;
    const GAP_V = 0.005;
    /* The sheets dress the whole end, corners included, not only the block the print sits on:
       they are what covers the terrace either side of the picture. */
    const standSpan = 2 * STANDS[section].half * (section === "goal_end" ? 1.6 : 1);
    const sheetLeft = mid - standSpan / 2;
    const arcPerTau = 4 * Math.PI * (BASE.W + (ALL_ROWS[firstRow].d + ALL_ROWS[firstRow + usedRows - 1].d) / 2);
    const cols = Math.max(24, Math.min(640, Math.round((standSpan * arcPerTau) / CARD_W)));
    const standRows = usedRows * CARD_ROWS;
    const base = this.clubRGB();
    /* The stand is divided in two: the lower tier in the club's first colour and the upper one in
       its second, which is how a stand of two blocks of supporters reads from the pitch. */
    const upper = this.hexRGB(this.second);
    const nMid = onRing(ALL_ROWS[firstRow].d, mid);
    const inward = new THREE.Vector3(-nMid.nx, 0, -nMid.nz).normalize();
    const LIGHT = inward.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 0.83, 0)).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const pos: number[] = [];
    const uv: number[] = [];
    const colours: number[] = [];
    const idx: number[] = [];
    const tint = new THREE.Color();
    const cellTau = standSpan / cols;
    const halfTau = Math.max(cellTau * 0.2, (cellTau - GAP_U / arcPerTau) * 0.5);
    for (let sr = 0; sr < standRows; sr++) {
      const ri = Math.floor(sr / CARD_ROWS);
      const row = ALL_ROWS[firstRow + ri];
      for (let ci = 0; ci < cols; ci++) {
        const h1 = cardShade(sr + 3, ci + 11);
        const h2 = cardShade(ci + 29, sr + 5);
        const lean = 0.04 + h2 * 0.2;
        const nrm = inward.clone().multiplyScalar(Math.cos(lean)).addScaledVector(up, Math.sin(lean)).normalize();
        const ndl = Math.max(0, nrm.dot(LIGHT));
        const across = Math.abs((2 * ci) / Math.max(1, cols - 1) - 1);
        const field = (0.95 + 0.1 * (1 - across)) * (0.98 + 0.05 * (1 - sr / standRows));
        /* every sheet is its own piece of plastic at its own angle, so the stand reads as thousands
           of them rather than as one painted surface */
        const k = field * (0.86 + h1 * 0.26) * (0.48 + 0.64 * ndl);
        /* the stand is divided into blocks of the club's two colours, the way the sections of a
           real stand read when two groups of supporters hold up different sheets */
        const tone = Math.floor((ci / cols) * 10) % 2 === 0 ? base : upper;
        const tMid = sheetLeft + cellTau * (ci + 0.5);
        const yb = row.y + HOLD + (sr % CARD_ROWS) * CARD_H + (h2 - 0.5) * 0.03;
        const yt = yb + CARD_H - GAP_V;
        const variant = Math.floor(cardShade(sr + 31, ci + 57) * VARIANTS * VARIANTS);
        const au = (variant % VARIANTS) / VARIANTS + 0.004;
        const av = Math.floor(variant / VARIANTS) / VARIANTS + 0.004;
        const side = 1 / VARIANTS - 0.008;
        const a = onRing(row.d - 0.55, tMid - halfTau);
        const b = onRing(row.d - 0.55, tMid + halfTau);
        const c = [Math.min(255, tone[0] * k), Math.min(255, tone[1] * k), Math.min(255, tone[2] * k)];
        tint.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
        const n = pos.length / 3;
        pos.push(a.x, yb, a.z, b.x, yb, b.z, b.x, yt, b.z, a.x, yt, a.z);
        uv.push(au, av, au + side, av, au + side, av + side, au, av + side);
        for (let q = 0; q < 4; q++) colours.push(tint.r, tint.g, tint.b);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.sheetMaterial("cards"));
    mesh.frustumCulled = false;
    const holder = new THREE.Group();
    holder.name = `${section}:stand`;
    holder.add(mesh);
    return holder;
  }

  private buildOne(section: TifoSection, style: TifoStyle, size: number, image: HTMLImageElement): THREE.Object3D | null {
    const { mid, half } = extent(section, size);
    const tex = new THREE.Texture(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    /* a cut-out board has a thickness: its edges are their own faces, shaded darker than the
       face, so the print stands off the terrace the way a real board does */
    const ePos: number[] = [];
    const eUv: number[] = [];
    const eIdx: number[] = [];

    const imgAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
    const firstRow = 1;
    const usedRows = ALL_ROWS.length - 1 - firstRow;
    const yb0 = ALL_ROWS[firstRow].y + 0.42;
    const yTop = ALL_ROWS[firstRow + usedRows - 1].y + 0.42 + SHEET_H;
    const blockH = Math.max(1.4, yTop - yb0);
    const tauSpan = 2 * half;
    /* One print, no repeats: it fills the stand from the first row to the last and from one end
       of it to the other. */
    const left = mid - half;
    tex.wrapS = THREE.ClampToEdgeWrapping;

    if (style === "sheets") {
      /* The stand covered in hand-held plastic sheets. Every sheet is its own piece of thin
         plastic, held up by one supporter: it hangs a little crooked, leans its own way, bows in
         the middle, and catches the floodlights at its own angle. Where nobody holds one you see
         the seats and the people behind. The picture is drawn by the sheets themselves, one colour
         per sheet, so the crowd is what makes the print. */
      const grid = colourGrid(image, 1024);
      /* The colour the picture is printed on, read from its own border: the rest of the stand is
         sheeted in it, and it is what tells ink from background when the artwork is laid out. */
      const back = backgroundColour(image);
      /* The print has to resolve faces and stripes. Two sheets climb each terrace row, so the
         picture carries the stand's real detail. */
      const CARD_W = 0.4;
      const CARD_ROWS = 2;
      const CARD_H = SHEET_H / CARD_ROWS;
      /* A hand's width of daylight between sheets, so the grid of the mosaic reads from the pitch
         the way a real one does, and so the people behind show through it. */
      const GAP_U = 0.006;
      const GAP_V = 0.005;
      /* The sheets are held overhead, not laid on the terrace: their foot sits above the seated
         row, which leaves the row of supporters below them in plain sight. */
      const HOLD = 0.9;
      const arcPerTau = 4 * Math.PI * (BASE.W + (ALL_ROWS[firstRow].d + ALL_ROWS[firstRow + usedRows - 1].d) / 2);
      /* The sheets hang on the whole stand whatever size the print is, so the size control never
         changes how big a sheet is - only how much of the stand the print covers. */
      const standSpan = 2 * STANDS[section].half;
      const sheetLeft = mid - standSpan / 2;
      const cols = Math.max(24, Math.min(640, Math.round((standSpan * arcPerTau) / CARD_W)));
      const standRows = usedRows * CARD_ROWS;
      const printAspect = imgAspect > 0.01 ? Math.min(4, Math.max(0.35, imgAspect)) : 0.7;
      /* The picture keeps its own proportions - never stretched, never cropped - and runs the full
         height of the stand at 100%, so his size choice shrinks it from its foot upward. The rest
         of the stand is sheeted in the artwork's own background, so the whole stand is covered and
         the words sit on their own colour. */
      const printScale = Math.max(0.3, Math.min(1, size));
      const printRows = Math.max(6, Math.round(standRows * printScale));
      const printCols = Math.max(8, Math.min(cols, Math.round((printRows * CARD_H * printAspect) / CARD_W)));
      const c0 = Math.max(0, Math.round((cols - printCols) / 2));
      /* The foot of the print stays on the bottom rows and it grows upward from there, so a
         smaller print sits on the lower tier instead of hanging across the gap between tiers. */
      const r0 = 0;
      /* The sheet carries the print's own colour, stretched out to the full range so the faces
         and the stripes separate. */
      const lift = (card: Card): RGB => {
        const lum = 0.2126 * card[0] + 0.7152 * card[1] + 0.0722 * card[2];
        const raw = Math.min(1, Math.max(0, (lum - grid.lo) / Math.max(1, grid.hi - grid.lo)));
        /* The picture's own band of brightness is stretched to the whole range, then bowed so the
           middle of it does not sit in a grey haze: the bright stays bright and the dark goes
           dark, which is what makes lettering read at the far end of the ground. The colours are
           pushed apart by the same amount, so a yellow stays yellow instead of turning cream. */
        const t = 0.1 + 0.9 * Math.pow(raw, 0.82);
        const gain = (12 + 243 * t) / Math.max(6, lum);
        const grey = (card[0] + card[1] + card[2]) / 3;
        const ch = (c: number) => Math.max(0, Math.min(255, (grey + (c - grey) * 1.5) * gain));
        return [ch(card[0]), ch(card[1]), ch(card[2])];
      };
      /* ---------- the artwork laid across the stand ---------- */
      /* The picture is not stretched to the stand and it is not shrunk into the middle of it: it is
         read as ink on its own background, line by line and mark by mark, and each line is laid
         across the whole width with the slack put into the gaps between the marks. The letters keep
         their own shape; the words reach both ends of the stand. */
      const ART_W = 640;
      const ART_H = Math.max(8, Math.round((ART_W * image.naturalHeight) / Math.max(1, image.naturalWidth)));
      const art = document.createElement("canvas");
      art.width = ART_W;
      art.height = ART_H;
      const actx = art.getContext("2d", { willReadFrequently: true });
      const pixels = actx ? (actx.drawImage(image, 0, 0, ART_W, ART_H), actx.getImageData(0, 0, ART_W, ART_H).data) : null;
      const inkColour = (card: Card) => {
        const dr = card[0] - back[0];
        const dg = card[1] - back[1];
        const db = card[2] - back[2];
        return dr * dr + dg * dg + db * db > 3600;
      };
      const isInk = (x: number, y: number) => {
        if (!pixels) return false;
        const i = (y * ART_W + x) * 4;
        if (pixels[i + 3] < 96) return false;
        const dr = pixels[i] - back[0];
        const dg = pixels[i + 1] - back[1];
        const db = pixels[i + 2] - back[2];
        return dr * dr + dg * dg + db * db > 3600;
      };
      /* lines: rows that carry ink, joined across the small gaps inside a line of type */
      const inkRows: number[] = [];
      for (let y = 0; y < ART_H; y++) {
        let n = 0;
        for (let x = 0; x < ART_W; x++) if (isInk(x, y)) n++;
        inkRows.push(n);
      }
      const bands: { y0: number; y1: number; runs: { x0: number; x1: number }[] }[] = [];
      {
        let y = 0;
        while (y < ART_H) {
          if (inkRows[y] < 2) { y++; continue; }
          let y1 = y;
          let gap = 0;
          while (y1 + 1 < ART_H && gap < 5) {
            y1++;
            if (inkRows[y1] < 2) gap++;
            else gap = 0;
          }
          y1 -= gap;
          if (y1 - y >= 3) {
            const colInk: number[] = [];
            for (let x = 0; x < ART_W; x++) {
              let n = 0;
              for (let yy = y; yy <= y1; yy++) if (isInk(x, yy)) n++;
              colInk.push(n);
            }
            const runs: { x0: number; x1: number }[] = [];
            let x = 0;
            while (x < ART_W) {
              if (colInk[x] === 0) { x++; continue; }
              let x1 = x;
              let g = 0;
              /* every separate mark is its own run, so the slack goes into the gaps between the
                 letters as well as between the words, and the line keeps its shape while it
                 reaches both ends of the stand */
              while (x1 + 1 < ART_W && g < 3) {
                x1++;
                if (colInk[x1] === 0) g++;
                else g = 0;
              }
              x1 -= g;
              if (x1 > x) runs.push({ x0: x, x1 });
              x = x1 + 1;
            }
            if (runs.length) bands.push({ y0: y, y1, runs });
          }
          y = y1 + 1;
        }
      }
      const print = new Map<number, RGB>();
      /* one scale for both directions, so a letter is never pulled out of shape, and the ink - not
         the picture's empty margins - is what fills the stand from the bottom row to the top */
      const inkTop = bands.length ? Math.min(...bands.map((b) => b.y0)) : 0;
      const inkBot = bands.length ? Math.max(...bands.map((b) => b.y1)) : ART_H;
      const artScale = bands.length ? standRows / Math.max(4, inkBot - inkTop) : 0;
      /* Each line is laid LEVEL across the whole stand. A picture is a photograph as often as it
         is a flat design: the words in it climb, and a line of type that is copied mark for mark
         climbs with them on the stand, which reads as the whole print sliding off to one side. So
         the bottom of the ink is read column by column, and each column is sampled that much
         higher or lower, which puts the line on one level baseline. The line then runs from one
         end of the stand to the other instead of sitting in the middle of it: the ink's own span
         is stretched over every column, so the words reach both ends. */
      for (const band of bands) {
        const colBottom = new Int16Array(ART_W).fill(-1);
        for (let x = 0; x < ART_W; x++) {
          let lo = -1;
          for (let y = band.y0; y <= band.y1; y++) if (isInk(x, y)) lo = y;
          colBottom[x] = lo;
        }
        const bots: number[] = [];
        for (let x = 0; x < ART_W; x++) if (colBottom[x] >= 0) bots.push(colBottom[x]);
        bots.sort((a, b) => a - b);
        const baseBot = bots.length ? bots[bots.length >> 1] : band.y1;
        const xStart = Math.min(...band.runs.map((r) => r.x0));
        const xEnd = Math.max(...band.runs.map((r) => r.x1));
        for (let ci = 0; ci < cols; ci++) {
          const ax = Math.round(xStart + (ci / Math.max(1, cols - 1)) * (xEnd - xStart));
          const axi = Math.max(0, Math.min(ART_W - 1, ax));
          /* how far this column's ink sits from the line's level baseline */
          const shift = colBottom[axi] >= 0 ? colBottom[axi] - baseBot : 0;
          const u = axi / ART_W;
          /* the stand's first row is its lowest, the artwork's first row is its highest */
          const srLo = Math.max(0, Math.round(standRows - (band.y1 + shift - inkTop) * artScale));
          const srHi = Math.min(standRows, Math.round(standRows - (band.y0 + shift - inkTop) * artScale));
          for (let sr = srLo; sr < srHi; sr++) {
            const v = (inkTop + (standRows - sr) / artScale - shift) / ART_H;
            const card = grid.at(Math.min(0.999, Math.max(0, u)), 1 - Math.min(0.999, Math.max(0, v)));
            /* Only what is ink goes up: a cell that is the picture's own background is left to
               the stand's sheeting, so a letter's edge is the letter's edge and not the box the
               line was measured in. Without this the dark cloth around the letters was lifted
               into the print and read as a black patch behind every word. */
            if (card && card[3] >= 0.5 && inkColour(card)) print.set(sr * cols + ci, lift(card));
          }
        }
      }
      /* plastic comes in a set of colours, not a photograph's thousands */
      const palette = sheetPalette([...print.values()], 40);
      const clubBase = this.clubRGB();

      /* ---------- the light ---------- */
      /* The floodlights sit above the bowl and behind the far touchline, so a sheet is lit from
         above and from the pitch side. A sheet that leans back shows more of its face to them and
         flashes; one that stands up straight falls into its own shade. That difference, sheet by
         sheet, is what a stand of plastic looks like under floodlights. */
      const nMid = onRing(ALL_ROWS[firstRow].d, mid);
      const inward = new THREE.Vector3(-nMid.nx, 0, -nMid.nz).normalize();
      const lateral = new THREE.Vector3(inward.z, 0, -inward.x);
      const LIGHT = inward.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 0.83, 0)).normalize();
      const HALF = LIGHT.clone().add(inward).normalize();
      const up = new THREE.Vector3(0, 1, 0);

      /* Each sheet's own stance, fixed by its place in the grid so the stand never shimmers. */
      const stance = (sr: number, ci: number) => {
        const h1 = cardShade(sr + 3, ci + 11);
        const h2 = cardShade(ci + 29, sr + 5);
        const h3 = cardShade(sr + 47, ci + 61);
        const h4 = cardShade(ci + 83, sr + 97);
        return {
          hold: h1,
          lean: 0.03 + h2 * 0.12,
          roll: (h3 - 0.5) * 0.03,
          bow: (h4 - 0.5) * 0.06,
          drop: (h2 - 0.5) * 0.05,
          sway: (h3 - 0.5) * 0.04,
          flash: h4,
        };
      };
      /* The radial aisles and the entrance portals carry no sheets, because nobody stands there to
         hold one: the mosaic breaks on them the way a real one does. */
      const refW = BASE.W + 12;
      const refL = BASE.L + 12;
      const aisleSpacing = capsulePerimeter(refW, refL) / 46;
      const inAisle = (d: number, tau: number) => {
        const s = capsuleArc(BASE.W + d, BASE.L + d, tau);
        const k = Math.round(s / aisleSpacing);
        return Math.abs(s - k * aisleSpacing) < 0.9;
      };
      /* A sheet that nobody is holding: a few holes scattered through the print, more of them at
         its edges, where a block of supporters has not joined in. */
      const absent = (sr: number, ci: number, h: number, printed: boolean) => {
        /* A sheet nobody is holding leaves a hole. Inside the picture there are almost none: a
           hole in a line of type is a hole in the word, and a print that is dotted with the seats
           behind it reads as damage rather than as a tifo. The holes stay at the edges of the
           stand and in the colour the picture is printed on. */
        if (printed) return h < 0.004;
        /* nothing is missing anywhere else either: the stand is full, in the club's colours */
        return false;
      };

      const colours: number[] = [];
      const spots: { tau: number; d: number; y: number }[] = [];
      const tint = new THREE.Color();
      const shade = (base: RGB, k: number, ndl: number, spec: number, fv: number): RGB => {
        /* the face of the sheet: a diffuse term from the light, a gloss where it faces the lamp,
           and a touch more light at its top edge, where it is held up highest */
        const diffuse = 0.46 + 0.62 * ndl;
        const edge = 0.9 + 0.2 * fv;
        const g = 235 * spec * (0.35 + 0.75 * fv);
        return [
          Math.min(255, base[0] * k * diffuse * edge + g),
          Math.min(255, base[1] * k * diffuse * edge + g),
          Math.min(255, base[2] * k * diffuse * edge + g),
        ];
      };
      const pushCorner = (p: [number, number, number], c: RGB, u: number, v: number) => {
        pos.push(p[0], p[1], p[2]);
        uv.push(u, v);
        tint.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
        colours.push(tint.r, tint.g, tint.b);
      };

      for (let sr = 0; sr < standRows; sr++) {
        const ri = Math.floor(sr / CARD_ROWS);
        const row = ALL_ROWS[firstRow + ri];
        for (let ci = 0; ci < cols; ci++) {
          const own = print.get(sr * cols + ci);
          const base: RGB = own ? nearest(palette, own) : clubBase;
          const st = stance(sr, ci);
          if (absent(sr, ci, st.hold, !!own)) continue;
          const cellTauMid = sheetLeft + (standSpan * (ci + 0.5)) / cols;
          /* the radial aisles break the mosaic of the stand, but not the picture on it */
          void inAisle;
          /* the supporter who holds it, so the crowd can stand under every sheet */
          if (sr % CARD_ROWS === 0) spots.push({ tau: cellTauMid, d: row.d - 0.35, y: row.y });

          /* how this sheet stands to the light */
          const nrm = inward.clone().multiplyScalar(Math.cos(st.lean)).addScaledVector(up, Math.sin(st.lean));
          nrm.addScaledVector(lateral, (st.roll / 0.06) * 0.22).normalize();
          const ndl = Math.max(0, nrm.dot(LIGHT));
          const spec = Math.pow(Math.max(0, nrm.dot(HALF)), 22) * 1.15;
          /* the stand is brighter where the lamps pool on it, and darker at its far ends and up
             under the roof */
          const across = Math.abs((2 * ci) / Math.max(1, cols - 1) - 1);
          const field = (0.95 + 0.1 * (1 - across)) * (0.98 + 0.05 * (1 - sr / standRows));
          const k = field * (0.95 + st.flash * 0.1);

          /* one sheet: a pair of hands that are never quite level, a top edge leaning back, a
             slight bow in the middle */
          const cellTau = standSpan / cols;
          /* the sheets are handed out in bundles, so no two are quite the same width */
          const halfTau = Math.max(cellTau * 0.2, (cellTau * (0.9 + st.flash * 0.18) - GAP_U / arcPerTau) * 0.5);
          const tMid = sheetLeft + cellTau * (ci + 0.5) + (st.sway * 0.12) / arcPerTau;
          const yb = row.y + HOLD + (sr % CARD_ROWS) * CARD_H + st.drop * 0.35;
          const yt = yb + CARD_H - GAP_V;
          const variant = Math.floor(cardShade(sr + 31, ci + 57) * VARIANTS * VARIANTS);
          const au = (variant % VARIANTS) / VARIANTS + 0.004;
          const av = Math.floor(variant / VARIANTS) / VARIANTS + 0.004;
          const side = 1 / VARIANTS - 0.008;

          /* a 3 x 2 patch of vertices, so the sheet can bow and its top edge can lean back */
          const NU = 3;
          const NV = 2;
          const at = (fu: number, fv: number): [number, number, number] => {
            const tau = tMid + (fu - 0.5) * 2 * halfTau;
            /* the hands: the outer corners ride at the roll, the middle stays level */
            const tilt = st.roll * (1 - 2 * fu);
            const y = yb + tilt + (yt - yb - Math.abs(tilt) * 0.4) * fv;
            const d = row.d - 0.55 + Math.sin((Math.PI / 2) * fv) * st.lean * 0.5 + Math.sin(Math.PI * fu) * st.bow;
            const p = onRing(d, tau);
            return [p.x, y, p.z];
          };
          const patch: [number, number, number][][] = [];
          for (let iu = 0; iu <= NU; iu++) {
            const column: [number, number, number][] = [];
            for (let iv = 0; iv <= NV; iv++) column.push(at(iu / NU, iv / NV));
            patch.push(column);
          }
          for (let iu = 0; iu < NU; iu++) {
            for (let iv = 0; iv < NV; iv++) {
              const fu0 = iu / NU;
              const fu1 = (iu + 1) / NU;
              const fv0 = iv / NV;
              const fv1 = (iv + 1) / NV;
              const c00 = shade(base, k, ndl, spec, fv0);
              const c10 = shade(base, k, ndl, spec, fv0);
              const c11 = shade(base, k, ndl, spec, fv1);
              const c01 = shade(base, k, ndl, spec, fv1);
              const n = pos.length / 3;
              pushCorner(patch[iu][iv], c00, au + side * fu0, av + side * fv0);
              pushCorner(patch[iu + 1][iv], c10, au + side * fu1, av + side * fv0);
              pushCorner(patch[iu + 1][iv + 1], c11, au + side * fu1, av + side * fv1);
              pushCorner(patch[iu][iv + 1], c01, au + side * fu0, av + side * fv1);
              idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
            }
          }
        }
      }

      const holder = new THREE.Group();
      holder.name = section;
      if (idx.length) {
        const cg = new THREE.BufferGeometry();
        cg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        cg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        cg.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
        cg.setIndex(idx);
        const cards = new THREE.Mesh(cg, this.sheetMaterial("cards"));
        cards.frustumCulled = false;
        holder.add(cards);
        this.spots.set(section, spots);
        /* The picture is what is held up, not the people under it: the crowd behind the sheets
           steps aside, except the front rows, which stay in sight below the print with their arms
           up, the way a stand looks at the moment the sheets go up. */
        /* The terrace walk is cleared from the print's footprint, because the people under the
           print are not the scattered crowd: one supporter stands under every column of the
           mosaic, placed by the tifo layer (holderSpots), and their heads and hands show in the
           daylight between the sheets. */
        cg.computeBoundingBox();
        if (cg.boundingBox) this.boxes.set(section, cg.boundingBox.clone().expandByScalar(0.35));
      }
      return holder;
    } else if (style === "cloth") {
      /* One piece of fabric. The cloth is a single sheet draped down the stand: its profile runs
         from the first row to the last without a break, and the mesh shares every vertex between
         neighbouring strips, so there is no seam, no gap and no panel division anywhere on it. */
      const steps = 96;
      const lift = 1.15;
      const prof: { d: number; y: number }[] = [];
      for (let ri = 0; ri <= usedRows; ri++) {
        const row = ALL_ROWS[Math.min(ALL_ROWS.length - 1, firstRow + ri)];
        prof.push({ d: row.d - lift, y: ri === usedRows ? yTop : Math.max(yb0, row.y + 0.42) });
      }
      const vOf = (y: number) => (y - yb0) / blockH;
      for (let pi = 0; pi < prof.length - 1; pi++) {
        const a = prof[pi];
        const b = prof[pi + 1];
        for (let i = 0; i < steps; i++) {
          const t0 = left + (tauSpan * i) / steps;
          const t1 = left + (tauSpan * (i + 1)) / steps;
          const b0 = onRing(a.d, t0);
          const b1 = onRing(a.d, t1);
          const c0 = onRing(b.d, t0);
          const c1 = onRing(b.d, t1);
          quad(pos, uv, idx, [b0.x, a.y, b0.z], [b1.x, a.y, b1.z], [c1.x, b.y, c1.z], [c0.x, b.y, c0.z],
            (t0 - left) / tauSpan, vOf(a.y), (t1 - left) / tauSpan, vOf(b.y));
        }
      }
    } else {
      /* A cut-out print stands at the track, in front of the stand: one straight board, its foot on
         the ground, leaning back a little, with a shadow on the ground under it. The picture keeps
         its own transparency - nothing is painted behind it - so the figures are the tifo and the
         stand shows through the gaps. */
      const steps = 96;
      const vSegs = 6;
      /* The print is the whole end, not the middle of it: the board runs on past its own section
         into the corners, so from the pitch the terrace is one banner from one corner flag to the
         other, the way the reference tifo is, instead of a board inside a stand. */
      /* Wide enough that the whole picture is in frame from the touchline camera, and the corners
         past it are carried by the club-coloured sheets, so the end still reads as one covered
         terrace from the pitch without the print being cropped into a slice of one word. */
      const endHalf = half * 0.55;
      const tStart = mid - endHalf;
      const tSpan = 2 * endHalf;
      const lean = Math.tan((8 * Math.PI) / 180);
      /* It sits on the bottom rows behind the goal, not up in the middle of the stand: its foot is
         on the first row and the print rises from there. */
      /* Its foot is on the first row of the stand, so the print sits down on the terrace and
         climbs from there, instead of standing at mid height with seats under it. */
      const baseRow = ALL_ROWS[firstRow];
      const yB = baseRow.y + 0.5;
      const dB = baseRow.d - 1.1;
      /* A big print: it stands on the lower rows and climbs the whole stand, so its foot clears
         the front rail and the advertising boards, and it is as wide as its own picture makes it,
         so the figures are never stretched out of shape. */
      /* A picture that has not decoded yet has no width; fall back to a sensible shape instead of
         letting the whole board collapse to nothing. */
      void imgAspect;
      /* tau is a share of the whole ring, so a width in metres only becomes a tau span through the
         ring's own arc length at this row. On the goal end that is a semicircle of radius
         BASE.W + dB, which is 4*PI*R metres for the whole turn of tau. Converting with the ring's
         radius instead of its arc length made every board come out almost three times too wide. */
      const metresPerTau = 4 * Math.PI * (BASE.W + dB);
      void tauSpan; void metresPerTau;
      /* His height comes from the stand itself: the board runs from the rows it stands on up to
         the top row of the upper tier, so it reads as a print covering the stand instead of a
         board floating in the middle of it. */
      /* The board is the terrace: it runs from the first row to the top of the lower tier, the way
         a match-day tifo covers the whole of the stand behind the goal, and it takes the stand's
         full width. The picture is stretched to that shape - the artwork is a banner, and a banner
         that keeps its own proportions leaves the stand showing at the ends. */
      const standTopY = ALL_ROWS[ALL_ROWS.length - 1].y + 0.42 + SHEET_H;
      const H = Math.max(6, standTopY - yB);
      const fit = { u0: 0, u1: 1, v0: 0, v1: 1 };
      void mid;
      const holder = new THREE.Group();
      holder.name = section;
      const gp: number[] = [];
      const gu: number[] = [];
      const gi: number[] = [];
      /* The board follows the ring instead of cutting a straight chord across it: a chord that
         long would sag out over the pitch and stand itself in front of the camera, so the print
         would cover the terrace and then vanish. Bent along the stand it stays on the stand from
         end to end, the way a tifo does when the terrace it is painted for is curved. */
      for (let i = 0; i < steps; i++) {
        const t0 = tStart + (tSpan * i) / steps;
        const t1 = tStart + (tSpan * (i + 1)) / steps;
        const q0 = onRing(dB, t0);
        const q1 = onRing(dB, t1);
        for (let j = 0; j < vSegs; j++) {
          const g0 = j / vSegs;
          const g1 = (j + 1) / vSegs;
          const p0 = H * g0 * lean;
          const p1 = H * g1 * lean;
          const y0 = yB + H * g0;
          const y1 = yB + H * g1;
          quad(gp, gu, gi,
            [q0.x + q0.nx * p0, y0, q0.z + q0.nz * p0],
            [q1.x + q1.nx * p0, y0, q1.z + q1.nz * p0],
            [q1.x + q1.nx * p1, y1, q1.z + q1.nz * p1],
            [q0.x + q0.nx * p1, y1, q0.z + q0.nz * p1],
            fit.u0 + (fit.u1 - fit.u0) * (i / steps), fit.v0 + (fit.v1 - fit.v0) * g0,
            fit.u0 + (fit.u1 - fit.u0) * ((i + 1) / steps), fit.v0 + (fit.v1 - fit.v0) * g1);
        }
      }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3));
      g2.setAttribute("uv", new THREE.Float32BufferAttribute(gu, 2));
      g2.setIndex(gi);
      const m2 = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color(1.32, 1.32, 1.32),
        side: THREE.DoubleSide,
        transparent: true,
        alphaTest: 0.5,
        toneMapped: false,
      });
      const mesh2 = new THREE.Mesh(g2, m2);
      mesh2.frustumCulled = false;
      holder.add(mesh2);
      /* the shadow on the ground, running out from the foot of the board */
      const sp: number[] = [];
      const su: number[] = [];
      const si: number[] = [];
      const sDepth = Math.max(1.2, H * 0.1);
      for (let i = 0; i < steps; i++) {
        const t0 = tStart + (tSpan * i) / steps;
        const t1 = tStart + (tSpan * (i + 1)) / steps;
        const b0p = onRing(dB - sDepth, t0);
        const b1p = onRing(dB - sDepth, t1);
        const a0p = onRing(dB, t0);
        const a1p = onRing(dB, t1);
        const y = yB + 0.06;
        quad(sp, su, si,
          [b0p.x, y, b0p.z], [b1p.x, y, b1p.z], [a1p.x, y, a1p.z], [a0p.x, y, a0p.z],
          0, 0, 1, 1);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
      sg.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2));
      sg.setIndex(si);
      const shadow = new THREE.Mesh(
        sg,
        new THREE.MeshBasicMaterial({
          map: shadowTexture(),
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      shadow.frustumCulled = false;
      holder.add(shadow);
      return holder;
    }

    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingBox();
    if (g.boundingBox) this.boxes.set(section, g.boundingBox.clone().expandByScalar(1.2));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const key = `${section}:${style}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        /* The print is lit by nothing: it carries the club's own picture, and a night bowl has to
           show it as bright as it was uploaded, not as a dark patch on the stand. */
        color: new THREE.Color(1.32, 1.32, 1.32),
        side: THREE.DoubleSide,
        transparent: false,
        alphaTest: 0,
        toneMapped: false,
      });
      this.materials.set(key, mat);
    } else {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    const holder = new THREE.Group();
    holder.name = section;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    holder.add(mesh);
    if (eIdx.length) {
      const eg = new THREE.BufferGeometry();
      eg.setAttribute("position", new THREE.Float32BufferAttribute(ePos, 3));
      eg.setAttribute("uv", new THREE.Float32BufferAttribute(eUv, 2));
      eg.setIndex(eIdx);
      eg.computeVertexNormals();
      const ekey = `${section}:${style}:edge`;
      let emat = this.materials.get(ekey);
      if (!emat) {
        emat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.5, 0.5, 0.5), side: THREE.DoubleSide, toneMapped: false });
        this.materials.set(ekey, emat);
      } else {
        emat.map = tex;
        emat.needsUpdate = true;
      }
      const edge = new THREE.Mesh(eg, emat);
      edge.frustumCulled = false;
      holder.add(edge);
    }
    return holder;
  }
}
